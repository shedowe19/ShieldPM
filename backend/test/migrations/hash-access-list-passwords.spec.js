import bcrypt from "bcryptjs";
import knex from "knex";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn() }));
vi.mock("../../logger.js", () => ({ migrate: mocks }));

import { up } from "../../migrations/20260116000000_hash_access_list_passwords.js";

let database;

beforeEach(async () => {
	database = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	await database.schema.createTable("access_list_auth", (table) => {
		table.increments("id");
		table.string("password").notNullable();
	});
});

afterEach(async () => {
	await database.destroy();
	vi.clearAllMocks();
});

describe("access-list password hash migration", () => {
	it("hashes plaintext in batches at the existing cost and leaves supported hashes alone", {
		timeout: 30000,
	}, async () => {
		const existingBcrypt = await bcrypt.hash("already-bcrypt", 13);
		const existingApr1 = "$apr1$abcdefgh$0123456789012345678901";
		await database("access_list_auth").insert([
			{ password: "first" },
			{ password: "second" },
			{ password: existingBcrypt },
			{ password: existingApr1 },
			{ password: "" },
		]);

		await up(database);

		const rows = await database("access_list_auth").orderBy("id");
		expect(rows[0].password).not.toBe("first");
		expect(rows[1].password).not.toBe("second");
		expect(bcrypt.getRounds(rows[0].password)).toBe(13);
		expect(bcrypt.getRounds(rows[1].password)).toBe(13);
		expect(bcrypt.compareSync("first", rows[0].password)).toBe(true);
		expect(bcrypt.compareSync("second", rows[1].password)).toBe(true);
		expect(rows[2].password).toBe(existingBcrypt);
		expect(rows[3].password).toBe(existingApr1);
		expect(rows[4].password).toBe("");
		expect(mocks.info).toHaveBeenCalledWith(expect.stringContaining("processed 5 rows"));
	});

	it("is idempotent when a migration is retried", { timeout: 30000 }, async () => {
		await database("access_list_auth").insert([{ password: "retry-me" }]);
		await up(database);
		const first = (await database("access_list_auth").first()).password;

		await up(database);
		const second = (await database("access_list_auth").first()).password;

		expect(second).toBe(first);
		expect(bcrypt.compareSync("retry-me", second)).toBe(true);
	});
});
