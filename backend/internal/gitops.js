import fs from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import bcrypt from "bcryptjs";
import git from "isomorphic-git";
import http from "isomorphic-git/http/node";
import * as yaml from "js-yaml";
import _ from "lodash";
import { accessListFilename } from "../lib/access-list-files.js";
import { isDemoMode } from "../lib/config.js";
import { captureConfigurationFiles, restoreConfigurationFiles } from "../lib/configuration-files.js";
import { decrypt, encrypt } from "../lib/encryption.js";
import errs from "../lib/error.js";
import { normalizeListInput } from "../lib/firewall-list-validation.js";
import { normalizeFirewallPolicy } from "../lib/firewall-policy.js";
import { assertNoSymlinkPath, assertSafeConfigTree, writeConfigFile } from "../lib/gitops-files.js";
import { withImportedIdSequence } from "../lib/gitops-sequences.js";
import { withHostDomainClaims } from "../lib/host-domain-claims.js";
import { isSecretFieldName, sanitizeHostMeta } from "../lib/host-response.js";
import { notifyProxyHostDomainsChanged } from "../lib/proxy-host-domain-events.js";
import { retireHostRuntime } from "../lib/retired-host-metadata.js";
import { AUDIT_ACTION } from "../lib/security-events.js";
import { global as logger } from "../logger.js";
import AccessList from "../models/access_list.js";
import Certificate from "../models/certificate.js";
import CloudflaredTunnel from "../models/cloudflared_tunnel.js";
import DdnsProvider from "../models/ddns_provider.js";
import DeadHost from "../models/dead_host.js";
import ProxyHost from "../models/proxy_host.js";
import ProxyHostMonitor from "../models/proxy_host_monitor.js";
import RedirectionHost from "../models/redirection_host.js";
import settingModel from "../models/setting.js";
import Stream from "../models/stream.js";
import User from "../models/user.js";
import internalCloudflared from "./cloudflared.js";
import { validateHostFirewall, withFirewallReferences } from "./firewall-policy.js";
import internalHostRevisions, { captureHostState, restoreHostState } from "./host-revisions.js";
import internalNginx from "./nginx.js";
import internalProxyHostMonitor, { assertMonitorConfig } from "./proxy-host-monitor.js";
import { prepareProxyHostPolicies } from "./proxy-host-policies.js";
import { relayConfigForHost, validateRelayConfigForHost } from "./upload-relay.js";

const GITOPS_DIR = "/data/gitops";
const CONFIG_SUBDIR = "shieldpm-config";

/**
 * @param {import("../lib/types.js").Access | null} access
 * @param {string} action
 * @param {string} outcome
 * @param {Record<string, any>} [meta]
 */
const auditGitOps = async (access, action, outcome, meta = {}) => {
	try {
		const { default: internalAuditLog } = await import("./audit-log.js");
		await internalAuditLog.add(access, {
			action,
			object_type: "setting",
			object_id: 0,
			outcome,
			...(access ? {} : { user_id: 0, actor_type: "system" }),
			meta: { setting_id: "gitops-config", ...meta },
		});
	} catch (error) {
		logger.error?.(`[GitOps] Could not audit ${action}: ${error?.message}`);
	}
};

/**
 * Credentials are never written to a GitOps export. A GitOps repository is a
 * configuration backup, not a secret store: it is frequently less protected
 * than `/data` (shared repository, CI clone, support bundle). Operators
 * re-enter the missing credentials after restoring to a different instance;
 * on the instance that produced the backup the import preserves the stored
 * value because a redacted field is treated as "not supplied".
 */
const REDACTED_SECRET = "********";

const EXPORT_SECRET_FIELDS = {
	CloudflaredTunnel: ["token"],
	ProxyHost: ["git_credentials", "terminal_password", "terminal_private_key"],
	WireguardPeer: ["client_private_key", "preshared_key"],
};

/** Per-model meta keys that are secret material but not obvious from the name. */
const EXPORT_SECRET_META_FIELDS = {
	AccessList: [
		"oauth2_client_secret",
		"oauth2ClientSecret",
		"oauth2_cookie_secret",
		"oauth2CookieSecret",
		"oidc_client_secret",
		"oidcClientSecret",
	],
	Certificate: ["certificate_key", "certificateKey", "dns_provider_credentials", "dnsProviderCredentials"],
	CloudflaredTunnel: ["token"],
	DdnsProvider: ["token", "url"],
	ProxyHost: ["dns_provider_credentials", "dnsProviderCredentials"],
	Setting: ["api_key", "apiKey", "clientSecret", "client_secret", "encrypted_credentials", "encryptedCredentials"],
};

const isExportSecretMetaField = (modelName, name) =>
	(EXPORT_SECRET_META_FIELDS[modelName] || []).includes(name) || isSecretFieldName(name);

const isRedactedSecretValue = (value) =>
	value === undefined || value === null || value === "" || value === REDACTED_SECRET;

/** Parse JSON metadata without ever turning an unknown shape into a silent loss. */
const normalizeImportMeta = (value) => {
	if (typeof value === "string") {
		try {
			const parsed = JSON.parse(value);
			return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
		} catch {
			return {};
		}
	}
	return value && typeof value === "object" && !Array.isArray(value) ? value : {};
};

/** Masks secret meta fields for an export; the input object is never mutated. */
const redactExportMeta = (modelName, value) => {
	let source = value;
	if (typeof source === "string") {
		try {
			source = JSON.parse(source);
		} catch {
			return value;
		}
	}
	if (!source || typeof source !== "object" || Array.isArray(source)) return value;
	const walk = (entry, key) => {
		if (Array.isArray(entry)) return entry.map((item) => walk(item));
		if (entry && typeof entry === "object")
			return Object.fromEntries(Object.entries(entry).map(([name, child]) => [name, walk(child, name)]));
		if (key && isExportSecretMetaField(modelName, key) && !isRedactedSecretValue(entry)) return REDACTED_SECRET;
		return entry;
	};
	return walk(source);
};

/** Keeps a saved secret when an imported YAML field is masked or absent. */
const preserveMetaSecrets = (modelName, incoming, saved) => {
	if (Array.isArray(incoming)) return incoming.map((entry) => preserveMetaSecrets(modelName, entry, undefined));
	if (!incoming || typeof incoming !== "object") return incoming;
	const savedMeta = normalizeImportMeta(saved);
	const result = {};
	for (const [key, entry] of Object.entries(incoming)) {
		if (isExportSecretMetaField(modelName, key) && isRedactedSecretValue(entry)) {
			if (!isRedactedSecretValue(savedMeta[key])) result[key] = savedMeta[key];
			continue;
		}
		result[key] =
			entry && typeof entry === "object" ? preserveMetaSecrets(modelName, entry, savedMeta[key]) : entry;
	}
	// A redacted export may omit the field entirely; the saved value still wins.
	for (const [key, entry] of Object.entries(savedMeta)) {
		if (isExportSecretMetaField(modelName, key) && !(key in result) && !isRedactedSecretValue(entry))
			result[key] = entry;
	}
	return result;
};

/**
 * Applies the export denylist for a model, replacing secrets with a mask.
 * @param {string} modelName
 * @param {Record<string, any>} row
 * @returns {Record<string, any>}
 */
const sanitizeModelForExport = (modelName, row) => {
	const result = { ...row };
	for (const field of EXPORT_SECRET_FIELDS[modelName] || []) {
		if (!isRedactedSecretValue(result[field])) result[field] = REDACTED_SECRET;
	}
	if (result.meta !== undefined && result.meta !== null) result.meta = redactExportMeta(modelName, result.meta);
	if (modelName === "DdnsProvider") {
		// Only non-secret routing data is portable; the token/custom URL stays local.
		const config = normalizeImportMeta(result.config);
		result.config = result.provider === "cloudflare" ? _.pick(config, ["zone_id"]) : {};
	}
	// Access List basic-auth verifiers (bcrypt/apr1) are retained deliberately:
	// they are password hashes, not plaintext credentials, and the importer
	// restores them so an existing ACL survives a round trip. The SSO client
	// secrets in `meta` are masked above.
	return result;
};

/** Restores saved credentials that a redacted export intentionally omitted. */
const preserveImportedSecrets = (modelName, itemData, existing) => {
	const result = { ...itemData };
	for (const field of EXPORT_SECRET_FIELDS[modelName] || []) {
		if (isRedactedSecretValue(result[field])) {
			if (existing && !isRedactedSecretValue(existing[field])) result[field] = existing[field];
			else delete result[field];
		}
	}
	if (result.meta !== undefined) result.meta = preserveMetaSecrets(modelName, result.meta, existing?.meta);
	if (modelName === "DdnsProvider" && existing && result.config && result.provider === existing.provider) {
		result.config = { ...normalizeImportMeta(existing.config), ...normalizeImportMeta(result.config) };
	}
	// `cloudflared_tunnel.token` is NOT NULL. A restore into a fresh instance
	// must create the row as a disabled/empty reference instead of failing the
	// whole import; the operator re-enters the token afterwards.
	if (modelName === "CloudflaredTunnel" && result.token === undefined) result.token = "";
	return result;
};

/**
 * Whitelist of allowed import fields per model.
 * Only fields listed here are imported from YAML; all others are ignored.
 * This prevents injection of arbitrary DB fields via malicious YAML content.
 */
const ALLOWED_IMPORT_FIELDS = {
	User: [
		"id",
		"is_disabled",
		"email",
		"name",
		"nickname",
		"avatar",
		"avatar_type",
		"avatar_value",
		"roles",
		"permissions",
		"is_deleted",
	],
	Certificate: ["id", "owner_user_id", "provider", "nice_name", "domain_names", "expires_on", "meta", "is_deleted"],
	AccessList: [
		"id",
		"owner_user_id",
		"name",
		"meta",
		"satisfy_any",
		"pass_auth",
		"is_deleted",
		"items",
		"clients",
		"mtls_enabled",
		"mtls_certificate",
		"mtls_use_internal",
	],
	FirewallList: [
		"id",
		"owner_user_id",
		"name",
		"reason",
		"description",
		"source_type",
		"source_url",
		"update_interval_hours",
		"enabled",
		"entries",
		"entry_count",
		"last_updated_on",
		"last_error",
		"is_deleted",
	],
	ProxyHost: [
		"id",
		"owner_user_id",
		"domain_names",
		"forward_host",
		"forward_port",
		"access_list_id",
		"certificate_id",
		"ssl_forced",
		"caching_enabled",
		"zstd_enabled",
		"block_exploits",
		"security_crowdsec",
		"anubis_enabled",
		"anubis_rules",
		"advanced_config",
		"bandwidth_limit",
		"forward_query",
		"meta",
		"note",
		"allow_websocket_upgrade",
		"http2_support",
		"forward_scheme",
		"enabled",
		"locations",
		"hsts_enabled",
		"hsts_subdomains",
		"maintenance_on_failure",
		"adv_limit_req_rate",
		"adv_limit_req_unit",
		"adv_limit_req_burst",
		"disable_buffering",
		"maintenance_active",
		"maintenance_start",
		"maintenance_end",
		"maintenance_reason",
		"php_enabled",
		"php_version",
		"php_override_ini",
		"index_file",
		"git_repo_url",
		"git_branch",
		"git_sync_enabled",
		"git_poll_interval",
		"git_poll_unit",
		"git_credentials",
		"git_last_sync",
		"git_last_commit",
		"git_last_error",
		"icon_url",
		"icon_type",
		"terminal_host",
		"terminal_port",
		"terminal_username",
		"terminal_auth_type",
		"terminal_password",
		"terminal_private_key",
		"turbo_loader",
		"upload_relay_enabled",
		"upload_relay_path",
		"upload_relay_target_path",
		"upload_relay_chunk_size",
		"upload_relay_max_file_size",
		"upload_relay_max_pending_bytes",
		"upload_relay_cleanup_hours",
		"is_deleted",
	],
	RedirectionHost: [
		"id",
		"owner_user_id",
		"domain_names",
		"forward_http_code",
		"forward_scheme",
		"forward_domain_name",
		"preserve_path",
		"certificate_id",
		"ssl_forced",
		"hsts_enabled",
		"hsts_subdomains",
		"http2_support",
		"block_exploits",
		"advanced_config",
		"enabled",
		"meta",
		"note",
		"is_deleted",
	],
	DeadHost: [
		"id",
		"owner_user_id",
		"domain_names",
		"certificate_id",
		"ssl_forced",
		"hsts_enabled",
		"hsts_subdomains",
		"http2_support",
		"advanced_config",
		"enabled",
		"meta",
		"note",
		"is_deleted",
	],
	Stream: [
		"id",
		"owner_user_id",
		"incoming_port",
		"forwarding_host",
		"forwarding_port",
		"tcp_forwarding",
		"udp_forwarding",
		"proxy_protocol_forwarding",
		"enabled",
		"certificate_id",
		"meta",
		"note",
		"is_deleted",
	],
	CloudflaredTunnel: ["id", "owner_user_id", "name", "token", "status", "meta", "is_deleted"],
	DdnsProvider: [
		"id",
		"owner_user_id",
		"name",
		"provider",
		"domains",
		"config",
		"last_ipv4",
		"last_ipv6",
		"last_updated_on",
		"last_error",
		"enabled",
		"meta",
		"ip_ver",
	],
	Setting: ["id", "name", "description", "value", "meta"],
};

const validateImportedAccessList = (accessList) => {
	const usernames = new Set();
	for (const item of accessList.items || []) {
		if (item.password !== undefined && typeof item.password !== "string")
			throw new errs.ValidationError("Imported Access List passwords must be strings");
		if (typeof item.username !== "string" || !/^[^:\r\n\0]+$/.test(item.username)) {
			throw new errs.ValidationError(
				"Imported Access List usernames cannot be empty or contain colons or line breaks",
			);
		}
		if (usernames.has(item.username))
			throw new errs.ValidationError("Imported Access List usernames must be unique");
		usernames.add(item.username);
	}
	for (const client of accessList.clients || []) {
		if (!["allow", "deny"].includes(client.directive) || typeof client.address !== "string") {
			throw new errs.ValidationError("Imported Access List client rules are invalid");
		}
		if (client.address === "all") continue;
		const [address, prefix, ...rest] = client.address.split("/");
		const family = isIP(address);
		if (
			!family ||
			rest.length > 0 ||
			(prefix !== undefined && (!/^(0|[1-9]\d*)$/.test(prefix) || Number(prefix) > (family === 4 ? 32 : 128)))
		) {
			throw new errs.ValidationError(
				"Imported Access List client addresses must be IP addresses, CIDR ranges, or all",
			);
		}
	}
};

/**
 * Sanitize data object by picking only allowed fields.
 * @param {string} modelName - Model name (key in ALLOWED_IMPORT_FIELDS)
 * @param {any} data - Raw data object from YAML
 * @returns {any} Sanitized object with only allowed fields
 */
const sanitizeImportData = (modelName, data) => {
	const allowed = ALLOWED_IMPORT_FIELDS[modelName];
	if (!allowed) {
		logger.warn(`GitOps: Unknown model "${modelName}" — skipping import.`);
		return null;
	}
	if (!data || typeof data !== "object" || Array.isArray(data)) return null;
	const result = _.pick(data, allowed);
	if (modelName === "User" && result.permissions) {
		result.permissions = _.pick(result.permissions, [
			"visibility",
			"proxy_hosts",
			"redirection_hosts",
			"dead_hosts",
			"streams",
			"access_lists",
			"certificates",
			"cloudflared_tunnels",
			"ddns_providers",
			"tor_onions",
			"wireguard_peers",
			"chat",
			"dashboard_notes",
			"analytics",
		]);
	}
	if (modelName === "AccessList") {
		if (result.meta !== undefined) {
			let meta = result.meta;
			for (let depth = 0; depth < 2 && typeof meta === "string"; depth++) meta = JSON.parse(meta);
			if (!meta || typeof meta !== "object" || Array.isArray(meta))
				throw new errs.ValidationError("Imported Access List metadata must be an object");
			// Authorization artifacts are local runtime state, never portable GitOps references.
			result.meta = _.omit(meta, ["authorization_revision"]);
		}
		for (const [relation, fields] of Object.entries({
			items: ["username", "password", "meta"],
			clients: ["address", "directive", "meta"],
		})) {
			if (Array.isArray(result[relation]))
				result[relation] = result[relation].map((item) => _.pick(item, fields));
		}
		validateImportedAccessList(result);
	}
	if (modelName === "FirewallList") {
		const normalized = normalizeListInput(result);
		if (normalized.source_type === "url" && normalized.entry_count === 0) {
			throw new errs.ValidationError("Cached URL firewall list is empty; the previous list was retained");
		}
		Object.assign(result, normalized);
	}
	if (modelName === "ProxyHost" && result.meta !== undefined) {
		let meta = result.meta;
		for (let depth = 0; depth < 2 && typeof meta === "string"; depth++) meta = JSON.parse(meta);
		if (!meta || typeof meta !== "object" || Array.isArray(meta))
			throw new errs.ValidationError("Imported Proxy Host metadata must be an object");
		Object.assign(result, retireHostRuntime({ ...result, meta }));
		result.meta = sanitizeHostMeta(result.meta);
		if (Object.hasOwn(result.meta, "ip_firewall"))
			result.meta.ip_firewall = normalizeFirewallPolicy(result.meta.ip_firewall);
	}
	return result;
};

/**
 * @typedef {Object} GitOpsConfig
 * @property {boolean} enabled
 * @property {string} repository_url
 * @property {string} branch
 * @property {"ssh" | "https"} auth_type
 * @property {string} encrypted_credentials
 * @property {boolean} auto_push
 * @property {boolean} auto_pull_on_startup
 * @property {string|null} last_sync
 * @property {string|null} last_error
 */

/**
 * @typedef {Object} GitCommit
 * @property {string} sha
 * @property {string} message
 * @property {string} author
 * @property {string} date
 */

/**
 * Ensures the GitOps directory exists
 */
const ensureDir = async () => {
	if (!fs.existsSync(GITOPS_DIR)) {
		await fs.promises.mkdir(GITOPS_DIR, { recursive: true });
	}
};

/**
 * Gets the config subdirectory path
 * @returns {string}
 */
const getConfigDir = () => path.join(GITOPS_DIR, CONFIG_SUBDIR);

/**
 * Creates authentication object for git operations
 * @param {GitOpsConfig} config
 * @returns {Object}
 */
const getAuth = (config) => {
	if (!config.encrypted_credentials) {
		return {};
	}

	try {
		const credentials = decrypt(config.encrypted_credentials);

		if (config.auth_type === "https") {
			// Personal Access Token
			return {
				onAuth: () => ({
					username: "git",
					password: credentials,
				}),
			};
		}
		// SSH Key - isomorphic-git doesn't support SSH natively in Node,
		// but we can use HTTPS with tokens for GitHub/GitLab
		// For SSH, users should use HTTPS URLs with PAT instead
		return {
			onAuth: () => ({
				username: "git",
				password: credentials,
			}),
		};
	} catch (err) {
		logger.error("Failed to decrypt GitOps credentials:", err);
		return {};
	}
};

const internalGitOps = {
	/**
	 * Get GitOps configuration
	 * @returns {Promise<GitOpsConfig>}
	 */
	getConfig: async () => {
		const setting = await settingModel.query().where("id", "gitops-config").first();
		if (!setting) {
			throw new errs.ItemNotFoundError("gitops-config");
		}
		// Return config but never expose encrypted credentials
		const config = /** @type {GitOpsConfig} */ (setting.meta);
		return {
			...config,
			encrypted_credentials: config.encrypted_credentials ? "[REDACTED]" : "",
		};
	},

	/**
	 * Get GitOps configuration with credentials (internal use only)
	 * @returns {Promise<GitOpsConfig>}
	 */
	getConfigInternal: async () => {
		const setting = await settingModel.query().where("id", "gitops-config").first();
		if (!setting) {
			throw new errs.ItemNotFoundError("gitops-config");
		}
		return /** @type {GitOpsConfig} */ (setting.meta);
	},

	/**
	 * Update GitOps configuration
	 * @param {import("../lib/types.js").Access} access
	 * @param {Partial<GitOpsConfig> & {credentials?: string}} data
	 * @returns {Promise<GitOpsConfig>}
	 */
	updateConfig: async (access, data) => {
		if (isDemoMode()) {
			throw new errs.AuthError("GitOps is disabled in Demo Mode");
		}

		await access.can("settings:update", "gitops-config");

		const currentSetting = await settingModel.query().where("id", "gitops-config").first();
		if (!currentSetting) {
			throw new errs.ItemNotFoundError("gitops-config");
		}

		const currentConfig = /** @type {GitOpsConfig} */ (currentSetting.meta);
		const newConfig = { ...currentConfig };

		// Update fields
		if (data.enabled !== undefined) newConfig.enabled = data.enabled;
		if (data.repository_url !== undefined) newConfig.repository_url = data.repository_url;
		if (data.branch !== undefined) newConfig.branch = data.branch;
		if (data.auth_type !== undefined) newConfig.auth_type = data.auth_type;
		if (data.auto_push !== undefined) newConfig.auto_push = data.auto_push;
		if (data.auto_pull_on_startup !== undefined) newConfig.auto_pull_on_startup = data.auto_pull_on_startup;

		// Encrypt credentials if provided
		if (data.credentials) {
			newConfig.encrypted_credentials = encrypt(data.credentials);
		}

		await settingModel
			.query()
			.where("id", "gitops-config")
			.patch({
				value: newConfig.enabled ? "enabled" : "disabled",
				meta: newConfig,
			});
		if (
			(!newConfig.enabled || !newConfig.auto_push || !newConfig.repository_url) &&
			internalGitOps._autoPushTimer
		) {
			clearTimeout(internalGitOps._autoPushTimer);
			internalGitOps._autoPushTimer = null;
		}

		logger.info("GitOps configuration updated");
		return internalGitOps.getConfig();
	},

	/**
	 * Initialize local git repository
	 * @returns {Promise<void>}
	 */
	initRepo: async () => {
		await ensureDir();
		const configDir = getConfigDir();

		if (!fs.existsSync(configDir)) {
			await fs.promises.mkdir(configDir, { recursive: true });
		}

		const gitDir = path.join(GITOPS_DIR, ".git");
		if (!fs.existsSync(gitDir)) {
			await git.init({ fs, dir: GITOPS_DIR, defaultBranch: "main" });
			logger.info("Initialized local GitOps repository");
		}
	},

	/**
	 * Test connection to remote repository
	 * @returns {Promise<{success: boolean, message: string}>}
	 */
	testConnection: async () => {
		if (isDemoMode()) {
			throw new errs.AuthError("GitOps is disabled in Demo Mode");
		}

		const config = await internalGitOps.getConfigInternal();

		if (!config.repository_url) {
			return { success: false, message: "Repository URL not configured" };
		}

		try {
			await internalGitOps.initRepo();

			// Try to fetch remote info (check valid auth)
			const info = await git.getRemoteInfo({
				http,
				url: config.repository_url,
				...getAuth(config),
			});

			// Check for visibility (try WITHOUT auth)
			let isPublic = false;
			try {
				await git.getRemoteInfo({
					http,
					url: config.repository_url,
				});
				isPublic = true;
			} catch (_err) {
				// Ignore error, it implies auth is required (as expected for private repos)
			}

			const result = {
				success: true,
				message: `Connected successfully. Default branch: ${info.HEAD || "unknown"}`,
			};

			if (isPublic) {
				result.warning = "WARNING: This repository appears to be PUBLIC! Please use a PRIVATE repository.";
			}

			return result;
		} catch (err) {
			logger.error("GitOps connection test failed:", err);
			return {
				success: false,
				message: err instanceof Error ? err.message : "Unknown error",
			};
		}
	},

	/**
	 * Export current configuration to YAML files
	 * @returns {Promise<string[]>} List of exported files
	 */
	exportConfig: async () => {
		if (isDemoMode()) {
			throw new errs.AuthError("GitOps is disabled in Demo Mode");
		}

		const configDir = getConfigDir();
		await assertSafeConfigTree(GITOPS_DIR, configDir);
		await internalGitOps.initRepo();
		const exportedFiles = [];

		// Create subdirectories
		const dirs = [
			"proxy-hosts",
			"proxy-host-monitors",
			"redirection-hosts",
			"dead-hosts",
			"streams",
			"certificates",
			"users",
			"settings",
			"ddns-providers",
			"access-lists",
			"firewall-lists",
			"cloudflared-tunnels",
		];
		for (const dir of dirs) {
			const dirPath = path.join(configDir, dir);
			if (!fs.existsSync(dirPath)) {
				await assertNoSymlinkPath(GITOPS_DIR, dirPath);
				await fs.promises.mkdir(dirPath, { recursive: true });
			}
			// Git does not track empty directories. Keep explicit empty modules for full-sync deletions.
			const marker = path.join(dirPath, ".gitkeep");
			await writeConfigFile(GITOPS_DIR, marker, "");
			exportedFiles.push(marker);
		}

		// Export Proxy Hosts
		const proxyHosts = await ProxyHost.query().where("is_deleted", 0).withGraphFetched("host_domains");
		for (const host of proxyHosts) {
			const filename = `${host.id}-${(host.domain_names?.[0] || "unknown").replace(/[^a-z0-9.-]/gi, "-")}.yaml`;
			const filePath = path.join(configDir, "proxy-hosts", filename);
			const exportData = internalGitOps.sanitizeForExport(host, ["is_deleted"], true, "ProxyHost");
			await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(exportData, { indent: 2 }));
			exportedFiles.push(filePath);
		}
		const monitors = await ProxyHostMonitor.query().whereIn(
			"host_id",
			proxyHosts.map((host) => host.id),
		);
		for (const monitor of monitors) {
			const filePath = path.join(configDir, "proxy-host-monitors", `${monitor.host_id}.yaml`);
			const data = {
				host_id: monitor.host_id,
				enabled: !!monitor.enabled,
				type: monitor.type,
				path: monitor.path,
				interval_seconds: monitor.interval_seconds,
				timeout_ms: monitor.timeout_ms,
				expected_status: monitor.expected_status,
				alert_enabled: !!monitor.alert_enabled,
				upstream_ca: monitor.upstream_ca ?? null,
				upstream_server_name: monitor.upstream_server_name ?? null,
				skip_certificate_verification: !!monitor.skip_certificate_verification,
			};
			await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(data, { indent: 2 }));
			exportedFiles.push(filePath);
		}

		// Export Redirection Hosts
		const redirectionHosts = await RedirectionHost.query().where("is_deleted", 0);
		for (const host of redirectionHosts) {
			const filename = `${host.id}-${(host.domain_names?.[0] || "unknown").replace(/[^a-z0-9.-]/gi, "-")}.yaml`;
			const filePath = path.join(configDir, "redirection-hosts", filename);
			const exportData = internalGitOps.sanitizeForExport(host, ["is_deleted"], true, "RedirectionHost");
			await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(exportData, { indent: 2 }));
			exportedFiles.push(filePath);
		}

		// Export Dead Hosts
		const deadHosts = await DeadHost.query().where("is_deleted", 0);
		for (const host of deadHosts) {
			const filename = `${host.id}-${(host.domain_names?.[0] || "unknown").replace(/[^a-z0-9.-]/gi, "-")}.yaml`;
			const filePath = path.join(configDir, "dead-hosts", filename);
			const exportData = internalGitOps.sanitizeForExport(host, ["is_deleted"], true, "DeadHost");
			await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(exportData, { indent: 2 }));
			exportedFiles.push(filePath);
		}

		// Export Streams
		const streams = await Stream.query().where("is_deleted", 0);
		for (const stream of streams) {
			const filename = `${stream.id}-${stream.incoming_port || "unknown"}.yaml`;
			const filePath = path.join(configDir, "streams", filename);
			const exportData = internalGitOps.sanitizeForExport(stream, ["is_deleted"], true, "Stream");
			await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(exportData, { indent: 2 }));
			exportedFiles.push(filePath);
		}

		// Export Certificates (database entries only, not the actual cert files)
		const certificates = await Certificate.query().where("is_deleted", 0);
		for (const cert of certificates) {
			const filename = `${cert.id}-${(cert.nice_name || cert.domain_names?.[0] || "unknown").replace(/[^a-z0-9.-]/gi, "-")}.yaml`;
			const filePath = path.join(configDir, "certificates", filename);
			const exportData = internalGitOps.sanitizeForExport(cert, ["is_deleted"], false, "Certificate");
			await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(exportData, { indent: 2 }));
			exportedFiles.push(filePath);
		}

		// Export Users (with permissions, excluding password hashes for security)
		const users = await User.query().where("is_deleted", 0).withGraphFetched("permissions");
		for (const user of users) {
			const filename = `${user.id}-${(user.nickname || user.email || "unknown").replace(/[^a-z0-9.-]/gi, "-")}.yaml`;
			const filePath = path.join(configDir, "users", filename);
			const exportData = internalGitOps.sanitizeForExport(user, ["is_deleted"], false, "User");
			await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(exportData, { indent: 2 }));
			exportedFiles.push(filePath);
		}

		// Export Settings (excluding gitops-config to avoid overwriting credentials)
		const { default: FirewallList } = await import("../models/firewall_list.js");
		/** @typedef {[import("objection").ModelClass<AccessList | import("../models/firewall_list.js").default | CloudflaredTunnel | DdnsProvider>, string, string | null]} ModelExport */
		for (const [model, directory, graph] of /** @type {ModelExport[]} */ ([
			[AccessList, "access-lists", "[items,clients]"],
			[FirewallList, "firewall-lists", null],
			[CloudflaredTunnel, "cloudflared-tunnels", null],
			[DdnsProvider, "ddns-providers", null],
		])) {
			const query = model.query();
			if (model !== DdnsProvider) query.where("is_deleted", 0);
			if (graph) query.withGraphFetched(graph);
			for (const row of await query) {
				const filePath = path.join(configDir, directory, `${row.id}.yaml`);
				const exportData = internalGitOps.sanitizeForExport(row, ["is_deleted"], false, model.name);
				if (model === AccessList && exportData.meta)
					exportData.meta = _.omit(exportData.meta, ["authorization_revision"]);
				await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(exportData, { indent: 2 }));
				exportedFiles.push(filePath);
			}
		}

		const settings = await settingModel.query().whereNot("id", "gitops-config");
		for (const setting of settings) {
			const filename = `${encodeURIComponent(setting.id)}.yaml`;
			const filePath = path.join(configDir, "settings", filename);
			const exportData = internalGitOps.sanitizeForExport(setting, [], false, "Setting");
			await writeConfigFile(GITOPS_DIR, filePath, yaml.dump(exportData, { indent: 2 }));
			exportedFiles.push(filePath);
		}

		// Copy certificate files if they exist
		await internalGitOps.exportCertificateFiles(configDir, exportedFiles);

		// Prune stale files (files that exist in the config dir but were not just exported)
		// This ensures that deleted items are removed from the git repository
		const pruneDirectory = async (dir) => {
			if (!fs.existsSync(dir)) return;
			const items = await fs.promises.readdir(dir);
			for (const item of items) {
				const fullPath = path.join(dir, item);
				const stat = await fs.promises.lstat(fullPath);
				if (stat.isDirectory()) {
					await pruneDirectory(fullPath);
					// If empty after prune, delete dir
					if ((await fs.promises.readdir(fullPath)).length === 0) {
						await fs.promises.rmdir(fullPath);
					}
				} else {
					if (!exportedFiles.includes(fullPath)) {
						await fs.promises.unlink(fullPath);
						logger.info(`GitOps: Pruned stale file: ${fullPath.replace(GITOPS_DIR, "")}`);
					}
				}
			}
		};

		await pruneDirectory(configDir);

		logger.info(`Exported ${exportedFiles.length} configuration files`);
		return exportedFiles;
	},

	/**
	 * Export actual certificate files (PEM, key files)
	 * @param {string} configDir
	 * @param {string[]} exportedFiles
	 */
	exportCertificateFiles: async (configDir, exportedFiles) => {
		await assertSafeConfigTree(GITOPS_DIR, configDir);
		const certFilesDir = path.join(configDir, "certificate-files");
		if (!fs.existsSync(certFilesDir)) {
			await assertNoSymlinkPath(GITOPS_DIR, certFilesDir);
			await fs.promises.mkdir(certFilesDir, { recursive: true });
		}

		// Export Let's Encrypt certificates
		const letsencryptDir = "/data/tls/certbot/live";
		if (fs.existsSync(letsencryptDir)) {
			const domains = (await fs.promises.readdir(letsencryptDir)).filter((d) => !d.startsWith("."));
			for (const domain of domains) {
				const domainDir = path.join(letsencryptDir, domain);
				const targetDir = path.join(certFilesDir, "letsencrypt", domain);
				if (!fs.existsSync(targetDir)) {
					await assertNoSymlinkPath(GITOPS_DIR, targetDir);
					await fs.promises.mkdir(targetDir, { recursive: true });
				}
				// Copy cert files (exclude private keys)
				const certFiles = ["fullchain.pem", "cert.pem", "chain.pem"];
				for (const file of certFiles) {
					const srcPath = path.join(domainDir, file);
					const destPath = path.join(targetDir, file);
					if (fs.existsSync(srcPath)) {
						await writeConfigFile(GITOPS_DIR, destPath, await fs.promises.readFile(srcPath));
						exportedFiles.push(destPath);
					}
				}
			}
		}

		// Export custom certificates
		const customDir = "/data/tls/custom";
		if (fs.existsSync(customDir)) {
			const items = await fs.promises.readdir(customDir);
			const customTargetDir = path.join(certFilesDir, "custom");
			if (!fs.existsSync(customTargetDir)) {
				await assertNoSymlinkPath(GITOPS_DIR, customTargetDir);
				await fs.promises.mkdir(customTargetDir, { recursive: true });
			}
			for (const item of items) {
				const srcPath = path.join(customDir, item);
				const destPath = path.join(customTargetDir, item);
				const stats = await fs.promises.stat(srcPath);

				if (stats.isFile()) {
					if (!item.includes("privkey") && !item.endsWith(".key")) {
						await writeConfigFile(GITOPS_DIR, destPath, await fs.promises.readFile(srcPath));
						exportedFiles.push(destPath);
					}
				} else if (stats.isDirectory() && item.startsWith("npm-")) {
					// Custom certs are often in folders like "npm-12"
					if (!fs.existsSync(destPath)) {
						await assertNoSymlinkPath(GITOPS_DIR, destPath);
						await fs.promises.mkdir(destPath, { recursive: true });
					}
					const files = await fs.promises.readdir(srcPath);
					for (const file of files) {
						if (!file.includes("privkey") && !file.endsWith(".key")) {
							const srcFile = path.join(srcPath, file);
							const destFile = path.join(destPath, file);
							if ((await fs.promises.stat(srcFile)).isFile()) {
								await writeConfigFile(GITOPS_DIR, destFile, await fs.promises.readFile(srcFile));
								exportedFiles.push(destFile);
							}
						}
					}
				}
			}
		}

		// Export Internal Certificates (Root CA + Leaf Certs)
		const internalDir = "/data/tls/internal";
		if (fs.existsSync(internalDir)) {
			const internalTargetDir = path.join(certFilesDir, "internal");
			if (!fs.existsSync(internalTargetDir)) {
				await assertNoSymlinkPath(GITOPS_DIR, internalTargetDir);
				await fs.promises.mkdir(internalTargetDir, { recursive: true });
			}

			// Export Root CA files (exclude private keys)
			const rootFiles = ["root_ca.crt", "root_ca.srl"];
			for (const file of rootFiles) {
				const srcPath = path.join(internalDir, file);
				const destPath = path.join(internalTargetDir, file);
				if (fs.existsSync(srcPath)) {
					await writeConfigFile(GITOPS_DIR, destPath, await fs.promises.readFile(srcPath));
					exportedFiles.push(destPath);
				}
			}

			// Export leaf cert directories (npm-*)
			const items = await fs.promises.readdir(internalDir);
			for (const item of items) {
				const itemPath = path.join(internalDir, item);
				if ((await fs.promises.stat(itemPath)).isDirectory() && item.startsWith("npm-")) {
					const destDir = path.join(internalTargetDir, item);
					if (!fs.existsSync(destDir)) {
						await assertNoSymlinkPath(GITOPS_DIR, destDir);
						await fs.promises.mkdir(destDir, { recursive: true });
					}

					// Copy folder content
					const files = await fs.promises.readdir(itemPath);
					for (const file of files) {
						if (!file.includes("privkey") && !file.endsWith(".key")) {
							const srcFile = path.join(itemPath, file);
							const destFile = path.join(destDir, file);
							await writeConfigFile(GITOPS_DIR, destFile, await fs.promises.readFile(srcFile));
							exportedFiles.push(destFile);
						}
					}
				}
			}
		}
	},

	/**
	 * Sanitize an object for export (remove sensitive/internal fields)
	 * @param {Object} obj
	 * @param {string[]} excludeFields
	 * @param {boolean} [hostMetadata] - Apply host-only runtime metadata rules.
	 * @param {string|null} [modelName] - Applies the per-model secret denylist (ProxyHost, CloudflaredTunnel, Certificate, Setting, ...).
	 * @returns {Object}
	 */
	sanitizeForExport: (obj, excludeFields, hostMetadata = false, modelName = null) => {
		let result = hostMetadata ? retireHostRuntime(obj) : { ...obj };
		if (hostMetadata && result.meta && typeof result.meta === "object" && !Array.isArray(result.meta))
			result.meta = sanitizeHostMeta(result.meta);
		if (modelName) result = sanitizeModelForExport(modelName, result);
		for (const field of excludeFields) {
			delete result[field];
		}
		return result;
	},

	/**
	 * Commit and push changes
	 * @param {string} [message]
	 * @returns {Promise<{success: boolean, commit?: string, message?: string}>}
	 */
	commitAndPush: async (message) => {
		if (isDemoMode()) {
			throw new errs.AuthError("GitOps is disabled in Demo Mode");
		}

		const config = await internalGitOps.getConfigInternal();

		if (!config.enabled) {
			return { success: false, message: "GitOps is not enabled" };
		}

		try {
			await internalGitOps.initRepo();

			// Adding a directory does not remove deleted files from isomorphic-git's index.
			const beforeStage = await git.statusMatrix({ fs, dir: GITOPS_DIR });
			for (const [filepath, , workdir, stage] of beforeStage) {
				if (workdir === 0 && stage !== 0) await git.remove({ fs, dir: GITOPS_DIR, filepath });
			}
			await git.add({ fs, dir: GITOPS_DIR, filepath: "." });

			const status = await git.statusMatrix({ fs, dir: GITOPS_DIR });
			const hasChanges = status.some(([, head, , stage]) => head !== stage);
			let sha;
			if (hasChanges) {
				sha = await git.commit({
					fs,
					dir: GITOPS_DIR,
					message: message || `ShieldPM configuration backup - ${new Date().toISOString()}`,
					author: { name: "ShieldPM GitOps", email: "gitops@shieldpm.local" },
				});
			} else if (!config.repository_url) {
				return { success: true, message: "No changes to commit" };
			}

			// A clean worktree may still have a commit whose previous push failed.
			if (config.repository_url) {
				await git.addRemote({
					fs,
					dir: GITOPS_DIR,
					remote: "origin",
					url: config.repository_url,
					force: true,
				});
			}

			// Push if remote is configured
			if (config.repository_url) {
				await git.push({
					fs,
					http,
					dir: GITOPS_DIR,
					// A concurrent sync can rewrite origin; bind this credential snapshot to its URL.
					url: config.repository_url,
					remote: "origin",
					ref: "HEAD",
					remoteRef: config.branch || "main",
					...getAuth(config),
				});
			}

			// Update last sync time — patch only necessary fields, never spread
			// the full config object to avoid accidentally overwriting encrypted_credentials
			// with [REDACTED] if getConfig() was used instead of getConfigInternal()
			// Update only last_sync/last_error fields within the meta JSON.
			// Re-read private metadata after the network operation to preserve credential rotations.
			const meta1 = await internalGitOps.getConfigInternal();
			const updatedMeta1 = { ...meta1, last_sync: new Date().toISOString(), last_error: null };
			await settingModel.query().where("id", "gitops-config").patch({ meta: updatedMeta1 });

			logger.info(sha ? `GitOps: Committed and pushed ${sha}` : "GitOps: Pushed existing commits");
			return sha ? { success: true, commit: sha } : { success: true, message: "Push successful" };
		} catch (err) {
			const errorMessage = err instanceof Error ? err.message : "Unknown error";
			logger.error("GitOps commit/push failed:", err);

			// Update error state — patch only last_error, not entire config
			const meta2 = await internalGitOps.getConfigInternal();
			const updatedMeta2 = { ...meta2, last_error: errorMessage };
			await settingModel.query().where("id", "gitops-config").patch({ meta: updatedMeta2 });

			return { success: false, message: errorMessage };
		}
	},

	/**
	 * Pull from remote
	 * @param {import("../lib/types.js").Access | null} [access]
	 * @returns {Promise<{success: boolean, message?: string}>}
	 */
	pull: async (access = null) => {
		if (isDemoMode()) {
			throw new errs.AuthError("GitOps is disabled in Demo Mode");
		}

		const config = await internalGitOps.getConfigInternal();

		if (!config.enabled || !config.repository_url) {
			return { success: false, message: "GitOps is not enabled or repository not configured" };
		}

		try {
			await internalGitOps.initRepo();

			// Bind credentials to the configured destination, including after a URL change.
			await git.addRemote({
				fs,
				dir: GITOPS_DIR,
				remote: "origin",
				url: config.repository_url,
				force: true,
			});

			await git.pull({
				fs,
				http,
				dir: GITOPS_DIR,
				url: config.repository_url,
				ref: (await git.currentBranch({ fs, dir: GITOPS_DIR })) || config.branch || "main",
				remoteRef: config.branch || "main",
				singleBranch: true,
				author: {
					name: "ShieldPM GitOps",
					email: "gitops@shieldpm.local",
				},
				...getAuth(config),
			});

			// Update last sync time
			// Update only last_sync/last_error fields within the meta JSON.
			// Re-read private metadata after the network operation to preserve credential rotations.
			const meta1 = await internalGitOps.getConfigInternal();
			const updatedMeta1 = { ...meta1, last_sync: new Date().toISOString(), last_error: null };
			await settingModel.query().where("id", "gitops-config").patch({ meta: updatedMeta1 });

			logger.info("GitOps: Pulled from remote");
			await auditGitOps(access, AUDIT_ACTION.GITOPS_PULLED, "success", { branch: config.branch || "main" });
			return { success: true, message: "Pull successful" };
		} catch (err) {
			const errorMessage = err instanceof Error ? err.message : "Unknown error";
			logger.error("GitOps pull failed:", err);
			await auditGitOps(access, AUDIT_ACTION.GITOPS_PULLED, "failure", {
				branch: config.branch || "main",
				reason: String(errorMessage).slice(0, 200),
			});
			return { success: false, message: errorMessage };
		}
	},

	/**
	 * Get commit history
	 * @param {number} [limit=20]
	 * @returns {Promise<GitCommit[]>}
	 */
	getHistory: async (limit = 20) => {
		try {
			await internalGitOps.initRepo();

			const commits = await git.log({
				fs,
				dir: GITOPS_DIR,
				depth: limit,
			});

			return commits.map((commit) => ({
				sha: commit.oid,
				message: commit.commit.message,
				author: commit.commit.author.name,
				date: new Date(commit.commit.author.timestamp * 1000).toISOString(),
			}));
		} catch (err) {
			// No commits yet or other error
			logger.debug("GitOps: Could not get history:", err);
			return [];
		}
	},

	/**
	 * Revert to a specific commit
	 * @param {import("../lib/types.js").Access} access
	 * @param {string} sha
	 * @returns {Promise<{success: boolean, message?: string}>}
	 */
	revertToCommit: async (access, sha) => {
		await access.can("settings:update", "gitops-config");

		if (isDemoMode()) {
			throw new errs.AuthError("GitOps is disabled in Demo Mode");
		}

		try {
			await internalGitOps.initRepo();

			// Checkout the specific commit
			await git.checkout({
				fs,
				dir: GITOPS_DIR,
				ref: sha,
				force: true,
			});

			logger.info(`GitOps: Reverted to commit ${sha}`);

			// Apply configuration
			logger.info("GitOps: Applying reverted configuration...");
			const importResult = await internalGitOps.importConfig(access, { overwrite: true });

			if (importResult.success) {
				await auditGitOps(access, AUDIT_ACTION.GITOPS_REVERTED, "success", { sha });
				// Restart only this service; PID 1 can be the native host's init system.
				logger.info("GitOps Revert: Scheduling backend restart in 1 second...");
				setTimeout(() => {
					logger.info("GitOps Revert: Restarting backend via SIGTERM...");
					try {
						process.kill(process.pid, "SIGTERM");
					} catch (e) {
						logger.error("Failed to stop backend:", e);
						process.exit(1); // Fallback
					}
				}, 1000);

				return { success: true, message: `Reverted to ${sha}. Backend will restart now.` };
			}
			return {
				success: false,
				message: `Reverted to ${sha} but import failed: ${importResult.errors.join(", ")}`,
			};
		} catch (err) {
			const errorMessage = err instanceof Error ? err.message : "Unknown error";
			logger.error("GitOps revert failed:", err);
			await auditGitOps(access, AUDIT_ACTION.GITOPS_REVERTED, "failure", {
				sha,
				reason: String(errorMessage).slice(0, 200),
			});
			return { success: false, message: errorMessage };
		}
	},

	/**
	 * Import configuration from Git repository
	 * @param {import("../lib/types.js").Access} access
	 * @param {Object} options
	 * @param {boolean} [options.overwrite=false] - Overwrite existing hosts
	 * @returns {Promise<{success: boolean, imported: number, skipped: number, deleted: number, deletions: Array<{model: string, id: number}>, errors: string[]}>}
	 */
	importConfig: async (access, options = {}) => {
		if (isDemoMode()) {
			throw new errs.AuthError("GitOps is disabled in Demo Mode");
		}

		await access.can("settings:update", "gitops-config");

		if (options.overwrite !== undefined && typeof options.overwrite !== "boolean") {
			throw new errs.ValidationError("overwrite must be a boolean");
		}

		const configDir = getConfigDir();
		await assertSafeConfigTree(GITOPS_DIR, configDir);
		return internalNginx.withConfigurationLock(async () => {
			let imported = 0;
			let skipped = 0;
			let deleted = 0;
			const errors = [];
			/** @type {Array<{model: string, id: number}>} */
			const deletions = [];
			/** @type {Array<() => Promise<void>>} */
			const deferredFirewallPrunes = [];
			const deferredAccessListPrunes = [];
			const accessListChanges = new Map();
			const failedAccessListIds = new Set();
			const cloudflaredActivations = new Set();
			const proxyChanges = new Map();
			let proxyActivated = false;
			const rememberProxy = async (id, exists) => {
				if (proxyChanges.has(id)) return;
				const previous = exists ? await captureHostState(id, { includeDeleted: true }) : null;
				const files =
					previous?.files ||
					(await captureConfigurationFiles([internalNginx.getConfigName("proxy_host", id)]));
				if (previous && !previous.host.is_deleted && previous.host.meta?.nginx_online !== false)
					await internalHostRevisions.record(access, id, "baseline");
				proxyChanges.set(id, { previous, files, changed: false, staged: false });
			};
			const compensateProxies = async () => {
				const failures = [];
				for (const [id, change] of proxyChanges) {
					if (!change.changed && !change.staged) continue;
					try {
						if (change.previous) await restoreHostState(change.previous);
						else {
							await withHostDomainClaims(
								{ hostType: "proxy", hostId: id, domainNames: [] },
								async (trx) => {
									await ProxyHost.query(trx).findById(id).patch({ is_deleted: 1 });
								},
							);
							await restoreConfigurationFiles(change.files);
						}
					} catch (error) {
						failures.push(error);
					}
				}
				if (proxyChanges.size) {
					try {
						await internalNginx.reload();
					} catch (error) {
						failures.push(error);
					}
				}
				if (failures.length) throw new AggregateError(failures, "Could not restore every proxy host");
			};

			const rememberAccessList = async (id) => {
				if (accessListChanges.has(id)) return;
				const previous = await AccessList.query().findById(id).withGraphFetched("[items,clients]");
				// Capture accepted host/reference files before replacing shared ACL metadata.
				for (const host of await ProxyHost.query().where("is_deleted", 0).where("access_list_id", id))
					await rememberProxy(host.id, true);
				accessListChanges.set(id, {
					previous: previous ? _.cloneDeep(previous.toJSON ? previous.toJSON() : previous) : null,
					changed: false,
					imported: false,
					pruned: false,
				});
			};
			const restoreAccessList = async (id) => {
				const change = accessListChanges.get(id);
				if (!change?.changed) return;
				await AccessList.transaction(async (trx) => {
					await trx("access_list_auth").where("access_list_id", id).delete();
					await trx("access_list_client").where("access_list_id", id).delete();
					if (change.previous) {
						const row = change.previous;
						await AccessList.query(trx)
							.findById(id)
							.patch(_.omit(row, ["id", "items", "clients"]));
						await trx("access_list")
							.where("id", id)
							.update(_.pick(row, ["created_on", "modified_on"]));
						for (const [table, children] of [
							["access_list_auth", row.items],
							["access_list_client", row.clients],
						])
							for (const child of children || [])
								await trx(table).insert({ ...child, meta: JSON.stringify(child.meta || {}) });
					} else await trx("access_list").where("id", id).delete();
				});
				change.changed = false;
			};
			const compensateAccessLists = async () => {
				let failed = false;
				for (const id of accessListChanges.keys()) {
					try {
						await restoreAccessList(id);
					} catch {
						failed = true;
					}
				}
				if (failed) throw new errs.ConfigurationError("Could not restore every imported Access List");
			};
			const materializeAccessList = async (id) => {
				const { default: accessLists } = await import("./access-list.js");
				const row = await AccessList.query().findById(id).withGraphFetched("[items,clients]");
				await fs.promises.mkdir(path.dirname(accessListFilename(id)), { recursive: true, mode: 0o700 });
				const artifacts = await accessLists.build(row, { immutable: true });
				if (!artifacts?.revision)
					throw new errs.ConfigurationError("Access List authorization artifacts could not be built");
				await AccessList.query()
					.findById(id)
					.patch({ meta: { ...row.meta, authorization_revision: artifacts.revision } });
			};

			/**
			 * Helper to import standard models and DELETE missing ones (Full Sync)
			 * @param {Object} modelClass - Objection.js Model class
			 * @param {string} dirName - Directory name in gitops repo
			 * @param {string} [hostType] - Host type string for Nginx (e.g. 'proxy_host')
			 * @param {string|null} [relationGraph] - Relation graph for insertGraph/upsertGraph
			 */
			const importModel = async (modelClass, dirName, hostType = null, relationGraph = null) => {
				const dirPath = path.join(configDir, dirName);
				const importedIds = [];
				const errorCountBeforeImport = errors.length;
				// Older backups do not contain every integration. Absence is not a deletion request.
				if (!fs.existsSync(dirPath)) return;

				if (fs.existsSync(dirPath)) {
					const files = await fs.promises.readdir(dirPath);
					const yamlFiles = files.filter((f) => f.endsWith(".yaml"));

					await Promise.all(
						yamlFiles.map(async (file) => {
							let importedAccessListId;
							let accessListWritten = false;
							try {
								const content = await fs.promises.readFile(path.join(dirPath, file), "utf8");
								const data = yaml.load(content);
								if (
									modelClass === AccessList &&
									data &&
									typeof data === "object" &&
									"id" in data &&
									typeof data.id === "number" &&
									Number.isSafeInteger(data.id) &&
									data.id > 0
								)
									importedAccessListId = data.id;

								if (data && typeof data === "object") {
									// Apply field whitelist validation to prevent DB field injection
									let itemData = sanitizeImportData(modelClass.name, data);
									if (!itemData) {
										errors.push(
											`${dirName}/${file}: Model "${modelClass.name}" not allowed or no valid fields`,
										);
										return;
									}
									const existingId = itemData.id;
									if (!Number.isSafeInteger(existingId) || existingId <= 0) {
										throw new errs.ValidationError(
											"Imported objects require a positive integer ID",
										);
									}

									if (modelClass === AccessList) {
										if (importedIds.includes(existingId))
											throw new errs.ValidationError("Duplicate imported Access List ID");
										importedAccessListId = existingId;
									}
									let existing;
									if (existingId) {
										importedIds.push(existingId);
										const existingQuery = modelClass.query().findById(existingId);
										if (modelClass === ProxyHost) existingQuery.withGraphFetched("host_domains");
										existing = await existingQuery;
										if (existing && !options.overwrite) {
											skipped++;
											return;
										}
									}
									// A redacted export must never clear credentials that are already
									// stored on this instance. Only a real (non-mask) value replaces them.
									itemData = preserveImportedSecrets(modelClass.name, itemData, existing);
									if (modelClass === AccessList) {
										await rememberAccessList(existingId);
										for (const item of itemData.items || []) {
											if (
												item.password &&
												!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(item.password) &&
												!/^\$apr1\$[./A-Za-z0-9]{1,8}\$[./A-Za-z0-9]{22}$/.test(item.password)
											)
												item.password = await bcrypt.hash(item.password, 13);
										}
									}
									const activateCloudflared =
										modelClass === CloudflaredTunnel &&
										Boolean(itemData.token || existing?.token) &&
										(!existing ||
											(Object.hasOwn(itemData, "token") && existing.token !== itemData.token) ||
											existing.status === 3);
									if (modelClass === CloudflaredTunnel) {
										// Status describes this process, not the exporting instance's child.
										itemData.status = existing?.status ?? 0;
									}
									// Ensure item is not marked as deleted upon restore
									if (modelClass !== DdnsProvider) itemData.is_deleted = 0;
									if (modelClass === ProxyHost && Array.isArray(itemData.domain_names)) {
										itemData.host_domains = itemData.domain_names.map((domain_name) => ({
											domain_name,
										}));
										delete itemData.domain_names;
									}

									// Ensure owner_user_id is valid
									if (itemData.owner_user_id) {
										// Check if user exists, if not set to current user to avoid constraint error
									}

									let requestedProxyMeta;
									if (modelClass === ProxyHost) {
										requestedProxyMeta = itemData.meta;
										for (
											let depth = 0;
											depth < 2 && typeof requestedProxyMeta === "string";
											depth++
										)
											requestedProxyMeta = JSON.parse(requestedProxyMeta);
										const listId = itemData.access_list_id ?? existing?.access_list_id ?? 0;
										if (!Number.isSafeInteger(listId) || listId < 0)
											throw new errs.ValidationError("Invalid imported Access List reference");
										if (
											listId &&
											(failedAccessListIds.has(listId) ||
												!(await AccessList.query().where("is_deleted", 0).findById(listId)))
										)
											throw new errs.ValidationError(
												"Referenced Access List was not imported successfully; host retained",
											);
										await validateHostFirewall(access, itemData, existing || {});
										const relayCandidate = _.assign({}, existing || {}, itemData);
										if (relayCandidate.upload_relay_enabled)
											await validateRelayConfigForHost(relayCandidate);
										await rememberProxy(existingId, !!existing);
									}

									const writeImported = async () => {
										const write = async (claimTransaction) =>
											withImportedIdSequence(
												modelClass,
												async (transaction) => {
													if (modelClass === ProxyHost) {
														const currentQuery = modelClass
															.query(transaction)
															.findById(existingId);
														if (transaction) currentQuery.forUpdate();
														const current = await currentQuery;
														await prepareProxyHostPolicies(
															access,
															itemData,
															current || {},
															requestedProxyMeta,
														);
													}
													if (options.overwrite && existingId) {
														// Use upsertGraph for complex models
														if (relationGraph) {
															await modelClass.query(transaction).upsertGraph(itemData, {
																insertMissing: true,
																relate: true,
																update: true,
																noDelete: false, // Delete missing children (items/clients)
															});
														} else {
															const existing = await modelClass
																.query(transaction)
																.findById(existingId);
															if (existing) {
																await modelClass
																	.query(transaction)
																	.patchAndFetchById(existingId, itemData);
															} else {
																await modelClass.query(transaction).insert(itemData);
															}
														}
													} else {
														if (modelClass !== User && !itemData.owner_user_id)
															itemData.owner_user_id = access.token.getUserId(1);

														let newRow;
														if (relationGraph) {
															newRow = await modelClass
																.query(transaction)
																.insertGraph(itemData);
														} else {
															newRow = await modelClass
																.query(transaction)
																.insert(itemData);
														}

														if (itemData.id) importedIds.push(itemData.id);
														else if (newRow?.id) importedIds.push(newRow.id);
													}
												},
												claimTransaction,
											);
										const hostType =
											modelClass === ProxyHost
												? "proxy"
												: modelClass === RedirectionHost
													? "redirection"
													: modelClass === DeadHost
														? "dead"
														: null;
										const domainNames =
											itemData.host_domains?.map((row) => row.domain_name) ||
											itemData.domain_names;
										if (
											hostType &&
											(modelClass === ProxyHost ||
												domainNames ||
												!existing ||
												existing.is_deleted)
										)
											await withHostDomainClaims(
												{
													hostType,
													hostId: existingId,
													domainNames: domainNames || existing?.domain_names || [],
													retainedDomainNames:
														modelClass === ProxyHost && !existing?.is_deleted
															? existing?.domain_names || []
															: [],
												},
												write,
											);
										else if (modelClass === AccessList) await AccessList.transaction(write);
										else await write();
									};
									if (modelClass === ProxyHost)
										await withFirewallReferences(itemData, existing || {}, writeImported, {
											lockHeld: true,
										});
									else await writeImported();
									if (modelClass === AccessList) {
										accessListChanges.get(existingId).changed = true;
										accessListWritten = true;
										await materializeAccessList(existingId);
										accessListChanges.get(existingId).imported = true;
									}
									if (modelClass === ProxyHost) proxyChanges.get(existingId).changed = true;
									if (activateCloudflared) cloudflaredActivations.add(existingId);
									imported++;
								} else {
									throw new errs.ValidationError("Expected a YAML object");
								}
							} catch (err) {
								if (modelClass === AccessList) {
									if (importedAccessListId) failedAccessListIds.add(importedAccessListId);
									try {
										if (accessListWritten) await restoreAccessList(importedAccessListId);
									} catch {
										throw new errs.ConfigurationError("Access List rollback failed");
									}
									const message =
										err instanceof errs.ValidationError
											? err.message
											: "Access List import failed; previous authorization retained";
									logger.error(`Import failed for ${dirName}/${file}: ${message}`);
									errors.push(`${dirName}/${file}: ${message}`);
									return;
								}
								logger.error(`Import failed for ${dirName}/${file}:`, err);
								errors.push(
									`${dirName}/${file}: ${err instanceof Error ? err.message : "Unknown error"}`,
								);
							}
						}),
					);
				}

				// FULL SYNC: Delete items not in importedIds after this model imported without errors.
				const pruneMissing = async () => {
					const query = modelClass.query().whereNotIn("id", importedIds);

					try {
						const staleItems = await query;
						const deletePromises = staleItems.map(async (item) => {
							const deleteItem = async () => {
								if (modelClass === User && item.id === access.token.getUserId(1)) return;
								if (modelClass.name === "FirewallList") {
									const hosts = await ProxyHost.query().where("is_deleted", 0);
									if (
										hosts.some((host) => {
											const meta =
												typeof host.meta === "string" ? JSON.parse(host.meta) : host.meta;
											return meta?.ip_firewall?.list_ids?.includes(item.id);
										})
									) {
										throw new errs.ValidationError(
											`Firewall list ${item.id} is still assigned to a proxy host`,
										);
									}
								}
								if (modelClass === AccessList) {
									if (item.is_deleted) return;
									const assigned = await ProxyHost.query()
										.where("is_deleted", 0)
										.where("access_list_id", item.id)
										.first();
									if (assigned)
										throw new errs.ValidationError(
											`Access List ${item.id} is still assigned to a proxy host`,
										);
									await rememberAccessList(item.id);
								}
								if (modelClass === ProxyHost) await rememberProxy(item.id, true);
								// Delete Nginx config if hostType is provided
								if (hostType) {
									await internalNginx.deleteConfig(hostType, item);
								}

								// Soft delete if supported, else hard delete
								const deleteRecord = (trx) =>
									item.is_deleted !== undefined
										? modelClass.query(trx).patchAndFetchById(item.id, { is_deleted: 1 })
										: modelClass.query(trx).deleteById(item.id);
								const claimType =
									modelClass === ProxyHost
										? "proxy"
										: modelClass === RedirectionHost
											? "redirection"
											: modelClass === DeadHost
												? "dead"
												: null;
								if (claimType)
									await withHostDomainClaims(
										{
											hostType: claimType,
											hostId: item.id,
											domainNames: [],
											retainedDomainNames:
												modelClass === ProxyHost ? item.domain_names || [] : [],
										},
										deleteRecord,
									);
								else await deleteRecord();
								if (modelClass === AccessList)
									Object.assign(accessListChanges.get(item.id), { changed: true, pruned: true });
								if (modelClass === ProxyHost) proxyChanges.get(item.id).changed = true;
								// Persist deletion before stopping: queued starts then see the deleted row.
								if (modelClass === CloudflaredTunnel) await internalCloudflared.stop(item.id);
								deleted++;
								deletions.push({ model: modelClass.name, id: item.id });
								logger.info(`GitOps Full Sync: Deleted ${dirName} #${item.id}`);
							};
							await deleteItem();
						});

						for (const result of await Promise.allSettled(deletePromises)) {
							if (result.status === "rejected") errors.push(`${dirName}: ${result.reason.message}`);
						}
					} catch (err) {
						logger.warn(`GitOps Cleanup failed for ${dirName}:`, err);
						errors.push(`${dirName}: ${err instanceof Error ? err.message : "Cleanup failed"}`);
					}
				};
				if (options.overwrite && errors.length === errorCountBeforeImport) {
					// Hosts still reference the previous lists until their restore completes.
					if (modelClass.name === "FirewallList") deferredFirewallPrunes.push(pruneMissing);
					else if (modelClass === AccessList) deferredAccessListPrunes.push(pruneMissing);
					else await pruneMissing();
				}
			};

			try {
				// 1. Import Users first
				await importModel(User, "users", null, "permissions");

				// 2. Import Certificates
				await importModel(Certificate, "certificates");

				// 3. Import Access Lists
				await importModel(AccessList, "access-lists", null, "[items, clients]");
				if (fs.existsSync(path.join(configDir, "firewall-lists"))) {
					const { default: FirewallList } = await import("../models/firewall_list.js");
					await importModel(FirewallList, "firewall-lists");
				}

				// 4. Import Hosts & Streams
				const errorsBeforeHostImport = errors.length;
				await importModel(ProxyHost, "proxy-hosts", "proxy_host", "host_domains");
				const monitorDir = path.join(configDir, "proxy-host-monitors");
				// An older GitOps backup has no monitor directory; preserve local settings in that case.
				if (fs.existsSync(monitorDir)) {
					await assertNoSymlinkPath(GITOPS_DIR, monitorDir);
					const importedHostIds = [];
					let failed = false;
					const files = await fs.promises.readdir(monitorDir);
					for (const file of files.filter((name) => name.endsWith(".yaml"))) {
						try {
							if (!/^[1-9]\d*\.yaml$/.test(file))
								throw new errs.ValidationError("Invalid monitor filename");
							const filePath = path.join(monitorDir, file);
							await assertNoSymlinkPath(GITOPS_DIR, filePath);
							const data = yaml.load(await fs.promises.readFile(filePath, "utf8"));
							const hostId = Number(file.slice(0, -5));
							if (!data || typeof data !== "object" || Array.isArray(data))
								throw new errs.ValidationError("Invalid monitor object");
							const parsed = /** @type {Record<string, any>} */ (data);
							if (!Number.isSafeInteger(hostId) || parsed.host_id !== hostId)
								throw new errs.ValidationError("Monitor host ID mismatch");
							const settings = { ...parsed };
							delete settings.host_id;
							const validSettings = assertMonitorConfig(settings);
							const exists = await ProxyHostMonitor.query().findOne({ host_id: hostId });
							if (exists && !options.overwrite) {
								importedHostIds.push(hostId);
								skipped++;
								continue;
							}
							await internalProxyHostMonitor.update(access, hostId, validSettings, {
								skipAutoPush: true,
							});
							importedHostIds.push(hostId);
							imported++;
						} catch (err) {
							failed = true;
							errors.push(
								`proxy-host-monitors/${file}: ${err instanceof Error ? err.message : "Invalid monitor"}`,
							);
						}
					}
					if (
						options.overwrite &&
						!failed &&
						errors.length === errorsBeforeHostImport &&
						fs.existsSync(path.join(configDir, "proxy-hosts")) &&
						(files.some((file) => file.endsWith(".yaml")) || files.includes(".gitkeep"))
					) {
						const removed = await ProxyHostMonitor.query().whereNotIn("host_id", importedHostIds);
						for (const monitor of removed) {
							await internalProxyHostMonitor.removeHost(monitor.host_id);
							deleted++;
							deletions.push({ model: "ProxyHostMonitor", id: monitor.host_id });
						}
					}
				}
				await importModel(RedirectionHost, "redirection-hosts", "redirection_host");
				await importModel(DeadHost, "dead-hosts", "dead_host");
				await importModel(Stream, "streams", "stream");
				await importModel(CloudflaredTunnel, "cloudflared-tunnels");
				await importModel(DdnsProvider, "ddns-providers");

				// Access Lists can be changed independently of their attached Proxy Hosts.
				// Fail closed before rendering: a GitOps import must never leave an enabled
				// relay behind an Access List that now permits unauthenticated access.
				for (const host of await ProxyHost.query()
					.where("is_deleted", 0)
					.withGraphFetched("access_list.[items, clients]")) {
					if (!host.upload_relay_enabled) continue;
					try {
						relayConfigForHost(host);
					} catch (err) {
						await ProxyHost.query().findById(host.id).patch({ upload_relay_enabled: 0 });
						host.upload_relay_enabled = 0;
						errors.push(
							`proxy-hosts/${host.id}: Upload relay disabled because its Access List is no longer enforcing (${err.message})`,
						);
					}
				}

				// 5. Import Settings
				const settingsDir = path.join(configDir, "settings");
				if (fs.existsSync(settingsDir)) {
					const files = await fs.promises.readdir(settingsDir);
					const yamlFiles = files.filter((f) => f.endsWith(".yaml"));

					await Promise.all(
						yamlFiles.map(async (file) => {
							try {
								const content = await fs.promises.readFile(path.join(settingsDir, file), "utf8");
								const data = yaml.load(content);
								if (data && typeof data === "object") {
									// Apply field whitelist validation for settings
									const settingData = sanitizeImportData("Setting", data);
									if (!settingData || typeof settingData.id !== "string" || !settingData.id) {
										errors.push(`settings/${file}: No valid fields allowed`);
										return;
									}

									if (settingData.id === "gitops-config") return;

									const existing = await settingModel.query().findById(settingData.id);
									if (existing) {
										// Masked/omitted secret fields in a redacted export keep the saved value.
										if (settingData.meta !== undefined)
											settingData.meta = preserveMetaSecrets(
												"Setting",
												settingData.meta,
												existing.meta,
											);
										await settingModel.query().patchAndFetchById(settingData.id, settingData);
									} else {
										if (settingData.meta !== undefined)
											settingData.meta = preserveMetaSecrets(
												"Setting",
												settingData.meta,
												undefined,
											);
										await settingModel.query().insert(settingData);
									}
									imported++;
								}
							} catch (err) {
								errors.push(
									`settings/${file}: ${err instanceof Error ? err.message : "Unknown error"}`,
								);
							}
						}),
					);
				}

				// 6. Restore Certificate Files
				const certFilesDir = path.join(configDir, "certificate-files");
				if (fs.existsSync(certFilesDir)) {
					const isBlockedPrivateKeyRestore = (filePath) => {
						const filename = path.basename(filePath).toLowerCase();
						return filename.endsWith(".key") || filename === "privkey.pem" || filename === "root_ca.key";
					};

					const getSafeStats = async (srcPath) => {
						const stats = await fs.promises.lstat(srcPath);
						if (stats.isSymbolicLink()) {
							logger.warn(`GitOps restore: skipping symbolic link ${srcPath}`);
							return null;
						}
						return stats;
					};

					const restoreFile = async (src, dest) => {
						const stats = await getSafeStats(src);
						if (!stats?.isFile()) {
							return false;
						}

						if (isBlockedPrivateKeyRestore(src) || isBlockedPrivateKeyRestore(dest)) {
							logger.warn(`GitOps restore: blocked private key restore for ${src}`);
							return false;
						}

						await fs.promises.copyFile(src, dest);
						// Set permissions
						if (dest.endsWith(".key") || dest.endsWith(".pem")) {
							const filename = path.basename(dest);
							if (filename === "privkey.pem" || filename.endsWith(".key")) {
								await fs.promises.chmod(dest, 0o600);
							} else {
								await fs.promises.chmod(dest, 0o644);
							}
						}

						return true;
					};

					// Restore Let's Encrypt
					const leDir = path.join(certFilesDir, "letsencrypt");
					if (fs.existsSync(leDir)) {
						const domains = await fs.promises.readdir(leDir);
						for (const domain of domains) {
							const srcDir = path.join(leDir, domain);
							const srcDirStats = await getSafeStats(srcDir);
							if (!srcDirStats?.isDirectory()) {
								continue;
							}

							const targetDir = path.join("/data/tls/certbot/live", domain);
							if (!fs.existsSync(targetDir)) {
								await fs.promises.mkdir(targetDir, { recursive: true });
							}
							const files = await fs.promises.readdir(srcDir);
							for (const file of files) {
								try {
									await restoreFile(path.join(srcDir, file), path.join(targetDir, file));
								} catch (err) {
									logger.error(
										`GitOps restore failed for ${path.join(srcDir, file)}: ${err instanceof Error ? err.message : "Unknown error"}`,
									);
									throw err;
								}
							}
						}
					}

					// Restore Custom Certs
					const customDir = path.join(certFilesDir, "custom");
					if (fs.existsSync(customDir)) {
						const targetDir = "/data/tls/custom";
						if (!fs.existsSync(targetDir)) {
							await fs.promises.mkdir(targetDir, { recursive: true });
						}
						const items = await fs.promises.readdir(customDir);
						for (const item of items) {
							const srcPath = path.join(customDir, item);
							const destPath = path.join(targetDir, item);
							const stats = await getSafeStats(srcPath);

							if (!stats) {
								continue;
							}

							if (stats.isFile()) {
								try {
									await restoreFile(srcPath, destPath);
								} catch (err) {
									logger.error(
										`GitOps restore failed for ${srcPath}: ${err instanceof Error ? err.message : "Unknown error"}`,
									);
									throw err;
								}
							} else if (stats.isDirectory() && item.startsWith("npm-")) {
								if (!fs.existsSync(destPath)) {
									await fs.promises.mkdir(destPath, { recursive: true });
								}
								const files = await fs.promises.readdir(srcPath);
								for (const file of files) {
									try {
										await restoreFile(path.join(srcPath, file), path.join(destPath, file));
									} catch (err) {
										logger.error(
											`GitOps restore failed for ${path.join(srcPath, file)} -> ${path.join(destPath, file)}: ${err instanceof Error ? err.message : "Unknown error"}`,
										);
										throw err;
									}
								}
							}
						}
					}

					// Restore Internal Certificates
					const internalDir = path.join(certFilesDir, "internal");
					if (fs.existsSync(internalDir)) {
						const targetBaseDir = "/data/tls/internal";
						if (!fs.existsSync(targetBaseDir)) {
							await fs.promises.mkdir(targetBaseDir, { recursive: true });
						}

						const internalItems = await fs.promises.readdir(internalDir);
						for (const item of internalItems) {
							const srcPath = path.join(internalDir, item);
							const destPath = path.join(targetBaseDir, item);
							const stat = await getSafeStats(srcPath);

							if (!stat) {
								continue;
							}

							if (stat.isFile()) {
								try {
									await restoreFile(srcPath, destPath);
								} catch (err) {
									logger.error(
										`GitOps restore failed for ${srcPath}: ${err instanceof Error ? err.message : "Unknown error"}`,
									);
									throw err;
								}
							} else if (stat.isDirectory() && item.startsWith("npm-")) {
								const destDir = path.join(targetBaseDir, item);
								if (!fs.existsSync(destDir)) {
									await fs.promises.mkdir(destDir, { recursive: true });
								}
								const files = await fs.promises.readdir(srcPath);
								for (const file of files) {
									try {
										await restoreFile(path.join(srcPath, file), path.join(destDir, file));
									} catch (err) {
										logger.error(
											`GitOps restore failed for ${path.join(srcPath, file)}: ${err instanceof Error ? err.message : "Unknown error"}`,
										);
										throw err;
									}
								}
							}
						}
					}
				}

				// ACL pruning must see the final host references and may never silently remove active authorization.
				for (const prune of deferredAccessListPrunes) await prune();
				// Status writes in the final batch also touch hosts absent from this backup.
				const proxyHosts = await ProxyHost.query().where("is_deleted", 0).withGraphFetched("host_domains");
				for (const host of proxyHosts) {
					await rememberProxy(host.id, true);
					proxyChanges.get(host.id).staged = true;
				}
				// 7. Regenerate all affected configurations as one validated batch.
				await internalNginx.bulkGenerateConfigGroupsUnlocked(
					[
						{
							model: ProxyHost,
							hostType: "proxy_host",
							hosts: proxyHosts,
						},
						{
							model: RedirectionHost,
							hostType: "redirection_host",
							hosts: await RedirectionHost.query().where("is_deleted", 0),
						},
						{
							model: DeadHost,
							hostType: "dead_host",
							hosts: await DeadHost.query().where("is_deleted", 0),
						},
						{ model: Stream, hostType: "stream", hosts: await Stream.query().where("is_deleted", 0) },
					],
					{ throwOnError: true, reload: true },
				);

				proxyActivated = true;
				for (const [id, change] of proxyChanges) {
					if (!change.changed) continue;
					const current = await ProxyHost.query().findById(id).withGraphFetched("host_domains");
					if (current && !current.is_deleted) await internalHostRevisions.record(access, id, "imported");
					await withHostDomainClaims(
						{
							hostType: "proxy",
							hostId: id,
							domainNames: current && !current.is_deleted ? current.domain_names : [],
						},
						async () => {},
					);
					const { reconcileRestoredHost } = await import("./proxy-host.js");
					await reconcileRestoredHost(change.previous?.host || current, current);
				}
				if (fs.existsSync(path.join(configDir, "proxy-hosts"))) await notifyProxyHostDomainsChanged();

				for (const id of cloudflaredActivations) {
					try {
						await internalCloudflared.activateImported(id);
					} catch (error) {
						errors.push(`cloudflared-tunnels/${id}: ${error.message}`);
					}
				}

				// Keep the last usable lists on any failed restore, including a failed Nginx activation.
				if (!errors.length) {
					for (const prune of deferredFirewallPrunes) await prune();
				}

				logger.info(
					`GitOps import: ${imported} imported, ${skipped} skipped, ${deleted} deleted, ${errors.length} errors`,
				);
				if (deletions.length)
					logger.warn(
						`GitOps import removed ${deletions.length} object(s) absent from the backup: ${deletions
							.map((entry) => `${entry.model}#${entry.id}`)
							.join(", ")}`,
					);
				await auditGitOps(access, AUDIT_ACTION.GITOPS_IMPORTED, errors.length ? "failure" : "success", {
					imported,
					skipped,
					deleted,
					errors: errors.length,
					overwrite: options.overwrite === true,
				});
				return {
					success: errors.length === 0,
					imported,
					skipped,
					deleted,
					deletions,
					errors,
				};
			} catch (err) {
				const errorMessage = err instanceof Error ? err.message : "Unknown error";
				logger.error("GitOps import failed:", err);
				if (!proxyActivated) {
					try {
						await compensateAccessLists();
					} catch {
						errors.push("Access List rollback failed");
					}
				}
				try {
					if (!proxyActivated) await compensateProxies();
				} catch (rollbackError) {
					logger.error("GitOps proxy rollback failed:", rollbackError);
					errors.push(`Proxy rollback failed: ${rollbackError.message}`);
				}
				if (fs.existsSync(path.join(configDir, "proxy-hosts"))) await notifyProxyHostDomainsChanged();
				await auditGitOps(access, AUDIT_ACTION.GITOPS_IMPORTED, "failure", {
					imported,
					deleted,
					errors: errors.length + 1,
					overwrite: options.overwrite === true,
					reason: String(errorMessage).slice(0, 200),
				});
				return {
					success: false,
					imported: proxyActivated
						? imported
						: Math.max(
								0,
								imported -
									[...proxyChanges.values()].filter((change) => change.changed).length -
									[...accessListChanges.values()].filter((change) => change.imported).length,
							),
					skipped,
					deleted: proxyActivated
						? deleted
						: Math.max(
								0,
								deleted - [...accessListChanges.values()].filter((change) => change.pruned).length,
							),
					deletions: proxyActivated
						? deletions
						: deletions.filter((entry) => !["AccessList", "ProxyHost"].includes(entry.model)),
					errors: [...errors, errorMessage],
				};
			}
		});
	},

	/**
	 * Initialize on startup if auto-pull is enabled
	 */
	init: async () => {
		try {
			const config = await internalGitOps.getConfigInternal();
			if (config.enabled && config.auto_pull_on_startup && config.repository_url) {
				logger.info("GitOps: Auto-pulling on startup...");
				await internalGitOps.pull();
			}
		} catch (err) {
			logger.warn("GitOps: Failed to initialize:", err);
		}
	},

	/**
	 * Debounce timer for auto-push
	 * @type {NodeJS.Timeout | null}
	 */
	_autoPushTimer: null,

	/**
	 * Trigger auto-push if enabled (debounced)
	 * Call this after any configuration change (host create/update/delete)
	 * @param {string} [changeType] - Type of change for commit message
	 */
	triggerAutoPush: (changeType = "configuration") => {
		// Clear existing timer
		if (internalGitOps._autoPushTimer) {
			clearTimeout(internalGitOps._autoPushTimer);
		}

		// Debounce: wait 5 seconds before pushing (batch multiple changes)
		internalGitOps._autoPushTimer = setTimeout(async () => {
			internalGitOps._autoPushTimer = null;
			try {
				const config = await internalGitOps.getConfigInternal();
				if (!config.enabled || !config.auto_push || !config.repository_url) {
					return;
				}

				logger.info(`GitOps: Auto-push triggered by ${changeType} change`);

				// Export and push
				await internalGitOps.exportConfig();
				const result = await internalGitOps.commitAndPush(`Auto-backup: ${changeType} changed`);

				if (result.success) {
					logger.info(`GitOps: Auto-push completed: ${result.commit || result.message}`);
				} else {
					logger.warn(`GitOps: Auto-push failed: ${result.message}`);
				}
			} catch (err) {
				logger.error("GitOps: Auto-push error:", err);
			}
		}, 5000);
	},
};

// Attach sanitization helpers for testing
internalGitOps.ALLOWED_IMPORT_FIELDS = ALLOWED_IMPORT_FIELDS;
internalGitOps.sanitizeImportData = sanitizeImportData;

export default internalGitOps;
