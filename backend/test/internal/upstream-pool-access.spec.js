import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ host: null, can: vi.fn(), get: vi.fn(), audit: vi.fn() }));
vi.mock("../../internal/proxy-host.js", () => ({ default: { get: state.get } }));
vi.mock("../../internal/audit-log.js", () => ({ default: { add: state.audit } }));
vi.mock("../../internal/anubis.js", () => ({ default: { generatePolicy: vi.fn() } }));
vi.mock("../../lib/terminal-access.js", () => ({ getTerminalAccessToken: () => "test" }));

import service from "../../internal/host-traffic-policy.js";
import { prepareProxyHostPolicies } from "../../internal/proxy-host-policies.js";
import { validateHostTrafficPolicy } from "../../lib/host-traffic-policy.js";

const access = (admin) => ({ isAdmin: async () => admin, can: vi.fn().mockResolvedValue({}) });
const host = (patch = {}) => ({
	id: 12,
	enabled: true,
	forward_scheme: "http",
	forward_host: "example.com",
	forward_port: 80,
	advanced_config: "",
	meta: {},
	...patch,
});
const privatePool = (patch = {}) => ({
	enabled: true,
	targets: [{ id: "db", host: "127.0.0.1", port: 5432 }],
	...patch,
});
let directory;
beforeEach(async () => {
	directory = await fs.mkdtemp(path.join(os.tmpdir(), "shieldpm-pool-access-"));
	vi.stubEnv("DATA_PATH", directory);
	state.host = host();
	state.get.mockReset().mockImplementation(async () => state.host);
	state.audit.mockReset().mockResolvedValue({});
});
afterEach(async () => {
	await service.stop();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	await fs.rm(directory, { recursive: true, force: true });
});

describe("access-aware upstream pool validation", () => {
	it("rejects private pool targets for delegated users", async () => {
		const data = { meta: { upstream_pool: privatePool() } };
		await expect(validateHostTrafficPolicy(access(false), data, host())).rejects.toThrow(
			/loopback|private|administrator/,
		);
		await expect(
			prepareProxyHostPolicies(
				access(false),
				{ forward_scheme: "http", forward_host: "example.com", ...structuredClone(data) },
				{},
				data.meta,
			),
		).rejects.toThrow(/loopback|private|administrator/);
	});

	it("rejects private pool targets even while the pool is disabled", async () => {
		await expect(
			validateHostTrafficPolicy(
				access(false),
				{ meta: { upstream_pool: privatePool({ enabled: false }) } },
				host(),
			),
		).rejects.toThrow(/loopback|private|administrator/);
	});

	it("rejects private host headers and TLS names for delegated users", async () => {
		await expect(
			validateHostTrafficPolicy(
				access(false),
				{
					meta: {
						upstream_pool: privatePool({
							targets: [{ id: "app", host: "8.8.8.8", port: 80 }],
							host_header: "127.0.0.1",
						}),
					},
				},
				host(),
			),
		).rejects.toThrow(/host header/i);
		await expect(
			validateHostTrafficPolicy(
				access(false),
				{
					meta: {
						upstream_pool: privatePool({
							targets: [{ id: "app", host: "8.8.8.8", port: 80 }],
							tls_server_name: "localhost",
						}),
					},
				},
				host(),
			),
		).rejects.toThrow(/TLS server name|localhost/i);
	});

	it("keeps private pool targets for administrators", async () => {
		const data = { meta: { upstream_pool: privatePool({ host_header: "127.0.0.1" }) } };
		await expect(validateHostTrafficPolicy(access(true), data, host())).resolves.toBe(data);
		expect(data.meta.upstream_pool.targets[0].host).toBe("127.0.0.1");
	});

	it("allows public pool targets for delegated users", async () => {
		const data = {
			meta: {
				upstream_pool: privatePool({ targets: [{ id: "app", host: "8.8.8.8", port: 443 }] }),
			},
		};
		await expect(validateHostTrafficPolicy(access(false), data, host())).resolves.toBe(data);
	});

	it("does not TCP-probe private pool targets for delegated users", async () => {
		state.host = host({ meta: { upstream_pool: privatePool() } });
		const connect = vi.spyOn(net, "connect");
		await expect(service.poolStatus(access(false), 12)).rejects.toThrow(/loopback|private|administrator/);
		expect(connect).not.toHaveBeenCalled();
	});

	it("still probes a private pool for administrators", async () => {
		state.host = host({
			meta: { upstream_pool: privatePool({ targets: [{ id: "app", host: "127.0.0.1", port: 9 }] }) },
		});
		const connect = vi.spyOn(net, "connect").mockImplementation(() => {
			const socket = new (class {
				once() {
					return this;
				}
				destroy() {}
			})();
			return socket;
		});
		const result = await service.poolStatus(access(true), 12);
		expect(result.enabled).toBe(true);
		expect(connect).toHaveBeenCalled();
	});
});
