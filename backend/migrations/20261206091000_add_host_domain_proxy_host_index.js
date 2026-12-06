import { migrate as logger } from "../logger.js";

const migrateName = "add_host_domain_proxy_host_index";
const tableName = "host_domain";
const indexName = "idx_host_domain_proxy_host_id";

const hasIndex = async (knex, table, index) => {
	const client = knex.client.config.client;

	if (client === "better-sqlite3" || client === "sqlite3") {
		// PRAGMA does not accept bound parameters; both names are migration constants.
		const indexes = await knex.raw(`PRAGMA index_list('${table}')`);
		return indexes.some((entry) => entry.name === index);
	}

	if (["mysql", "mysql2"].includes(client)) {
		const result = await knex.raw("SHOW INDEX FROM ?? WHERE Key_name = ?", [table, index]);
		const rows = Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result;
		return Array.isArray(rows) && rows.length > 0;
	}

	if (client === "pg") {
		const result = await knex.raw(
			"SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND tablename = ? AND indexname = ?",
			[table, index],
		);
		return result.rows.length > 0;
	}

	return true;
};

/**
 * SQLite and PostgreSQL do not index foreign-key columns automatically, so the
 * host list, host selector and analytics domain cache scan host_domain on every
 * `WHERE proxy_host_id IN (...)`.
 */
const up = async (knex) => {
	logger.info(`[${migrateName}] Migrating Up...`);
	if (!(await knex.schema.hasTable(tableName))) {
		logger.warn(`[${migrateName}] ${tableName} does not exist; skipping index creation.`);
		return;
	}
	if (await hasIndex(knex, tableName, indexName)) {
		logger.info(`[${migrateName}] ${indexName} already exists.`);
		return;
	}
	await knex.schema.alterTable(tableName, (table) => {
		table.index(["proxy_host_id"], indexName);
	});
	logger.info(`[${migrateName}] Created ${indexName}.`);
};

const down = async (knex) => {
	logger.info(`[${migrateName}] Migrating Down...`);
	if (!(await knex.schema.hasTable(tableName))) return;
	if (!(await hasIndex(knex, tableName, indexName))) return;
	await knex.schema.alterTable(tableName, (table) => {
		table.dropIndex(["proxy_host_id"], indexName);
	});
	logger.info(`[${migrateName}] Dropped ${indexName}.`);
};

export { down, up };
