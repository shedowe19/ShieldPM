import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ key: "01".repeat(32) }));

vi.mock("../../lib/config.js", () => ({ getEncryptionKey: () => state.key }));

import {
	decryptJsonSecretFields,
	encryptJsonSecretFields,
	JSON_SECRET_MASK,
	jsonSecretFieldsNeedEncryption,
} from "../../lib/encrypted-json.js";
import { isEncrypted } from "../../lib/encryption.js";

const keyId = (keyHex) => crypto.createHash("sha256").update(Buffer.from(keyHex, "hex")).digest("hex").slice(0, 16);

const envelope = (plaintext, keyHex) => {
	const iv = crypto.randomBytes(12);
	const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), iv);
	const ciphertext = cipher.update(plaintext, "utf8", "hex") + cipher.final("hex");
	const tag = cipher.getAuthTag().toString("hex");
	return `v2:${keyId(keyHex)}:${iv.toString("hex")}:${ciphertext}:${tag}`;
};

const tamper = (value) => {
	const parts = value.split(":");
	parts[3] = `${parts[3][0] === "a" ? "b" : "a"}${parts[3].slice(1)}`;
	return parts.join(":");
};

describe("encrypted JSON secret fields", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.resetModules();
		state.key = "01".repeat(32);
	});

	it("encrypts only the selected fields and round-trips without mutating the input", () => {
		const secret = "plain-secret-value";
		const input = {
			token: secret,
			url: `https://user:${secret}@ddns.example.test/update?token=${secret}`,
			zone_id: "public-zone",
			nested: { apiKey: secret },
			empty: "",
			missing: null,
		};
		const fields = ["token", "url", "nested.apiKey"];

		const encrypted = encryptJsonSecretFields(input, fields, "test.meta");
		expect(input.token).toBe(secret);
		expect(encrypted.zone_id).toBe("public-zone");
		expect(encrypted.empty).toBe("");
		expect(encrypted.missing).toBeNull();
		expect(encrypted.token).not.toContain(secret);
		expect(encrypted.url).not.toContain(secret);
		expect(encrypted.nested.apiKey).not.toContain(secret);
		expect(isEncrypted(encrypted.token)).toBe(true);
		expect(isEncrypted(encrypted.url)).toBe(true);
		expect(isEncrypted(encrypted.nested.apiKey)).toBe(true);
		expect(input.nested.apiKey).toBe(secret);

		const decrypted = decryptJsonSecretFields(encrypted, fields, "test.meta");
		expect(decrypted).toEqual(input);
	});

	it("is idempotent and leaves active-key ciphertext byte-for-byte unchanged", () => {
		const first = encryptJsonSecretFields({ token: "secret" }, ["token"]);
		const second = encryptJsonSecretFields(first, ["token"]);
		expect(second).toEqual(first);
		expect(decryptJsonSecretFields(first, ["token"])).toEqual({ token: "secret" });
	});

	it("accepts legacy plaintext on read and reports it for backfill", () => {
		const value = { token: "legacy-token", url: "https://legacy.example.test/update" };
		expect(decryptJsonSecretFields(value, ["token", "url"])).toEqual(value);
		expect(jsonSecretFieldsNeedEncryption(value, ["token", "url"])).toBe(true);
		expect(jsonSecretFieldsNeedEncryption(encryptJsonSecretFields(value, ["token", "url"]), ["token", "url"])).toBe(
			false,
		);
	});

	it("leaves null, missing, empty, masked and unknown shapes untouched", () => {
		for (const value of [null, undefined, "", 42, true, ["token"], "not-json", '{"token":42}']) {
			expect(encryptJsonSecretFields(value, ["token"])).toBe(value);
			expect(decryptJsonSecretFields(value, ["token"])).toBe(value);
		}
		const masked = { token: JSON_SECRET_MASK, url: "" };
		expect(encryptJsonSecretFields(masked, ["token", "url"])).toEqual(masked);
		expect(decryptJsonSecretFields(masked, ["token", "url"])).toEqual(masked);
	});

	it("handles a JSON string column value without leaking the secret", () => {
		const encrypted = encryptJsonSecretFields(JSON.stringify({ token: "secret", zone_id: "zone" }), ["token"]);
		expect(typeof encrypted).toBe("object");
		expect(JSON.stringify(encrypted)).not.toContain("secret");
		expect(decryptJsonSecretFields(encrypted, ["token"])).toEqual({ token: "secret", zone_id: "zone" });
	});

	it("fails closed on tampered, truncated and unknown-key ciphertext without echoing it", () => {
		const valid = envelope("secret", "01".repeat(32));
		const tampered = tamper(valid);
		const truncated = valid.split(":").slice(0, 4).join(":");
		const unknownKey = envelope("secret", "09".repeat(32));

		for (const invalid of [tampered, truncated, unknownKey]) {
			let thrown;
			try {
				decryptJsonSecretFields({ token: invalid }, ["token"], "test.meta");
			} catch (error) {
				thrown = error;
			}
			expect(thrown).toMatchObject({ code: "SECRET_DECRYPTION_FAILED" });
			expect(thrown.message).toContain("test.meta.token");
			expect(thrown.message).not.toContain(invalid);
		}
	});

	it("re-encrypts previous-key ciphertext with the active key and survives a restart without the previous key", async () => {
		state.key = "02".repeat(32);
		vi.stubEnv("SHIELDPM_ENCRYPTION_KEY_PREVIOUS", "01".repeat(32));
		vi.resetModules();

		const oldKey = "01".repeat(32);
		const oldEnvelope = envelope("rotated-secret", oldKey);
		const helper = await import("../../lib/encrypted-json.js");

		expect(helper.decryptJsonSecretFields({ token: oldEnvelope }, ["token"])).toEqual({
			token: "rotated-secret",
		});
		const reEncrypted = helper.encryptJsonSecretFields({ token: "rotated-secret" }, ["token"]);
		expect(isEncrypted(reEncrypted.token)).toBe(true);
		expect(reEncrypted.token.split(":")[1]).toBe(keyId("02".repeat(32)));
		expect(reEncrypted.token).not.toBe(oldEnvelope);

		vi.stubEnv("SHIELDPM_ENCRYPTION_KEY_PREVIOUS", "");
		vi.resetModules();
		const restarted = await import("../../lib/encrypted-json.js");
		expect(restarted.decryptJsonSecretFields(reEncrypted, ["token"])).toEqual({ token: "rotated-secret" });
		expect(() => restarted.decryptJsonSecretFields({ token: oldEnvelope }, ["token"])).toThrow(
			/cannot be decrypted/,
		);
	});
});
