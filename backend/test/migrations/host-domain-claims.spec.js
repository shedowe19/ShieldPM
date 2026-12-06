import knex from "knex";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn() }));
vi.mock("../../logger.js", () => ({ migrate: mocks }));

import { up } from "../../migrations/20261017190200_add_host_domain_claims.js";

let database;

beforeEach(async () => {
	database = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	await database.schema.createTable("proxy_host", (table) => {
		table.increments("id");
		table.integer("is_deleted").defaultTo(0);
	});
	await database.schema.createTable("host_domain", (table) => {
		table.increments("id");
		table.integer("proxy_host_id");
		table.string("domain_name");
	});
	for (const name of ["redirection_host", "dead_host"]) {
		await database.schema.createTable(name, (table) => {
			table.increments("id");
			table.integer("is_deleted").defaultTo(0);
			table.text("domain_names");
		});
	}
});

afterEach(async () => {
	await database.destroy();
	vi.clearAllMocks();
});

describe("host-domain claims migration", () => {
	it("preserves owners, collisions and idempotent retries", async () => {
		await database("proxy_host").insert([
			{ id: 1, is_deleted: 0 },
			{ id: 2, is_deleted: 0 },
			{ id: 3, is_deleted: 1 },
		]);
		await database("host_domain").insert([
			{ proxy_host_id: 1, domain_name: "shared.example.test" },
			{ proxy_host_id: 2, domain_name: "SHARED.example.test" },
			{ proxy_host_id: 3, domain_name: "deleted.example.test" },
		]);
		await database("redirection_host").insert([
			{ id: 4, domain_names: JSON.stringify(["redirect.example.test"]), is_deleted: 0 },
			{ id: 5, domain_names: "not-json", is_deleted: 1 },
		]);
		await database("dead_host").insert([
			{
				id: 6,
				domain_names: JSON.stringify(["dead.example.test", "shared.example.test"]),
				is_deleted: 0,
			},
		]);

		await up(database);
		await up(database);

		const claimNames = await database("host_domain_claim").orderBy("domain_name").pluck("domain_name");
		expect(claimNames).toEqual(["dead.example.test", "redirect.example.test", "shared.example.test"]);
		const owners = await database("host_domain_claim_owner").select("host_type", "host_id").orderBy("host_type");
		expect(owners).toHaveLength(5);
		expect(owners).toEqual(
			expect.arrayContaining([
				{ host_id: 6, host_type: "dead" },
				{ host_id: 1, host_type: "proxy" },
				{ host_id: 2, host_type: "proxy" },
				{ host_id: 4, host_type: "redirection" },
			]),
		);
		expect(mocks.warn).toHaveBeenCalledWith(expect.stringContaining("1 existing domain-name conflicts"));
		expect(mocks.info).toHaveBeenCalledWith(expect.stringContaining("claims: 3/3"));
	});
});
