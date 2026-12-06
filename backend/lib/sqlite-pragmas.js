import { global as logger } from "../logger.js";

/**
 * SQLite connection tuning.
 *
 * The application has always used better-sqlite3's defaults: a rollback journal
 * (`journal_mode=delete`) and `synchronous=FULL`. Every analytics or incident
 * flush therefore fsyncs and briefly blocks readers. WAL lets readers continue
 * while a writer commits; `synchronous=NORMAL` in WAL mode only fsyncs on
 * checkpoints, which is the documented trade-off for this local `/data` volume.
 *
 * The pool stays at one connection: better-sqlite3 is synchronous, so extra
 * connections add write-lock contention without any parallelism. `busy_timeout`
 * is intentionally not touched; better-sqlite3 already defaults to 5000 ms.
 */
export const SQLITE_POOL_SIZE = 1;
export const SQLITE_WAL_AUTOCHECKPOINT = 1000;

export const isSqliteKnexConfig = (config) =>
	Boolean(config) && (config.client === "better-sqlite3" || config.client === "sqlite3");

const enableWal = (connection) => {
	if (!connection || typeof connection.pragma !== "function") {
		logger.warn("SQLite connection does not expose pragma(); keeping default journal mode.");
		return;
	}

	let journalMode;
	try {
		journalMode = connection.pragma("journal_mode = WAL", { simple: true });
	} catch (error) {
		// Network filesystems can reject WAL. Starting read-only or on NFS is
		// better than refusing to boot; durability stays at the default FULL.
		logger.warn(`SQLite could not enable WAL (${error?.message}); keeping the default journal mode.`);
		return;
	}

	if (String(journalMode).toLowerCase() !== "wal") {
		logger.warn(`SQLite reported journal_mode=${journalMode}; keeping synchronous=FULL.`);
		return;
	}

	try {
		connection.pragma("synchronous = NORMAL");
		connection.pragma(`wal_autocheckpoint = ${SQLITE_WAL_AUTOCHECKPOINT}`);
	} catch (error) {
		logger.warn(`SQLite WAL tuning incomplete (${error?.message}); check journal_mode/synchronous manually.`);
	}
};

/**
 * Return a Knex config with WAL, `synchronous=NORMAL`, a bounded WAL and a
 * single connection. Non-SQLite configs are returned untouched.
 *
 * @param {Record<string, any>} config
 * @returns {Record<string, any>}
 */
export const applySqlitePragmas = (config) => {
	if (!isSqliteKnexConfig(config)) return config;

	const existingPool = config.pool && typeof config.pool === "object" ? config.pool : {};
	return {
		...config,
		pool: {
			...existingPool,
			min: SQLITE_POOL_SIZE,
			max: SQLITE_POOL_SIZE,
			afterCreate: (connection, done) => {
				enableWal(connection);
				done(null, connection);
			},
		},
	};
};
