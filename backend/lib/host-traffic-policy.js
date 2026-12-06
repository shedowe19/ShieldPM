import { isIP } from "node:net";
import errs from "./error.js";
import { validateAdvLimitReqUnit, validateMaintenanceDate, validateUpstreamHost } from "./host-input.js";

/** @typedef {import("./types.js").Access} Access */
/** @typedef {Record<string, unknown>} JsonObject */
/**
 * @typedef {Object} HostLike
 * @property {string} [forward_scheme]
 * @property {string} [forward_host]
 * @property {string} [advanced_config]
 * @property {boolean | number} [caching_enabled]
 * @property {number} [id]
 * @property {unknown} [meta]
 */
/**
 * @typedef {Object} PoolTarget
 * @property {string} id
 * @property {string} label
 * @property {string} host
 * @property {number} port
 * @property {number} weight
 * @property {boolean} backup
 * @property {number} max_fails
 * @property {number} fail_timeout
 */
/**
 * @typedef {Object} UpstreamPool
 * @property {boolean} enabled
 * @property {PoolTarget[]} targets
 * @property {number} connect_timeout
 * @property {number} read_timeout
 * @property {boolean} tls_verify
 * @property {string} [host_header]
 * @property {string} [tls_server_name]
 */
/**
 * @typedef {Object} CachePolicy
 * @property {boolean} enabled
 * @property {number} ttl_seconds
 * @property {number} max_size_mb
 * @property {number} inactive_seconds
 * @property {boolean} assets_only
 * @property {string} cache_key
 * @property {{ path: string, ttl_seconds: number }[]} routes
 */

/**
 * @param {unknown} value
 * @returns {value is JsonObject}
 */
const object = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * @param {unknown} value
 * @returns {JsonObject}
 */
const metadata = (value) => {
	let result = value;
	for (let depth = 0; depth < 2 && typeof result === "string"; depth++) {
		try {
			result = JSON.parse(result);
		} catch {
			return {};
		}
	}
	return object(result) ? result : {};
};
/**
 * @param {unknown} value
 * @param {number} fallback
 * @param {number} minimum
 * @param {number} maximum
 * @param {string} field
 * @returns {number}
 */
const integer = (value, fallback, minimum, maximum, field) => {
	const result = value === undefined ? fallback : value;
	if (typeof result !== "number" || !Number.isInteger(result) || result < minimum || result > maximum) {
		throw new errs.ValidationError(`${field} must be an integer between ${minimum} and ${maximum}`);
	}
	return result;
};
/**
 * @param {unknown} value
 * @param {boolean} fallback
 * @param {string} field
 * @returns {boolean}
 */
const flag = (value, fallback, field) => {
	if (value !== undefined && typeof value !== "boolean") throw new errs.ValidationError(`${field} must be a boolean`);
	return typeof value === "boolean" ? value : fallback;
};
/**
 * @param {unknown} value
 * @param {string} field
 * @returns {string}
 */
const hostname = (value, field) => {
	if (typeof value !== "string") throw new errs.ValidationError(`${field} must be a hostname or IP address`);
	const normalized = value.startsWith("[") && value.endsWith("]") ? value.slice(1, -1) : value;
	if (isIP(normalized)) return normalized;
	if (
		normalized.length > 253 ||
		!/^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(normalized) ||
		normalized.split(".").some((part) => !part || part.length > 63 || part.startsWith("-") || part.endsWith("-"))
	) {
		throw new errs.ValidationError(`${field} must be a hostname or IP address without a URL or path`);
	}
	return normalized.toLowerCase();
};
/**
 * @param {unknown} value
 * @param {string[]} allowed
 * @param {string} field
 */
const keys = (value, allowed, field) => {
	if (!object(value) || Object.keys(value).some((key) => !allowed.includes(key))) {
		throw new errs.ValidationError(`Invalid ${field} settings`);
	}
};
/**
 * @param {HostLike} host
 * @param {string} label
 */
const supported = (host, label) => {
	if (!host.forward_scheme || !["http", "https"].includes(host.forward_scheme))
		throw new errs.ValidationError(`${label} requires an HTTP or HTTPS proxy host`);
};

/**
 * Validate bounded structured pool settings; never accept Nginx source text.
 * @param {unknown} value
 * @param {HostLike} host
 * @returns {UpstreamPool | null}
 */
export function normalizeUpstreamPool(value, host) {
	if (value === undefined || value === null) return null;
	keys(
		value,
		["enabled", "targets", "connect_timeout", "read_timeout", "host_header", "tls_server_name", "tls_verify"],
		"upstream pool",
	);
	const source = /** @type {JsonObject} */ (value);
	const enabled = flag(source.enabled, false, "Pool enabled");
	/** @type {UpstreamPool} */
	const result = {
		enabled,
		targets: [],
		connect_timeout: integer(source.connect_timeout, 5, 1, 60, "Connect timeout"),
		read_timeout: integer(source.read_timeout, 60, 1, 600, "Read timeout"),
		tls_verify: flag(source.tls_verify, true, "TLS verification"),
	};
	if (source.host_header) result.host_header = hostname(source.host_header, "Host header");
	if (source.tls_server_name) result.tls_server_name = hostname(source.tls_server_name, "TLS server name");
	if (source.targets !== undefined && !Array.isArray(source.targets))
		throw new errs.ValidationError("Pool targets must be an array");
	const rawTargets = Array.isArray(source.targets) ? source.targets : [];
	if (rawTargets.length > 16) throw new errs.ValidationError("An upstream pool supports at most 16 targets");
	const ids = new Set();
	const addresses = new Set();
	for (const rawTarget of rawTargets) {
		const target = /** @type {JsonObject} */ (rawTarget);
		keys(
			target,
			["id", "label", "host", "port", "weight", "backup", "max_fails", "fail_timeout"],
			"upstream target",
		);
		const id = target.id;
		if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(id) || ids.has(id))
			throw new errs.ValidationError(
				"Pool target IDs must be unique and contain only letters, digits, underscores or hyphens",
			);
		ids.add(id);
		if (target.label !== undefined && (typeof target.label !== "string" || target.label.length > 80))
			throw new errs.ValidationError("Pool target label must be at most 80 characters");
		/** @type {PoolTarget} */
		const item = {
			id,
			label: typeof target.label === "string" && target.label ? target.label : id,
			host: hostname(target.host, "Upstream host"),
			port: integer(target.port, 80, 1, 65535, "Upstream port"),
			weight: integer(target.weight, 1, 1, 1000, "Upstream weight"),
			backup: flag(target.backup, false, "Backup target"),
			max_fails: integer(target.max_fails, 1, 1, 10, "Failure threshold"),
			fail_timeout: integer(target.fail_timeout, 10, 1, 300, "Failure timeout"),
		};
		const address = `${item.host}:${item.port}`;
		if (addresses.has(address)) throw new errs.ValidationError("Pool targets must use distinct addresses");
		addresses.add(address);
		result.targets.push(item);
	}
	if (enabled) {
		supported(host, "Upstream pools");
		if (!result.targets.some((target) => !target.backup))
			throw new errs.ValidationError("An enabled pool needs at least one primary target");
		if (host.forward_host?.includes("/") || host.advanced_config?.trim())
			throw new errs.ValidationError(
				"Upstream pools require an origin without a path and no custom advanced Nginx configuration",
			);
	}
	return result;
}

/**
 * Apply the same upstream boundary to every pool address. Delegated users may
 * only keep public targets; administrators retain private upstreams.
 * @param {UpstreamPool | null} pool
 * @param {{ allowPrivate?: boolean, label?: string }} [options]
 * @returns {Promise<void>}
 */
export async function validateUpstreamPoolPolicy(pool, { allowPrivate = false, label = "upstream pool" } = {}) {
	if (!pool) return;
	for (const [index, target] of (pool.targets || []).entries()) {
		await validateUpstreamHost(target.host, {
			allowPrivate,
			label: `${label} targets[${index}]`,
		});
	}
	if (pool.host_header) {
		await validateUpstreamHost(pool.host_header, { allowPrivate, label: `${label} host header` });
	}
	if (pool.tls_server_name) {
		await validateUpstreamHost(pool.tls_server_name, { allowPrivate, label: `${label} TLS server name` });
	}
}

/**
 * Normalize per-route cache TTLs, including the legacy Cache Assets switch.
 * @param {unknown} value
 * @param {HostLike} host
 * @returns {CachePolicy | null}
 */
export function normalizeCachePolicy(value, host) {
	if (value === null) return null;
	if (value === undefined && !host.caching_enabled) return null;
	const candidate = value ?? { enabled: ["http", "https"].includes(host.forward_scheme || ""), assets_only: true };
	keys(
		candidate,
		["enabled", "ttl_seconds", "max_size_mb", "inactive_seconds", "assets_only", "cache_key", "routes"],
		"cache policy",
	);
	const source = /** @type {JsonObject} */ (candidate);
	const cacheKey = /** @type {string} */ (source.cache_key ?? "uri");
	/** @type {CachePolicy} */
	const result = {
		enabled: flag(source.enabled, false, "Cache enabled"),
		ttl_seconds: integer(source.ttl_seconds, 3600, 1, 86400, "Cache TTL"),
		max_size_mb: integer(source.max_size_mb, 256, 16, 10240, "Cache size"),
		inactive_seconds: integer(source.inactive_seconds, 86400, 60, 604800, "Cache inactivity"),
		assets_only: flag(source.assets_only, true, "Assets only"),
		cache_key: cacheKey,
		routes: [],
	};
	if (!["uri", "uri_ignore_query"].includes(result.cache_key))
		throw new errs.ValidationError("Invalid cache key mode");
	if (result.cache_key === "uri_ignore_query" && !result.assets_only)
		throw new errs.ValidationError("Ignoring query parameters requires static-assets-only caching");
	const routes = source.routes ?? [{ path: "/", ttl_seconds: result.ttl_seconds }];
	if (!Array.isArray(routes) || routes.length < 1 || routes.length > 16)
		throw new errs.ValidationError("Cache needs between 1 and 16 routes");
	const paths = new Set();
	for (const rawRoute of routes) {
		const route = /** @type {JsonObject} */ (rawRoute);
		keys(route, ["path", "ttl_seconds"], "cache route");
		const routePath = route.path;
		if (
			typeof routePath !== "string" ||
			routePath.length > 256 ||
			!/^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(routePath) ||
			routePath.split("/").some((part) => part === "." || part === "..") ||
			routePath.startsWith("/.well-known/") ||
			routePath.startsWith("/remote.php/") ||
			paths.has(routePath)
		)
			throw new errs.ValidationError("Cache route prefixes must be unique absolute directory paths");
		paths.add(routePath);
		result.routes.push({
			path: routePath,
			ttl_seconds: integer(route.ttl_seconds, result.ttl_seconds, 1, 86400, "Route TTL"),
		});
	}
	if (result.enabled) {
		supported(host, "Response caching");
		if (value !== undefined && host.advanced_config?.trim())
			throw new errs.ValidationError("Managed caching requires no custom advanced Nginx configuration");
	}
	return result;
}

/**
 * Preserve unrelated metadata during partial writes and validate all managed traffic settings.
 * @param {Access | undefined | null} access
 * @param {JsonObject} data
 * @param {JsonObject} [previous]
 * @returns {Promise<JsonObject>}
 */
export async function validateHostTrafficPolicy(access, data, previous = {}) {
	const allowPrivate = typeof access?.isAdmin !== "function" || (await access.isAdmin());
	/** @type {JsonObject} */
	const meta = { ...metadata(previous.meta), ...metadata(data.meta) };
	const host = /** @type {HostLike} */ ({ ...previous, ...data, meta });
	// GitOps imports and revision snapshots bypass validateProxyHostFields, but
	// still reach the Nginx maintenance template.
	if (Object.hasOwn(data, "maintenance_start")) validateMaintenanceDate(data.maintenance_start, "maintenance_start");
	if (Object.hasOwn(data, "maintenance_end")) validateMaintenanceDate(data.maintenance_end, "maintenance_end");
	if (Object.hasOwn(data, "adv_limit_req_unit")) validateAdvLimitReqUnit(data.adv_limit_req_unit);
	if (meta.waf_ruleset === undefined)
		meta.waf_ruleset = previous.id ? (previous.caching_enabled ? "crs" : "base") : "crs";
	if (typeof meta.waf_ruleset !== "string" || !["base", "crs"].includes(meta.waf_ruleset))
		throw new errs.ValidationError("Invalid WAF ruleset");
	if (meta.upstream_pool !== undefined) {
		const pool = normalizeUpstreamPool(meta.upstream_pool, host);
		meta.upstream_pool = pool;
		await validateUpstreamPoolPolicy(pool, { allowPrivate });
	}
	if (meta.cache_policy !== undefined) meta.cache_policy = normalizeCachePolicy(meta.cache_policy, host);
	// Also validate the legacy flag without silently changing unrelated metadata.
	if (host.caching_enabled && meta.cache_policy === undefined) {
		const legacyCache = normalizeCachePolicy(undefined, host);
		if (!legacyCache?.enabled) meta.cache_policy = legacyCache;
	}
	data.meta = meta;
	return data;
}
