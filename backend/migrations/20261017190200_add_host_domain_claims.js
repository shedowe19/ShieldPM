import { domainClaimKey } from "../lib/host-domain-claim-key.js";
import { migrate as logger } from "../logger.js";

const INSERT_CHUNK_SIZE = 200;
const PROGRESS_EVERY = 2000;

const readDomains = (value) => {
	if (Array.isArray(value)) return value;
	try {
		const parsed = JSON.parse(value);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
};

const insertChunked = async (knex, table, rows, conflictColumns, label) => {
	for (let offset = 0; offset < rows.length; offset += INSERT_CHUNK_SIZE) {
		await knex(table)
			.insert(rows.slice(offset, offset + INSERT_CHUNK_SIZE))
			.onConflict(conflictColumns)
			.ignore();
		const inserted = Math.min(offset + INSERT_CHUNK_SIZE, rows.length);
		if (inserted === rows.length || inserted % PROGRESS_EVERY === 0) {
			logger.info(`[add_host_domain_claims] ${label}: ${inserted}/${rows.length}`);
		}
	}
};

export const up = async (knex) => {
	if (!(await knex.schema.hasTable("host_domain_claim_lock"))) {
		await knex.schema.createTable("host_domain_claim_lock", (table) => {
			table.integer("id").primary();
			table.bigInteger("sequence").notNullable().defaultTo(0);
		});
	}
	await knex("host_domain_claim_lock").insert({ id: 1, sequence: 0 }).onConflict("id").ignore();
	if (!(await knex.schema.hasTable("host_domain_claim"))) {
		await knex.schema.createTable("host_domain_claim", (table) => {
			table.string("domain_key", 64).primary();
			table.text("domain_name", "longtext").notNullable();
		});
	}
	if (!(await knex.schema.hasTable("host_domain_claim_owner"))) {
		await knex.schema.createTable("host_domain_claim_owner", (table) => {
			table
				.string("domain_key", 64)
				.notNullable()
				.references("domain_key")
				.inTable("host_domain_claim")
				.onDelete("CASCADE");
			table.text("domain_name", "longtext").notNullable();
			table.string("host_type", 16).notNullable();
			table.integer("host_id").unsigned().notNullable();
			table.primary(["domain_key", "host_type", "host_id"]);
			table.index(["host_type", "host_id"], "idx_host_domain_claim_owner");
		});
	}

	const claims = new Map();
	const add = (domain, type, id) => {
		if (typeof domain !== "string" || !domain.length) return;
		const normalized = domain.toLowerCase();
		if (!claims.has(normalized)) claims.set(normalized, new Map());
		claims.get(normalized).set(`${type}:${id}`, {
			domain_key: domainClaimKey(normalized),
			domain_name: normalized,
			host_type: type,
			host_id: id,
		});
	};
	const proxyDomains = await knex("host_domain")
		.join("proxy_host", "proxy_host.id", "host_domain.proxy_host_id")
		.where("proxy_host.is_deleted", 0)
		.select("host_domain.domain_name", "proxy_host.id");
	for (const row of proxyDomains) add(row.domain_name, "proxy", row.id);
	for (const [table, type] of [
		["redirection_host", "redirection"],
		["dead_host", "dead"],
	]) {
		for (const row of await knex(table).where("is_deleted", 0).select("id", "domain_names")) {
			for (const domain of readDomains(row.domain_names)) add(domain, type, row.id);
		}
	}

	let collisions = 0;
	const claimRows = [];
	for (const [domain, owners] of claims) {
		claimRows.push({ domain_key: domainClaimKey(domain), domain_name: domain });
		if (owners.size > 1) collisions++;
	}
	await insertChunked(knex, "host_domain_claim", claimRows, "domain_key", "claims");

	const ownerRows = [];
	for (const owners of claims.values()) {
		for (const owner of owners.values()) ownerRows.push(owner);
	}
	await insertChunked(knex, "host_domain_claim_owner", ownerRows, ["domain_key", "host_type", "host_id"], "owners");

	if (collisions)
		logger.warn(
			`Preserved ${collisions} existing domain-name conflicts; resolve them by renaming or deleting the affected hosts.`,
		);
};

export const down = async (knex) => {
	await knex.schema.dropTableIfExists("host_domain_claim_owner");
	await knex.schema.dropTableIfExists("host_domain_claim");
	await knex.schema.dropTableIfExists("host_domain_claim_lock");
};
