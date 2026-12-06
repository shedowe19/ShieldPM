import { beforeEach, describe, expect, it, vi } from "vitest";

const dnsState = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({
	default: { lookup: dnsState.lookup },
	lookup: dnsState.lookup,
}));

import {
	validateAdvancedConfig,
	validateBandwidthLimit,
	validateForwardQuery,
	validateGitRepositoryUrl,
	validateIndexFile,
	validateLocationPath,
	validateProxyHostFields,
	validateRedirectionHostFields,
	validateStreamHostFields,
	validateUpstreamHost,
	validateWebRoot,
} from "../../lib/host-input.js";

const access = (admin) => ({ isAdmin: async () => admin });
beforeEach(() => {
	dnsState.lookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});

describe("host input validation", () => {
	it("allows public upstreams for delegated users and rejects internal targets", async () => {
		dnsState.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
		await expect(validateUpstreamHost("example.com", { allowPrivate: false })).resolves.toBe("example.com");
		await expect(validateUpstreamHost("8.8.8.8", { allowPrivate: false })).resolves.toBe("8.8.8.8");
		await expect(validateUpstreamHost("2606:4700:4700::1111", { allowPrivate: false })).resolves.toBe(
			"2606:4700:4700::1111",
		);
		await expect(validateUpstreamHost("127.0.0.1", { allowPrivate: false })).rejects.toThrow(/loopback|private/);
		await expect(validateUpstreamHost("169.254.169.254", { allowPrivate: false })).rejects.toThrow(
			/loopback|private/,
		);
		await expect(validateUpstreamHost("10.0.0.5", { allowPrivate: false })).rejects.toThrow(/loopback|private/);
		await expect(validateUpstreamHost("localhost", { allowPrivate: false })).rejects.toThrow(/localhost/);
		await expect(validateUpstreamHost("nextcloud", { allowPrivate: false })).rejects.toThrow(/fully-qualified/);
		await expect(validateUpstreamHost("127.0.0.1", { allowPrivate: true })).resolves.toBe("127.0.0.1");
		await expect(validateUpstreamHost("nextcloud", { allowPrivate: true })).resolves.toBe("nextcloud");
	});

	it("rejects unix sockets for delegated users and Nginx syntax in upstreams", async () => {
		await expect(validateUpstreamHost("unix:/var/run/docker.sock:")).rejects.toThrow(/unix socket/);
		await expect(validateUpstreamHost("unix:/var/run/docker.sock:", { allowPrivate: true })).resolves.toBe(
			"unix:/var/run/docker.sock:",
		);
		await expect(validateUpstreamHost('example.com"; os.execute("id")')).rejects.toThrow(/whitespace|valid/);
		await expect(validateUpstreamHost("example.com; return 200")).rejects.toThrow(/whitespace|valid/);
		await expect(validateUpstreamHost("http://example.com")).rejects.toThrow(/scheme/);
	});

	it("confines path roots to the managed web root for delegated users", () => {
		expect(validateWebRoot("/data/websites/site", { allowPrivate: false })).toBe("/data/websites/site");
		expect(() => validateWebRoot("/data", { allowPrivate: false })).toThrow(/below/);
		expect(() => validateWebRoot("/data/websites/../keys.json", { allowPrivate: false })).toThrow(/\.\./);
		expect(validateWebRoot("/var/www/site", { allowPrivate: true })).toBe("/var/www/site");
	});

	it("validates values interpolated into Nginx and Lua", () => {
		expect(validateBandwidthLimit("10m")).toBe("10m");
		expect(() => validateBandwidthLimit('1m"; os.execute("id"); --')).toThrow(/bandwidth_limit/);
		expect(validateForwardQuery("api_key=123&x=a%20b")).toBe("api_key=123&x=a%20b");
		expect(() => validateForwardQuery('x=1"')).toThrow(/forward_query/);
		expect(() => validateForwardQuery("$http_authorization")).toThrow(/forward_query/);
		expect(validateIndexFile("index.html")).toBe("index.html");
		expect(validateIndexFile("sub/index.html")).toBe("sub/index.html");
		expect(() => validateIndexFile("../../etc/passwd")).toThrow(/index_file/);
		expect(validateLocationPath("/app")).toBe("/app");
		expect(() => validateLocationPath("/app; return 200")).toThrow(/location path/);
		expect(() => validateLocationPath("~ ^/app")).toThrow(/location path/);
		expect(() => validateLocationPath("/$http_authorization")).toThrow(/location path/);
	});

	it("rejects credentials embedded in repository URLs", async () => {
		expect(validateGitRepositoryUrl("https://git.example.com/org/repo.git")).toBe(
			"https://git.example.com/org/repo.git",
		);
		expect(validateGitRepositoryUrl("git@github.com:org/repo.git")).toBe("git@github.com:org/repo.git");
		for (const repository of [
			"https://user:ghp_secret@git.example.com/org/repo.git",
			"https://ghp_secret@git.example.com/org/repo.git",
			"https://git.example.com/org/repo.git?private_token=secret",
		]) {
			expect(() => validateGitRepositoryUrl(repository)).toThrow(/git_repo_url/);
		}
		await expect(
			validateProxyHostFields(access(true), {
				git_repo_url: "https://user:ghp_secret@git.example.com/org/repo.git",
			}),
		).rejects.toMatchObject({ name: "ValidationError", status: 400 });
	});

	it("accepts only the persisted request-rate units used by the Lua template", async () => {
		for (const unit of ["s", "m", null]) {
			await expect(validateProxyHostFields(access(false), { adv_limit_req_unit: unit })).resolves.toBeUndefined();
		}
		for (const payload of ['"; os.execute("id"); --', "", "seconds", "S", 1]) {
			await expect(validateProxyHostFields(access(false), { adv_limit_req_unit: payload })).rejects.toThrow(
				/adv_limit_req_unit/,
			);
		}
		await expect(
			validateProxyHostFields(access(false), { adv_limit_req_unit: '"; os.execute("id"); --' }),
		).rejects.toMatchObject({ name: "ValidationError", status: 400 });
	});

	it("reserves advanced configuration and path forwarding for administrators", async () => {
		await expect(validateAdvancedConfig(access(false), "alias /data;")).rejects.toThrow(/administrator/);
		await expect(validateAdvancedConfig(access(true), "alias /data;")).resolves.toBe("alias /data;");
		await expect(
			validateProxyHostFields(access(false), { forward_scheme: "path", forward_host: "/data/websites/site" }),
		).rejects.toThrow(/administrator/);
		await expect(
			validateProxyHostFields(access(true), { forward_scheme: "path", forward_host: "/var/www/site" }),
		).resolves.toBeUndefined();
	});

	it("rejects nested advanced configuration for delegated users", async () => {
		await expect(
			validateProxyHostFields(access(false), {
				locations: [
					{
						path: "/app",
						forward_scheme: "http",
						forward_host: "example.com",
						forward_port: 80,
						advanced_config: "alias /data;",
					},
				],
			}),
		).rejects.toThrow(/administrator/);
	});

	it("requires TLS for terminal hosts", async () => {
		await expect(
			validateProxyHostFields(access(true), {
				forward_scheme: "terminal",
				forward_host: "example.com",
				ssl_forced: false,
			}),
		).rejects.toThrow(/TLS/);
		await expect(
			validateProxyHostFields(access(true), {
				forward_scheme: "terminal",
				forward_host: "example.com",
				ssl_forced: true,
				certificate_id: 4,
			}),
		).resolves.toBeUndefined();
	});

	it("applies the delegated public-upstream policy to terminal_host", async () => {
		const terminal = (terminal_host) => ({
			forward_scheme: "terminal",
			forward_host: "example.com",
			terminal_host,
			ssl_forced: true,
			certificate_id: 4,
		});
		await expect(validateProxyHostFields(access(false), terminal("127.0.0.1"))).rejects.toThrow(/terminal_host/);
		await expect(validateProxyHostFields(access(false), terminal("169.254.169.254"))).rejects.toThrow(
			/terminal_host/,
		);
		await expect(validateProxyHostFields(access(false), terminal("localhost"))).rejects.toThrow(/terminal_host/);
		dnsState.lookup.mockImplementation(async (name) => [
			{ address: name === "private.example.test" ? "10.0.0.5" : "93.184.216.34", family: 4 },
		]);
		await expect(validateProxyHostFields(access(false), terminal("private.example.test"))).rejects.toThrow(
			/terminal_host/,
		);
		await expect(validateProxyHostFields(access(false), terminal("ssh.example.test"))).resolves.toBeUndefined();
		await expect(validateProxyHostFields(access(true), terminal("127.0.0.1"))).resolves.toBeUndefined();
		await expect(validateProxyHostFields(access(true), terminal("nextcloud"))).resolves.toBeUndefined();
	});

	it("revalidates terminal_host when a later update only changes the SSH target", async () => {
		dnsState.lookup.mockImplementation(async (name) => [
			{ address: name === "private.example.test" ? "10.0.0.5" : "93.184.216.34", family: 4 },
		]);
		await expect(
			validateProxyHostFields(
				access(false),
				{ terminal_host: "private.example.test" },
				{
					forward_scheme: "terminal",
					forward_host: "ssh.example.test",
					terminal_host: "ssh.example.test",
					ssl_forced: true,
					certificate_id: 4,
				},
			),
		).rejects.toThrow(/terminal_host/);
	});

	it("validates redirection and stream fields", async () => {
		await expect(
			validateRedirectionHostFields(access(false), { forward_domain_name: "example.com" }),
		).resolves.toBeUndefined();
		await expect(
			validateRedirectionHostFields(access(false), { forward_domain_name: "example.com; return 200" }),
		).rejects.toThrow(/whitespace/);
		await expect(
			validateStreamHostFields(access(false), { forwarding_host: "unix:/var/run/docker.sock:" }),
		).rejects.toThrow(/unix socket/);
		await expect(validateStreamHostFields(access(false), { forwarding_port: 70000 })).rejects.toThrow(/65535/);
		await expect(
			validateRedirectionHostFields(access(true), { forward_domain_name: "unix:/var/run/docker.sock:" }),
		).rejects.toThrow(/unix socket/);
	});
});
