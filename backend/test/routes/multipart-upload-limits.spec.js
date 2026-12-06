import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	access: null,
	validate: vi.fn(),
	upload: vi.fn(),
	audit: vi.fn(),
	userUpload: vi.fn(),
}));

vi.mock("../../lib/express/jwt-decode.js", () => ({
	default: () => (_req, res, next) => {
		res.locals.access = state.access;
		next();
	},
}));
vi.mock("../../internal/certificate.js", () => ({
	default: { validate: state.validate, upload: state.upload, get: vi.fn(), download: vi.fn() },
}));
vi.mock("../../internal/audit-log.js", () => ({ default: { add: state.audit } }));
vi.mock("../../internal/pki.js", () => ({ default: {} }));
vi.mock("../../internal/user.js", () => ({ default: { uploadAvatar: state.userUpload } }));
vi.mock("../../lib/access.js", () => ({ default: class Access {} }));
vi.mock("../../lib/config.js", () => ({ isDestructiveTestMode: () => false }));
vi.mock("../../lib/express/user-id-from-me.js", () => ({
	default: (req, _res, next) => {
		req.params.user_id = Number(req.params.user_id);
		next();
	},
}));
vi.mock("../../setup.js", () => ({ isSetup: async () => true, isSetupTokenValid: () => false }));
vi.mock("../../lib/validator/index.js", () => ({ default: async (_schema, payload) => payload }));
vi.mock("../../lib/validator/api.js", () => ({ default: async (_schema, payload) => payload }));
vi.mock("../../schema/index.js", () => ({ getValidationSchema: () => ({}) }));

import certificatesRouter from "../../routes/nginx/certificates.js";
import usersRouter from "../../routes/users.js";

const access = (can = vi.fn().mockResolvedValue({})) => ({ can, isAdmin: async () => false });

const form = (fields) => {
	const data = new FormData();
	for (const [name, value] of fields) data.append(name, new Blob([value]), `${name}.pem`);
	return data;
};

let server;
let origin;
beforeAll(async () => {
	const app = express();
	app.use("/nginx/certificates", certificatesRouter);
	app.use("/users", usersRouter);
	app.use((error, _req, res, _next) => res.status(error.status ?? 400).json({ error: error.message }));
	server = await new Promise((resolve) => {
		const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
	});
	origin = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
	server.closeAllConnections();
	await new Promise((resolve) => server.close(resolve));
});
beforeEach(() => {
	vi.clearAllMocks();
	state.access = access();
	state.validate.mockResolvedValue({ certificate: { cn: "example.test" }, certificate_key: true });
	state.userUpload.mockReset().mockResolvedValue({ url: "/users/7/avatar/image" });
});

describe("certificate multipart upload limits", () => {
	it("rejects a request with more files than the certificate form allows", async () => {
		const response = await fetch(`${origin}/nginx/certificates/validate`, {
			method: "POST",
			body: form([
				["certificate", "cert"],
				["certificate", "cert2"],
				["certificate", "cert3"],
				["certificate", "cert4"],
			]),
		});
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ error: expect.stringMatching(/three|many|files/i) });
		expect(state.validate).not.toHaveBeenCalled();
	});

	it("requires certificate create permission before parsing or validating an upload", async () => {
		state.access = access(
			vi.fn().mockRejectedValue(Object.assign(new Error("Permission Denied"), { status: 403 })),
		);
		const response = await fetch(`${origin}/nginx/certificates/validate`, {
			method: "POST",
			body: form([["certificate", "cert"]]),
		});
		expect(response.status).toBe(403);
		expect(state.access.can).toHaveBeenCalledWith("certificates:create");
		expect(state.validate).not.toHaveBeenCalled();
	});

	it("still accepts the legitimate certificate, key and intermediate upload", async () => {
		const response = await fetch(`${origin}/nginx/certificates/validate`, {
			method: "POST",
			body: form([
				["certificate", "cert"],
				["certificate_key", "key"],
				["intermediate_certificate", "chain"],
			]),
		});
		expect(response.status).toBe(200);
		expect(state.validate).toHaveBeenCalledOnce();
	});
});

describe("avatar multipart upload limits", () => {
	it("rejects a request with more than one avatar file", async () => {
		const response = await fetch(`${origin}/users/7/avatar`, {
			method: "POST",
			body: form([
				["avatar", "one"],
				["avatar", "two"],
			]),
		});
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ error: expect.stringMatching(/avatar|file/i) });
		expect(state.userUpload).not.toHaveBeenCalled();
	});

	it("accepts one avatar file", async () => {
		state.userUpload.mockResolvedValue({ url: "/users/7/avatar/image" });
		const response = await fetch(`${origin}/users/7/avatar`, {
			method: "POST",
			body: form([["avatar", "one"]]),
		});
		expect(response.status).toBe(200);
		expect(state.userUpload).toHaveBeenCalledOnce();
	});
});
