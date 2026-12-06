import fs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const readFile = (path) => fs.readFileSync(join(repoRoot, path), "utf8");
const strictConfig = JSON.parse(readFile("backend/tsconfig.strict.json"));
const baseConfig = JSON.parse(readFile("backend/tsconfig.json"));
const packageManifest = JSON.parse(readFile("backend/package.json"));
const workflow = readFile(".github/workflows/lint-and-format.yml");

const SECURITY_MODULES = [
	"lib/encryption.js",
	"lib/encrypted-json.js",
	"lib/host-input.js",
	"lib/host-traffic-policy.js",
	"lib/terminal-host-key.js",
	"lib/upload-limits.js",
];

describe("strict backend security subset", () => {
	it("enables strict checking while the global backend config stays lenient", () => {
		expect(strictConfig.extends).toBe("./tsconfig.json");
		expect(strictConfig.compilerOptions.strict).toBe(true);
		expect(baseConfig.compilerOptions.checkJs).toBe(true);
		expect(baseConfig.compilerOptions.strict).toBe(false);
	});

	it("covers the security-sensitive input, crypto and upload modules", () => {
		for (const module of SECURITY_MODULES) {
			expect(strictConfig.files).toContain(module);
		}
	});

	it("is runnable locally and enforced by the quality workflow before tests", () => {
		expect(packageManifest.scripts["typecheck:strict"]).toContain("tsconfig.strict.json");
		expect(workflow).toContain(
			"- name: Check strict backend security subset\n        working-directory: backend\n        run: node node_modules/typescript/bin/tsc -p tsconfig.strict.json",
		);
		expect(workflow.indexOf("Check strict backend security subset")).toBeLessThan(
			workflow.indexOf("Run backend tests"),
		);
	});

	it("contains no type-check suppressions in the checked modules", () => {
		for (const module of strictConfig.files.filter((file) => file.endsWith(".js"))) {
			const source = readFile(join("backend", module));
			expect(source).not.toMatch(/@ts-(?:ignore|expect-error|nocheck)/);
		}
	});
});
