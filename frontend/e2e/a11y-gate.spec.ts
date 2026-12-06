import { expect, test } from "@playwright/test";
import { expectNoSeriousAxeViolations, setDarkTheme } from "./support/axe";
import { installMockApi, signIn } from "./support/mock-api";

test.describe("WCAG 2.2 AA release gate", () => {
	test("login screen is accessible in light and dark mode", async ({ page }, testInfo) => {
		await installMockApi(page);
		await page.goto("/");
		const heading = page.getByRole("heading", { level: 1, name: "Login to your account" });
		await expect(heading).toBeVisible();
		await expect(page.locator("main")).toHaveCount(1);
		await expect(page.locator("h1")).toHaveCount(1);
		await page.screenshot({ path: testInfo.outputPath("login-light.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "login-light", testInfo);

		await page.getByLabel("Email address").fill("not-an-email");
		await page.getByLabel("Password").fill("short");
		await page.getByRole("button", { name: "Sign in" }).click();
		const email = page.getByLabel("Email address");
		const password = page.getByLabel("Password");
		await expect(email).toHaveAttribute("aria-invalid", "true");
		await expect(email).toHaveAttribute("aria-describedby", "email-error");
		await expect(password).toHaveAttribute("aria-invalid", "true");
		await expect(password).toHaveAttribute("aria-describedby", "password-error");
		await expect(page.locator("#email-error")).toHaveAttribute("role", "alert");
		await expect(page.locator("#password-error")).toHaveAttribute("role", "alert");
		await expect(email).toHaveAttribute("required", "");
		await page.screenshot({ path: testInfo.outputPath("login-errors.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "login-errors", testInfo);

		await setDarkTheme(page);
		await page.screenshot({ path: testInfo.outputPath("login-dark.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "login-dark", testInfo);
	});

	test("first-run setup screen is accessible", async ({ page }, testInfo) => {
		await installMockApi(page, { setup: false });
		await page.goto("/");
		const heading = page.getByRole("heading", { level: 1, name: "Welcome!" });
		await expect(heading).toBeVisible();
		await expect(page.locator("main")).toHaveCount(1);
		await expect(page.locator("h1")).toHaveCount(1);
		await page.screenshot({ path: testInfo.outputPath("setup-light.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "setup-light", testInfo);

		await page.getByRole("button", { name: "Save" }).click();
		const token = page.getByLabel("Setup token");
		await expect(token).toHaveAttribute("aria-invalid", "true");
		await expect(token).toHaveAttribute("aria-describedby", "setup-token-hint setup-token-error");
		await expect(page.locator("#setup-token-error")).toHaveAttribute("role", "alert");
		await expect(token).toHaveAttribute("required", "");
		await page.screenshot({ path: testInfo.outputPath("setup-errors.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "setup-errors", testInfo);
	});

	test("dashboard is accessible on desktop, mobile and in dark mode", async ({ page }, testInfo) => {
		await installMockApi(page);
		await signIn(page);
		await expect(page.getByRole("heading", { level: 1, name: /E2E Administrator/ })).toBeVisible();
		await expect(page.getByRole("heading", { name: "Top Proxy Hosts" })).toBeVisible();
		await expect(page.locator("main")).toHaveCount(1);
		await page.screenshot({ path: testInfo.outputPath("dashboard-desktop.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "dashboard-desktop", testInfo);

		await setDarkTheme(page);
		await page.screenshot({ path: testInfo.outputPath("dashboard-dark.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "dashboard-dark", testInfo);

		await page.setViewportSize({ width: 390, height: 844 });
		await page.screenshot({ path: testInfo.outputPath("dashboard-mobile.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "dashboard-mobile", testInfo);
	});

	test("proxy-host dialog, all tabs and the success toast are accessible on the full page", async ({
		page,
	}, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 1100 });
		await installMockApi(page);
		await signIn(page);
		await page.goto("/nginx/proxy");
		const row = page.getByRole("row").filter({ hasText: "api.e2e.test" });
		await expect(row).toBeVisible();
		await row.getByRole("button", { name: "Open action menu", exact: true }).click();
		await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole("combobox", { name: "Domain Names", exact: true })).toHaveAttribute(
			"aria-required",
			"true",
		);
		const forwardHost = dialog.getByLabel("Forward Hostname / IP", { exact: true });
		await forwardHost.fill("");
		await forwardHost.blur();
		await expect(forwardHost).toHaveAttribute("aria-invalid", "true");
		await expect(forwardHost).toHaveAttribute("aria-describedby", "forwardHost-error");
		await expect(dialog.locator("#forwardHost-error")).toHaveAttribute("role", "alert");
		await forwardHost.fill("127.0.0.1");
		await page.screenshot({ path: testInfo.outputPath("proxy-host-dialog.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "proxy-host-dialog-details", testInfo);

		for (const tab of ["Custom Locations", "SSL", "Upstreams", "Cache"]) {
			await dialog.getByRole("tab", { name: tab, exact: true }).click();
			await expect(dialog.getByRole("tabpanel")).toBeVisible();
			await expectNoSeriousAxeViolations(
				page,
				`proxy-host-dialog-${tab.toLowerCase().replaceAll(" ", "-")}`,
				testInfo,
			);
		}

		await dialog.getByRole("button", { name: "Save", exact: true }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByText("Proxy Host has been saved", { exact: true })).toBeVisible();
		await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();
		await page.screenshot({ path: testInfo.outputPath("proxy-host-toast.png"), animations: "disabled" });
		await expectNoSeriousAxeViolations(page, "proxy-host-toast", testInfo);
	});

	test("reduced motion stops the endless pulse and page animations", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await installMockApi(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { level: 1, name: "Login to your account" })).toBeVisible();

		const pageAnimation = await page
			.locator(".animate-in")
			.first()
			.evaluate((element) => {
				const style = getComputedStyle(element);
				return { duration: style.animationDuration, iterations: style.animationIterationCount };
			});
		expect(pageAnimation.iterations).toBe("1");
		expect(Number.parseFloat(pageAnimation.duration)).toBeLessThanOrEqual(0.001);

		const pulseAnimation = await page.evaluate(() => {
			const element = document.createElement("span");
			element.className = "animate-breathing";
			document.body.append(element);
			const name = getComputedStyle(element).animationName;
			element.remove();
			return name;
		});
		expect(pulseAnimation).toBe("none");
	});
});
