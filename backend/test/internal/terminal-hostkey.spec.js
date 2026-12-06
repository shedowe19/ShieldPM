import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null, audit: vi.fn(), sshConnections: 0, clients: new Set() }));

vi.mock("../../db.js", async () => {
	const { default: knex } = await import("knex");
	state.db = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	return { default: () => state.db };
});
vi.mock("../../lib/config.js", () => ({
	getEncryptionKey: () => "01".repeat(32),
	isSqlite: () => true,
	isPostgres: () => false,
}));
vi.mock("../../lib/encryption.js", () => ({ decrypt: (value) => value, encrypt: (value) => value }));
vi.mock("../../logger.js", () => ({ internal: {}, debug: vi.fn() }));
vi.mock("../../internal/audit-log.js", () => ({ default: { add: state.audit } }));

import { Server, utils } from "ssh2";
import internalProxyHost from "../../internal/proxy-host.js";
import terminal from "../../internal/terminal.js";
import { createTerminalSessionToken } from "../../lib/terminal-access.js";
import { normalizeHostKeyFingerprint } from "../../lib/terminal-host-key.js";

const origin = "https://term.example.test";
// ssh2 1.17.0 can occasionally emit an Ed25519 private key that its own parser
// rejects ("Malformed OpenSSH private key"). Retry until the key parses so the
// SSH fixture cannot fail a CI run for a key-generation defect.
const keyPair = () => {
	for (let attempt = 0; attempt < 20; attempt++) {
		const pair = utils.generateKeyPairSync("ed25519");
		try {
			const parsed = utils.parseKey(pair.private);
			if (!(parsed instanceof Error)) return pair;
		} catch {
			// Retry a fresh key pair.
		}
	}
	throw new Error("Could not generate a parseable SSH host key");
};
const fingerprint = (privateKey) =>
	`sha256:${createHash("sha256").update(utils.parseKey(privateKey).getPublicSSH()).digest("hex")}`;

const startSshServer = (hostKey) =>
	new Promise((resolve) => {
		const server = new Server({ hostKeys: [hostKey] }, (client) => {
			state.sshConnections++;
			state.clients.add(client);
			client.on("close", () => state.clients.delete(client));
			client.on("error", () => {});
			client.on("authentication", (ctx) => {
				if (ctx.method === "password" && ctx.username === "deploy" && ctx.password === "secret") ctx.accept();
				else ctx.reject();
			});
			client.on("ready", () => {
				client.on("session", (accept) => {
					const session = accept();
					session.on("pty", (acceptPty) => acceptPty?.());
					session.on("shell", (acceptShell) => {
						const stream = acceptShell();
						stream.write("terminal ready\r\n");
					});
				});
			});
		});
		server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
	});

const closeServer = (server) => new Promise((resolve) => server.close(resolve));

const access = () => ({
	can: vi.fn().mockResolvedValue({ permission_visibility: "all" }),
	token: { getUserId: () => 1 },
});

const hostRow = (overrides = {}) => ({
	id: 7,
	owner_user_id: 1,
	forward_scheme: "terminal",
	forward_host: "127.0.0.1",
	forward_port: 22,
	terminal_host: "127.0.0.1",
	terminal_port: 22,
	terminal_username: "deploy",
	terminal_auth_type: "password",
	terminal_password: "secret",
	terminal_private_key: null,
	terminal_host_key: null,
	is_deleted: 0,
	enabled: 1,
	meta: {},
	...overrides,
});

const insertHost = async (overrides = {}) => {
	await state.db("proxy_host").insert(hostRow(overrides));
	await state.db("host_domain").insert({ proxy_host_id: 7, domain_name: "term.example.test" });
};

const connect = async (id = 7) => {
	const ws = new EventEmitter();
	ws.sent = [];
	ws.closed = [];
	ws.send = (payload) => ws.sent.push(JSON.parse(payload));
	ws.close = (code, reason) => ws.closed.push({ code, reason });
	await terminal.handleConnection(ws, {
		url: `/api/nginx/proxy-hosts/${id}/terminal/ws`,
		headers: {
			origin,
			host: "term.example.test",
			"sec-websocket-protocol": `shieldpm-terminal, shieldpm-terminal.${createTerminalSessionToken(id)}`,
		},
	});
	return ws;
};

const waitFor = (predicate, timeout = 5000) => vi.waitFor(predicate, { timeout, interval: 20 });

/** @type {any} */
let serverA;
/** @type {any} */
let serverB;
let keys;

beforeAll(async () => {
	await state.db.schema.createTable("user", (table) => {
		table.increments("id");
		table.string("name");
		table.string("nickname");
		table.string("email");
		table.json("roles");
		table.integer("is_deleted").notNullable().defaultTo(0);
		table.integer("is_disabled").notNullable().defaultTo(0);
	});
	await state.db.schema.createTable("proxy_host", (table) => {
		table.increments("id");
		table.integer("owner_user_id");
		table.string("forward_scheme");
		table.string("forward_host");
		table.integer("forward_port");
		table.string("terminal_host");
		table.integer("terminal_port");
		table.string("terminal_username");
		table.string("terminal_auth_type");
		table.text("terminal_password");
		table.text("terminal_private_key");
		table.string("terminal_host_key");
		table.integer("is_deleted").notNullable().defaultTo(0);
		table.integer("enabled").notNullable().defaultTo(1);
		table.json("meta");
		table.string("created_on");
		table.string("modified_on");
	});
	await state.db.schema.createTable("host_domain", (table) => {
		table.increments("id");
		table.integer("proxy_host_id");
		table.string("domain_name");
	});
	await state.db("user").insert([
		{ id: 1, name: "admin", roles: JSON.stringify(["admin"]) },
		{ id: 2, name: "delegated", roles: JSON.stringify([]) },
	]);
	keys = { a: keyPair(), b: keyPair() };
	serverA = await startSshServer(keys.a.private);
	serverB = await startSshServer(keys.b.private);
});

afterAll(async () => {
	await closeServer(serverA.server);
	await closeServer(serverB.server);
	await state.db.destroy();
});

beforeEach(async () => {
	state.audit.mockClear();
	state.sshConnections = 0;
	for (const client of state.clients) client.end();
	state.clients.clear();
	await state.db("host_domain").del();
	await state.db("proxy_host").del();
});

afterEach(() => {
	for (const client of state.clients) client.end();
	state.clients.clear();
});

describe("terminal SSH host key pinning", () => {
	it("pins the SHA-256 host key on the first successful connection", async () => {
		await insertHost({ terminal_port: serverA.port });
		const ws = await connect();

		await waitFor(async () => {
			const row = await state.db("proxy_host").where("id", 7).first();
			expect(row.terminal_host_key).toBe(fingerprint(keys.a.private));
		});
		await waitFor(() => expect(ws.sent).toContainEqual({ type: "status", status: "connected" }));
		expect(state.audit).toHaveBeenCalledWith(
			null,
			expect.objectContaining({
				action: "terminal.host_key_pinned",
				object_type: "terminal-host",
				object_id: 7,
				outcome: "success",
			}),
		);
	});

	it("blocks a changed host key, keeps the pin and audits the mismatch", async () => {
		await insertHost({ terminal_port: serverA.port });
		const first = await connect();
		await waitFor(() => expect(first.sent).toContainEqual({ type: "status", status: "connected" }));
		await waitFor(async () => {
			const row = await state.db("proxy_host").where("id", 7).first();
			expect(row.terminal_host_key).toBe(fingerprint(keys.a.private));
		});

		await state.db("proxy_host").where("id", 7).update({ terminal_port: serverB.port });
		const second = await connect();
		await waitFor(() => expect(second.closed.length).toBeGreaterThan(0));
		expect(second.sent.some((message) => message.type === "error" && /host key/i.test(message.message))).toBe(true);
		expect(second.closed[0].reason).toMatch(/host key/i);

		const row = await state.db("proxy_host").where("id", 7).first();
		expect(row.terminal_host_key).toBe(fingerprint(keys.a.private));
		expect(state.audit).toHaveBeenCalledWith(
			null,
			expect.objectContaining({
				action: "terminal.host_key_mismatch",
				object_type: "terminal-host",
				object_id: 7,
				outcome: "denied",
			}),
		);
	});

	it("allows a reviewed reset and pins the rotated key on the next connection", async () => {
		await insertHost({ terminal_port: serverB.port, terminal_host_key: fingerprint(keys.a.private) });
		const denied = await connect();
		await waitFor(() => expect(denied.closed.length).toBeGreaterThan(0));

		const result = await internalProxyHost.resetTerminalHostKey(access(), { id: 7 });
		expect(result).toEqual({ id: 7, terminal_host_key: null });
		expect((await state.db("proxy_host").where("id", 7).first()).terminal_host_key).toBeNull();
		expect(state.audit).toHaveBeenCalledWith(
			expect.objectContaining({ token: expect.anything() }),
			expect.objectContaining({ action: "terminal.host_key_reset", object_type: "proxy-host", object_id: 7 }),
		);

		const rotated = await connect();
		await waitFor(() => expect(rotated.sent).toContainEqual({ type: "status", status: "connected" }));
		await waitFor(async () => {
			const row = await state.db("proxy_host").where("id", 7).first();
			expect(row.terminal_host_key).toBe(fingerprint(keys.b.private));
		});
	});

	it("refuses a delegated owner's private terminal target before opening SSH", async () => {
		await insertHost({ owner_user_id: 2, terminal_host: "127.0.0.1", terminal_port: serverA.port });
		const ws = await connect();

		await waitFor(() => expect(ws.closed.length).toBeGreaterThan(0));
		expect(ws.closed[0].reason).toMatch(/target|private|permitted/i);
		expect(state.sshConnections).toBe(0);
		expect(state.audit).toHaveBeenCalledWith(
			null,
			expect.objectContaining({
				action: "terminal.session_denied",
				object_id: 7,
				outcome: "denied",
				meta: expect.objectContaining({ reason: "terminal_target" }),
			}),
		);
	});

	it("keeps private targets available to an administrator-owned host", async () => {
		await insertHost({ owner_user_id: 1, terminal_host: "127.0.0.1", terminal_port: serverA.port });
		const ws = await connect();
		await waitFor(() => expect(ws.sent).toContainEqual({ type: "status", status: "connected" }));
		const row = await state.db("proxy_host").where("id", 7).first();
		expect(normalizeHostKeyFingerprint(row.terminal_host_key)).toBe(
			normalizeHostKeyFingerprint(fingerprint(keys.a.private)),
		);
	});
});
