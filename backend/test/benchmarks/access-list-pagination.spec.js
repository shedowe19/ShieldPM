import { performance } from "node:perf_hooks";
import { Model } from "objection";
import { afterAll, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ database: null }));
vi.mock("../../db.js", async () => {
	const { default: knex } = await import("knex");
	state.database = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	return { default: () => state.database };
});
vi.mock("../../lib/config.js", () => ({
	configGet: () => ({}),
	configHas: () => true,
	getEncryptionKey: () => "0".repeat(64),
	isSqlite: () => true,
	isPostgres: () => false,
}));
vi.mock("../../internal/nginx.js", () => ({
	default: {
		bulkGenerateConfigGroupsUnlocked: vi.fn(),
		getConfigName: vi.fn(),
		reload: vi.fn(),
		withConfigurationLock: (callback) => callback(),
	},
}));
vi.mock("../../internal/gitops.js", () => ({ default: { triggerAutoPush: vi.fn() } }));
vi.mock("../../internal/oauth2-proxy.js", () => ({ default: { restart: vi.fn(), stop: vi.fn() } }));
vi.mock("../../internal/audit-log.js", () => ({ default: { add: vi.fn() } }));

import service from "../../internal/access-list.js";

const enabled = process.env.SHIELDPM_ACCESS_LIST_BENCHMARK === "true";
const listCount = Number(process.env.SHIELDPM_ACCESS_LIST_BENCHMARK_LISTS || 100);
const clientsPerList = Number(process.env.SHIELDPM_ACCESS_LIST_BENCHMARK_CLIENTS || 1000);

const buildFixture = async (database) => {
	await database.schema.createTable("user", (table) => {
		table.increments("id");
		table.string("name");
		table.string("nickname");
		table.string("email");
		table.string("avatar");
		table.integer("is_deleted").defaultTo(0);
	});
	await database("user").insert({ id: 1, name: "owner", avatar: "" });
	await database.schema.createTable("access_list", (table) => {
		table.increments("id");
		table.string("created_on");
		table.string("modified_on");
		table.integer("owner_user_id");
		table.string("name");
		table.json("meta");
		table.integer("satisfy_any").defaultTo(0);
		table.integer("pass_auth").defaultTo(0);
		table.integer("is_deleted").defaultTo(0);
	});
	await database.schema.createTable("access_list_auth", (table) => {
		table.increments("id");
		table.integer("access_list_id");
		table.string("username");
		table.string("password");
		table.json("meta");
		table.string("created_on");
		table.string("modified_on");
	});
	await database.schema.createTable("access_list_client", (table) => {
		table.increments("id");
		table.integer("access_list_id");
		table.string("address");
		table.string("directive");
		table.json("meta");
		table.string("created_on");
		table.string("modified_on");
	});
	await database.schema.createTable("proxy_host", (table) => {
		table.increments("id");
		table.integer("access_list_id");
		table.integer("is_deleted").defaultTo(0);
	});

	const lists = Array.from({ length: listCount }, (_, index) => ({
		id: index + 1,
		created_on: "2026-01-01 00:00:00",
		modified_on: "2026-01-01 00:00:00",
		owner_user_id: 1,
		name: `list-${String(index + 1).padStart(3, "0")}`,
		meta: "{}",
		satisfy_any: 0,
		pass_auth: 0,
		is_deleted: 0,
	}));
	await database.batchInsert("access_list", lists, 100);
	const items = [];
	const clients = [];
	const hosts = [];
	for (const list of lists) {
		for (let index = 0; index < 20; index++) {
			items.push({
				access_list_id: list.id,
				username: `user-${list.id}-${index}`,
				password: "$2b$13$01234567890123456789012345678901234567890123456789012",
				meta: "{}",
				created_on: "2026-01-01 00:00:00",
				modified_on: "2026-01-01 00:00:00",
			});
		}
		for (let index = 0; index < clientsPerList; index++) {
			clients.push({
				access_list_id: list.id,
				address: `10.${(index >> 8) & 255}.${index & 255}.0/24`,
				directive: index % 2 ? "allow" : "deny",
				meta: "{}",
				created_on: "2026-01-01 00:00:00",
				modified_on: "2026-01-01 00:00:00",
			});
		}
		hosts.push({ access_list_id: list.id, is_deleted: 0 });
	}
	for (let index = 0; index < items.length; index += 400) {
		await database.batchInsert("access_list_auth", items.slice(index, index + 400));
	}
	for (let index = 0; index < clients.length; index += 400) {
		await database.batchInsert("access_list_client", clients.slice(index, index + 400));
	}
	await database.batchInsert("proxy_host", hosts, 100);
	await database.raw("CREATE INDEX idx_access_list_auth_access_list_id ON access_list_auth(access_list_id)");
	await database.raw("CREATE INDEX idx_access_list_client_access_list_id ON access_list_client(access_list_id)");
	await database.raw("CREATE INDEX idx_proxy_host_access_list_id ON proxy_host(access_list_id)");
};

const measure = async (label, callback) => {
	await callback();
	const rounds = [];
	for (let index = 0; index < 3; index++) {
		const started = performance.now();
		const result = await callback();
		const duration = performance.now() - started;
		rounds.push({ duration, bytes: Buffer.byteLength(JSON.stringify(result)) });
	}
	rounds.sort((left, right) => left.duration - right.duration);
	const median = rounds[1];
	console.log(
		`${label}: median ${median.duration.toFixed(1)} ms, payload ${(median.bytes / 1024 / 1024).toFixed(2)} MiB`,
	);
	return median;
};

describe.skipIf(!enabled)("opt-in access-list response profiling", () => {
	afterAll(() => {
		vi.restoreAllMocks();
	});

	it("compares the expanded legacy response with the paginated count response", async () => {
		const database = state.database;
		Model.knex(database);
		await buildFixture(database);
		const access = {
			can: vi.fn().mockResolvedValue({ permission_visibility: "all" }),
			token: { getUserId: () => 1 },
		};

		await expect(database("access_list_client").count({ count: "*" }).first()).resolves.toEqual({
			count: listCount * clientsPerList,
		});

		const legacy = await measure("legacy expanded getAll", () =>
			service.getAll(access, ["owner", "items", "clients"], null),
		);
		const page = await measure("paginated getAll", () =>
			service.getAll(access, ["owner"], null, { limit: 50, page: 1 }),
		);

		console.log(
			JSON.stringify(
				{
					fixture: `${listCount} lists x ${clientsPerList} clients`,
					legacy: { ms: Math.round(legacy.duration), bytes: legacy.bytes },
					paginated: { ms: Math.round(page.duration), bytes: page.bytes },
					payloadRatio: Number((legacy.bytes / page.bytes).toFixed(1)),
				},
				null,
				2,
			),
		);
	});
});
