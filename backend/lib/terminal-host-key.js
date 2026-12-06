import { timingSafeEqual } from "node:crypto";

const SHA256_HEX = /^[a-f0-9]{64}$/u;

/**
 * Normalize a host key fingerprint to `sha256:<hex>`.
 *
 * ssh2 passes the hex digest when `hostHash: "sha256"` is configured. Older
 * rows may contain only the digest; both forms compare equal.
 *
 * @param {unknown} value
 * @returns {string|null}
 */
export const normalizeHostKeyFingerprint = (value) => {
	if (typeof value !== "string") return null;
	const digest = value
		.trim()
		.toLowerCase()
		.replace(/^sha256:/u, "");
	if (!SHA256_HEX.test(digest)) return null;
	return `sha256:${digest}`;
};

/**
 * Compare a stored pin with a presented host key without leaking where they differ.
 *
 * @param {unknown} pinned
 * @param {unknown} presented
 * @returns {boolean}
 */
export const hostKeyMatches = (pinned, presented) => {
	const left = normalizeHostKeyFingerprint(pinned);
	const right = normalizeHostKeyFingerprint(presented);
	if (!left || !right) return false;
	return timingSafeEqual(Buffer.from(left, "ascii"), Buffer.from(right, "ascii"));
};
