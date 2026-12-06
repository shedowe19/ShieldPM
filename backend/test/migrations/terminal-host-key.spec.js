import knex from "knex";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as terminalHostKey from "../../migrations/20261206090000_add_terminal_host_key.js";

vi.mock("../../logger.js", () => ({ migrate: { info: vi.fn(), warn: vi.fn() } }));

let database;

afterEach(async () => {
	await database?.destroy();
	database = null;
});

describe("terminal host key migration", () => {
	it("adds a nullable pin column without touching existing terminal hosts", async () => {
		database = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
		await database.schema.createTable("proxy_host", (table) => {
			table.increments("id");
			table.string("forward_scheme");
			table.string("terminal_host");
		});
		await database("proxy_host").insert({ forward_scheme: "terminal", terminal_host: "ssh.example.test" });

		await terminalHostKey.up(database);
		expect(await database.schema.hasColumn("proxy_host", "terminal_host_key")).toBe(true);
		const inserted = await database("proxy_host").first();
		expect(inserted.terminal_host).toBe("ssh.example.test");
		expect(inserted.terminal_host_key).toBeNull();

		await database("proxy_host")
			.where("id", inserted.id)
			.update({ terminal_host_key: `sha256:${"ab".repeat(32)}` });
		await terminalHostKey.up(database);
		expect((await database("proxy_host").first()).terminal_host_key).toBe(`sha256:${"ab".repeat(32)}`);

		await terminalHostKey.down(database);
		expect(await database.schema.hasColumn("proxy_host", "terminal_host_key")).toBe(false);
		expect((await database("proxy_host").first()).terminal_host).toBe("ssh.example.test");
	});
});
