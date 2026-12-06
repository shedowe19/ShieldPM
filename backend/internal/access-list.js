import { randomBytes, randomUUID, X509Certificate } from "node:crypto";
import fs from "node:fs";
import { isIP } from "node:net";
import bcrypt from "bcryptjs";
import ipaddr from "ipaddr.js";
import _ from "lodash";
import { accessListFilename, accessListFiles } from "../lib/access-list-files.js";
import { captureConfigurationFiles, restoreConfigurationFiles } from "../lib/configuration-files.js";
import errs from "../lib/error.js";
import { normalizeAddress } from "../lib/firewall-addresses.js";
import { filterHostExpansions, restrictHostExpansions } from "../lib/host-expansions.js";
import { sanitizeProxyHost } from "../lib/host-response.js";
import { preserveAccessListCredentials, publicAccessListCredentials } from "../lib/service-credentials.js";
import utils from "../lib/utils.js";
import { access as logger } from "../logger.js";
import accessListModel from "../models/access_list.js";
import accessListAuthModel from "../models/access_list_auth.js";
import accessListClientModel from "../models/access_list_client.js";
import now from "../models/now_helper.js";
import proxyHostModel from "../models/proxy_host.js";
import internalAuditLog from "./audit-log.js";
import internalGitOps from "./gitops.js";
import internalNginx from "./nginx.js";
import internalOAuth2Proxy from "./oauth2-proxy.js";
import { validateRelayConfigForHost } from "./upload-relay.js";

const omissions = () => {
	return ["is_deleted"];
};

const isBcryptHash = (password) => /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(password);

const hostRelations = { proxy_hosts: "proxy_hosts" };

const auditData = (list) =>
	_.omit(internalAccessList.maskItems(_.cloneDeep(list)), [
		"meta.oauth2_client_secret",
		"meta.oauth2_cookie_secret",
		"meta.oidc_client_secret",
	]);

const validateListInput = (data) => {
	const meta = data.meta || {};
	for (const field of [
		"authentik_host",
		"oauth2_proxy_prefix",
		"oauth2_provider",
		"oauth2_client_id",
		"oauth2_client_secret",
		"oauth2_cookie_secret",
		"oauth2_oidc_issuer_url",
		"oauth2_scope",
		"oauth2_allowed_groups",
		"oauth2_allowed_emails",
		"oauth2_allowed_email_domains",
		"oidc_discovery_url",
		"oidc_client_id",
		"oidc_client_secret",
	]) {
		if (meta[field] != null && typeof meta[field] !== "string") {
			throw new errs.ValidationError(`Access-list ${field} must be a string`);
		}
	}
	if (meta.auth_type && !["basic", "authentik_proxy", "oauth2_proxy", "oidc"].includes(meta.auth_type)) {
		throw new errs.ValidationError("Invalid access-list authentication type");
	}
	if (meta.authentik_host) {
		// Authentik's outpost is proxied by Nginx. Accept only a bare public HTTPS
		// origin so metadata, loopback, unix sockets and URL userinfo cannot be
		// turned into an internal SSRF target. Paths and queries are appended by
		// the template, never supplied by the user.
		meta.authentik_host = utils.validatePublicHttpsUrl(meta.authentik_host, { label: "Authentik host" });
	}
	if (meta.oidc_discovery_url) {
		meta.oidc_discovery_url = utils.validatePublicHttpsUrl(meta.oidc_discovery_url, {
			label: "OIDC discovery URL",
			allowPath: true,
		});
	}
	if (meta.oauth2_oidc_issuer_url) {
		meta.oauth2_oidc_issuer_url = utils.validatePublicHttpsUrl(meta.oauth2_oidc_issuer_url, {
			label: "OAuth2 OIDC issuer URL",
			allowPath: true,
		});
	}
	if (meta.oauth2_proxy_prefix && !/^\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\/?$/.test(meta.oauth2_proxy_prefix)) {
		throw new errs.ValidationError("OAuth2 proxy prefix must be an absolute URL path");
	}
	const usernames = new Set();
	for (const item of data.items || []) {
		if (typeof item.username !== "string" || !/^[^:\r\n\0]+$/.test(item.username)) {
			throw new errs.ValidationError("Access-list usernames cannot be empty or contain colons or line breaks");
		}
		if (usernames.has(item.username)) {
			throw new errs.ValidationError("Access-list usernames must be unique");
		}
		usernames.add(item.username);
	}
	for (const client of data.clients || []) {
		if (!["allow", "deny"].includes(client.directive) || typeof client.address !== "string") {
			throw new errs.ValidationError("Invalid access-list client rule");
		}
		if (client.address === "all") {
			continue;
		}
		const parts = client.address.split("/");
		const family = isIP(parts[0]);
		if (
			!family ||
			parts.length > 2 ||
			(parts.length === 2 && (!/^(0|[1-9]\d*)$/.test(parts[1]) || Number(parts[1]) > (family === 4 ? 32 : 128)))
		) {
			throw new errs.ValidationError("Access-list client addresses must be IP addresses, CIDR ranges, or all");
		}
		if (family === 6) {
			const address = ipaddr.parse(parts[0]);
			if (address instanceof ipaddr.IPv6 && address.isIPv4MappedAddress())
				client.address = normalizeAddress(client.address);
		}
	}
};

const listFields = [
	"name",
	"satisfy_any",
	"pass_auth",
	"mtls_enabled",
	"mtls_use_internal",
	"mtls_certificate",
	"meta",
	"is_deleted",
	"owner_user_id",
];

/** Validate the whole bundle before publishing either authorization file. */
const validateCaBundle = (list) => {
	if (!list.mtls_enabled || list.mtls_use_internal) return;
	const pem = list.mtls_certificate;
	const maximumBytes = 1024 * 1024;
	if (typeof pem !== "string" || pem.length > maximumBytes || Buffer.byteLength(pem, "utf8") > maximumBytes) {
		throw new errs.ValidationError("mTLS requires a valid PEM certificate bundle");
	}
	const begin = "-----BEGIN CERTIFICATE-----";
	const end = "-----END CERTIFICATE-----";
	const whitespace = (code) => code === 32 || (code >= 9 && code <= 13);
	let cursor = 0;
	let certificates = 0;
	try {
		while (cursor < pem.length) {
			while (cursor < pem.length && whitespace(pem.charCodeAt(cursor))) cursor++;
			if (cursor === pem.length) break;
			if (!pem.startsWith(begin, cursor)) throw new errs.ValidationError("Invalid certificate envelope");
			const body = cursor + begin.length;
			const finish = pem.indexOf(end, body);
			if (finish === -1) throw new errs.ValidationError("Unterminated certificate envelope");
			// Scan each body once. Nested BEGIN markers and non-base64 material are
			// rejected without retrying extraction from every attacker-supplied prefix.
			for (let index = body; index < finish; index++) {
				const code = pem.charCodeAt(index);
				if (
					!whitespace(code) &&
					!(code >= 65 && code <= 90) &&
					!(code >= 97 && code <= 122) &&
					!(code >= 48 && code <= 57) &&
					code !== 43 &&
					code !== 47 &&
					code !== 61
				)
					throw new errs.ValidationError("Invalid certificate body");
			}
			const next = finish + end.length;
			new X509Certificate(pem.slice(cursor, next));
			certificates++;
			cursor = next;
		}
		if (!certificates) throw new errs.ValidationError("Empty certificate bundle");
	} catch {
		throw new errs.ValidationError("mTLS requires a valid PEM certificate bundle");
	}
};

/** Compensate DB and all mutable sidecars together before another activation can start. */
const activateList = (access, data, operation) =>
	internalNginx.withConfigurationLock(async () => {
		const previous = await internalAccessList.get(
			access,
			{
				id: data.id,
				expand: ["items", "clients", "proxy_hosts.[host_domains,certificate]"],
			},
			true,
			{ includeAllHosts: true },
		);
		if (operation === "updateUnlocked") validateCaBundle({ ...previous, ...data });
		const referenced = accessListFiles(previous, internalAccessList.getFilename(previous));
		const files = await captureConfigurationFiles([
			referenced.auth,
			referenced.ca,
			internalAccessList.getFilename(previous),
			`${internalAccessList.getFilename(previous)}.crt`,
			...(previous.proxy_hosts || []).map((host) => internalNginx.getConfigName("proxy_host", host.id)),
		]);
		previous.is_deleted = 0;
		const activation = { changed: false, previous: _.cloneDeep(previous) };
		try {
			return await internalAccessList[operation](access, data, activation);
		} catch (error) {
			if (!activation.changed) throw error;
			await accessListModel.transaction(async (trx) => {
				await accessListModel.query(trx).where("id", previous.id).patch(_.pick(previous, listFields));
				await accessListAuthModel.query(trx).delete().where("access_list_id", previous.id);
				for (const item of previous.items || [])
					await accessListAuthModel
						.query(trx)
						.insert(_.pick(item, ["id", "access_list_id", "username", "password"]));
				await accessListClientModel.query(trx).delete().where("access_list_id", previous.id);
				for (const client of previous.clients || [])
					await accessListClientModel
						.query(trx)
						.insert(_.pick(client, ["id", "access_list_id", "address", "directive"]));
				for (const host of previous.proxy_hosts || [])
					await proxyHostModel
						.query(trx)
						.where("id", host.id)
						.patch(_.pick(host, ["access_list_id", "upload_relay_enabled", "meta"]));
			});
			await restoreConfigurationFiles(files);
			if (previous.meta?.auth_type === "oauth2_proxy") await internalOAuth2Proxy.restart(previous);
			else await internalOAuth2Proxy.stop(previous.id);
			try {
				await internalNginx.reload();
			} catch (rollbackError) {
				throw new errs.ConfigurationError(
					`Access-list activation failed; previous files and database restored, reload failed: ${rollbackError.message}`,
				);
			}
			throw error;
		}
	});

const internalAccessList = {
	/**
	 * @param   {import("../lib/types.js").Access}  access
	 * @param   {import("../lib/types.js").Access}  access
	 * @param   {Object}  data
	 * @param   {string}  data.name
	 * @param   {boolean} [data.satisfy_any]
	 * @param   {boolean} [data.pass_auth]
	 * @param   {boolean} [data.mtls_enabled]
	 * @param   {boolean} [data.mtls_use_internal]
	 * @param   {string}  [data.mtls_certificate]
	 * @param   {Object}  [data.meta]
	 * @param   {Array<Object>} data.items
	 * @param   {Array<Object>} [data.clients]
	 * @param   {number} [data.id]
	 * @returns {Promise}
	 */
	create: (access, data) =>
		internalNginx.withConfigurationLock(async () => {
			await access.can("access_lists:create", data);
			validateCaBundle(data);
			// Only a committed insert may select rollback targets. Input data.id is
			// untrusted even when the HTTP schema normally excludes that property.
			const creation = { id: null };
			try {
				return await internalAccessList.createUnlocked(access, data, creation);
			} catch (error) {
				if (creation.id !== null) {
					const filename = internalAccessList.getFilename({ id: creation.id });
					await accessListModel.transaction(async (trx) => {
						await accessListAuthModel.query(trx).delete().where("access_list_id", creation.id);
						await accessListClientModel.query(trx).delete().where("access_list_id", creation.id);
						await accessListModel.query(trx).delete().where("id", creation.id);
					});
					await fs.promises.rm(filename, { force: true });
					await fs.promises.rm(`${filename}.crt`, { force: true });
				}
				throw error;
			}
		}),

	createUnlocked: async (access, data, creation = { id: null }) => {
		await access.can("access_lists:create", data);
		validateListInput(data);
		const row = await accessListModel.transaction(async (trx) => {
			const created = await accessListModel.query(trx).insertAndFetch(
				/** @type {any} */ ({
					name: data.name,
					satisfy_any: data.satisfy_any,
					pass_auth: data.pass_auth,
					mtls_enabled: data.mtls_enabled || false,
					mtls_use_internal: data.mtls_use_internal || false,
					mtls_certificate: data.mtls_certificate || "",
					meta: data.meta,
					owner_user_id: access.token.getUserId(1),
				}),
			);

			for (const item of data.items || []) {
				let password = item.password;
				if (password && !isBcryptHash(password)) {
					password = await bcrypt.hash(password, 13);
				}

				await accessListAuthModel.query(trx).insert(
					/** @type {any} */ ({
						access_list_id: created.id,
						username: item.username,
						password: password,
					}),
				);
			}

			// Clients
			for (const client of data.clients || []) {
				await accessListClientModel.query(trx).insert(
					/** @type {any} */ ({
						access_list_id: created.id,
						address: client.address,
						directive: client.directive,
						created_on: now(),
						modified_on: now(),
					}),
				);
			}
			return created;
		});
		creation.id = row.id;
		data.id = row.id;

		// re-fetch with expansions
		const freshRow = await internalAccessList.get(
			access,
			{
				id: data.id,
				expand: [
					"owner",
					"items",
					"clients",
					"proxy_hosts.[host_domains,certificate,access_list.[clients,items]]",
				],
			},
			true, // skip masking
			{ includeAllHosts: true }, // trusted configuration rebuild
		);

		// Audit log
		data.meta = _.assign({}, data.meta || {}, freshRow.meta);
		const artifacts = await internalAccessList.build(freshRow, { immutable: true });
		if (artifacts?.revision) {
			freshRow.meta = { ...freshRow.meta, authorization_revision: artifacts.revision };
			await accessListModel.query().where("id", freshRow.id).patch({ meta: freshRow.meta });
		}

		if (Number.parseInt(freshRow.proxy_host_count, 10)) {
			await internalNginx.bulkGenerateConfigGroupsUnlocked(
				[{ model: proxyHostModel, hostType: "proxy_host", hosts: freshRow.proxy_hosts }],
				{ throwOnError: true, reload: true },
			);
		}

		// Manage OAuth2 Proxy
		if (freshRow.meta && freshRow.meta.auth_type === "oauth2_proxy") {
			await internalOAuth2Proxy.start(freshRow);
		}

		// Add to audit log
		await internalAuditLog.add(access, {
			action: "created",
			object_type: "access-list",
			object_id: freshRow.id,
			meta: auditData(data),
		});

		// Trigger GitOps auto-push
		internalGitOps.triggerAutoPush("access-list");

		return internalAccessList.maskItems(await filterHostExpansions(freshRow, access, hostRelations));
	},

	/**
	 * @param  {import("../lib/types.js").Access}  access
	 * @param  {import("../lib/types.js").Access}  access
	 * @param  {Object}  data
	 * @param  {number}  data.id
	 * @param  {string}  [data.name]
	 * @param  {boolean} [data.satisfy_any]
	 * @param  {boolean} [data.pass_auth]
	 * @param  {boolean} [data.mtls_enabled]
	 * @param  {boolean} [data.mtls_use_internal]
	 * @param  {Object}  [data.meta]
	 * @param  {Array<{username: string, password?: string}>} [data.items]
	 * @param  {Array<{address: string, directive: "allow" | "deny"}>}  [data.clients]
	 * @return {Promise}
	 */
	update: async (access, data) => {
		await access.can("access_lists:update", data);
		validateListInput(data);
		return activateList(access, data, "updateUnlocked");
	},

	updateUnlocked: async (access, data, activation) => {
		await access.can("access_lists:update", data);
		validateListInput(data);
		const row =
			activation.previous ||
			(await internalAccessList.get(
				access,
				{
					id: data.id,
					expand: ["items", "clients", "proxy_hosts.[host_domains,certificate]"],
				},
				true,
				{ includeAllHosts: true }, // validate every affected host's configuration
			));
		if (row.id !== data.id) {
			// Sanity check that something crazy hasn't happened
			throw new errs.InternalValidationError(
				`Access List could not be updated, IDs do not match: ${row.id} !== ${data.id}`,
			);
		}
		const relayAccessListCandidate = {
			...row,
			..._.pick(data, ["satisfy_any", "pass_auth", "mtls_enabled", "meta"]),
			clients: Array.isArray(data.clients) ? data.clients : row.clients,
			items: Array.isArray(data.items) ? data.items : row.items,
		};
		for (const proxyHost of row.proxy_hosts || []) {
			if (!proxyHost.upload_relay_enabled) continue;
			await validateRelayConfigForHost({ ...proxyHost, access_list: relayAccessListCandidate });
		}

		// Keep configuration, credentials and client rules consistent on failure.
		await accessListModel.transaction(async (trx) => {
			if (data.meta) {
				// A pending edit must not restore credentials rotated since its first read.
				const current = await accessListModel.query(trx).findById(data.id).forUpdate();
				if (!current) throw new errs.ItemNotFoundError(data.id);
				data.meta = preserveAccessListCredentials(data.meta, current.meta);
			}
			const patch = _.pick(data, [
				"name",
				"satisfy_any",
				"pass_auth",
				"mtls_enabled",
				"mtls_use_internal",
				"mtls_certificate",
				"meta",
			]);
			if (Object.keys(patch).length) {
				await accessListModel.query(trx).where({ id: data.id }).patch(patch);
			}

			// Check for items and add/update/remove them
			if (Array.isArray(data.items)) {
				const itemsToKeep = data.items.filter((item) => !item.password).map((item) => item.username);
				const replacements = await Promise.all(
					data.items
						.filter((item) => item.password)
						.map(async (item) => ({
							access_list_id: data.id,
							username: item.username,
							password: isBcryptHash(item.password)
								? item.password
								: await bcrypt.hash(item.password, 13),
						})),
				);

				// 1. First delete credentials that are removed or replaced.
				const query = accessListAuthModel.query(trx).delete().where("access_list_id", data.id);
				if (itemsToKeep.length) {
					query.whereNotIn("username", itemsToKeep);
				}
				await query;

				// 2. Then insert replacements and await every write before rebuilding.
				for (const item of replacements) {
					await accessListAuthModel.query(trx).insert(item);
				}
			}

			// Check for clients and add/update/remove them
			if (Array.isArray(data.clients)) {
				await accessListClientModel.query(trx).delete().where("access_list_id", data.id);
				for (const client of data.clients) {
					if (client.address) {
						await accessListClientModel.query(trx).insert({
							access_list_id: data.id,
							address: client.address,
							directive: client.directive,
						});
					}
				}
			}
		});

		activation.changed = true;

		// re-fetch with expansions
		const freshRow = await internalAccessList.get(
			access,
			{
				id: data.id,
				expand: [
					"owner",
					"items",
					"clients",
					"proxy_hosts.[host_domains,certificate,access_list.[clients,items]]",
				],
			},
			true, // skip masking
			{ includeAllHosts: true }, // trusted configuration rebuild
		);

		const artifacts = await internalAccessList.build(freshRow, { immutable: true });
		if (artifacts?.revision) {
			freshRow.meta = { ...freshRow.meta, authorization_revision: artifacts.revision };
			await accessListModel.query().where("id", freshRow.id).patch({ meta: freshRow.meta });
		}
		if (Number.parseInt(freshRow.proxy_host_count, 10)) {
			await internalNginx.bulkGenerateConfigGroupsUnlocked(
				[{ model: proxyHostModel, hostType: "proxy_host", hosts: freshRow.proxy_hosts }],
				{ throwOnError: true },
			);
		}

		// Manage OAuth2 Proxy
		if (freshRow.meta && freshRow.meta.auth_type === "oauth2_proxy") {
			await internalOAuth2Proxy.restart(freshRow);
		} else {
			// If it WAS oauth2_proxy but changed, or disabled, ensure stop
			await internalOAuth2Proxy.stop(freshRow.id);
		}

		await internalNginx.reload();

		// Add to audit log
		await internalAuditLog.add(access, {
			action: "updated",
			object_type: "access-list",
			object_id: data.id,
			meta: auditData(data),
		});

		// Trigger GitOps auto-push
		internalGitOps.triggerAutoPush("access-list");

		return internalAccessList.maskItems(await filterHostExpansions(freshRow, access, hostRelations));
	},

	/**
	 * @param  {import("../lib/types.js").Access}   access
	 * @param  {Object}   data
	 * @param  {number}  data.id
	 * @param  {Array}    [data.expand]
	 * @param  {Array}    [data.omit]
	 * @param  {Boolean}  [skipMasking]
	 * @param  {{includeAllHosts?: boolean}} [options] Trusted internal configuration operations only.
	 * @return {Promise}
	 */
	get: async (access, data, skipMasking, options = {}) => {
		/** @type {any} */
		const thisData = data || {};
		const accessData = await access.can("access_lists:get", thisData.id);

		const query = accessListModel
			.query()
			.select("access_list.*", accessListModel.raw("COUNT(proxy_host.id) as proxy_host_count"))
			.leftJoin("proxy_host", function () {
				this.on("proxy_host.access_list_id", "=", "access_list.id").andOnVal("proxy_host.is_deleted", "=", 0);
			})
			.where("access_list.is_deleted", 0)
			.andWhere("access_list.id", thisData.id)
			.groupBy("access_list.id")
			.allowGraph("[owner,items,clients,proxy_hosts.[host_domains,certificate,access_list.[clients,items]]]")
			.first();

		if (accessData.permission_visibility !== "all") {
			query.andWhere("access_list.owner_user_id", access.token.getUserId(1));
		}

		if (typeof thisData.expand !== "undefined" && thisData.expand !== null) {
			query.withGraphFetched(`[${thisData.expand.join(", ")}]`);
			if (!options.includeAllHosts) await restrictHostExpansions(query, access, hostRelations);
		}

		let row = await query;

		if (!row?.id) {
			throw new errs.ItemNotFoundError(thisData.id);
		}

		row = utils.omitRow(omissions())(row);

		if (!skipMasking) {
			row = internalAccessList.maskItems(row);
		}
		// Custom omissions
		if (typeof data.omit !== "undefined" && data.omit !== null) {
			row = /** @type {any} */ (_.omit(row, data.omit));
		}
		return row;
	},

	/**
	 * @param   {import("../lib/types.js").Access}  access
	 * @param   {Object}  data
	 * @param   {number} data.id
	 * @param   {String}  [data.reason]
	 * @returns {Promise}
	 */
	delete: (access, data) => activateList(access, data, "deleteUnlocked"),

	deleteUnlocked: async (access, data, activation) => {
		await access.can("access_lists:delete", data.id);
		const row =
			activation.previous ||
			(await internalAccessList.get(
				access,
				{
					id: data.id,
					expand: ["proxy_hosts.[host_domains,certificate]"],
				},
				true,
				{ includeAllHosts: true }, // detach the list from every affected host
			));

		if (!row?.id) {
			throw new errs.ItemNotFoundError(data.id);
		}

		// 1. update row to be deleted
		activation.changed = true;

		// 2. update any proxy hosts that were using it (ignoring permissions)
		// 3. reconfigure those hosts
		// 4. audit log

		// 1. update row to be deleted
		await accessListModel.query().where("id", row.id).patch({
			is_deleted: 1,
		});

		// 2. update any proxy hosts that were using it (ignoring permissions)
		if (row.proxy_hosts) {
			await proxyHostModel
				.query()
				.where("access_list_id", "=", row.id)
				.patch({ access_list_id: 0, upload_relay_enabled: 0 });

			// 3. reconfigure those hosts, then reload nginx
			// set the access_list_id to zero for these items
			row.proxy_hosts.map((_val, idx) => {
				row.proxy_hosts[idx].access_list_id = 0;
				row.proxy_hosts[idx].upload_relay_enabled = 0;
				return true;
			});

			await internalNginx.bulkGenerateConfigGroupsUnlocked(
				[{ model: proxyHostModel, hostType: "proxy_host", hosts: row.proxy_hosts }],
				{ throwOnError: true },
			);
		}

		await internalNginx.reload();

		// delete the htpasswd file
		try {
			await fs.promises.unlink(internalAccessList.getFilename(row));
		} catch (_err) {
			// do nothing
		}

		// Stop OAuth2 Proxy if running
		await internalOAuth2Proxy.stop(row.id);

		// 4. audit log
		await internalAuditLog.add(access, {
			action: "deleted",
			object_type: "access-list",
			object_id: row.id,
			meta: _.omit(auditData(row), ["is_deleted", "proxy_hosts"]),
		});

		// Trigger GitOps auto-push
		internalGitOps.triggerAutoPush("access-list");

		return true;
	},

	/**
	 * All Lists
	 *
	 * @param   {import("../lib/types.js").Access}  access
	 * @param   {Array}   [expand]
	 * @param   {String}  [searchQuery]
	 * @param   {{limit: number, page: number}} [pagination]
	 * @returns {Promise}
	 */
	getAll: async (access, expand, searchQuery, pagination) => {
		const accessData = await access.can("access_lists:list");

		// Counts come from correlated subqueries so a list row never has to
		// expand every client or credential entry just to show its table counts.
		const buildQuery = () => {
			const query = accessListModel
				.query()
				.select(
					"access_list.*",
					accessListModel.raw(
						"(SELECT COUNT(*) FROM proxy_host WHERE proxy_host.access_list_id = access_list.id AND proxy_host.is_deleted = 0) as proxy_host_count",
					),
					accessListModel.raw(
						"(SELECT COUNT(*) FROM access_list_auth WHERE access_list_auth.access_list_id = access_list.id) as auth_count",
					),
					accessListModel.raw(
						"(SELECT COUNT(*) FROM access_list_client WHERE access_list_client.access_list_id = access_list.id) as client_count",
					),
				)
				.where("access_list.is_deleted", 0)
				.allowGraph("[owner,items,clients]")
				// The id tiebreaker keeps equal names on the same page across requests.
				.orderBy([
					{ column: "access_list.name", order: "ASC" },
					{ column: "access_list.id", order: "ASC" },
				]);

			if (accessData.permission_visibility !== "all") {
				query.andWhere("access_list.owner_user_id", access.token.getUserId(1));
			}

			// Query is used for searching
			if (typeof searchQuery === "string") {
				query.where(function () {
					this.where("access_list.name", "like", `%${searchQuery}%`);
				});
			}

			return query;
		};

		const query = buildQuery();

		if (typeof expand !== "undefined" && expand !== null) {
			query.withGraphFetched(`[${expand.join(", ")}]`);
		}

		const pageResult = pagination ? await query.page(pagination.page - 1, pagination.limit) : null;
		let rows = pageResult ? pageResult.results : await query;
		rows = utils.omitRows(omissions())(rows);

		if (rows) {
			rows.map((row, idx) => {
				const masked = internalAccessList.maskItems(row);
				for (const field of ["proxy_host_count", "auth_count", "client_count"]) {
					masked[field] = Number.parseInt(masked[field], 10) || 0;
				}
				rows[idx] = masked;
				return true;
			});
		}

		if (!pageResult) {
			return rows;
		}

		const totalItems = Number(pageResult.total) || 0;
		return {
			items: rows,
			pagination: {
				limit: pagination.limit,
				page: pagination.page,
				totalItems,
				totalPages: Math.ceil(totalItems / pagination.limit),
			},
		};
	},

	/**
	 * Count is used in reports
	 *
	 * @param   {number} user_id
	 * @param   {String}  visibility
	 * @returns {Promise}
	 */
	getCount: async (user_id, visibility) => {
		const query = accessListModel.query().count("id as count").where("is_deleted", 0);

		if (visibility !== "all") {
			query.andWhere("owner_user_id", user_id);
		}

		const row = await query.first();
		return /** @type {any} */ (row).count || 0;
	},

	/**
	 * @param   {Object}  list
	 * @returns {Object}
	 */
	maskItems: (list) => {
		// Configuration workers may still hold this snapshot after an API response.
		const masked = _.cloneDeep(list);
		if (masked) Object.assign(masked, publicAccessListCredentials(masked.meta));
		if (Array.isArray(masked?.items)) {
			masked.items.map((_val, idx) => {
				masked.items[idx].hint = "********";
				masked.items[idx].password = "";
				return true;
			});
		}
		for (const host of masked?.proxy_hosts || []) {
			if (host.access_list) {
				host.access_list = internalAccessList.maskItems(host.access_list);
			}
		}
		if (Array.isArray(masked?.proxy_hosts)) {
			masked.proxy_hosts = masked.proxy_hosts.map(sanitizeProxyHost);
		}
		return masked;
	},

	/**
	 * @param   {Object}  list
	 * @param   {number} list.id
	 * @returns {String}
	 */
	getFilename: (list) => {
		return accessListFilename(list.id);
	},

	/**
	 * @param   {Object}  list
	 * @param   {number} list.id
	 * @param   {String}  list.name
	 * @param   {Array<{username: string, password?: string}>}   list.items
	 * @param   {boolean} [list.mtls_enabled]
	 * @param   {boolean} [list.mtls_use_internal]
	 * @param   {string}  [list.mtls_certificate]
	 * @returns {Promise}
	 */
	build: async (list, options = {}) => {
		logger.info(`Building Access file #${list.id} for: ${list.name}`);

		validateCaBundle(list);
		const htpasswdFile = internalAccessList.getFilename(list);

		// Assemble first, then atomically replace: readers never see a partial htpasswd file.
		const lines = [];
		for (const item of list.items || []) {
			if (!item.password) continue;
			let finalPass = item.password;
			if (!isBcryptHash(finalPass) && !/^\$apr1\$[./A-Za-z0-9]{1,8}\$[./A-Za-z0-9]{22}$/.test(finalPass)) {
				finalPass = await bcrypt.hash(finalPass, 13);
			}
			lines.push(`${item.username}:${finalPass}\n`);
		}
		if (options.immutable) {
			const authContent = lines.join("");
			const caContent = list.mtls_enabled && !list.mtls_use_internal ? list.mtls_certificate || "" : "";
			// This is an artifact version, not a password verifier. Keep it random and
			// independent of credentials; authentication retains the bcrypt hash above.
			const revision = randomBytes(32).toString("hex");
			const paths = accessListFiles({ id: list.id, meta: { authorization_revision: revision } }, htpasswdFile);
			const publish = async (filename, content) => {
				const temporary = `${filename}.${randomUUID()}.tmp`;
				try {
					await fs.promises.writeFile(temporary, content, { encoding: "utf8", mode: 0o600 });
					try {
						await fs.promises.link(temporary, filename);
					} catch (error) {
						if (error.code !== "EEXIST") throw error;
						if ((await fs.promises.readFile(filename, "utf8")) !== content)
							throw new errs.ConfigurationError("Immutable authorization artifact is corrupt");
					}
				} finally {
					await fs.promises.rm(temporary, { force: true });
				}
			};
			await publish(paths.auth, authContent);
			if (caContent) await publish(paths.ca, caContent);
			return { revision, ...paths };
		}
		const previousFiles = await captureConfigurationFiles([htpasswdFile, `${htpasswdFile}.crt`]);
		try {
			const temporaryFile = `${htpasswdFile}.${randomUUID()}.tmp`;
			try {
				await fs.promises.writeFile(temporaryFile, lines.join(""), { encoding: "utf8", mode: 0o600 });
				await fs.promises.rename(temporaryFile, htpasswdFile);
			} finally {
				await fs.promises.rm(temporaryFile, { force: true });
			}

			// mTLS write errors must abort the update instead of silently retaining an old CA.
			const crtFile = `${htpasswdFile}.crt`;
			if (list.mtls_enabled && !list.mtls_use_internal && list.mtls_certificate) {
				const temporaryCrt = `${crtFile}.${randomUUID()}.tmp`;
				try {
					await fs.promises.writeFile(temporaryCrt, list.mtls_certificate, { encoding: "utf8", mode: 0o600 });
					await fs.promises.rename(temporaryCrt, crtFile);
				} finally {
					await fs.promises.rm(temporaryCrt, { force: true });
				}
			} else {
				await fs.promises.rm(crtFile, { force: true });
			}
		} catch (error) {
			await restoreConfigurationFiles(previousFiles);
			throw error;
		}
		logger.success(`Built Access file #${list.id} for: ${list.name}`);
	},
};

export default internalAccessList;
