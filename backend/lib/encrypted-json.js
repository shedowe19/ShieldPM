import { decrypt, encrypt, isEncrypted, needsRotation } from "./encryption.js";
import errs from "./error.js";

/**
 * Data-at-rest encryption for individual fields inside JSON columns.
 *
 * JSON columns such as `ddns_provider.config`, `access_list.meta` and
 * `certificate.meta` mix public routing data with credentials. Encrypting the
 * whole column would hide non-secret fields from queries and force every
 * consumer through a decryption step; encrypting only the credential fields
 * keeps the existing JSON contracts intact.
 *
 * Each protected value is a regular ShieldPM ciphertext envelope
 * (`v2:<key-id>:<iv>:<ciphertext>:<tag>`), so the value itself carries the
 * format marker and the key version. There is no second envelope and no
 * double encryption: a value that is already encrypted with the active key is
 * left untouched, while legacy/previous-key ciphertext is decrypted and
 * re-encrypted with the active key when the row is written.
 *
 * Plaintext values are still accepted on read. That keeps rows written before
 * this feature readable and lets the model re-encrypt them on the next write.
 * `backend/scripts/rotate-encryption-key.js --backfill` encrypts historical
 * plaintext without a key change. Ciphertext that looks like an envelope but
 * cannot be decoded fails closed; it is never handed to a provider or returned
 * to a client as if it were the secret.
 */

export const JSON_SECRET_MASK = "********";

export const DDNS_PROVIDER_CONFIG_SECRET_FIELDS = ["token", "url"];

/**
 * Canonical snake_case fields plus the camelCase aliases accepted by older
 * GitOps exports. Masking and encryption cover both spellings.
 */
export const ACCESS_LIST_META_SECRET_FIELDS = [
	"oauth2_client_secret",
	"oauth2_cookie_secret",
	"oidc_client_secret",
	"oauth2ClientSecret",
	"oauth2CookieSecret",
	"oidcClientSecret",
];

export const CERTIFICATE_META_SECRET_FIELDS = [
	"dns_provider_credentials",
	"certificate_key",
	"dnsProviderCredentials",
	"certificateKey",
];

/** JSON columns and fields covered by the rotation/backfill command. */
export const JSON_SECRET_COLUMNS = [
	{
		table: "ddns_provider",
		column: "config",
		fields: DDNS_PROVIDER_CONFIG_SECRET_FIELDS,
	},
	{
		table: "access_list",
		column: "meta",
		fields: ACCESS_LIST_META_SECRET_FIELDS,
	},
	{
		table: "certificate",
		column: "meta",
		fields: CERTIFICATE_META_SECRET_FIELDS,
	},
];

const HEX_PATTERN = /^[a-f0-9]+$/i;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isPlainObject = (value) =>
	Boolean(value) && typeof value === "object" && !Array.isArray(value) && !Buffer.isBuffer(value);

/**
 * @param {unknown} value
 * @returns {Record<string, unknown> | null}
 */
const asObject = (value) => {
	if (isPlainObject(value)) return value;
	if (typeof value !== "string") return null;
	try {
		const parsed = /** @type {unknown} */ (JSON.parse(value));
		return isPlainObject(parsed) ? parsed : null;
	} catch {
		return null;
	}
};

/**
 * @param {unknown} object
 * @param {string[]} segments
 * @returns {unknown}
 */
const getAtPath = (object, segments) => {
	let current = object;
	for (const segment of segments) {
		if (!isPlainObject(current)) return undefined;
		current = current[segment];
	}
	return current;
};

/**
 * Clone only the objects along the path so the caller's value is never mutated.
 * @param {Record<string, unknown>} object
 * @param {string[]} segments
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
const setAtPath = (object, segments, value) => {
	let current = { ...object };
	const root = current;
	for (let index = 0; index < segments.length - 1; index++) {
		const segment = segments[index];
		const child = current[segment];
		if (!isPlainObject(child)) return object;
		const clone = { ...child };
		current[segment] = clone;
		current = clone;
	}
	const last = segments[segments.length - 1];
	if (current[last] === value) return object;
	current[last] = value;
	return root;
};

/**
 * A malformed or truncated envelope must not be mistaken for a plaintext
 * secret. Legacy plaintext tokens/URLs/PEM data do not match this shape.
 * @param {string} value
 * @returns {boolean}
 */
const looksLikeCiphertext = (value) => {
	if (value.startsWith("v2:")) return true;
	const parts = value.split(":");
	return (
		parts.length === 3 &&
		parts[0].length >= 16 &&
		parts[1].length >= 2 &&
		parts[2].length >= 16 &&
		parts.every((part) => HEX_PATTERN.test(part))
	);
};

/** Exposed for the backfill command's fail-closed check. */
export const looksLikeEncryptedValue = looksLikeCiphertext;

/**
 * @param {string} label
 * @param {string} field
 * @param {unknown} cause
 * @returns {Error & { code: string }}
 */
const decryptionFailure = (label, field, cause) => {
	const error = new errs.InternalError(
		`Stored secret ${label}.${field} cannot be decrypted; check the ShieldPM encryption key configuration`,
		cause,
	);
	return Object.assign(error, { code: "SECRET_DECRYPTION_FAILED" });
};

/**
 * @param {string} label
 * @param {string} field
 * @returns {Error & { code: string }}
 */
const invalidCiphertext = (label, field) => decryptionFailure(label, field, new Error("Invalid encrypted text format"));

/**
 * @param {unknown} value
 * @param {string} field
 * @param {string} label
 * @returns {unknown}
 */
const encryptValue = (value, field, label) => {
	if (typeof value !== "string" || value === "" || value === JSON_SECRET_MASK) return value;
	if (isEncrypted(value)) {
		let plaintext;
		try {
			plaintext = decrypt(value);
		} catch (cause) {
			throw decryptionFailure(label, field, cause);
		}
		// Already encrypted with the active key: leave the ciphertext (and its
		// random IV) untouched so a read/format/save roundtrip is idempotent.
		if (!needsRotation(value)) return value;
		return encrypt(plaintext);
	}
	if (looksLikeCiphertext(value)) throw invalidCiphertext(label, field);
	return encrypt(value);
};

/**
 * @param {unknown} value
 * @param {string} field
 * @param {string} label
 * @returns {unknown}
 */
const decryptValue = (value, field, label) => {
	if (typeof value !== "string" || value === "" || value === JSON_SECRET_MASK) return value;
	if (isEncrypted(value)) {
		try {
			return decrypt(value);
		} catch (cause) {
			throw decryptionFailure(label, field, cause);
		}
	}
	if (looksLikeCiphertext(value)) throw invalidCiphertext(label, field);
	return value;
};

/**
 * @param {unknown} value
 * @param {string[]} fields
 * @param {(value: unknown, field: string) => unknown} transform
 * @returns {unknown}
 */
const transformFields = (value, fields, transform) => {
	const source = asObject(value);
	if (!source || !Array.isArray(fields) || fields.length === 0) return value;

	let result = { ...source };
	let changed = false;
	for (const field of fields) {
		if (typeof field !== "string" || field === "") continue;
		const segments = field.split(".").filter(Boolean);
		if (segments.length === 0) continue;
		const current = getAtPath(source, segments);
		if (current === undefined) continue;
		const next = transform(current, field);
		if (next === current) continue;
		result = setAtPath(result, segments, next);
		changed = true;
	}
	return changed ? result : value;
};

/**
 * Encrypt the selected fields of a JSON value without mutating the input.
 * Null, missing, empty, masked and non-string values are left unchanged;
 * unknown object shapes are returned untouched.
 *
 * @param {unknown} value
 * @param {string[]} fields
 * @param {string} [label]
 * @returns {unknown}
 */
export const encryptJsonSecretFields = (value, fields, label = "JSON value") =>
	transformFields(value, fields, (current, field) => encryptValue(current, field, label));

/**
 * Decrypt the selected fields of a JSON value without mutating the input.
 * Plaintext values are returned as-is (legacy rows), encrypted values fail
 * closed when the envelope or key is invalid.
 *
 * @param {unknown} value
 * @param {string[]} fields
 * @param {string} [label]
 * @returns {unknown}
 */
export const decryptJsonSecretFields = (value, fields, label = "JSON value") =>
	transformFields(value, fields, (current, field) => decryptValue(current, field, label));

/**
 * True when the rotation/backfill command has work to do for this JSON value:
 * a protected field is plaintext or still encrypted with another key.
 *
 * @param {unknown} value
 * @param {string[]} fields
 * @returns {boolean}
 */
export const jsonSecretFieldsNeedEncryption = (value, fields) => {
	const source = asObject(value);
	if (!source || !Array.isArray(fields)) return false;
	return fields.some((field) => {
		if (typeof field !== "string" || field === "") return false;
		const current = getAtPath(source, field.split(".").filter(Boolean));
		if (typeof current !== "string" || current === "" || current === JSON_SECRET_MASK) return false;
		return !isEncrypted(current) || needsRotation(current);
	});
};
