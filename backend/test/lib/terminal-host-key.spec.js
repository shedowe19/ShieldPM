import { describe, expect, it } from "vitest";
import { hostKeyMatches, normalizeHostKeyFingerprint } from "../../lib/terminal-host-key.js";

const key = (value = "ab") => value.repeat(32);

describe("terminal host key fingerprints", () => {
	it("normalizes ssh2 SHA-256 hex digests into one stored form", () => {
		expect(normalizeHostKeyFingerprint(key())).toBe(`sha256:${key()}`);
		expect(normalizeHostKeyFingerprint(`sha256:${key()}`)).toBe(`sha256:${key()}`);
		expect(normalizeHostKeyFingerprint(`SHA256:${key("CD")}`)).toBe(`sha256:${key("cd")}`);
	});

	it("rejects values that are not complete SHA-256 fingerprints", () => {
		for (const candidate of [null, undefined, "", "sha256:", key().slice(0, 63), `${key()}00`, "md5:abcd"])
			expect(normalizeHostKeyFingerprint(candidate)).toBeNull();
	});

	it("compares a pinned fingerprint with the presented host key", () => {
		expect(hostKeyMatches(`sha256:${key()}`, key())).toBe(true);
		expect(hostKeyMatches(`sha256:${key()}`, `sha256:${key()}`)).toBe(true);
		expect(hostKeyMatches(`sha256:${key()}`, key("01"))).toBe(false);
		expect(hostKeyMatches(`sha256:${key()}`, "not-a-hash")).toBe(false);
	});
});
