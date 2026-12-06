import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ isSetup: vi.fn(async () => true) }));

vi.mock("../../lib/express/jwt.js", () => ({ default: () => (_req, _res, next) => next() }));
vi.mock("../../lib/express/demo.js", () => ({ default: (_req, _res, next) => next() }));
vi.mock("../../schema/index.js", () => ({ getCompiledSchema: async () => ({}) }));
vi.mock("../../setup.js", () => ({ isSetup: state.isSetup }));
vi.mock("../../logger.js", () => ({ debug: vi.fn(), express: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../../routes/main.js", async () => {
	const { default: express } = await import("express");
	const router = express.Router();
	router.get("/users", (_req, res) => res.json([]));
	router.post("/tokens", (_req, res) => res.json({ ok: true }));
	return { default: router };
});

import app from "../../app.js";
import { API_READ_LIMIT, API_WRITE_LIMIT, apiReadLimiter, apiWriteLimiter } from "../../lib/express/api-rate-limit.js";

// Worst case of the pre-fix Analytics tab: status every 2 s (450), summary and
// series every 10 s (90 each), health every 15 s (60) and DB stats every 30 s
// (30). The split read limiter must absorb this whole 15-minute window.
const ANALYTICS_REQUESTS_PER_15_MIN = 720;

const postJson = (origin, path, body = "{}") =>
	fetch(`${origin}${path}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body,
	});

describe("split global API limiter on the actual Nginx upstream path", () => {
	let server;
	let origin;
	beforeAll(async () => {
		server = app.listen(0, "127.0.0.1");
		await new Promise((resolve) => server.once("listening", resolve));
		origin = `http://127.0.0.1:${server.address().port}`;
	});
	beforeEach(async () => {
		await Promise.all([apiReadLimiter.resetKey("127.0.0.1"), apiWriteLimiter.resetKey("127.0.0.1")]);
	});
	afterAll(async () => {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	});

	it("serves a complete 15-minute analytics polling window and keeps login reachable", async () => {
		for (let i = 0; i < ANALYTICS_REQUESTS_PER_15_MIN; i++) {
			const response = await fetch(`${origin}/users`);
			expect(response.status).toBe(200);
			await response.arrayBuffer();
			if (i === 0) {
				expect(response.headers.get("ratelimit-limit")).toBe(String(API_READ_LIMIT));
			}
		}

		const login = await postJson(origin, "/tokens");
		expect(login.status).toBe(200);
		await login.arrayBuffer();
		expect(state.isSetup).not.toHaveBeenCalled();
	}, 30000);

	it("still blocks write floods without using up the read budget", async () => {
		for (let i = 0; i < API_WRITE_LIMIT; i++) {
			const response = await postJson(origin, "/tokens");
			expect(response.status).toBe(200);
			await response.arrayBuffer();
			if (i === 0) {
				expect(response.headers.get("ratelimit-limit")).toBe(String(API_WRITE_LIMIT));
			}
		}

		const rejected = await postJson(origin, "/tokens");
		expect(rejected.status).toBe(429);
		expect(await rejected.json()).toMatchObject({ error: { code: 429 } });
		expect(state.isSetup).not.toHaveBeenCalled();

		const read = await fetch(`${origin}/users`);
		expect(read.status).toBe(200);
		await read.arrayBuffer();
	}, 30000);
});
