import { migrate as logger } from "../logger.js";

const migrateName = "add_terminal_host_key";

/**
 * Store the pinned SSH host key fingerprint outside the user-writable host
 * schema. GitOps imports and revision restores only copy explicit fields, so
 * the pin cannot be changed through those paths; only the dedicated reset
 * endpoint clears it.
 *
 * @param {import("knex").Knex} knex
 * @returns {Promise<void>}
 */
const up = async (knex) => {
	logger.info(`[${migrateName}] Migrating Up...`);
	if (!(await knex.schema.hasColumn("proxy_host", "terminal_host_key"))) {
		await knex.schema.alterTable("proxy_host", (table) => {
			table.string("terminal_host_key", 255).nullable().defaultTo(null);
		});
	}
	logger.info(`[${migrateName}] Added proxy_host.terminal_host_key`);
};

/**
 * @param {import("knex").Knex} knex
 * @returns {Promise<void>}
 */
const down = async (knex) => {
	logger.info(`[${migrateName}] Migrating Down...`);
	if (await knex.schema.hasColumn("proxy_host", "terminal_host_key")) {
		await knex.schema.alterTable("proxy_host", (table) => {
			table.dropColumn("terminal_host_key");
		});
	}
	logger.info(`[${migrateName}] Removed proxy_host.terminal_host_key`);
};

export { down, up };
