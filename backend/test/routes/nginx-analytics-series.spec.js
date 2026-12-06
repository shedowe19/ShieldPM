import knex from "knex";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	assertHostAccess: vi.fn(),
	database: null,
	routes: new Map(),
}));

vi.mock("express", () => ({
	default: {
		Router: () => ({
			get: (path, ...handlers) => {
				mocks.routes.set(path, handlers.at(-1));
			},
		}),
	},
}));
vi.mock("../../lib/express/jwt-decode.js", () => ({ default: () => () => undefined }));
vi.mock("../../internal/analytics.js", () => ({
	default: { assertHostAccess: mocks.assertHostAccess },
}));
vi.mock("../../internal/analytics-rollup.js", () => ({
	default: { getQueryCoveredFrom: () => null, getQueryCoveredThrough: () => null },
}));
vi.mock("../../models/analytic_count.js", () => ({
	default: {
		knex: () => mocks.database,
		query: () => {
			throw new Error("Per-host series must use the shared SQL grouping path");
		},
	},
}));

import "../../routes/nginx/analytics.js";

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
	// Start one minute inside the route's 24-hour window, aligned to a
	// five-minute boundary, so all 1,440 rows fall inside the request.
	const fiveMinutes = 5 * 60_000;
	const first = Math.ceil((Date.now() - 24 * 60 * 60_000 + 60_000) / fiveMinutes) * fiveMinutes;
	const rows = Array.from({ length: 1440 }, (_, minute) => ({
		bytes_sent: 100,
		proxy_host_id: 7,
		request_count: 1,
		status_code_2xx: 1,
		timestamp: new Date(first + minute * 60_000).toISOString(),
	}));
	await mocks.database.batchInsert("analytic_count", rows, 500);
});

afterAll(async () => {
	await mocks.database.destroy();
});

describe("per-host analytics series range", () => {
	it("returns 288 five-minute buckets for a 24-hour chart", async () => {
		const response = {
			json: vi.fn(),
			locals: { access: { can: vi.fn() } },
			status: vi.fn(),
		};
		response.status.mockReturnValue(response);

		await mocks.routes.get("/:hostId")({ params: { hostId: "7" }, query: { range: "24h" } }, response);

		expect(mocks.assertHostAccess).toHaveBeenCalledWith(response.locals.access, 7);
		const points = response.json.mock.calls[0][0];
		expect(points).toHaveLength(288);
		expect(points[0]).toMatchObject({ count: 5, timestamp: expect.any(String) });
		expect(response.status).not.toHaveBeenCalled();
	});
});
