import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPostgres } from "../helpers/postgres.js";

vi.mock("../../lib/config.js", () => ({ getEncryptionKey: () => "04".repeat(32) }));

import { decryptJsonSecretFields, encryptJsonSecretFields } from "../../lib/encrypted-json.js";

let postgres;

beforeAll(async () => {
	postgres = await createPostgres();
	await postgres.database.schema.createTable("json_secrets", (table) => {
		table.increments("id");
		table.json("config");
	});
});

afterAll(async () => {
	await postgres?.close();
});

describe("encrypted JSON fields on PostgreSQL JSON columns", () => {
	it("stores and reads ciphertext in a json column, including a CLI-style string update", async () => {
		const encrypted = encryptJsonSecretFields(
			{ token: "postgres-secret", zone_id: "public-zone" },
			["token"],
			"ddns_provider.config",
		);
		await postgres.database("json_secrets").insert({ id: 1, config: encrypted });

		const stored = await postgres.database("json_secrets").where({ id: 1 }).first();
		expect(JSON.stringify(stored.config)).not.toContain("postgres-secret");
		expect(stored.config.zone_id).toBe("public-zone");
		expect(decryptJsonSecretFields(stored.config, ["token"])).toEqual({
			token: "postgres-secret",
			zone_id: "public-zone",
		});

		// The backfill command writes a JSON string through Knex instead of the model.
		const updated = encryptJsonSecretFields(
			{ token: "postgres-secret-2", zone_id: "public-zone" },
			["token"],
			"ddns_provider.config",
		);
		await postgres
			.database("json_secrets")
			.where({ id: 1 })
			.update({ config: JSON.stringify(updated) });
		const reread = await postgres.database("json_secrets").where({ id: 1 }).first();
		expect(decryptJsonSecretFields(reread.config, ["token"])).toEqual({
			token: "postgres-secret-2",
			zone_id: "public-zone",
		});
	});
});
