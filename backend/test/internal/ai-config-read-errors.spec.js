import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ database: null }));
vi.mock("../../db.js", async () => {
	const { default: knex } = await import("knex");
	state.database = knex({ client: "better-sqlite3", connection: { filename: ":memory:" }, useNullAsDefault: true });
	return { default: () => state.database };
});
vi.mock("../../lib/config.js", () => ({ isSqlite: () => true, getEncryptionKey: () => "0".repeat(64) }));
vi.mock("../../internal/ai/executor.js", () => ({ executeTools: vi.fn() }));
vi.mock("../../internal/ai/tools.js", () => ({ getToolDefinitions: vi.fn() }));
vi.mock("../../internal/audit-log.js", () => ({ default: { add: vi.fn() } }));
vi.mock("../../internal/nginx.js", () => ({ default: {} }));
vi.mock("../../logger.js", () => ({
	global: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
	migrate: { info: vi.fn() },
	isSecretFieldName: (name) => /(key|secret|token|password)/i.test(name),
}));

import ai from "../../internal/ai.js";
import { decrypt, encrypt } from "../../lib/encryption.js";
import errs from "../../lib/error.js";
import { global as logger } from "../../logger.js";
import { up as createSettingsTable } from "../../migrations/20190227065017_settings.js";
import Setting from "../../models/setting.js";

const access = { can: vi.fn(async () => true) };
const savedConfig = {
	enabled: true,
	provider: "local",
	api_key: "stored-secret",
	base_url: "https://llm.example.com/v1",
	model: "saved-model",
};

describe("AI configuration read errors preserve saved settings", () => {
	beforeAll(async () => createSettingsTable(state.database));
	beforeEach(async () => {
		await Setting.query().delete();
		access.can.mockReset().mockResolvedValue(true);
		await Setting.query().insert({
			id: "ai-config",
			name: "AI configuration",
			description: "Existing saved configuration",
			value: "true",
			meta: { ...savedConfig, api_key: encrypt(savedConfig.api_key) },
		});
	});
	afterEach(() => vi.restoreAllMocks());
	afterAll(async () => state.database.destroy());

	it("returns defaults only for an actually missing configuration row", async () => {
		await Setting.query().delete();
		expect(await ai.getConfig(access)).toMatchObject({
			enabled: false,
			provider: "gemini",
			api_key: "",
			api_key_configured: false,
			model: "",
		});
	});

	it("never returns or logs the decrypted provider key", async () => {
		const config = await ai.getConfig(access);
		const serialized = JSON.stringify(config);
		expect(config).toMatchObject({
			api_key: "********",
			api_key_configured: true,
			model: savedConfig.model,
		});
		expect(serialized).not.toContain(savedConfig.api_key);
		for (const method of [logger.info, logger.warn, logger.error, logger.debug]) {
			expect(JSON.stringify(method.mock.calls)).not.toContain(savedConfig.api_key);
		}
	});

	it("propagates a database read failure and returns the preserved saved configuration after recovery", async () => {
		const before = await state.database("setting").where("id", "ai-config").first();
		const error = Object.assign(new Error("Database unavailable"), { status: 503 });
		vi.spyOn(Setting, "query").mockImplementationOnce(() => {
			throw error;
		});
		await expect(ai.getConfig(access)).rejects.toBe(error);
		expect(await state.database("setting").where("id", "ai-config").first()).toEqual(before);
		expect(await ai.getConfig(access)).toMatchObject({
			...savedConfig,
			api_key: "********",
			api_key_configured: true,
		});
	});

	it("does not turn a settings:get permission failure into defaults", async () => {
		const error = new errs.PermissionError("Settings read denied");
		access.can.mockImplementation(async (permission) => {
			if (permission === "settings:get") throw error;
			return true;
		});
		await expect(ai.getConfig(access)).rejects.toBe(error);
		expect((await Setting.query().findById("ai-config")).meta.model).toBe(savedConfig.model);
	});

	it("does not overwrite saved metadata when the existence check during save fails", async () => {
		const before = await state.database("setting").where("id", "ai-config").first();
		const error = Object.assign(new Error("Read failed during save"), { status: 503 });
		vi.spyOn(Setting, "query").mockImplementationOnce(() => {
			throw error;
		});
		await expect(ai.setConfig(access, { enabled: false, provider: "gemini" })).rejects.toBe(error);
		expect(await state.database("setting").where("id", "ai-config").first()).toEqual(before);
	});

	it("keeps successful reads and saves using the actual settings model and encrypted API key", async () => {
		const changed = { ...(await ai.getConfig(access)), model: "new-model" };
		const saved = await ai.setConfig(access, changed);
		expect(JSON.stringify(saved)).not.toContain(savedConfig.api_key);
		expect(saved).toMatchObject({ api_key: "********", api_key_configured: true, model: "new-model" });
		expect(await ai.getConfig(access)).toMatchObject({
			...savedConfig,
			api_key: "********",
			api_key_configured: true,
			model: "new-model",
		});
		const current = await Setting.query().findById("ai-config");
		expect(current.meta.api_key).not.toBe(savedConfig.api_key);
		expect(decrypt(current.meta.api_key)).toBe(savedConfig.api_key);
	});

	it("clears the stored API key only on an explicit empty api_key", async () => {
		const saved = await ai.setConfig(access, {
			enabled: true,
			provider: "local",
			api_key: "",
			base_url: savedConfig.base_url,
			model: savedConfig.model,
		});

		expect(saved).toMatchObject({ api_key: "", api_key_configured: false });
		const current = await Setting.query().findById("ai-config");
		expect(current.meta.api_key).toBe("");
		const config = await ai.getConfig(access);
		expect(config).toMatchObject({ api_key: "", api_key_configured: false });
		expect(JSON.stringify(config)).not.toContain(savedConfig.api_key);
	});

	it("preserves the stored API key when api_key is omitted", async () => {
		const { api_key: _apiKey, api_key_configured: _configured, ...withoutKey } = await ai.getConfig(access);
		const saved = await ai.setConfig(access, { ...withoutKey, model: "kept-model" });

		expect(saved).toMatchObject({ api_key: "********", api_key_configured: true, model: "kept-model" });
		const current = await Setting.query().findById("ai-config");
		expect(decrypt(current.meta.api_key)).toBe(savedConfig.api_key);
	});
});
