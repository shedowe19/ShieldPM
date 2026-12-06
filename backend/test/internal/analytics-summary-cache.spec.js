import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	analyticCountFirst: vi.fn(),
	logKnexCalls: 0,
	proxyHostQuery: vi.fn(),
}));

vi.mock("../../models/proxy_host.js", () => ({ default: { query: mocks.proxyHostQuery } }));
vi.mock("../../models/analytic_count.js", () => ({
	default: {
		query: () => {
			const query = {
				andWhere: vi.fn(() => query),
				first: mocks.analyticCountFirst,
				sum: vi.fn(() => query),
				where: vi.fn(() => query),
			};
			return query;
		},
	},
}));
vi.mock("../../models/analytics_logs.js", () => ({
	default: {
		knex: () => (table) => {
			if (table === "analytics_logs") mocks.logKnexCalls++;
			const query = {
				andWhere: vi.fn(() => query),
				andWhereNot: vi.fn(() => query),
				count: vi.fn(() => query),
				groupBy: vi.fn(() => query),
				limit: vi.fn(() => Promise.resolve([])),
				orderBy: vi.fn(() => query),
				select: vi.fn(() => query),
				where: vi.fn(() => query),
				whereNotNull: vi.fn(() => query),
			};
			return query;
		},
	},
}));

import { AnalyticsService } from "../../internal/analytics.js";

const access = {
	can: vi.fn().mockResolvedValue({ roles: ["admin"] }),
	token: { getUserId: () => 1 },
};

const hostQuery = () => {
	const query = {
		andWhere: () => query,
		first: async () => ({ id: 7, owner_user_id: 1 }),
		where: () => query,
	};
	return query;
};

let service;

beforeEach(() => {
	mocks.logKnexCalls = 0;
	mocks.analyticCountFirst.mockReset().mockResolvedValue({ count: "12", s2xx: "9" });
	mocks.proxyHostQuery.mockReset().mockReturnValue(hostQuery());
	service = new AnalyticsService();
});

describe("analytics summary detail cache", () => {
	it("does not rescan top lists on every poll but keeps KPI totals fresh", async () => {
		const first = await service.getHostSummary(access, 7, "24h");
		const second = await service.getHostSummary(access, 7, "24h");

		expect(mocks.logKnexCalls).toBe(6);
		expect(mocks.analyticCountFirst).toHaveBeenCalledTimes(2);
		expect(second.detail_window.cached_at).toBe(first.detail_window.cached_at);
		expect(second.detail_window.cache_ttl_seconds).toBe(120);
		expect(second.detail_window.expires_at).toBe(first.detail_window.expires_at);
	});

	it("keeps the detail cache across an ingestion flush", async () => {
		await service.getHostSummary(access, 7, "24h");
		expect(service.summaryDetailCache.size).toBe(1);

		service.flushBatch = async () => undefined;
		service.getReadableOffset = () => 0;
		service.persistOffset = async () => undefined;
		await service.flush();

		expect(service.summaryDetailCache.size).toBe(1);
		await service.getHostSummary(access, 7, "24h");
		expect(mocks.logKnexCalls).toBe(6);
	});

	it("coalesces overlapping polls into one detail scan", async () => {
		await Promise.all([service.getHostSummary(access, 7, "24h"), service.getHostSummary(access, 7, "24h")]);

		expect(mocks.logKnexCalls).toBe(6);
		expect(mocks.analyticCountFirst).toHaveBeenCalledTimes(2);
	});

	it("rescans after the documented TTL expires", async () => {
		await service.getHostSummary(access, 7, "24h");
		const entry = service.summaryDetailCache.get("7:24h");
		entry.expiresAt = Date.now() - 1;

		await service.getHostSummary(access, 7, "24h");

		expect(mocks.logKnexCalls).toBe(12);
	});

	it("keys the cache by host and range", async () => {
		await service.getHostSummary(access, 7, "24h");
		await service.getHostSummary(access, 7, "1h");

		expect(mocks.logKnexCalls).toBe(12);
		expect(service.summaryDetailCache.size).toBe(2);
	});
});
