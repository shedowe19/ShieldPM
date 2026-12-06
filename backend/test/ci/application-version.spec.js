import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { backendSourcePath } from "../helpers/source-path.js";

const read = (relativePath) => fs.readFileSync(backendSourcePath("..", relativePath), "utf8");
const version = read(".version").trim();
const packageVersion = (relativePath) => JSON.parse(read(relativePath)).version;
const dockerWorkflow = read(".github/workflows/docker.yml");
const latestWorkflow = read(".github/workflows/docker-latest.yml");
const qualityWorkflow = read(".github/workflows/lint-and-format.yml");
const commitExpression = "$" + "{{ github.sha }}";

describe("application version", () => {
	it("uses .version as the single release version for both packages", () => {
		expect(version).toMatch(/^\d+\.\d+\.\d+$/);
		expect(packageVersion("frontend/package.json")).toBe(version);
		expect(packageVersion("backend/package.json")).toBe(version);
	});

	it("passes the repository version consistency gate", () => {
		const result = spawnSync(process.execPath, ["scripts/ci/check-app-version.mjs"], {
			cwd: backendSourcePath(".."),
			encoding: "utf8",
		});
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toContain(version);
	});

	it("does not rewrite package versions with a no-op version stamp", () => {
		for (const workflow of [dockerWorkflow, latestWorkflow]) {
			expect(workflow).not.toContain("Apply Version to package.json");
			expect(workflow).not.toContain('s|"0.0.0"|');
		}
		expect(dockerWorkflow).toContain(`echo "${commitExpression}" > backend/.git-commit`);
	});

	it("runs the version consistency gate before building images and in the quality workflow", () => {
		expect(qualityWorkflow).toContain("node scripts/ci/check-app-version.mjs");
		expect(dockerWorkflow).toContain("node scripts/ci/check-app-version.mjs");
		expect(latestWorkflow).toContain("node scripts/ci/check-app-version.mjs");
	});
});
