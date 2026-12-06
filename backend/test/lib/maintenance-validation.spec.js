import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateMaintenanceDate, validateProxyHostFields } from "../../lib/host-input.js";
import { validateHostTrafficPolicy } from "../../lib/host-traffic-policy.js";
import utils from "../../lib/utils.js";

const access = (admin) => ({ isAdmin: async () => admin });
const injection = "2026-01-01T00:00:00Z'; add_header X-Injected yes; #";

const renderTemplate = (name, data) =>
	utils.getRenderEngine().renderFile(name, {
		env: process.env,
		access_list: { meta: {} },
		access_list_id: 0,
		...data,
	});

describe("maintenance datetime validation", () => {
	it.each([
		["2026-10-25 04:30:00"],
		["2026-10-25T04:30:00"],
		["2026-10-25T04:30:00Z"],
		["2026-10-25T04:30:00.123Z"],
		["2026-10-25T04:30:00+02:00"],
		["2024-02-29T23:59:59Z"],
	])("accepts the existing datetime format %s", (value) => {
		expect(validateMaintenanceDate(value, "maintenance_end")).toBe(value);
	});

	it("accepts null and empty values as no scheduled maintenance", () => {
		expect(validateMaintenanceDate(null, "maintenance_end")).toBeNull();
		expect(validateMaintenanceDate(undefined, "maintenance_end")).toBeNull();
		expect(validateMaintenanceDate("", "maintenance_end")).toBeNull();
	});

	it.each([
		[injection],
		["2026-01-01 00:00:00; add_header X-Injected yes;"],
		["2026-01-01 00:00:00#"],
		["2026-01-01 00:00:00'"],
		['2026-01-01 00:00:00"'],
		["2026-01-01 00:00:00\\"],
		["2026-01-01 00:00:00\n"],
		["2026-01-01T00:00:00Z\x07"],
		["2026-02-31 00:00:00"],
		["2026-13-01 00:00:00"],
		["2026-01-01 24:00:00"],
		["2026-01-01 00:60:00"],
		["2026-01-01"],
		["01/01/2026 00:00:00"],
		["2026-01-01 00:00:00.123456789"],
		["2026-01-01T00:00:00+14:01"],
		["2026-01-01T00:00:00+23:00"],
		[`2026-01-01 00:00:00${"0".repeat(64)}`],
	])("rejects an unsafe or invalid maintenance value %j", (value) => {
		expect(() => validateMaintenanceDate(value, "maintenance_end")).toThrow(/maintenance_end/);
	});

	it("rejects the audit injection payload through the host write validator", async () => {
		await expect(
			validateProxyHostFields(access(false), {
				forward_scheme: "http",
				forward_host: "example.com",
				maintenance_end: injection,
			}),
		).rejects.toThrow(/maintenance_end/);
		await expect(
			validateProxyHostFields(access(true), {
				forward_scheme: "http",
				forward_host: "example.com",
				maintenance_start: injection,
			}),
		).rejects.toThrow(/maintenance_start/);
	});

	it("keeps the legitimate SQL and ISO datetimes writable", async () => {
		await expect(
			validateProxyHostFields(access(false), {
				forward_scheme: "http",
				forward_host: "example.com",
				maintenance_start: "2026-10-25 04:30:00",
				maintenance_end: "2026-10-25T05:30:00Z",
			}),
		).resolves.toBeUndefined();
	});

	it("blocks the payload on GitOps and revision policy writes as well", async () => {
		await expect(
			validateHostTrafficPolicy(null, { forward_scheme: "http", maintenance_end: injection }, {}),
		).rejects.toThrow(/maintenance_end/);
		await expect(
			validateHostTrafficPolicy(null, { forward_scheme: "http", maintenance_end: "2026-10-25 04:30:00" }, {}),
		).resolves.toBeDefined();
	});
});

describe("maintenance template escaping", () => {
	beforeEach(() => {
		vi.stubEnv("IPV4_BINDING", "0.0.0.0");
		vi.stubEnv("IPV6_BINDING", "[::]");
		vi.stubEnv("DISABLE_IPV6", "false");
		vi.stubEnv("DISABLE_HTTP", "false");
		vi.stubEnv("HTTP_PORT", "80");
		vi.stubEnv("HTTPS_PORT", "443");
		vi.stubEnv("STREAM_LISTEN_LOCALHOST", "false");
	});
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	it("keeps a legacy hostile maintenance value inside one quoted Nginx argument", async () => {
		const reason = `x' \\ $host <script>alert("x")</script>\nadd_header X-Injected yes; #`;
		const rendered = await renderTemplate("_proxy_logic.conf", {
			id: 42,
			maintenance_mode: true,
			maintenance_end: injection,
			maintenance_reason: reason,
		});
		const line = rendered.split("\n").find((candidate) => candidate.includes("sub_filter"));
		expect(line).toBeDefined();
		// The two Nginx arguments contribute exactly four single quotes. Any raw
		// quote from the data would break out of the replacement string.
		expect(line.match(/'/gu)).toHaveLength(4);
		expect(line).toContain("&#39;");
		expect(line).toContain("&quot;");
		expect(line).toContain("&lt;script&gt;");
		expect(line).not.toContain("<script>");
		expect(line).toContain("&#36;host");
		expect(line).toContain("&#92;");
		expect(line).not.toContain("\nadd_header");
	});
});
