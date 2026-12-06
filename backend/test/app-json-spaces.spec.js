import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/express/jwt.js", () => ({ default: () => (_req, _res, next) => next() }));
vi.mock("../lib/express/demo.js", () => ({ default: (_req, _res, next) => next() }));
vi.mock("../schema/index.js", () => ({ getCompiledSchema: async () => ({}) }));
vi.mock("../setup.js", () => ({ isSetup: async () => true }));
vi.mock("../logger.js", () => ({ debug: vi.fn(), express: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../routes/main.js", async () => {
	const { default: express } = await import("express");
	const router = express.Router();
	router.get("/json-shape", (_req, res) => res.json({ nested: { value: 1 } }));
	return { default: router };
});

const loadApp = async (nodeEnv) => {
	vi.resetModules();
	vi.stubEnv("NODE_ENV", nodeEnv);
	const module = await import("../app.js");
	return module.default;
};

const readJsonBody = async (app) => {
	const server = app.listen(0, "127.0.0.1");
	await new Promise((resolve) => server.once("listening", resolve));
	try {
		const origin = `http://127.0.0.1:${server.address().port}`;
		const response = await fetch(`${origin}/json-shape`);
		expect(response.status).toBe(200);
		return await response.text();
	} finally {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	}
};

describe("json spaces", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("keeps pretty JSON in development", async () => {
		const app = await loadApp("development");
		expect(app.get("json spaces")).toBe(2);
		const body = await readJsonBody(app);
		expect(JSON.parse(body)).toEqual({ nested: { value: 1 } });
		expect(body).toContain("\n");
		expect(body).toContain('  "nested"');
	});

	it("returns compact JSON in production", async () => {
		const app = await loadApp("production");
		expect(app.get("json spaces")).toBeUndefined();
		const body = await readJsonBody(app);
		expect(JSON.parse(body)).toEqual({ nested: { value: 1 } });
		expect(body).toBe('{"nested":{"value":1}}');
	});
});
