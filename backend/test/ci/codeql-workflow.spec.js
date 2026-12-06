import fs from "node:fs";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import { backendSourcePath } from "../helpers/source-path.js";

const workflow = load(fs.readFileSync(backendSourcePath("..", ".github", "workflows", "codeql.yml"), "utf8"));
const analyze = workflow.jobs.analyze;
const init = analyze.steps.find((step) => step.uses?.includes("codeql-action/init"));
const buildModeExpression = "$" + "{{ matrix.build-mode }}";

describe("CodeQL workflow", () => {
	it("analyzes JavaScript, Python and GitHub Actions", () => {
		expect(analyze.strategy.matrix.include.map((entry) => entry.language)).toEqual([
			"javascript",
			"python",
			"actions",
		]);
	});

	it("uses the interpreted-language build mode instead of autobuild", () => {
		for (const entry of analyze.strategy.matrix.include) {
			expect(entry["build-mode"]).toBe("none");
		}
		expect(init.with["build-mode"]).toBe(buildModeExpression);
		expect(analyze.steps.some((step) => step.uses?.includes("codeql-action/autobuild"))).toBe(false);
	});

	it("keeps the existing CodeQL configuration and analysis permissions", () => {
		expect(init.with["config-file"]).toBe("./.github/codeql/codeql-config.yml");
		expect(analyze.permissions).toMatchObject({
			actions: "read",
			contents: "read",
			"security-events": "write",
		});
	});
});
