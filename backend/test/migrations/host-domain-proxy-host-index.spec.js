import knex from "knex";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../logger.js", () => ({ migrate: { info: vi.fn(), warn: vi.fn() } }));

import { down, up } from "../../migrations/20261206091000_add_host_domain_proxy_host_index.js";

const indexNames = async (database) => {
	const rows = await database.raw("PRAGMA index_list('host_domain')");
	return rows.map((row) => row.name);
};

let database;

beforeEach(async () => {
	database = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	await database.schema.createTable("proxy_host", (table) => table.increments("id"));
	await database.schema.createTable("host_domain", (table) => {
		table.increments("id");
		table.integer("proxy_host_id").unsigned().notNullable();
		table.string("domain_name").notNullable();
		table.foreign("proxy_host_id").references("id").inTable("proxy_host").onDelete("CASCADE");
		table.index(["domain_name"]);
	});
});

afterEach(async () => {
	await database.destroy();
});

describe("host_domain proxy_host_id index migration", () => {
	it("creates an index that turns a host-domain scan into an index search", async () => {
		await database("proxy_host").insert([{ id: 1 }, { id: 2 }]);
		await database("host_domain").insert([
			{ domain_name: "one.example", proxy_host_id: 1 },
			{ domain_name: "two.example", proxy_host_id: 2 },
		]);

		await up(database);

		expect(await indexNames(database)).toContain("idx_host_domain_proxy_host_id");
		const plan = await database.raw("EXPLAIN QUERY PLAN SELECT * FROM host_domain WHERE proxy_host_id IN (1, 2)");
		expect(plan.map((row) => row.detail).join("\n")).toMatch(
			/USING (COVERING )?INDEX idx_host_domain_proxy_host_id/,
		);
	});

	it("is idempotent and drops the index on rollback", async () => {
		await up(database);
		await up(database);
		expect((await indexNames(database)).filter((name) => name === "idx_host_domain_proxy_host_id")).toHaveLength(1);

		await down(database);
		expect(await indexNames(database)).not.toContain("idx_host_domain_proxy_host_id");
		await expect(down(database)).resolves.toBeUndefined();
	});
});
