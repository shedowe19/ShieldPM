import { expect, type Page, test } from "@playwright/test";
import axe from "axe-core";
import { installMockApi, signIn } from "./support/mock-api";

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
	const errors: string[] = [];
	pageErrors.set(page, errors);
	page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(({ page }) => {
	expect(pageErrors.get(page), "The application must not produce uncaught browser errors").toEqual([]);
});

test("keeps login, top-host analytics, route fallback, a11y, keyboard focus, and dashboard-note saves inside a mocked browser", async ({
	page,
}) => {
	const api = await installMockApi(page);

	await signIn(page);
	await expect(page.getByRole("heading", { name: "Top Proxy Hosts" })).toBeVisible();
	await expect.poll(() => api.topHostSorts).toEqual(["requests"]);
	await page.getByRole("tab", { name: "Top Bandwidth Consumers" }).click();
	await expect(page.getByRole("heading", { name: "Top Bandwidth Consumers" })).toBeVisible();
	await expect.poll(() => api.topHostSorts).toEqual(["requests", "bytes"]);
	await expect(page.getByTestId("dashboard-top-bandwidth")).toContainText(/1\.5\s?kB/);
	await page.getByRole("tab", { name: "Top Server Errors" }).click();
	await expect(page.getByRole("heading", { name: "Top Server Errors" })).toBeVisible();
	await expect.poll(() => api.topHostSorts).toEqual(["requests", "bytes", "server_errors"]);
	await expect(
		page.getByTestId("dashboard-top-server-errors").getByRole("link", { name: "api.e2e.test" }),
	).toHaveAttribute("href", "/analytics?host=7&range=24h");

	await page.goto("/");
	await expect(page.getByTestId("app-content")).toBeVisible();
	const skipLink = page.getByRole("link", { name: "Skip to main content" });
	await page.keyboard.press("Tab");
	await expect(skipLink).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.getByTestId("app-content")).toBeFocused();

	await page.getByLabel("Add Note").click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await dialog.getByLabel("Note Content").fill("Browser-safe note");
	await dialog.getByRole("button", { name: "Save" }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByText("Browser-safe note")).toBeVisible();
	await expect
		.poll(() =>
			api.requests.filter((request) => request.path === "/api/dashboard/notes" && request.method === "POST"),
		)
		.toEqual([
			{
				body: { color: "yellow", content: "Browser-safe note", position: 0 },
				method: "POST",
				path: "/api/dashboard/notes",
			},
		]);

	await page.addScriptTag({ content: axe.source });
	const violations = await page.evaluate(async () => {
		const result = await (globalThis as typeof globalThis & { axe: typeof axe }).axe.run(document);
		return result.violations
			.filter((violation) => violation.impact === "serious" || violation.impact === "critical")
			.map((violation) => violation.id);
	});
	expect(violations).toEqual([]);

	await page.goto("/not-a-real-route");
	await expect(page.getByTestId("app-content")).toContainText("Oops… You just found an error page");
});

test("shows audit row icons at their intended size and preserves filter and details actions", async ({
	page,
}, testInfo) => {
	await installMockApi(page);
	await signIn(page);
	await page.goto("/audit-log");

	const row = page.getByRole("row").filter({ hasText: "E2E Firewall List" });
	const actionLabels = ["Filter by user ID 1", "Filter by object ID 12", "View Details"];
	await expect(row).toBeVisible();

	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 900 });
		await row.getByRole("button", { name: "View Details", exact: true }).scrollIntoViewIfNeeded();

		for (const label of actionLabels) {
			const button = row.getByRole("button", { name: label, exact: true });
			await expect(button).toBeVisible();
			await button.scrollIntoViewIfNeeded();
			await expect(button).toBeInViewport({ ratio: 1 });
			const geometry = await button.evaluate((element) => {
				const svg = element.querySelector("svg");
				if (!svg) throw new Error("Audit action has no SVG icon");
				const buttonRect = element.getBoundingClientRect();
				const iconRect = svg.getBoundingClientRect();
				const style = getComputedStyle(svg);
				return {
					button: { height: buttonRect.height, width: buttonRect.width },
					icon: { height: iconRect.height, width: iconRect.width },
					insideButton:
						iconRect.left >= buttonRect.left &&
						iconRect.right <= buttonRect.right &&
						iconRect.top >= buttonRect.top &&
						iconRect.bottom <= buttonRect.bottom,
					opacity: Number(style.opacity),
					visibility: style.visibility,
				};
			});
			expect(geometry.button.width, `${label} button width at ${width}px`).toBeGreaterThanOrEqual(24);
			expect(geometry.button.height, `${label} button height at ${width}px`).toBeGreaterThanOrEqual(24);
			expect(geometry.icon.width, `${label} SVG width at ${width}px`).toBeGreaterThanOrEqual(15);
			expect(geometry.icon.height, `${label} SVG height at ${width}px`).toBeGreaterThanOrEqual(15);
			expect(geometry.insideButton).toBe(true);
			expect(geometry.opacity).toBeGreaterThan(0);
			expect(geometry.visibility).toBe("visible");
			if (label !== "View Details") await expect(button).toHaveAttribute("title", label);
		}
		await row
			.getByRole("button", { name: "View Details", exact: true })
			.locator("..")
			.screenshot({ animations: "disabled", path: testInfo.outputPath(`audit-actions-${width}.png`) });
	}

	const userFilterRequest = page.waitForRequest((request) => {
		const url = new URL(request.url());
		return url.pathname === "/api/audit-log" && url.searchParams.get("user_id") === "1";
	});
	await row.getByRole("button", { name: "Filter by user ID 1", exact: true }).click();
	await userFilterRequest;
	await expect(page.getByLabel("User ID", { exact: true })).toHaveValue("1");

	const objectFilterRequest = page.waitForRequest((request) => {
		const url = new URL(request.url());
		return (
			url.pathname === "/api/audit-log" &&
			url.searchParams.get("object_id") === "12" &&
			url.searchParams.get("object_type") === "firewall-list" &&
			url.searchParams.get("user_id") === "1"
		);
	});
	await row.getByRole("button", { name: "Filter by object ID 12", exact: true }).click();
	await objectFilterRequest;
	await expect(page.getByLabel("Object ID", { exact: true })).toHaveValue("12");

	await row.getByRole("button", { name: "View Details", exact: true }).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await expect(page.getByRole("dialog")).toContainText("E2E Firewall List");
});

test("configures upstream and cache policies in the real host dialog", async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 1100 });
	const api = await installMockApi(page);
	await signIn(page);
	await page.goto("/nginx/proxy");
	const row = page.getByRole("row").filter({ hasText: "api.e2e.test" });
	await expect(row).toBeVisible();
	await row.getByRole("button", { name: "Open action menu", exact: true }).click();
	await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole("combobox", { name: "Domain Names", exact: true })).toBeVisible();
	await expect(dialog.getByRole("tab", { name: /wasm|wasi|webassembly/i })).toHaveCount(0);
	await dialog.getByRole("tab", { name: "Upstreams", exact: true }).click();
	await expect(dialog.getByText("HTTP 200", { exact: false })).toBeVisible();
	await dialog.getByLabel("Weight / canary share", { exact: true }).fill("3");
	await expect(dialog.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
	await dialog.screenshot({ path: testInfo.outputPath("host-upstream.png"), animations: "disabled" });
	await dialog.getByRole("tab", { name: "Cache", exact: true }).click();
	await dialog.getByLabel("TTL (seconds)", { exact: true }).fill("120");
	await expect(dialog.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
	await dialog.getByLabel("Exact request URI to purge (blank: entire host)", { exact: true }).fill("/app.js?v=2");
	await dialog.getByRole("button", { name: "Purge saved cache", exact: true }).click();
	await expect(dialog.getByText("Removed cache entries: 2", { exact: true })).toBeVisible();
	await dialog.screenshot({ path: testInfo.outputPath("host-cache.png"), animations: "disabled" });
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	await expect(dialog).toBeHidden();
	const update = api.requests.find((r) => r.method === "PUT" && r.path === "/api/nginx/proxy-hosts/7");
	expect(update?.body).toMatchObject({
		meta: {
			retained: { custom_value: "preserved" },
			waf_ruleset: "base",
			upstream_pool: { targets: [{ weight: 3 }] },
			cache_policy: { routes: [{ path: "/", ttl_seconds: 120 }] },
		},
	});

	expect(api.requests.filter((r) => r.method === "DELETE" && r.path.endsWith("/cache"))).toHaveLength(1);
});

test("navigates incident details and verifies a backup without requesting activation", async ({ page }, testInfo) => {
	const api = await installMockApi(page);
	await signIn(page);
	await page.getByRole("link", { name: "Incident center", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Incident center", exact: true })).toBeVisible();
	await expect(page.getByText("E2E origin unavailable", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "api.e2e.test", exact: true }).click();
	await expect(page.getByRole("img", { name: "Latency · last 24 hours", exact: true })).toBeVisible();
	await page
		.getByTestId("app-content")
		.screenshot({ path: testInfo.outputPath("incident-detail.png"), animations: "disabled" });
	await page.getByRole("link", { name: "Instance backups", exact: true }).click();
	await expect(page.getByText("E2E encrypted backup", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Select for verification or restore", exact: true }).click();
	await page.getByLabel("Archive password", { exact: true }).fill("e2e-archive-password");
	await page.getByRole("button", { name: "Verify with isolated restore", exact: true }).click();
	await expect.poll(() => api.requests.filter((r) => r.path.endsWith("/preflight")).length).toBe(1);
	await expect(
		page.getByText("Archive authentication, hashes, database and Nginx checks passed.", { exact: true }),
	).toBeVisible();
	expect(api.requests.filter((r) => r.path.endsWith("/restore"))).toEqual([]);
	await page
		.getByTestId("app-content")
		.screenshot({ path: testInfo.outputPath("backup-verification.png"), animations: "disabled" });
});
