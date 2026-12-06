import { Model } from "objection";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

const createSchema = async (database) => {
	await database.schema.createTable("user", (table) => {
		table.increments("id");
		table.string("name");
		table.string("nickname");
		table.string("email");
		table.string("avatar");
		table.integer("is_deleted").defaultTo(0);
	});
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
};

const seed = async (database) => {
	await database("user").insert([
		{ id: 1, name: "admin", avatar: "", is_deleted: 0 },
		{ id: 2, name: "delegated", avatar: "", is_deleted: 0 },
	]);
	await database("access_list").insert([
		{
			id: 1,
			name: "zeta",
			owner_user_id: 1,
			meta: "{}",
			created_on: "2026-01-01 00:00:00",
			modified_on: "2026-01-01 00:00:00",
			is_deleted: 0,
		},
		{
			id: 2,
			name: "alpha",
			owner_user_id: 1,
			meta: "{}",
			created_on: "2026-01-01 00:00:00",
			modified_on: "2026-01-01 00:00:00",
			is_deleted: 0,
		},
		{
			id: 3,
			name: "alpha",
			owner_user_id: 2,
			meta: "{}",
			created_on: "2026-01-01 00:00:00",
			modified_on: "2026-01-01 00:00:00",
			is_deleted: 0,
		},
		{
			id: 4,
			name: "deleted",
			owner_user_id: 1,
			meta: "{}",
			created_on: "2026-01-01 00:00:00",
			modified_on: "2026-01-01 00:00:00",
			is_deleted: 1,
		},
	]);
	const clients = [];
	const items = [];
	for (const listId of [1, 2, 3]) {
		for (let index = 0; index < 5; index++) {
			clients.push({
				access_list_id: listId,
				address: `10.0.${listId}.${index}/32`,
				directive: "allow",
				meta: "{}",
				created_on: "2026-01-01 00:00:00",
				modified_on: "2026-01-01 00:00:00",
			});
		}
		items.push({
			access_list_id: listId,
			username: `user-${listId}`,
			password: "$2b$13$01234567890123456789012345678901234567890123456789012",
			meta: "{}",
			created_on: "2026-01-01 00:00:00",
			modified_on: "2026-01-01 00:00:00",
		});
	}
	await database("access_list_client").insert(clients);
	await database("access_list_auth").insert(items);
	await database("proxy_host").insert([
		{ access_list_id: 1, is_deleted: 0 },
		{ access_list_id: 1, is_deleted: 0 },
		{ access_list_id: 1, is_deleted: 1 },
		{ access_list_id: 2, is_deleted: 0 },
	]);
};

const allAccess = {
	can: vi.fn().mockResolvedValue({ permission_visibility: "all" }),
	token: { getUserId: () => 1 },
};
const ownAccess = {
	can: vi.fn().mockResolvedValue({ permission_visibility: "own" }),
	token: { getUserId: () => 2 },
};

beforeEach(async () => {
	const database = state.database;
	Model.knex(database);
	if (await database.schema.hasTable("access_list")) return;
	await createSchema(database);
	await seed(database);
});

describe("access list pagination", () => {
	it("keeps the legacy array response without pagination parameters", async () => {
		const rows = await service.getAll(allAccess, null, null);

		expect(Array.isArray(rows)).toBe(true);
		expect(rows.map((row) => row.id)).toEqual([2, 3, 1]);
	});

	it("returns a stable page with counts and pagination metadata", async () => {
		const page = await service.getAll(allAccess, null, null, { limit: 2, page: 2 });

		expect(page.items.map((row) => [row.name, row.id])).toEqual([["zeta", 1]]);
		expect(page.pagination).toEqual({ limit: 2, page: 2, totalItems: 3, totalPages: 2 });
		expect(page.items[0].auth_count).toBe(1);
		expect(page.items[0].client_count).toBe(5);
		expect(page.items[0].proxy_host_count).toBe(2);
		expect(page.items[0].items).toBeUndefined();
		expect(page.items[0].clients).toBeUndefined();
	});

	it("orders equal names by id so pages cannot repeat or skip rows", async () => {
		const first = await service.getAll(allAccess, null, null, { limit: 2, page: 1 });
		const second = await service.getAll(allAccess, null, null, { limit: 2, page: 2 });

		expect(first.items.map((row) => row.id)).toEqual([2, 3]);
		expect(second.items.map((row) => row.id)).toEqual([1]);
	});

	it("applies search and visibility to both rows and total count", async () => {
		const page = await service.getAll(ownAccess, null, "alpha", { limit: 1, page: 1 });

		expect(page.items.map((row) => row.name)).toEqual(["alpha"]);
		expect(page.pagination.totalItems).toBe(1);
		expect(page.pagination.totalPages).toBe(1);
	});

	it("still expands relations for detail-style legacy callers", async () => {
		const rows = await service.getAll(allAccess, ["owner", "items", "clients"], null);

		expect(rows[0].owner.name).toBe("admin");
		expect(rows[0].items).toHaveLength(1);
		expect(rows[0].clients).toHaveLength(5);
	});
});
