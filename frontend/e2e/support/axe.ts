import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, type Page, type TestInfo } from "@playwright/test";
import axe from "axe-core";

export interface AxeViolation {
	id: string;
	impact: string | null;
	help: string;
	nodes: Array<{
		target: string;
		failureSummary: string | null;
		contrast: { fgColor: string; bgColor: string; contrastRatio: number } | null;
	}>;
}

export interface AxeAudit {
	label: string;
	url: string;
	violations: AxeViolation[];
}

async function settleAnimations(page: Page) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		const finite = document.getAnimations().filter((animation) => {
			const timing = animation.effect?.getComputedTiming();
			return timing !== undefined && Number.isFinite(timing.endTime);
		});
		await Promise.all(finite.map((animation) => animation.finished.catch(() => undefined)));
	});
}

export async function auditAccessibility(page: Page, label: string): Promise<AxeAudit> {
	await settleAnimations(page);
	await page.addScriptTag({ content: axe.source });
	const result = await page.evaluate(async () => {
		const runner = (globalThis as typeof globalThis & { axe: typeof axe }).axe;
		const audit = await runner.run(document, {
			rules: {
				"color-contrast": { enabled: true },
			},
		});
		return {
			url: window.location.pathname,
			violations: audit.violations.map((violation) => ({
				id: violation.id,
				impact: violation.impact ?? null,
				help: violation.help,
				nodes: violation.nodes.map((node) => {
					const contrast = node.any.find((check) => check.id === "color-contrast")?.data as
						| { fgColor?: string; bgColor?: string; contrastRatio?: number }
						| undefined;
					return {
						target: node.target.join(" "),
						failureSummary: node.failureSummary ?? null,
						contrast: contrast?.fgColor
							? {
									fgColor: contrast.fgColor,
									bgColor: contrast.bgColor ?? "",
									contrastRatio: contrast.contrastRatio ?? 0,
								}
							: null,
					};
				}),
			})),
		};
	});
	return { label, ...result };
}

export async function expectNoSeriousAxeViolations(page: Page, label: string, testInfo?: TestInfo): Promise<AxeAudit> {
	const audit = await auditAccessibility(page, label);
	if (process.env.A11Y_REPORT_DIR) {
		await mkdir(process.env.A11Y_REPORT_DIR, { recursive: true });
		await writeFile(resolve(process.env.A11Y_REPORT_DIR, `${label}.json`), JSON.stringify(audit, null, 2));
	}
	await testInfo?.attach(`${label}-axe.json`, {
		body: JSON.stringify(audit, null, 2),
		contentType: "application/json",
	});
	const blocking = audit.violations.filter(
		(violation) => violation.impact === "serious" || violation.impact === "critical",
	);
	expect(blocking, `${label} must not contain serious or critical axe violations (${audit.url})`).toEqual([]);
	return audit;
}

export async function setDarkTheme(page: Page) {
	const toggle = page.getByRole("button", { name: "Toggle Theme" });
	await toggle.click();
	await page.getByRole("menuitem", { name: "Dark", exact: true }).click();
	await expect(page.locator("body")).toHaveClass(/dark/);
}
