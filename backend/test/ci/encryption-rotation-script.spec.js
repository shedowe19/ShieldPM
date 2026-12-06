import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import knex from "knex";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { backendSourcePath } from "../helpers/source-path.js";

const script = backendSourcePath("scripts", "rotate-encryption-key.js");
const dataPath = fs.mkdtempSync(join(tmpdir(), "shieldpm-rotation-"));
const activeKey = "02".repeat(32);
const previousKey = "01".repeat(32);
fs.mkdirSync(join(dataPath, "shieldpm"), { recursive: true });
fs.writeFileSync(
	join(dataPath, "shieldpm", "keys.json"),
	JSON.stringify({ encryptionKey: activeKey, pub: "unused", priv: "unused" }),
);

const databaseFile = join(dataPath, "shieldpm", "database.sqlite");
let database;

const run = (environment, args) =>
	spawnSync(process.execPath, [script, ...args], {
		encoding: "utf8",
		env: {
			...process.env,
			DATA_PATH: dataPath,
			SHIELDPM_ENCRYPTION_KEY: activeKey,
			...environment,
		},
	});

const keyId = (keyHex) => crypto.createHash("sha256").update(Buffer.from(keyHex, "hex")).digest("hex").slice(0, 16);

const envelope = (plaintext, keyHex) => {
	const iv = crypto.randomBytes(12);
	const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), iv);
	const ciphertext = cipher.update(plaintext, "utf8", "hex") + cipher.final("hex");
	return `v2:${keyId(keyHex)}:${iv.toString("hex")}:${ciphertext}:${cipher.getAuthTag().toString("hex")}`;
};

const decryptEnvelope = (value, keyHex) => {
	const [, , ivHex, ciphertext, tag] = value.split(":");
	const decipher = crypto.createDecipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), Buffer.from(ivHex, "hex"));
	decipher.setAuthTag(Buffer.from(tag, "hex"));
	return decipher.update(ciphertext, "hex", "utf8") + decipher.final("utf8");
};

const row = async (table, id) => database(table).where({ id }).first();
const json = (value) => JSON.parse(value);

beforeAll(async () => {
	database = knex({ client: "better-sqlite3", connection: { filename: databaseFile }, useNullAsDefault: true });
	for (const tableName of ["ddns_provider", "access_list", "certificate"]) {
		await database.schema.createTable(tableName, (table) => {
			table.increments("id");
			if (tableName === "ddns_provider") table.json("config");
			else table.json("meta");
		});
	}
});

beforeEach(async () => {
	for (const tableName of ["ddns_provider", "access_list", "certificate"]) await database(tableName).delete();
});

afterAll(async () => {
	await database?.destroy();
	fs.rmSync(dataPath, { recursive: true, force: true });
});

describe("encryption key rotation command", () => {
	it("requires the previous key before touching the database", () => {
		const result = run({ SHIELDPM_ENCRYPTION_KEY_PREVIOUS: "" }, ["--yes"]);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("SHIELDPM_ENCRYPTION_KEY_PREVIOUS");
	});

	it("refuses to write without an explicit confirmation", () => {
		const result = run({ SHIELDPM_ENCRYPTION_KEY_PREVIOUS: previousKey }, []);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("Refusing to write without --yes");
	});

	it("backfills historical plaintext without a previous key and is idempotent", async () => {
		await database("ddns_provider").insert({
			id: 1,
			config: JSON.stringify({ token: "plain-ddns-token", zone_id: "public-zone" }),
		});
		await database("access_list").insert({
			id: 1,
			meta: JSON.stringify({ auth_type: "oauth2_proxy", oauth2_client_secret: "plain-client-secret" }),
		});
		await database("certificate").insert({
			id: 1,
			meta: JSON.stringify({
				dns_provider: "cloudflare",
				dns_provider_credentials: "plain-dns-credentials",
				certificate_key: "plain-private-key",
			}),
		});

		const dryRun = run({ SHIELDPM_ENCRYPTION_KEY_PREVIOUS: "" }, ["--backfill", "--dry-run"]);
		expect(dryRun.status, dryRun.stderr).toBe(0);
		expect(json((await row("ddns_provider", 1)).config).token).toBe("plain-ddns-token");

		const first = run({ SHIELDPM_ENCRYPTION_KEY_PREVIOUS: "" }, ["--backfill", "--yes"]);
		expect(first.status, first.stderr).toBe(0);
		expect(first.stdout).toContain("Rotated 3 value(s)");

		const ddns = json((await row("ddns_provider", 1)).config);
		const access = json((await row("access_list", 1)).meta);
		const certificate = json((await row("certificate", 1)).meta);
		expect(ddns.zone_id).toBe("public-zone");
		expect(access.auth_type).toBe("oauth2_proxy");
		expect(certificate.dns_provider).toBe("cloudflare");
		for (const value of [
			ddns.token,
			access.oauth2_client_secret,
			certificate.dns_provider_credentials,
			certificate.certificate_key,
		]) {
			expect(value.startsWith(`v2:${keyId(activeKey)}:`)).toBe(true);
		}
		expect(decryptEnvelope(ddns.token, activeKey)).toBe("plain-ddns-token");
		expect(decryptEnvelope(access.oauth2_client_secret, activeKey)).toBe("plain-client-secret");
		expect(decryptEnvelope(certificate.dns_provider_credentials, activeKey)).toBe("plain-dns-credentials");
		expect(decryptEnvelope(certificate.certificate_key, activeKey)).toBe("plain-private-key");

		const snapshot = {
			ddns: (await row("ddns_provider", 1)).config,
			access: (await row("access_list", 1)).meta,
			certificate: (await row("certificate", 1)).meta,
		};
		const second = run({ SHIELDPM_ENCRYPTION_KEY_PREVIOUS: "" }, ["--backfill", "--yes"]);
		expect(second.status, second.stderr).toBe(0);
		expect(second.stdout).toContain("Rotated 0 value(s)");
		expect((await row("ddns_provider", 1)).config).toBe(snapshot.ddns);
		expect((await row("access_list", 1)).meta).toBe(snapshot.access);
		expect((await row("certificate", 1)).meta).toBe(snapshot.certificate);
	});

	it("refuses to rewrite a malformed ciphertext envelope", async () => {
		const malformed = `v2:${"0".repeat(16)}:${"0".repeat(24)}:${"00"}:${"0".repeat(8)}`;
		await database("ddns_provider").insert({
			id: 1,
			config: JSON.stringify({ token: malformed, zone_id: "public-zone" }),
		});
		const result = run({ SHIELDPM_ENCRYPTION_KEY_PREVIOUS: "" }, ["--backfill", "--yes"]);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain("Malformed encryption envelope in ddns_provider.config.token");
		expect(result.stderr).not.toContain(malformed);
		expect(json((await row("ddns_provider", 1)).config).token).toBe(malformed);
	});

	it("re-encrypts previous-key ciphertext for the new JSON fields and reads it without the previous key", async () => {
		await database("ddns_provider").insert({
			id: 1,
			config: JSON.stringify({ token: envelope("old-ddns-token", previousKey), zone_id: "public-zone" }),
		});
		await database("access_list").insert({
			id: 1,
			meta: JSON.stringify({ oauth2_client_secret: envelope("old-client-secret", previousKey) }),
		});
		await database("certificate").insert({
			id: 1,
			meta: JSON.stringify({
				dns_provider_credentials: envelope("old-dns-credentials", previousKey),
				certificate_key: envelope("old-private-key", previousKey),
			}),
		});

		const result = run({ SHIELDPM_ENCRYPTION_KEY_PREVIOUS: previousKey }, ["--yes"]);
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toContain("Rotated 3 value(s)");

		const ddns = json((await row("ddns_provider", 1)).config);
		const access = json((await row("access_list", 1)).meta);
		const certificate = json((await row("certificate", 1)).meta);
		for (const value of [
			ddns.token,
			access.oauth2_client_secret,
			certificate.dns_provider_credentials,
			certificate.certificate_key,
		]) {
			expect(value.startsWith(`v2:${keyId(activeKey)}:`)).toBe(true);
		}
		expect(decryptEnvelope(ddns.token, activeKey)).toBe("old-ddns-token");
		expect(decryptEnvelope(access.oauth2_client_secret, activeKey)).toBe("old-client-secret");
		expect(decryptEnvelope(certificate.dns_provider_credentials, activeKey)).toBe("old-dns-credentials");
		expect(decryptEnvelope(certificate.certificate_key, activeKey)).toBe("old-private-key");

		// A restart without the previous key can still read every rotated value.
		const withoutPrevious = run({ SHIELDPM_ENCRYPTION_KEY_PREVIOUS: "" }, ["--backfill", "--dry-run"]);
		expect(withoutPrevious.status, withoutPrevious.stderr).toBe(0);
		expect(withoutPrevious.stdout).toContain("0 value(s) still need");
	});
});
