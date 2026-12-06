import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import knex from "knex";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applySqlitePragmas, SQLITE_POOL_SIZE, SQLITE_WAL_AUTOCHECKPOINT } from "../../lib/sqlite-pragmas.js";

let directory;
let database;

beforeEach(() => {
	directory = fs.mkdtempSync(path.join(os.tmpdir(), "shieldpm-sqlite-pragmas-"));
});

afterEach(async () => {
	if (database) await database.destroy();
	database = undefined;
	fs.rmSync(directory, { recursive: true, force: true });
});

const pragmatic = (result) => (Array.isArray(result) ? result[0] : result);

describe("SQLite connection pragmas", () => {
	it("enables WAL and NORMAL with a bounded checkpoint and one pooled connection", async () => {
		database = knex(
			applySqlitePragmas({
				client: "better-sqlite3",
				connection: { filename: path.join(directory, "database.sqlite") },
				useNullAsDefault: true,
			}),
		);

		await database.raw("SELECT 1");

		expect(database.client.pool.min).toBe(SQLITE_POOL_SIZE);
		expect(database.client.pool.max).toBe(SQLITE_POOL_SIZE);
		expect(pragmatic(await database.raw("PRAGMA journal_mode"))).toMatchObject({ journal_mode: "wal" });
		expect(pragmatic(await database.raw("PRAGMA synchronous"))).toMatchObject({ synchronous: 1 });
		expect(pragmatic(await database.raw("PRAGMA wal_autocheckpoint"))).toMatchObject({
			wal_autocheckpoint: SQLITE_WAL_AUTOCHECKPOINT,
		});
		// better-sqlite3's default must not be reduced by this change.
		expect(Number(pragmatic(await database.raw("PRAGMA busy_timeout")).timeout)).toBeGreaterThanOrEqual(5000);
	});

	it("keeps a second connection in the same WAL database usable", async () => {
		const config = applySqlitePragmas({
			client: "better-sqlite3",
			connection: { filename: path.join(directory, "database.sqlite") },
			useNullAsDefault: true,
		});
		database = knex(config);
		const second = knex({
			client: "better-sqlite3",
			connection: { filename: path.join(directory, "database.sqlite") },
			useNullAsDefault: true,
		});
		try {
			await database.schema.createTable("probe", (table) => table.increments("id"));
			await database("probe").insert({});
			expect(await second("probe").count("* as total").first()).toMatchObject({ total: 1 });
			expect(pragmatic(await second.raw("PRAGMA journal_mode"))).toMatchObject({ journal_mode: "wal" });
		} finally {
			await second.destroy();
		}
	});

	it("leaves MySQL and PostgreSQL configurations untouched", () => {
		const mysql = { client: "mysql2", connection: { host: "db" }, pool: { min: 2, max: 10 } };
		const postgres = { client: "pg", connection: { host: "db" } };
		expect(applySqlitePragmas(mysql)).toBe(mysql);
		expect(applySqlitePragmas(postgres)).toBe(postgres);
	});
});
