import { lookup as lookupDns } from "node:dns/promises";
import net from "node:net";
import path from "node:path";
import ipaddr from "ipaddr.js";
import errs from "./error.js";
import { redactRepositoryUrl } from "./host-response.js";

/**
 * Central validation for values that end up in generated Nginx or Lua code.
 *
 * The API schema is the first line of defence, but host records can also be
 * created by GitOps imports, Docker label discovery, revisions and the AI
 * tools. Validation therefore lives here and is called by every internal host
 * service before a row is written.
 */

/** @typedef {import("./types.js").Access} Access */

/**
 * @typedef {Object} UpstreamOptions
 * @property {boolean} [allowPrivate]
 * @property {string} [label]
 */

/**
 * @typedef {Object} UpstreamResolution
 * @property {string} host
 * @property {string[] | null} addresses
 */

/**
 * @typedef {Object} LocationInput
 * @property {unknown} [path]
 * @property {unknown} [forward_query]
 * @property {unknown} [forward_host]
 * @property {unknown} [forward_scheme]
 * @property {unknown} [advanced_config]
 */

/**
 * @typedef {Object} HostInput
 * @property {unknown} [advanced_config]
 * @property {unknown} [bandwidth_limit]
 * @property {unknown} [adv_limit_req_unit]
 * @property {unknown} [maintenance_start]
 * @property {unknown} [maintenance_end]
 * @property {unknown} [git_repo_url]
 * @property {unknown} [forward_query]
 * @property {unknown} [index_file]
 * @property {string} [forward_path]
 * @property {{ path?: unknown, forward_query?: unknown, forward_host?: unknown, forward_scheme?: unknown, advanced_config?: unknown }[]} [locations]
 * @property {string} [forward_scheme]
 * @property {string} [forward_host]
 * @property {unknown} [certificate_id]
 * @property {unknown} [ssl_forced]
 * @property {string} [terminal_host]
 * @property {unknown} [terminal_port]
 * @property {string} [forward_domain_name]
 * @property {string} [forwarding_host]
 * @property {string | number} [forwarding_port]
 */

const CONTROL_OR_SPACE = /[\p{Cc}\s]/u;
const NGINX_META = /[;{}"'`\\#]/u;
const LUA_META = /[;$]/u;
const MAINTENANCE_DATETIME =
	/^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})[ T](?<hour>\d{2}):(?<minute>\d{2}):(?<second>\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?$/u;
const BANDWIDTH_LIMIT = /^\d{1,9}[kKmM]?$/u;
const QUERY_VALUE = /^[A-Za-z0-9\-._~!$&'()*+,=:@/?%[\]]*$/u;
const INDEX_FILE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/u;
// `$` is excluded: the custom-location template echoes the path into a
// `return 301` directive, where Nginx would expand it as a variable.
const LOCATION_PATH = /^\/[A-Za-z0-9._~!&'()*+,=:@/%-]*$/u;
const SINGLE_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/u;
const PUBLIC_FQDN =
	/^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/u;
const DNS_TIMEOUT_MS = 3000;
const NUMERIC_IPV4_LABEL = /^(?:0[xX][0-9A-Fa-f]+|[0-9]+)$/u;
const PRIVATE_RANGES = new Set([
	"loopback",
	"private",
	"linkLocal",
	"uniqueLocal",
	"carrierGradeNat",
	"reserved",
	"broadcast",
	"multicast",
	"unspecified",
]);

/**
 * @param {string} message
 * @returns {never}
 */
const fail = (message) => {
	throw new errs.ValidationError(message);
};

/**
 * @param {unknown} value
 * @param {string} label
 * @param {number} [maxLength]
 * @returns {string}
 */
const requireString = (value, label, maxLength = 2048) => {
	if (typeof value !== "string") {
		fail(`${label} must be a string of at most ${maxLength} characters`);
	}
	const text = /** @type {string} */ (value);
	if (text.length > maxLength) {
		fail(`${label} must be a string of at most ${maxLength} characters`);
	}
	if (CONTROL_OR_SPACE.test(text)) {
		fail(`${label} must not contain whitespace or control characters`);
	}
	return text;
};

/**
 * @param {Access | undefined | null} access
 * @param {string} label
 * @returns {Promise<void>}
 */
const requireAdmin = async (access, label) => {
	// Internal callers and legacy tests do not always expose a full Access
	// instance. Production access objects always provide isAdmin().
	if (typeof access?.isAdmin === "function" && !(await access.isAdmin())) {
		fail(`${label} requires administrator privileges`);
	}
};

/**
 * Strip a single trailing dot so `example.com.` is treated like `example.com`.
 * @param {string} value
 * @returns {string}
 */
const trimHostname = (value) => (value.endsWith(".") ? value.slice(0, -1) : value);

/**
 * @param {string} value
 * @returns {string}
 */
const ipRange = (value) => {
	const parsed = ipaddr.parse(value);
	if (parsed.kind() === "ipv6") {
		const ipv6 = /** @type {import("ipaddr.js").IPv6} */ (parsed);
		if (ipv6.isIPv4MappedAddress()) return ipv6.toIPv4Address().range();
	}
	return parsed.range();
};

/**
 * @param {string} value
 * @returns {boolean}
 */
const isPrivateAddress = (value) => PRIVATE_RANGES.has(ipRange(value));

/**
 * Reject shorthand/octal/hex IPv4 forms that getaddrinfo still resolves.
 * @param {string} value
 * @returns {boolean}
 */
const isAmbiguousIpv4Literal = (value) =>
	NUMERIC_IPV4_LABEL.test(value) || value.split(".").every((part) => NUMERIC_IPV4_LABEL.test(part));

/**
 * @param {string} host
 * @param {string} label
 * @returns {Promise<string[]>}
 */
const assertPublicResolution = async (host, label) => {
	/** @type {import("node:dns").LookupAddress[]} */
	let addresses = [];
	try {
		const options = /** @type {import("node:dns").LookupAllOptions & { signal?: AbortSignal }} */ ({
			all: true,
			verbatim: true,
			signal: AbortSignal.timeout(DNS_TIMEOUT_MS),
		});
		addresses = await lookupDns(host, options);
	} catch {
		fail(`${label} could not be resolved to a public address`);
	}
	if (!Array.isArray(addresses) || addresses.length === 0) {
		fail(`${label} could not be resolved to a public address`);
	}
	const publicAddresses = [];
	for (const { address } of addresses) {
		if (net.isIP(address) === 0 || isPrivateAddress(address)) {
			fail(`${label} resolves to a loopback, link-local, private or metadata address`);
		}
		publicAddresses.push(address);
	}
	return publicAddresses;
};

/**
 * @param {string} value
 * @returns {boolean}
 */
const isInternalName = (value) => {
	const host = value.toLowerCase();
	return (
		host === "localhost" ||
		host.endsWith(".localhost") ||
		host.endsWith(".local") ||
		host.endsWith(".internal") ||
		host.endsWith(".home.arpa") ||
		host === "metadata.google.internal"
	);
};

/**
 * Validate an upstream host. `allowPrivate` is true only for administrators:
 * delegated users may only point at public upstreams, never at loopback,
 * link-local/metadata, private networks, or the manager's own sockets.
 * @param {unknown} value
 * @param {UpstreamOptions} [options]
 * @returns {Promise<UpstreamResolution>}
 */
export const resolveUpstreamHost = async (value, { allowPrivate = false, label = "forward_host" } = {}) => {
	const hostValue = requireString(value, label, 253);
	if (hostValue.startsWith("unix:")) {
		if (!allowPrivate) {
			fail(`${label} must not use a unix socket for delegated users`);
		}
		if (!/^unix:\/[A-Za-z0-9._/-]+:$/u.test(hostValue) || hostValue.includes("..")) {
			fail(`${label} contains an invalid unix socket path`);
		}
		return { host: hostValue, addresses: null };
	}
	let bare = hostValue;
	if (bare.startsWith("[") && bare.endsWith("]")) {
		bare = bare.slice(1, -1);
		if (net.isIP(bare) !== 6) fail(`${label} must contain a valid IPv6 address inside brackets`);
	} else if (net.isIP(bare) === 6) {
		// A bare IPv6 literal is valid.
	} else if (bare.includes("://") || bare.includes("/") || bare.includes(":")) {
		fail(`${label} must be a hostname or IP address without a scheme, path or port`);
	}
	bare = trimHostname(bare);
	if (net.isIP(bare)) {
		if (bare === "0.0.0.0" || bare === "::") fail(`${label} must not be the unspecified address`);
		if (!allowPrivate && isPrivateAddress(bare)) {
			fail(`${label} must not point at a loopback, link-local, private or metadata address`);
		}
		return { host: bare, addresses: [bare] };
	}
	if (isAmbiguousIpv4Literal(bare)) {
		fail(`${label} contains an ambiguous IPv4 literal`);
	}
	const lower = bare.toLowerCase();
	if (lower === "localhost" || lower.endsWith(".localhost")) {
		fail(`${label} must not point at localhost`);
	}
	if (!allowPrivate) {
		if (isInternalName(lower)) fail(`${label} must not point at an internal name`);
		if (!PUBLIC_FQDN.test(lower)) {
			fail(`${label} must be a public fully-qualified hostname for delegated users`);
		}
		const addresses = await assertPublicResolution(lower, label);
		return { host: lower, addresses };
	}
	if (!SINGLE_LABEL.test(lower) && !PUBLIC_FQDN.test(lower)) {
		fail(`${label} is not a valid hostname or IP address`);
	}
	return { host: lower, addresses: null };
};

/**
 * Validate an upstream host and return the validated public addresses when delegated.
 * @param {unknown} value
 * @param {UpstreamOptions} [options]
 * @returns {Promise<string>}
 */
export const validateUpstreamHost = async (value, options = {}) => (await resolveUpstreamHost(value, options)).host;

/**
 * Validate a filesystem root used by `forward_scheme: "path"`.
 * @param {unknown} value
 * @param {{ allowPrivate?: boolean }} [options]
 * @returns {string}
 */
export const validateWebRoot = (value, { allowPrivate = false } = {}) => {
	const root = requireString(value, "forward_host", 4096);
	if (!root.startsWith("/")) fail("forward_host must be an absolute path in path mode");
	if (root.split("/").includes("..")) fail("forward_host must not contain '..' segments");
	if (NGINX_META.test(root) || LUA_META.test(root)) {
		fail("forward_host contains characters that are not allowed in an Nginx root");
	}
	const normalized = path.posix.normalize(root);
	if (normalized !== root && normalized !== `${root}/`) {
		fail("forward_host must be a normalized absolute path");
	}
	if (!allowPrivate) {
		const base = "/data/websites";
		if (normalized !== base && !normalized.startsWith(`${base}/`)) {
			fail(`forward_host must be below ${base}/ for delegated users`);
		}
	}
	return normalized;
};

/**
 * Validate a literal Nginx location path (no regex or modifier).
 * @param {unknown} value
 * @returns {string}
 */
export const validateLocationPath = (value) => {
	const location = requireString(value, "location path", 1024);
	if (!LOCATION_PATH.test(location)) {
		fail("location path must be a literal path beginning with '/' without regex or Nginx syntax");
	}
	if (location.split("/").includes("..")) fail("location path must not contain '..' segments");
	return location;
};

/**
 * Validate a query string appended via `set $args`.
 * @param {unknown} value
 * @returns {string | null | undefined}
 */
export const validateForwardQuery = (value) => {
	if (value === null || value === undefined || value === "") return /** @type {string | null | undefined} */ (value);
	const query = requireString(value, "forward_query", 4096);
	if (LUA_META.test(query) || !QUERY_VALUE.test(query)) {
		fail("forward_query contains characters that are not allowed in an Nginx query string");
	}
	return query;
};

/**
 * Validate the `index` directive value.
 * @param {unknown} value
 * @returns {string | null | undefined}
 */
export const validateIndexFile = (value) => {
	if (value === null || value === undefined || value === "") return /** @type {string | null | undefined} */ (value);
	const index = requireString(value, "index_file", 255);
	if (LUA_META.test(index) || !INDEX_FILE.test(index)) {
		fail("index_file must be a relative file path without '..' or Nginx syntax");
	}
	return index;
};

/**
 * Validate a bandwidth value accepted by the Lua limiter.
 * @param {unknown} value
 * @returns {string | null | undefined}
 */
export const validateBandwidthLimit = (value) => {
	if (value === null || value === undefined || value === "") return /** @type {string | null | undefined} */ (value);
	if (typeof value !== "string") {
		fail("bandwidth_limit must be a number followed by an optional k or m suffix");
	}
	const bandwidth = /** @type {string} */ (value);
	if (!BANDWIDTH_LIMIT.test(bandwidth)) {
		fail("bandwidth_limit must be a number followed by an optional k or m suffix");
	}
	return bandwidth;
};

/**
 * Repository URLs are locators, not credential stores. Embedded userinfo or
 * query tokens would otherwise be persisted and later leak through git-status,
 * audit metadata or support bundles. Tokens belong in `git_credentials`.
 * @param {unknown} value
 * @returns {string | null | undefined}
 */
export const validateGitRepositoryUrl = (value) => {
	if (value === null || value === undefined || value === "") return /** @type {string | null | undefined} */ (value);
	const repository = requireString(value, "git_repo_url", 2048);
	if (redactRepositoryUrl(repository) !== repository) {
		fail("git_repo_url must not contain embedded credentials; store the token in git_credentials");
	}
	return repository;
};

/**
 * The persisted rate-limit unit is interpolated into a Lua literal.
 * @param {unknown} value
 * @returns {"s" | "m" | null | undefined}
 */
export const validateAdvLimitReqUnit = (value) => {
	if (value === null || value === undefined) return /** @type {null | undefined} */ (value);
	if (value !== "s" && value !== "m") {
		fail("adv_limit_req_unit must be 's', 'm' or null");
	}
	return /** @type {"s" | "m"} */ (value);
};

/**
 * Maintenance timestamps are rendered inside an Nginx directive and an HTML
 * attribute. Accept only the two formats the UI and model already produce, so
 * quotes, semicolons, line breaks and Nginx variables can never reach a template.
 * @param {unknown} value
 * @param {string} label
 * @returns {string | null}
 */
export const validateMaintenanceDate = (value, label) => {
	if (value === null || value === undefined || value === "") return null;
	if (typeof value !== "string") {
		fail(`${label} must be a datetime string of at most 64 characters`);
	}
	const text = /** @type {string} */ (value);
	if (text.length > 64) {
		fail(`${label} must be a datetime string of at most 64 characters`);
	}
	const match = MAINTENANCE_DATETIME.exec(text);
	if (!match) {
		fail(`${label} must be an ISO-8601 or SQL datetime`);
	}
	const groups = /** @type {Record<string, string>} */ (match?.groups);
	const { year, month, day, hour, minute, second } = groups;
	const parts = [year, month, day, hour, minute, second].map(Number);
	const [y, m, d, h, mi, s] = parts;
	if (m < 1 || m > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) {
		fail(`${label} must be a valid calendar datetime`);
	}
	const date = new Date(Date.UTC(y, m - 1, d, h, mi, s));
	if (
		date.getUTCFullYear() !== y ||
		date.getUTCMonth() !== m - 1 ||
		date.getUTCDate() !== d ||
		date.getUTCHours() !== h ||
		date.getUTCMinutes() !== mi ||
		date.getUTCSeconds() !== s
	) {
		fail(`${label} must be a valid calendar datetime`);
	}
	const offset = text.match(/([+-])(\d{2}):(\d{2})$/u);
	if (
		offset &&
		(Number(offset[2]) > 14 || Number(offset[3]) > 59 || (Number(offset[2]) === 14 && Number(offset[3]) !== 0))
	) {
		fail(`${label} must contain a valid timezone offset`);
	}
	return text;
};

/**
 * Advanced Nginx configuration is an administrator-only expert feature.
 * @param {Access | undefined | null} access
 * @param {unknown} value
 * @param {string} [label]
 * @returns {Promise<unknown>}
 */
export const validateAdvancedConfig = async (access, value, label = "advanced_config") => {
	if (value === null || value === undefined || value === "") return value;
	if (typeof value !== "string") fail(`${label} must be a string`);
	const config = /** @type {string} */ (value);
	if (config.length > 64 * 1024) fail(`${label} is too large`);
	await requireAdmin(access, label);
	return config;
};

/**
 * Validate proxy-host fields before any write. Only fields present in `data`
 * are validated, except for cross-field checks that need the merged result.
 * @param {Access | undefined | null} access
 * @param {HostInput} [data]
 * @param {HostInput} [existing]
 * @returns {Promise<void>}
 */
export const validateProxyHostFields = async (access, data = {}, existing = {}) => {
	const allowPrivate = typeof access?.isAdmin !== "function" || (await access.isAdmin());
	const merged = /** @type {HostInput} */ ({ ...existing, ...data });

	if (Object.hasOwn(data, "advanced_config")) {
		await validateAdvancedConfig(access, data.advanced_config);
	}
	if (Object.hasOwn(data, "bandwidth_limit")) validateBandwidthLimit(data.bandwidth_limit);
	if (Object.hasOwn(data, "adv_limit_req_unit")) validateAdvLimitReqUnit(data.adv_limit_req_unit);
	if (Object.hasOwn(data, "maintenance_start")) validateMaintenanceDate(data.maintenance_start, "maintenance_start");
	if (Object.hasOwn(data, "maintenance_end")) validateMaintenanceDate(data.maintenance_end, "maintenance_end");
	if (Object.hasOwn(data, "git_repo_url")) validateGitRepositoryUrl(data.git_repo_url);
	if (Object.hasOwn(data, "forward_query")) validateForwardQuery(data.forward_query);
	if (Object.hasOwn(data, "index_file")) validateIndexFile(data.index_file);
	if (Object.hasOwn(data, "forward_path") && data.forward_path) {
		requireString(data.forward_path, "forward_path", 4096);
		if (LUA_META.test(data.forward_path) || NGINX_META.test(data.forward_path)) {
			fail("forward_path contains characters that are not allowed");
		}
	}

	if (Object.hasOwn(data, "locations") && data.locations !== undefined) {
		if (!Array.isArray(data.locations)) fail("locations must be an array");
		for (const [index, location] of data.locations.entries()) {
			if (!location || typeof location !== "object") fail(`locations[${index}] must be an object`);
			if (location.path !== undefined) validateLocationPath(location.path);
			if (location.forward_query !== undefined) validateForwardQuery(location.forward_query);
			if (location.forward_host !== undefined) {
				if (location.forward_scheme === "path") {
					await requireAdmin(access, "path forwarding");
					validateWebRoot(location.forward_host, { allowPrivate });
				} else {
					await validateUpstreamHost(location.forward_host, {
						allowPrivate,
						label: `locations[${index}].forward_host`,
					});
				}
			}
			if (location.advanced_config !== undefined) {
				await validateAdvancedConfig(access, location.advanced_config, `locations[${index}].advanced_config`);
			}
		}
	}

	const touchesRouting =
		Object.hasOwn(data, "forward_scheme") ||
		Object.hasOwn(data, "forward_host") ||
		Object.hasOwn(data, "certificate_id") ||
		Object.hasOwn(data, "ssl_forced") ||
		Object.hasOwn(data, "terminal_host") ||
		Object.hasOwn(data, "terminal_port");
	if (!touchesRouting) return;

	const scheme = merged.forward_scheme;
	const host = /** @type {string} */ (merged.forward_host);
	if (!scheme || host === undefined || host === null || host === "") return;

	if (scheme === "path") {
		await requireAdmin(access, "path forwarding");
		validateWebRoot(host, { allowPrivate });
	} else if (scheme === "http" || scheme === "https" || scheme === "grpc" || scheme === "grpcs") {
		if (host.startsWith("/")) fail("forward_host must be a hostname or IP address for this scheme");
		await validateUpstreamHost(host, { allowPrivate });
	} else if (scheme === "terminal") {
		await validateUpstreamHost(host, { allowPrivate });
		const terminalHost = /** @type {string} */ (merged.terminal_host);
		if (terminalHost !== undefined && terminalHost !== null && terminalHost !== "") {
			await validateUpstreamHost(terminalHost, { allowPrivate, label: "terminal_host" });
		}
		if (!merged.ssl_forced || (!merged.certificate_id && merged.certificate_id !== "new")) {
			fail("terminal hosts must use TLS (ssl_forced) with a certificate");
		}
	}
};

/**
 * Validate redirection-host fields before a write.
 * @param {Access | undefined | null} access
 * @param {HostInput} [data]
 * @returns {Promise<void>}
 */
export const validateRedirectionHostFields = async (access, data = {}) => {
	if (Object.hasOwn(data, "advanced_config")) await validateAdvancedConfig(access, data.advanced_config);
	if (data.forward_domain_name !== undefined) {
		const name = requireString(data.forward_domain_name, "forward_domain_name", 253);
		if (name.startsWith("unix:")) {
			fail("forward_domain_name must not use a unix socket");
		}
		if (name.includes("://") || name.includes("/") || (name.includes(":") && net.isIP(name) !== 6)) {
			fail("forward_domain_name must be a hostname or IP address without a scheme or path");
		}
		await validateUpstreamHost(name, { allowPrivate: true, label: "forward_domain_name" });
	}
};

/**
 * Validate dead-host fields before a write.
 * @param {Access | undefined | null} access
 * @param {HostInput} [data]
 * @returns {Promise<void>}
 */
export const validateDeadHostFields = async (access, data = {}) => {
	if (Object.hasOwn(data, "advanced_config")) await validateAdvancedConfig(access, data.advanced_config);
};

/**
 * Validate stream-host fields before a write.
 * @param {Access | undefined | null} access
 * @param {HostInput} [data]
 * @returns {Promise<void>}
 */
export const validateStreamHostFields = async (access, data = {}) => {
	const allowPrivate = typeof access?.isAdmin !== "function" || (await access.isAdmin());
	if (data.forwarding_host !== undefined) {
		await validateUpstreamHost(data.forwarding_host, { allowPrivate, label: "forwarding_host" });
	}
	if (data.forwarding_port !== undefined && data.forwarding_port !== null && data.forwarding_port !== "") {
		const port = Number(data.forwarding_port);
		if (!Number.isInteger(port) || port < 1 || port > 65535)
			fail("forwarding_port must be an integer between 1 and 65535");
	}
	if (Object.hasOwn(data, "advanced_config")) await validateAdvancedConfig(access, data.advanced_config);
};

export default {
	validateAdvancedConfig,
	validateBandwidthLimit,
	validateDeadHostFields,
	validateForwardQuery,
	validateIndexFile,
	validateLocationPath,
	validateMaintenanceDate,
	validateProxyHostFields,
	validateRedirectionHostFields,
	validateStreamHostFields,
	validateUpstreamHost,
	validateWebRoot,
};
