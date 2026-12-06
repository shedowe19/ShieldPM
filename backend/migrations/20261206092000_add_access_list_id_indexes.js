import { migrate as logger } from "../logger.js";

const migrateName = "add_access_list_id_indexes";

const indexes = [
	{ table: "access_list_auth", column: "access_list_id", name: "idx_access_list_auth_access_list_id" },
	{ table: "access_list_client", column: "access_list_id", name: "idx_access_list_client_access_list_id" },
	{ table: "proxy_host", column: "access_list_id", name: "idx_proxy_host_access_list_id" },
];

const hasIndex = async (knex, table, index) => {
	const client = knex.client.config.client;

	if (client === "better-sqlite3" || client === "sqlite3") {
		// PRAGMA does not accept bound parameters; both names are migration constants.
		const rows = await knex.raw(`PRAGMA index_list('${table}')`);
		return rows.some((entry) => entry.name === index);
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
 * The paginated access-list query counts credentials, clients and attached
 * proxy hosts per list. Without these indexes every count scans the child
 * table once per list.
 */
const up = async (knex) => {
	logger.info(`[${migrateName}] Migrating Up...`);
	for (const index of indexes) {
		if (!(await knex.schema.hasTable(index.table))) {
			logger.warn(`[${migrateName}] ${index.table} does not exist; skipping ${index.name}.`);
			continue;
		}
		if (await hasIndex(knex, index.table, index.name)) {
			logger.info(`[${migrateName}] ${index.name} already exists.`);
			continue;
		}
		await knex.schema.alterTable(index.table, (table) => {
			table.index([index.column], index.name);
		});
		logger.info(`[${migrateName}] Created ${index.name}.`);
	}
};

const down = async (knex) => {
	logger.info(`[${migrateName}] Migrating Down...`);
	for (const index of indexes.slice().reverse()) {
		if (!(await knex.schema.hasTable(index.table))) continue;
		if (!(await hasIndex(knex, index.table, index.name))) continue;
		await knex.schema.alterTable(index.table, (table) => {
			table.dropIndex([index.column], index.name);
		});
		logger.info(`[${migrateName}] Dropped ${index.name}.`);
	}
};

export { down, up };
