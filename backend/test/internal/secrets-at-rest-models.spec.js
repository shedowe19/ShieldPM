import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null }));

vi.mock("../../db.js", async () => {
	const { default: knex } = await import("knex");
	state.db = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	return { default: () => state.db };
});
vi.mock("../../lib/config.js", () => ({
	isSqlite: () => true,
	isPostgres: () => false,
	getEncryptionKey: () => "03".repeat(32),
}));

import { isEncrypted } from "../../lib/encryption.js";
import AccessList from "../../models/access_list.js";
import Certificate from "../../models/certificate.js";
import DdnsProvider from "../../models/ddns_provider.js";

const rawJson = async (table, id) => {
	const row = await state.db(table).where({ id }).first();
	return JSON.parse(row.config ?? row.meta);
};

describe("data-at-rest encryption in JSON metadata models", () => {
	beforeAll(async () => {
		await state.db.schema.createTable("ddns_provider", (table) => {
			table.increments("id");
			table.string("created_on");
			table.string("modified_on");
			table.integer("owner_user_id");
			table.string("name");
			table.string("provider");
			table.json("domains");
			table.json("config");
			table.string("ip_ver");
			table.string("last_ipv4");
			table.string("last_ipv6");
			table.string("last_updated_on");
			table.string("last_error");
			table.integer("enabled");
			table.json("meta");
		});
		await state.db.schema.createTable("access_list", (table) => {
			table.increments("id");
			table.string("created_on");
			table.string("modified_on");
			table.integer("owner_user_id");
			table.string("name");
			table.integer("is_deleted");
			table.integer("satisfy_any");
			table.integer("pass_auth");
			table.integer("mtls_enabled");
			table.integer("mtls_use_internal");
			table.string("mtls_certificate");
			table.json("meta");
		});
		await state.db.schema.createTable("certificate", (table) => {
			table.increments("id");
			table.string("created_on");
			table.string("modified_on");
			table.integer("owner_user_id");
			table.string("provider");
			table.string("nice_name");
			table.json("domain_names");
			table.string("expires_on");
			table.integer("is_deleted");
			table.json("meta");
		});
	});

	beforeEach(async () => {
		for (const table of ["ddns_provider", "access_list", "certificate"]) await state.db(table).delete();
	});

	afterAll(async () => state.db.destroy());

	it("stores DDNS tokens and custom URLs as ciphertext while keeping non-secret fields", async () => {
		const token = "ddns-token-plaintext";
		const url = "https://user:ddns-password@ddns.example.test/update?token=ddns-token-plaintext";
		await DdnsProvider.query().insert({
			id: 1,
			owner_user_id: 1,
			name: "Cloudflare",
			provider: "cloudflare",
			domains: ["example.test"],
			config: { token, zone_id: "public-zone" },
			meta: {},
		});
		await DdnsProvider.query().insert({
			id: 2,
			owner_user_id: 1,
			name: "Custom",
			provider: "custom",
			domains: ["example.test"],
			config: { url },
			meta: {},
		});

		const cloudflare = await rawJson("ddns_provider", 1);
		expect(cloudflare.zone_id).toBe("public-zone");
		expect(JSON.stringify(cloudflare)).not.toContain(token);
		expect(isEncrypted(cloudflare.token)).toBe(true);

		const custom = await rawJson("ddns_provider", 2);
		expect(JSON.stringify(custom)).not.toContain(url);
		expect(isEncrypted(custom.url)).toBe(true);

		const read = await DdnsProvider.query().findById(1);
		expect(read.config).toEqual({ token, zone_id: "public-zone" });

		// Saving an already produced envelope again must not double-encrypt it.
		await DdnsProvider.query().patchAndFetchById(1, { config: { ...cloudflare } });
		expect((await rawJson("ddns_provider", 1)).token).toBe(cloudflare.token);
	});

	it("reads legacy plaintext rows and encrypts them on the next write", async () => {
		const secret = "legacy-ddns-token";
		await state.db("ddns_provider").insert({
			id: 3,
			owner_user_id: 1,
			name: "Legacy",
			provider: "duckdns",
			domains: JSON.stringify(["example.test"]),
			config: JSON.stringify({ token: secret }),
			enabled: 1,
			meta: "{}",
		});

		const read = await DdnsProvider.query().findById(3);
		expect(read.config.token).toBe(secret);

		await DdnsProvider.query().patchAndFetchById(3, { config: read.config });
		const stored = await rawJson("ddns_provider", 3);
		expect(JSON.stringify(stored)).not.toContain(secret);
		expect((await DdnsProvider.query().findById(3)).config.token).toBe(secret);
	});

	it("encrypts Access List OAuth2/OIDC secrets including camelCase aliases", async () => {
		const secrets = {
			oauth2_client_secret: "client-secret",
			oauth2_cookie_secret: "cookie-secret",
			oidc_client_secret: "oidc-secret",
			oauth2ClientSecret: "alias-client-secret",
			oauth2CookieSecret: "alias-cookie-secret",
			oidcClientSecret: "alias-oidc-secret",
		};
		await AccessList.query().insert({
			id: 1,
			owner_user_id: 1,
			name: "SSO",
			meta: { auth_type: "oauth2_proxy", oauth2_client_id: "public-client", ...secrets },
		});

		const stored = await rawJson("access_list", 1);
		expect(stored.auth_type).toBe("oauth2_proxy");
		expect(stored.oauth2_client_id).toBe("public-client");
		for (const value of Object.values(secrets)) {
			expect(JSON.stringify(stored)).not.toContain(value);
		}
		for (const field of Object.keys(secrets)) expect(isEncrypted(stored[field])).toBe(true);

		expect((await AccessList.query().findById(1)).meta).toMatchObject(secrets);
	});

	it("encrypts certificate DNS credentials and custom private keys but keeps public metadata", async () => {
		const dnsCredentials = "dns_cloudflare_api_token = synthetic-token";
		const certificateKey = "-----BEGIN PRIVATE KEY-----\\nsynthetic-key\\n-----END PRIVATE KEY-----";
		await Certificate.query().insert({
			id: 1,
			owner_user_id: 1,
			provider: "other",
			nice_name: "example.test",
			domain_names: ["example.test"],
			meta: {
				certificate: "-----BEGIN CERTIFICATE-----public-----END CERTIFICATE-----",
				certificate_key: certificateKey,
				dns_challenge: true,
				dns_provider: "cloudflare",
				dns_provider_credentials: dnsCredentials,
				letsencrypt_email: "public@example.test",
			},
		});

		const stored = await rawJson("certificate", 1);
		expect(stored.certificate).toContain("BEGIN CERTIFICATE");
		expect(stored.dns_provider).toBe("cloudflare");
		expect(stored.letsencrypt_email).toBe("public@example.test");
		expect(JSON.stringify(stored)).not.toContain(dnsCredentials);
		expect(JSON.stringify(stored)).not.toContain("synthetic-key");
		expect(isEncrypted(stored.certificate_key)).toBe(true);
		expect(isEncrypted(stored.dns_provider_credentials)).toBe(true);

		const read = await Certificate.query().findById(1);
		expect(read.meta.certificate_key).toBe(certificateKey);
		expect(read.meta.dns_provider_credentials).toBe(dnsCredentials);
	});

	it("fails closed when stored ciphertext is corrupt or uses an unknown key", async () => {
		const original = (await import("../../lib/encryption.js")).encrypt("secret");
		const corrupt = `${original.slice(0, -1)}z`;
		await state.db("certificate").insert({
			id: 2,
			owner_user_id: 1,
			provider: "other",
			nice_name: "corrupt",
			domain_names: "[]",
			meta: JSON.stringify({ dns_provider_credentials: corrupt }),
		});
		await expect(Certificate.query().findById(2)).rejects.toMatchObject({
			code: "SECRET_DECRYPTION_FAILED",
		});

		const unknown = original.split(":");
		unknown[1] = "f".repeat(16);
		await state.db("access_list").insert({
			id: 2,
			owner_user_id: 1,
			name: "Unknown key",
			meta: JSON.stringify({ oauth2_client_secret: unknown.join(":") }),
		});
		await expect(AccessList.query().findById(2)).rejects.toThrow(/cannot be decrypted/);
	});

	it("leaves missing and null secret fields alone", async () => {
		await DdnsProvider.query().insert({
			id: 4,
			owner_user_id: 1,
			name: "Empty",
			provider: "custom",
			domains: [],
			config: { token: null, url: "", zone_id: "public" },
			meta: {},
		});
		expect(await rawJson("ddns_provider", 4)).toEqual({ token: null, url: "", zone_id: "public" });
	});
});
