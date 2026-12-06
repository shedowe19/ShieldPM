import knex from "knex";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	database: null,
	middlewares: [],
	proxyHostQuery: vi.fn(),
	routes: new Map(),
}));

vi.mock("express", () => ({
	default: {
		Router: () => {
			const router = {
				get: (path, handler) => {
					mocks.routes.set(path, handler);
					return router;
				},
				use: (middleware) => {
					mocks.middlewares.push(middleware);
					return router;
				},
			};
			return router;
		},
	},
}));

vi.mock("systeminformation", () => ({ default: { networkStats: vi.fn() } }));
vi.mock("../../lib/config.js", () => ({ isMysql: vi.fn(), isPostgres: vi.fn(), isSqlite: vi.fn() }));
vi.mock("../../lib/express/jwt-decode.js", () => ({ default: () => () => undefined }));
vi.mock("../../internal/analytics.js", () => ({ default: { detailRetentionHours: 24, getStatus: () => ({}) } }));
vi.mock("../../internal/analytics-rollup.js", () => ({
	default: { getQueryCoveredFrom: () => null, getQueryCoveredThrough: () => null },
}));
vi.mock("../../models/analytic_count.js", () => ({
	default: {
		knex: () => mocks.database,
		query: () => {
			throw new Error("The global series endpoint must group in SQL, not load rows through the model");
		},
	},
}));
vi.mock("../../models/analytics_logs.js", () => ({ default: { query: vi.fn() } }));
vi.mock("../../models/proxy_host.js", () => ({ default: { query: mocks.proxyHostQuery } }));

import "../../routes/analytics.js";

const start = "2026-12-05T00:00:00.000Z";
const end = "2026-12-06T00:00:00.000Z";

const createResponse = () => {
	const response = {
		json: vi.fn(),
		locals: {
			access: { can: vi.fn().mockResolvedValue({ roles: ["admin"] }), token: { getUserId: () => 1 } },
			analyticsPermission: { roles: ["admin"] },
		},
		set: vi.fn(),
		status: vi.fn(),
	};
	response.status.mockReturnValue(response);
	return response;
};

beforeAll(async () => {
	mocks.database = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	await mocks.database.schema.createTable("analytic_count", (table) => {
		table.increments("id");
		table.integer("proxy_host_id");
		table.string("timestamp").notNullable();
		table.integer("status_code_2xx").defaultTo(0);
		table.integer("status_code_3xx").defaultTo(0);
		table.integer("status_code_4xx").defaultTo(0);
		table.integer("status_code_5xx").defaultTo(0);
		table.bigInteger("bytes_sent").defaultTo(0);
		table.integer("request_count").defaultTo(0);
	});
	const base = Date.parse(start);
	const rows = [];
	for (const [hostId, count] of [
		[1, 3],
		[2, 4],
	]) {
		for (let minute = 0; minute < 1440; minute++) {
			rows.push({
				bytes_sent: 100,
				proxy_host_id: hostId,
				request_count: count,
				status_code_2xx: count,
				timestamp: new Date(base + minute * 60_000).toISOString(),
			});
		}
	}
	await mocks.database.batchInsert("analytic_count", rows, 500);
});

afterAll(async () => {
	await mocks.database.destroy();
});

beforeEach(() => {
	mocks.proxyHostQuery.mockReset();
});

describe("global analytics series route", () => {
	it("returns SQL-grouped minute buckets instead of every host row", async () => {
		const response = createResponse();

		await mocks.routes.get("/series")({ query: { end, start } }, response);

		const points = response.json.mock.calls[0][0];
		expect(points).toHaveLength(1440);
		expect(points[0]).toMatchObject({ count: 7, s2xx: 7, timestamp: start });
		expect(points.at(-1)).toMatchObject({ count: 7, timestamp: "2026-12-05T23:59:00.000Z" });
		expect(response.status).not.toHaveBeenCalled();
	});

	it("rejects ranges longer than 31 days before touching the database", async () => {
		const response = createResponse();

		await mocks.routes.get("/series")(
			{ query: { end: "2026-12-06T00:00:00.000Z", start: "2026-11-01T00:00:00.000Z" } },
			response,
		);

		expect(response.status).toHaveBeenCalledWith(400);
		expect(response.json).toHaveBeenCalledWith({ error: "Time series range is limited to 31 days" });
	});

	it("rejects invalid or inverted timestamps", async () => {
		const response = createResponse();

		await mocks.routes.get("/series")({ query: { end: start, start: end } }, response);

		expect(response.status).toHaveBeenCalledWith(400);
		expect(response.json).toHaveBeenCalledWith({ error: "start and end must be a valid ascending time range" });
	});
});
