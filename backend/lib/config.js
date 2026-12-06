import crypto from "node:crypto";
import fs from "node:fs";
import { dirname } from "node:path";
import { global as logger } from "../logger.js";

/**
 * Key custody
 * ===========
 *
 * `keys.json` contains three independent secrets: the RSA-2048 JWT signing
 * key pair and the 32-byte AES-256-GCM data key. The file lives under
 * `/data/shieldpm/` and is created with mode 0600.
 *
 * Consequences for backups and operators:
 * - A `/data` backup contains ciphertext **and** the key that decrypts it.
 *   The database encryption therefore protects a stolen database file or a
 *   stray `mysqldump`, not a stolen `/data` volume. Store key material in a
 *   separate custody boundary from the data backup (for example a password
 *   manager or a secrets manager) and restrict who can read either copy.
 * - The AES key also derives the terminal handoff HMAC, so its disclosure
 *   is equivalent to a terminal token disclosure.
 * - `SHIELDPM_ENCRYPTION_KEY` may be set to a 64-character hex value to keep
 *   the data key outside `/data` and outside image/volume backups. It takes
 *   precedence over `keys.json`; the value is intentionally never written
 *   back to disk. All replicas must use the same value.
 * - Rotation is NOT implemented: the ciphertext format carries no key id, so
 *   replacing the key without re-encrypting every protected column first makes
 *   existing secrets unreadable. A rotation requires (a) a key-versioned
 *   ciphertext format, (b) a re-encryption migration for every encrypted field
 *   and (c) a rollback plan. Until then, treat the key as long-lived and
 *   protect it accordingly; a suspected key compromise is a credential
 *   incident for every stored secret.
 */

const dataPath = process.env.DATA_PATH || "/data";
const keysFile = `${dataPath}/shieldpm/keys.json`;
const encryptionKeyEnv = "SHIELDPM_ENCRYPTION_KEY";
const mysqlEngine = "mysql2";
const postgresEngine = "pg";
const sqliteClientName = "better-sqlite3";

/**
 * @typedef {Object} Keys
 * @property {string} key
 * @property {string} pub
 * @property {string} encryptionKey
 */

/**
 * @typedef {Object} ConfigInstance
 * @property {{ engine: string, host?: string, port?: string | number, user?: string, name?: string, password?: string, ssl?: false | { rejectUnauthorized: boolean, verifyIdentity: boolean }, knex?: Record<string, unknown> }} database
 * @property {Keys} keys
 */

/** @type {ConfigInstance | null} */
let instance = null;

// 1. Load from config file first (not recommended anymore)
// 2. Use config env variables next
const configure = () => {
	const filename = `${dataPath}/shieldpm/default.json`;
	if (fs.existsSync(filename)) {
		let configData;
		try {
			// Load this json  synchronously
			const rawData = fs.readFileSync(filename);
			configData = JSON.parse(rawData.toString());
		} catch (_) {
			// An unreadable explicit configuration must not silently switch an
			// existing installation to another database or a fresh setup wizard.
			throw new Error(`Could not read database configuration from file: ${filename}`);
		}

		if (configData?.database) {
			logger.info(`Using configuration from file: ${filename}`);

			// Migrate those who have "mysql" engine to "mysql2"
			if (configData.database.engine === "mysql") {
				configData.database.engine = mysqlEngine;
			}

			const loaded = /** @type {ConfigInstance} */ (configData);
			loaded.keys = getKeys();
			instance = loaded;
			return;
		}
	}

	/**
	 * @param {string | undefined} v
	 * @returns {boolean}
	 */
	const toBool = (v) => /^(1|true|yes|on)$/i.test((v || "").trim());

	const envMysqlHost = process.env.DB_MYSQL_HOST || null;
	const envMysqlUser = process.env.DB_MYSQL_USER || null;
	const envMysqlName = process.env.DB_MYSQL_NAME || null;
	const envMysqlSSL = toBool(process.env.DB_MYSQL_SSL);
	const envMysqlSSLRejectUnauthorized =
		process.env.DB_MYSQL_SSL_REJECT_UNAUTHORIZED === undefined
			? true
			: toBool(process.env.DB_MYSQL_SSL_REJECT_UNAUTHORIZED);
	const envMysqlSSLVerifyIdentity =
		process.env.DB_MYSQL_SSL_VERIFY_IDENTITY === undefined
			? true
			: toBool(process.env.DB_MYSQL_SSL_VERIFY_IDENTITY);
	if (envMysqlHost && envMysqlUser && envMysqlName) {
		// we have enough mysql creds to go with mysql
		logger.info("Using MySQL configuration");
		instance = {
			database: {
				engine: mysqlEngine,
				host: envMysqlHost,
				port: process.env.DB_MYSQL_PORT || 3306,
				user: envMysqlUser,
				password: process.env.DB_MYSQL_PASSWORD,
				name: envMysqlName,
				ssl: envMysqlSSL
					? { rejectUnauthorized: envMysqlSSLRejectUnauthorized, verifyIdentity: envMysqlSSLVerifyIdentity }
					: false,
			},
			keys: getKeys(),
		};
		return;
	}

	const envPostgresHost = process.env.DB_POSTGRES_HOST || null;
	const envPostgresUser = process.env.DB_POSTGRES_USER || null;
	const envPostgresName = process.env.DB_POSTGRES_NAME || null;
	if (envPostgresHost && envPostgresUser && envPostgresName) {
		// we have enough postgres creds to go with postgres
		logger.info("Using Postgres configuration");
		instance = {
			database: {
				engine: postgresEngine,
				host: envPostgresHost,
				port: process.env.DB_POSTGRES_PORT || 5432,
				user: envPostgresUser,
				password: process.env.DB_POSTGRES_PASSWORD,
				name: envPostgresName,
			},
			keys: getKeys(),
		};
		return;
	}

	const envSqliteFile = `${dataPath}/shieldpm/database.sqlite`;
	logger.info(`Using Sqlite: ${envSqliteFile}`);
	instance = {
		database: {
			engine: "knex-native",
			knex: {
				client: sqliteClientName,
				connection: {
					filename: envSqliteFile,
				},
				useNullAsDefault: true,
			},
		},
		keys: getKeys(),
	};
};

/**
 * @returns {string | null}
 */
const readEncryptionKeyFromEnvironment = () => {
	const raw = process.env[encryptionKeyEnv];
	if (raw === undefined || raw.trim() === "") return null;
	const value = raw.trim().toLowerCase();
	if (!/^[a-f0-9]{64}$/.test(value)) {
		logger.error(`${encryptionKeyEnv} must be exactly 64 hexadecimal characters (32 bytes); refusing to start`);
		process.exit(1);
	}
	return value;
};

/**
 * @returns {Keys}
 */
const getKeys = () => {
	// Get keys from file
	logger.info("Checking for keys file:", keysFile);
	if (!fs.existsSync(keysFile)) {
		generateKeys();
	} else {
		logger.info("Keys file exists OK");
	}

	try {
		// Load this json keysFile synchronously and return the json object
		fs.chmodSync(keysFile, 0o600);
		const rawData = fs.readFileSync(keysFile);
		let keys = JSON.parse(rawData.toString());
		const envEncryptionKey = readEncryptionKeyFromEnvironment();

		// An explicitly supplied data key is authoritative and never persisted:
		// the point of the environment variable is to keep it out of /data.
		if (envEncryptionKey) {
			if (keys.encryptionKey && keys.encryptionKey !== envEncryptionKey) {
				logger.warn(
					`${encryptionKeyEnv} differs from the data key in ${keysFile}; the environment key is used. Existing values encrypted with the file key are unreadable until they are re-encrypted.`,
				);
			}
			return { ...keys, encryptionKey: envEncryptionKey };
		}

		// Migration: Add encryptionKey if missing
		if (!keys.encryptionKey) {
			logger.info("Migrating keys file: Adding encryptionKey...");
			keys = migrateEncryptionKey(keys);
		}

		return keys;
	} catch (err) {
		logger.error(`Could not read JWT key pair from config file: ${keysFile}`, err);
		process.exit(1);
	}
};

// Publish only complete, flushed files. A failed migration must not truncate
// the existing RSA keys; a concurrent first start must not replace its winner.
/**
 * @param {Keys} keys
 * @param {boolean} [createOnly]
 * @param {string} [filename]
 */
const writeKeys = (keys, createOnly = false, filename = keysFile) => {
	fs.mkdirSync(dirname(filename), { recursive: true });
	const temporaryFile = `${filename}.${process.pid}.${crypto.randomUUID()}.tmp`;
	try {
		fs.writeFileSync(temporaryFile, JSON.stringify(keys, null, 2), { mode: 0o600, flag: "wx", flush: true });
		if (createOnly) {
			try {
				fs.linkSync(temporaryFile, filename);
			} catch (err) {
				if (/** @type {NodeJS.ErrnoException} */ (err).code !== "EEXIST") throw err;
			}
		} else {
			fs.renameSync(temporaryFile, filename);
		}
	} finally {
		fs.rmSync(temporaryFile, { force: true });
	}
};

/**
 * @param {Keys} keys
 * @returns {Keys}
 */
const migrateEncryptionKey = (keys) => {
	const identity = crypto.createHash("sha256").update(keys.pub).digest("hex");
	const candidateFile = `${keysFile}.${identity}.migration`;
	writeKeys({ ...keys, encryptionKey: crypto.randomBytes(32).toString("hex") }, true, candidateFile);

	// Elect one complete candidate without a persistent process lock. Read that
	// candidate BEFORE re-reading keys.json: a delayed caller can propose a new
	// candidate after the winner has published and removed the previous one.
	let candidate;
	try {
		candidate = JSON.parse(fs.readFileSync(candidateFile, "utf8"));
	} catch (err) {
		if (/** @type {NodeJS.ErrnoException} */ (err).code !== "ENOENT") throw err;
		// A successful publisher may already have removed the election file.
	}
	const current = JSON.parse(fs.readFileSync(keysFile, "utf8"));
	if (!current.encryptionKey) {
		if (!candidate || candidate.pub !== current.pub || !candidate.encryptionKey) {
			throw new Error("Could not recover the encryption-key migration candidate");
		}
		writeKeys(candidate);
	}
	// Failed writes deliberately retain the complete candidate for a retry.
	fs.rmSync(candidateFile, { force: true });
	return /** @type {Keys} */ (current.encryptionKey ? current : candidate);
};

const generateKeys = () => {
	logger.info("Creating a new JWT key pair...");
	// Now create the keys and save them in the config.
	const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
		modulusLength: 2048,
		publicKeyEncoding: {
			type: "spki",
			format: "pem",
		},
		privateKeyEncoding: {
			type: "pkcs8",
			format: "pem",
		},
	});

	const keys = {
		key: privateKey,
		pub: publicKey,
		// A file key is always created so the file remains self-contained when the
		// environment override is removed. When SHIELDPM_ENCRYPTION_KEY is set it
		// takes precedence and is never copied into this file.
		encryptionKey: crypto.randomBytes(32).toString("hex"),
	};

	// Write keys config
	try {
		writeKeys(keys, true);
	} catch (err) {
		logger.error(`Could not write JWT key pair to config file: ${keysFile}: ${/** @type {Error} */ (err).message}`);
		process.exit(1);
	}
	logger.info(`Wrote JWT key pair to config file: ${keysFile}`);
};

import _ from "lodash";

/**
 * Checks if the config has a key
 *
 * @param {string}     key
 * @returns {boolean}
 */
const configHas = (key) => {
	instance === null && configure();
	return _.has(/** @type {ConfigInstance} */ (instance), key);
};

/**
 * Returns a config section. All current callers read `database`; a new section
 * must extend this return type instead of falling back to `any`.
 *
 * @param {string} key
 * @returns {ConfigInstance["database"]}
 */
const configGet = (key) => {
	instance === null && configure();
	return /** @type {ConfigInstance["database"]} */ (_.get(/** @type {ConfigInstance} */ (instance), key));
};

/**
 * @returns {boolean}
 */
const isDestructiveTestMode = () => {
	return process.env.CI === "true" && process.env.NPM_CI_ENABLE_DESTRUCTIVE_TEST_MODE === "true";
};

/**
 * @returns {boolean}
 */
const isDemoMode = () => {
	return process.env.DEMO_MODE === "true";
};

/**
 * @returns {boolean}
 */
const isSqlite = () => {
	instance === null && configure();
	return /** @type {ConfigInstance} */ (instance).database.engine === "knex-native";
};

/**
 * @returns {boolean}
 */
const isMysql = () => {
	instance === null && configure();
	const engine = /** @type {ConfigInstance} */ (instance).database.engine;
	return engine === "mysql" || engine === "mysql2";
};

/**
 * @returns {boolean}
 */
const isPostgres = () => {
	instance === null && configure();
	return /** @type {ConfigInstance} */ (instance).database.engine === "pg";
};

/**
 * @returns {string}
 */
const getPrivateKey = () => {
	instance === null && configure();
	return /** @type {ConfigInstance} */ (instance).keys.key;
};

/**
 * @returns {string}
 */
const getPublicKey = () => {
	instance === null && configure();
	return /** @type {ConfigInstance} */ (instance).keys.pub;
};

/**
 * Returns the encryption key
 *
 * @returns {string}
 */
const getEncryptionKey = () => {
	instance === null && configure();
	return /** @type {ConfigInstance} */ (instance).keys.encryptionKey;
};

export {
	configGet,
	configHas,
	getEncryptionKey,
	getPrivateKey,
	getPublicKey,
	isDemoMode,
	isDestructiveTestMode,
	isMysql,
	isPostgres,
	isSqlite,
};
