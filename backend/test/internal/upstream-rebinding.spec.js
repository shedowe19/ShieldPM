import fs from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dnsState = vi.hoisted(() => ({ lookup: vi.fn() }));
const auditState = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock("../../internal/audit-log.js", () => ({ default: { add: auditState.add } }));
vi.mock("node:dns/promises", () => ({
	default: { lookup: dnsState.lookup },
	lookup: dnsState.lookup,
}));

import nginx from "../../internal/nginx.js";

const publicAddress = "93.184.216.34";
const host = (patch = {}) => ({
	id: 42,
	enabled: true,
	owner: { roles: ["user"] },
	forward_scheme: "http",
	forward_host: "rebind.example.com",
	forward_port: 8080,
	domain_names: ["app.example.test"],
	certificate_id: 0,
	access_list_id: 0,
	advanced_config: "",
	locations: [],
	meta: {},
	...patch,
});

beforeEach(() => {
	dnsState.lookup.mockReset();
	dnsState.lookup.mockResolvedValue([{ address: publicAddress, family: 4 }]);
	auditState.add.mockReset().mockResolvedValue({});
});

describe("delegated upstream pinning", () => {
	it("renders a validated IP instead of the delegated hostname", async () => {
		const rendered = await nginx.renderConfig("proxy_host", host());
		expect(rendered).toContain(`proxy_pass http://${publicAddress}:8080$request_uri;`);
		expect(rendered).not.toContain("proxy_pass http://rebind.example.com");
	});

	it("keeps Host and TLS SNI while pinning HTTPS", async () => {
		const rendered = await nginx.renderConfig(
			"proxy_host",
			host({ forward_scheme: "https", forward_host: "tls.example.com" }),
		);
		expect(rendered).toContain(`proxy_pass https://${publicAddress}:8080$request_uri;`);
		expect(rendered).toContain('proxy_ssl_name "tls.example.com";');
		expect(rendered).toContain("proxy_ssl_server_name on;");
		expect(rendered).not.toContain("proxy_pass https://tls.example.com");
	});

	it("pins custom locations and upstream pool targets", async () => {
		const rendered = await nginx.renderConfig(
			"proxy_host",
			host({
				locations: [
					{
						path: "/api",
						forward_scheme: "http",
						forward_host: "location.example.com",
						forward_port: 9000,
					},
				],
				meta: {
					upstream_pool: {
						enabled: true,
						targets: [{ id: "primary", host: "pool.example.com", port: 8080 }],
					},
				},
			}),
		);
		expect(rendered).toContain(`server ${publicAddress}:8080`);
		expect(rendered).toContain(`proxy_pass http://${publicAddress}:9000$request_uri;`);
		expect(rendered).not.toContain("server pool.example.com");
		expect(rendered).not.toContain("proxy_pass http://location.example.com");
	});

	it("pins delegated stream targets", async () => {
		const rendered = await nginx.renderConfig("stream", {
			id: 7,
			enabled: true,
			owner: { roles: ["user"] },
			incoming_port: 25565,
			tcp_forwarding: true,
			udp_forwarding: false,
			forwarding_host: "stream.example.com",
			forwarding_port: 25565,
			advanced_config: "",
		});
		expect(rendered).toContain(`proxy_pass ${publicAddress}:25565;`);
		expect(rendered).not.toContain("proxy_pass stream.example.com");
	});

	it("rejects a delegated hostname that rebinds after the first render", async () => {
		const first = await nginx.renderConfig("proxy_host", host());
		expect(first).toContain(`proxy_pass http://${publicAddress}:8080$request_uri;`);

		dnsState.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
		await expect(nginx.renderConfig("proxy_host", host())).rejects.toThrow(/loopback|private/);
		// A reload of another host only reuses the already pinned config.
		expect(first).not.toContain("127.0.0.1");
		expect(first).not.toContain("proxy_pass http://rebind.example.com");
	});

	it("quarantines the config and audits a refused regeneration", async () => {
		const rename = vi.spyOn(fs, "rename").mockResolvedValue();
		dnsState.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
		await expect(nginx.generateConfig("proxy_host", host())).rejects.toMatchObject({ upstream_boundary: true });
		expect(rename).toHaveBeenCalledWith(
			expect.stringMatching(/proxy_host\/42\.conf$/),
			expect.stringMatching(/proxy_host\/42\.conf\.err$/),
		);
		expect(auditState.add).toHaveBeenCalledWith(
			null,
			expect.objectContaining({ action: "upstream_boundary_rejected", object_type: "proxy-host", object_id: 42 }),
		);
		rename.mockRestore();
	});

	it("audits a refused stream regeneration with the stream object type", async () => {
		const rename = vi.spyOn(fs, "rename").mockResolvedValue();
		dnsState.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
		await expect(
			nginx.generateConfig("stream", {
				id: 8,
				enabled: true,
				owner: { roles: ["user"] },
				incoming_port: 25565,
				tcp_forwarding: true,
				udp_forwarding: false,
				forwarding_host: "private.example.com",
				forwarding_port: 25565,
				advanced_config: "",
			}),
		).rejects.toMatchObject({ upstream_boundary: true });
		expect(auditState.add).toHaveBeenCalledWith(
			null,
			expect.objectContaining({ action: "upstream_boundary_rejected", object_type: "stream", object_id: 8 }),
		);
		rename.mockRestore();
	});

	it("keeps administrator hostnames unpinned and allows private targets", async () => {
		const rendered = await nginx.renderConfig(
			"proxy_host",
			host({ owner: { roles: ["admin"] }, forward_host: "admin.internal" }),
		);
		expect(rendered).toContain("proxy_pass http://admin.internal:8080$request_uri;");
		expect(dnsState.lookup).not.toHaveBeenCalled();
	});
});
