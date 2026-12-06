import knex from "knex";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../logger.js", () => ({ migrate: { info: vi.fn(), warn: vi.fn() } }));

import { down, up } from "../../migrations/20261206092000_add_access_list_id_indexes.js";

const indexNames = async (database, table) => {
	const rows = await database.raw(`PRAGMA index_list('${table}')`);
	return rows.map((row) => row.name);
};

let database;

beforeEach(async () => {
	database = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	await database.schema.createTable("access_list", (table) => table.increments("id"));
	await database.schema.createTable("proxy_host", (table) => {
		table.increments("id");
		table.integer("access_list_id").defaultTo(0);
	});
	await database.schema.createTable("access_list_auth", (table) => {
		table.increments("id");
		table.integer("access_list_id");
	});
	await database.schema.createTable("access_list_client", (table) => {
		table.increments("id");
		table.integer("access_list_id");
	});
});

afterEach(async () => {
	await database.destroy();
});

describe("access list id index migration", () => {
	it("creates the counts indexes for every child table", async () => {
		await up(database);

		expect(await indexNames(database, "access_list_auth")).toContain("idx_access_list_auth_access_list_id");
		expect(await indexNames(database, "access_list_client")).toContain("idx_access_list_client_access_list_id");
		expect(await indexNames(database, "proxy_host")).toContain("idx_proxy_host_access_list_id");
	});

	it("uses the index for per-list counts", async () => {
		await up(database);
		const plan = await database.raw(
			"EXPLAIN QUERY PLAN SELECT COUNT(*) FROM access_list_client WHERE access_list_id = 1",
		);
		expect(plan.map((row) => row.detail).join("\n")).toMatch(
			/USING (COVERING )?INDEX idx_access_list_client_access_list_id/,
		);
	});

	it("is idempotent and drops every index on rollback", async () => {
		await up(database);
		await up(database);
		for (const [table, index] of [
			["access_list_auth", "idx_access_list_auth_access_list_id"],
			["access_list_client", "idx_access_list_client_access_list_id"],
			["proxy_host", "idx_proxy_host_access_list_id"],
		]) {
			expect((await indexNames(database, table)).filter((name) => name === index)).toHaveLength(1);
		}

		await down(database);
		for (const [table, index] of [
			["access_list_auth", "idx_access_list_auth_access_list_id"],
			["access_list_client", "idx_access_list_client_access_list_id"],
			["proxy_host", "idx_proxy_host_access_list_id"],
		]) {
			expect(await indexNames(database, table)).not.toContain(index);
		}
		await expect(down(database)).resolves.toBeUndefined();
	});
});
