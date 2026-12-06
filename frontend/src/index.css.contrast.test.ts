import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

function block(selector: string): string {
	const start = css.indexOf(selector);
	if (start === -1) throw new Error(`Missing ${selector} block`);
	const open = css.indexOf("{", start);
	const close = css.indexOf("}", open);
	return css.slice(open + 1, close);
}

function token(source: string, name: string): [number, number, number] {
	const match = source.match(new RegExp(`${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`));
	if (!match) throw new Error(`Missing ${name}`);
	return [Number(match[1]), Number(match[2]) / 100, Number(match[3]) / 100];
}

function luminance(name: string, source: string): number {
	const [hue, saturation, lightness] = token(source, name);
	const c = (1 - Math.abs(2 * lightness - 1)) * saturation;
	const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
	const m = lightness - c / 2;
	const [r, g, b] =
		hue < 60
			? [c, x, 0]
			: hue < 120
				? [x, c, 0]
				: hue < 180
					? [0, c, x]
					: hue < 240
						? [0, x, c]
						: hue < 300
							? [x, 0, c]
							: [c, 0, x];
	const linear = (channel: number) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
	return 0.2126 * linear(r + m) + 0.7152 * linear(g + m) + 0.0722 * linear(b + m);
}

function contrast(foreground: string, background: string, source: string): number {
	const a = luminance(foreground, source);
	const b = luminance(background, source);
	const [lighter, darker] = a > b ? [a, b] : [b, a];
	return (lighter + 0.05) / (darker + 0.05);
}

describe("destructive colour tokens", () => {
	it.each([
		["light", ":root {", ":root"],
		["dark", ".dark {", ".dark"],
	])("keep destructive text at WCAG AA contrast in %s mode", (_label, selector) => {
		const source = block(selector);
		expect(contrast("--destructive-text", "--background", source)).toBeGreaterThanOrEqual(4.5);
	});

	it.each([
		["light", ":root {"],
		["dark", ".dark {"],
	])("keep destructive fill labels readable in %s mode", (_label, selector) => {
		const source = block(selector);
		expect(contrast("--destructive-foreground", "--destructive", source)).toBeGreaterThanOrEqual(4.5);
	});

	it("does not reuse the fill token for destructive text", () => {
		expect(css).toContain("--destructive-text:");
		expect(css).toMatch(/\.text-destructive\s*\{\s*color:\s*hsl\(var\(--destructive-text\)\);/);
	});
});

describe("semantic status colour tokens", () => {
	it.each([
		["light", ":root {"],
		["dark", ".dark {"],
	])("keep success and warning text readable in %s mode", (_label, selector) => {
		const source = block(selector);
		expect(contrast("--success-text", "--background", source)).toBeGreaterThanOrEqual(4.5);
		expect(contrast("--warning-text", "--background", source)).toBeGreaterThanOrEqual(4.5);
	});

	it.each([
		["light", ":root {"],
		["dark", ".dark {"],
	])("keep the success and warning badge labels readable in %s mode", (_label, selector) => {
		const source = block(selector);
		expect(contrast("--success-foreground", "--success", source)).toBeGreaterThanOrEqual(4.5);
		expect(contrast("--warning-foreground", "--warning", source)).toBeGreaterThanOrEqual(4.5);
	});

	it.each([
		["light", ":root {", ":root"],
		["dark", ".dark {", ".dark"],
	])("keeps muted tab text at WCAG AA on the tab surface in %s mode", (_label, selector) => {
		const source = block(selector);
		expect(contrast("--muted-foreground", "--muted", source)).toBeGreaterThanOrEqual(4.5);
	});

	it("uses the semantic badge variants instead of raw fill colours", () => {
		const badge = readFileSync(resolve(process.cwd(), "src/components/ui/badge.tsx"), "utf8");
		expect(badge).toContain("bg-success text-success-foreground");
		expect(badge).toContain("bg-warning text-warning-foreground");
		expect(badge).not.toMatch(/bg-(green|yellow)-500/);
	});

	it("keeps the brand action button on an AA background", () => {
		const button = readFileSync(resolve(process.cwd(), "src/components/ui/button.tsx"), "utf8");
		expect(button).toContain('brand: "bg-lime-700 text-white hover:bg-lime-800"');
	});
});

describe("reduced motion", () => {
	it("stops infinite and transitional animation when the user asks for it", () => {
		expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
		expect(css).toMatch(/\.animate-breathing\s*\{\s*animation:\s*none\s*!important;/);
		expect(css).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
		expect(css).toMatch(/animation-iteration-count:\s*1\s*!important/);
	});
});
