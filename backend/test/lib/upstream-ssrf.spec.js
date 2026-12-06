import { beforeEach, describe, expect, it, vi } from "vitest";

const dnsState = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({
	default: { lookup: dnsState.lookup },
	lookup: dnsState.lookup,
}));

import { validateProxyHostFields, validateStreamHostFields, validateUpstreamHost } from "../../lib/host-input.js";

const access = (admin) => ({ isAdmin: async () => admin });
const publicLookup = (address = "93.184.216.34") =>
	dnsState.lookup.mockResolvedValue([{ address, family: address.includes(":") ? 6 : 4 }]);

beforeEach(() => {
	dnsState.lookup.mockReset();
});

describe("legacy IPv4 literal rejection", () => {
	it.each(["127.1", "0177.0.0.1", "0x7f.0.0.1", "2130706433", "127.000.000.001", "0x7f000001"])(
		"rejects the ambiguous IPv4 form %s before DNS can resolve it",
		async (host) => {
			await expect(validateUpstreamHost(host, { allowPrivate: false })).rejects.toThrow(/IPv4|ambig|invalid/i);
			await expect(
				validateStreamHostFields(access(false), { forwarding_host: host, forwarding_port: 5432 }),
			).rejects.toThrow(/IPv4|ambig|invalid/i);
			expect(dnsState.lookup).not.toHaveBeenCalled();
		},
	);
});

describe("DNS-aware public upstream validation", () => {
	it("resolves a delegated hostname and checks every address", async () => {
		dnsState.lookup.mockResolvedValue([
			{ address: "93.184.216.34", family: 4 },
			{ address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
		]);
		await expect(validateUpstreamHost("backend.example.com", { allowPrivate: false })).resolves.toBe(
			"backend.example.com",
		);
		expect(dnsState.lookup).toHaveBeenCalledWith("backend.example.com", expect.objectContaining({ all: true }));
	});

	it.each([["127.0.0.1.nip.io"], ["loopback.example.com"]])(
		"rejects the DNS name %s when any answer is loopback",
		async (host) => {
			dnsState.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
			await expect(validateUpstreamHost(host, { allowPrivate: false })).rejects.toThrow(/loopback|private/);
		},
	);

	it("rejects a hostname when one of several answers is private", async () => {
		dnsState.lookup.mockResolvedValue([
			{ address: "93.184.216.34", family: 4 },
			{ address: "10.0.0.5", family: 4 },
		]);
		await expect(validateUpstreamHost("mixed.example.com", { allowPrivate: false })).rejects.toThrow(
			/loopback|private/,
		);
	});

	it("fails closed when DNS resolution fails or returns no address", async () => {
		dnsState.lookup.mockRejectedValue(new Error("ENOTFOUND"));
		await expect(validateUpstreamHost("missing.example.com", { allowPrivate: false })).rejects.toThrow(
			/resolve|public/i,
		);
		dnsState.lookup.mockResolvedValue([]);
		await expect(validateUpstreamHost("empty.example.com", { allowPrivate: false })).rejects.toThrow(
			/resolve|public/i,
		);
	});

	it("does not resolve IP literals or administrator hosts", async () => {
		publicLookup();
		await expect(validateUpstreamHost("8.8.8.8", { allowPrivate: false })).resolves.toBe("8.8.8.8");
		await expect(validateUpstreamHost("127.0.0.1", { allowPrivate: true })).resolves.toBe("127.0.0.1");
		await expect(validateUpstreamHost("db.internal", { allowPrivate: true })).resolves.toBe("db.internal");
		expect(dnsState.lookup).not.toHaveBeenCalled();
	});
});

describe("stream, proxy and location forwarding", () => {
	it("blocks delegated streams to loopback and legacy loopback forms", async () => {
		await expect(
			validateStreamHostFields(access(false), { forwarding_host: "127.0.0.1", forwarding_port: 5432 }),
		).rejects.toThrow(/loopback|private/);
		await expect(
			validateStreamHostFields(access(false), { forwarding_host: "127.1", forwarding_port: 5432 }),
		).rejects.toThrow(/IPv4|ambig|invalid/i);
		await expect(
			validateStreamHostFields(access(false), { forwarding_host: "db.example.com", forwarding_port: 5432 }),
		).rejects.toThrow(/resolve|public/i);
	});

	it("keeps the administrator exception for private streams", async () => {
		await expect(
			validateStreamHostFields(access(true), { forwarding_host: "127.0.0.1", forwarding_port: 5432 }),
		).resolves.toBeUndefined();
		await expect(
			validateStreamHostFields(access(true), { forwarding_host: "127.1", forwarding_port: 5432 }),
		).rejects.toThrow(/IPv4|ambig|invalid/i);
	});

	it("accepts a public stream target and a public IP", async () => {
		await expect(
			validateStreamHostFields(access(false), { forwarding_host: "8.8.8.8", forwarding_port: 443 }),
		).resolves.toBeUndefined();
		publicLookup();
		await expect(
			validateStreamHostFields(access(false), { forwarding_host: "stream.example.com", forwarding_port: 443 }),
		).resolves.toBeUndefined();
	});

	it("applies the DNS boundary to proxy hosts and custom locations", async () => {
		dnsState.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
		await expect(
			validateProxyHostFields(access(false), { forward_scheme: "http", forward_host: "backend.example.com" }),
		).rejects.toThrow(/loopback|private/);
		await expect(
			validateProxyHostFields(access(false), {
				locations: [{ path: "/api", forward_scheme: "http", forward_host: "backend.example.com" }],
			}),
		).rejects.toThrow(/loopback|private/);
	});

	it("keeps IPv6 behaviour strict without loosening public literals", async () => {
		await expect(validateUpstreamHost("::1", { allowPrivate: false })).rejects.toThrow(/loopback|private/);
		await expect(validateUpstreamHost("::ffff:127.0.0.1", { allowPrivate: false })).rejects.toThrow(
			/loopback|private/,
		);
		await expect(validateUpstreamHost("2606:4700:4700::1111", { allowPrivate: false })).resolves.toBe(
			"2606:4700:4700::1111",
		);
		await expect(validateUpstreamHost("::1", { allowPrivate: true })).resolves.toBe("::1");
	});
});
