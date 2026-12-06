import { sumAnalyticsRange } from "../lib/analytics-query.js";
import AnalyticCount from "../models/analytic_count.js";
import AnalyticsLogs from "../models/analytics_logs.js";

/**
 * Summary, top-list and recent-request view of the analytics service.
 *
 * The detail scans (six grouped queries plus the recent-request list) are
 * expensive and do not need to follow the 10 s ingestion flush, so they keep a
 * two-minute cache and coalesce overlapping polls. KPI totals stay per request
 * and are assembled together with the cached detail here.
 */

// Top lists and recent requests do not need to follow the 10 s ingestion
// flush. Keep them for two minutes; KPI totals are still queried per request.
export const SUMMARY_DETAIL_CACHE_TTL_MS = 120 * 1000;
const TOP_LIST_LIMIT = 10;
const RECENT_REQUEST_LIMIT = 20;

/**
 * @typedef {Object} SummaryDetail
 * @property {boolean} complete
 * @property {unknown[]} recent_requests
 * @property {string} since
 * @property {unknown[]} top_countries
 * @property {unknown[]} top_ips
 * @property {unknown[]} top_paths
 * @property {unknown[]} top_referers
 * @property {unknown[]} top_user_agents
 * @property {string} until
 */

/**
 * @typedef {Object} SummaryDetailEntry
 * @property {number} cachedAt
 * @property {number} expiresAt
 * @property {SummaryDetail} value
 */

/**
 * @typedef {Object} AnalyticsPlan
 * @property {{ fromIso: string, toIso: string, toInclusive: boolean } | null} hourly
 * @property {{ fromIso: string, toIso: string, toInclusive: boolean }[]} minute
 */

/**
 * @typedef {Object} SummaryNumbers
 * @property {number} count
 * @property {number} status_2xx
 * @property {number} status_3xx
 * @property {number} status_4xx
 * @property {number} status_5xx
 */

/**
 * @param {unknown} obj
 * @param {string[]} keys
 * @returns {number}
 */
const getNumber = (obj, keys) => {
	const source = /** @type {Record<string, unknown>} */ (obj || {});
	for (const key of keys) {
		if (source[key] !== undefined && source[key] !== null) return Number(source[key]);
	}
	return 0;
};

/**
 * Owns the cached top-list/recent-request detail and the per-request KPI totals.
 */
export class AnalyticsSummary {
	constructor() {
		/** @type {Map<string, SummaryDetailEntry>} */
		this.detailCache = new Map();
		/** @type {Map<string, Promise<SummaryDetailEntry>>} */
		this.detailInflight = new Map();
	}

	/**
	 * Drop expired detail entries without touching in-flight scans.
	 * @param {number} [now]
	 */
	pruneDetailCache(now = Date.now()) {
		for (const [key, entry] of this.detailCache) {
			if (entry.expiresAt <= now) this.detailCache.delete(key);
		}
	}

	/**
	 * Run the grouped detail scans for one host and window.
	 * @param {number} hostId
	 * @param {string} detailSinceIso
	 * @param {string} untilIso
	 * @param {boolean} detailComplete
	 * @returns {Promise<SummaryDetail>}
	 */
	loadDetail(hostId, detailSinceIso, untilIso, detailComplete) {
		const knex = AnalyticsLogs.knex();
		return Promise.all([
			// Top Countries
			knex("analytics_logs")
				.select("country_code")
				.count("* as count")
				.where("host_id", hostId)
				.andWhere("time", ">=", detailSinceIso)
				.groupBy("country_code")
				.orderBy("count", "desc")
				.limit(TOP_LIST_LIMIT),

			// Top IPs
			knex("analytics_logs")
				.select("ip", "country_code")
				.count("* as count")
				.where("host_id", hostId)
				.andWhere("time", ">=", detailSinceIso)
				.groupBy("ip", "country_code")
				.orderBy("count", "desc")
				.limit(TOP_LIST_LIMIT),

			// Top Referrers
			knex("analytics_logs")
				.select("referer")
				.count("* as count")
				.where("host_id", hostId)
				.andWhere("time", ">=", detailSinceIso)
				.whereNotNull("referer")
				.andWhereNot("referer", "-")
				.groupBy("referer")
				.orderBy("count", "desc")
				.limit(TOP_LIST_LIMIT),

			// Top UAs
			knex("analytics_logs")
				.select("user_agent")
				.count("* as count")
				.where("host_id", hostId)
				.andWhere("time", ">=", detailSinceIso)
				.groupBy("user_agent")
				.orderBy("count", "desc")
				.limit(TOP_LIST_LIMIT),

			// Top Paths
			knex("analytics_logs")
				.select("path")
				.count("* as count")
				.where("host_id", hostId)
				.andWhere("time", ">=", detailSinceIso)
				.groupBy("path")
				.orderBy("count", "desc")
				.limit(TOP_LIST_LIMIT),

			// Recent 20 requests
			knex("analytics_logs")
				.select("*")
				.where("host_id", hostId)
				.andWhere("time", ">=", detailSinceIso)
				.orderBy("time", "desc")
				.limit(RECENT_REQUEST_LIMIT),
		]).then(([topCountries, topIps, topReferers, topUserAgents, topPaths, recent]) => ({
			complete: detailComplete,
			recent_requests: recent,
			since: detailSinceIso,
			top_countries: topCountries,
			top_ips: topIps,
			top_paths: topPaths,
			top_referers: topReferers,
			top_user_agents: topUserAgents,
			until: untilIso,
		}));
	}

	/**
	 * Return the cached detail or start one shared scan for overlapping polls.
	 * @param {number} hostId
	 * @param {string} range
	 * @param {string} detailSinceIso
	 * @param {string} untilIso
	 * @param {boolean} detailComplete
	 * @returns {Promise<SummaryDetailEntry>}
	 */
	async getDetail(hostId, range, detailSinceIso, untilIso, detailComplete) {
		const cacheKey = `${hostId}:${range}`;
		const now = Date.now();
		const cached = this.detailCache.get(cacheKey);
		if (cached && cached.expiresAt > now) return cached;

		this.pruneDetailCache(now);
		const inflight = this.detailInflight.get(cacheKey);
		if (inflight) return inflight;

		const pending = this.loadDetail(hostId, detailSinceIso, untilIso, detailComplete)
			.then((value) => {
				const entry = {
					cachedAt: Date.now(),
					expiresAt: Date.now() + SUMMARY_DETAIL_CACHE_TTL_MS,
					value,
				};
				this.detailCache.set(cacheKey, entry);
				return entry;
			})
			.finally(() => {
				this.detailInflight.delete(cacheKey);
			});
		this.detailInflight.set(cacheKey, pending);
		return pending;
	}

	/**
	 * KPI totals stay per request; the hourly rollup is used when it covers the
	 * whole window.
	 * @param {number} hostId
	 * @param {string} sinceIso
	 * @param {AnalyticsPlan} plan
	 * @returns {Promise<Record<string, unknown>>}
	 */
	async loadTotals(hostId, sinceIso, plan) {
		if (plan.hourly) {
			const knex = AnalyticsLogs.knex();
			const totals = await sumAnalyticsRange(knex, plan, { hostId });
			return {
				count: totals.count,
				s2xx: totals.s2xx,
				s3xx: totals.s3xx,
				s4xx: totals.s4xx,
				s5xx: totals.s5xx,
			};
		}
		const result = await AnalyticCount.query()
			.where("proxy_host_id", hostId)
			.andWhere("timestamp", ">=", sinceIso)
			.sum("request_count as count")
			.sum("status_code_2xx as s2xx")
			.sum("status_code_3xx as s3xx")
			.sum("status_code_4xx as s4xx")
			.sum("status_code_5xx as s5xx")
			.first();
		return /** @type {Record<string, unknown>} */ (result || {});
	}
}

/**
 * Assemble the host summary response from cached detail and fresh KPI totals.
 * @param {AnalyticsSummary} summary
 * @param {Object} params
 * @param {number} params.hostId
 * @param {string} params.range
 * @param {string} params.resolution
 * @param {string} params.sinceIso
 * @param {string} params.untilIso
 * @param {string} params.detailSinceIso
 * @param {boolean} params.detailComplete
 * @param {number} params.detailRetentionHours
 * @param {AnalyticsPlan} params.plan
 * @returns {Promise<Record<string, unknown>>}
 */
export async function buildAnalyticsSummary(summary, params) {
	const {
		hostId,
		range,
		resolution,
		sinceIso,
		untilIso,
		detailSinceIso,
		detailComplete,
		detailRetentionHours,
		plan,
	} = params;

	const [detail, resultTotals] = await Promise.all([
		summary.getDetail(hostId, range, detailSinceIso, untilIso, detailComplete),
		summary.loadTotals(hostId, sinceIso, plan),
	]);

	const totals = resultTotals || {};
	/** @type {SummaryNumbers} */
	const stats = {
		count: getNumber(totals, ["count", "COUNT", "request_count"]),
		status_2xx: getNumber(totals, ["s2xx", "S2XX", "status_code_2xx"]),
		status_3xx: getNumber(totals, ["s3xx", "S3XX", "status_code_3xx"]),
		status_4xx: getNumber(totals, ["s4xx", "S4XX", "status_code_4xx"]),
		status_5xx: getNumber(totals, ["s5xx", "S5XX", "status_code_5xx"]),
	};

	return {
		range,
		since: sinceIso,
		stats,
		kpi_window: {
			range,
			resolution,
			rollup: Boolean(plan.hourly),
			since: sinceIso,
			source: "aggregates",
			until: untilIso,
		},
		detail_window: {
			cache_ttl_seconds: Math.round(SUMMARY_DETAIL_CACHE_TTL_MS / 1000),
			cached_at: new Date(detail.cachedAt).toISOString(),
			complete: detail.value.complete,
			expires_at: new Date(detail.expiresAt).toISOString(),
			range,
			retention_hours: detailRetentionHours,
			since: detail.value.since,
			source: "details",
			until: detail.value.until,
		},
		top_countries: detail.value.top_countries,
		top_ips: detail.value.top_ips,
		top_referers: detail.value.top_referers,
		top_user_agents: detail.value.top_user_agents,
		top_paths: detail.value.top_paths,
		recent_requests: detail.value.recent_requests,
	};
}
