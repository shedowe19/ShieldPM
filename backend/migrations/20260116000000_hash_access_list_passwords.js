import { hashPasswords } from "../lib/bcrypt-batch.js";
import { migrate as logger } from "../logger.js";

const BATCH_SIZE = 200;
const BCRYPT_COST = 13;
const isBcryptHash = (password) => /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(password);
const isApr1Hash = (password) => /^\$apr1\$[./A-Za-z0-9]{1,8}\$[./A-Za-z0-9]{22}$/.test(password);

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
	let processed = 0;
	let hashed = 0;
	let lastId = 0;

	logger.info("[hash_access_list_passwords] Hashing plaintext access-list passwords...");
	for (;;) {
		const rows = await knex("access_list_auth")
			.select("id", "password")
			.where("id", ">", lastId)
			.orderBy("id", "ASC")
			.limit(BATCH_SIZE);
		if (rows.length === 0) break;

		lastId = rows[rows.length - 1].id;
		const plaintext = rows.filter(
			(row) =>
				typeof row.password === "string" &&
				row.password.length > 0 &&
				!isBcryptHash(row.password) &&
				!isApr1Hash(row.password),
		);

		if (plaintext.length > 0) {
			// The worker pool keeps cost 13; only the wall-clock time changes.
			const hashes = await hashPasswords(
				plaintext.map((row) => row.password),
				{ cost: BCRYPT_COST },
			);
			for (const [index, row] of plaintext.entries()) {
				await knex("access_list_auth").where("id", row.id).update({ password: hashes[index] });
			}
			hashed += plaintext.length;
		}

		processed += rows.length;
		logger.info(`[hash_access_list_passwords] processed ${processed} rows, hashed ${hashed} plaintext passwords`);
	}

	logger.info(`[hash_access_list_passwords] Complete: processed ${processed} rows, hashed ${hashed} passwords.`);
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(_knex) {
	// Cannot un-hash passwords
}
