import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const workflowPath = join(repoRoot, ".github/workflows/lint-and-format.yml");
const workflow = fs.readFileSync(workflowPath, "utf8");
const comparisonBaseScript = workflow
	.split("      - name: Resolve comparison base\n")[1]
	.split("\n      - name: Check changed lines")[0]
	.split("        run: |\n")[1]
	.replace(/^ {10}/gm, "");

const githubExpression = (expression) => ["$", "{", "{ ", expression, " }}"].join("");

const resolveComparisonBase = (eventName, before, { defaultBranch = "develop", removeDefaultRef = false } = {}) => {
	const outputDirectory = fs.mkdtempSync(join(tmpdir(), "shieldpm-workflow-"));
	const outputPath = join(outputDirectory, "github-output");
	const fixtureRoot = join(outputDirectory, "workspace");
	const origin = join(outputDirectory, "origin.git");
	const environment = {
		...process.env,
		GIT_CONFIG_NOSYSTEM: "1",
		GIT_CONFIG_GLOBAL: "/dev/null",
		GIT_TERMINAL_PROMPT: "0",
		GITHUB_OUTPUT: outputPath,
	};
	const git = (arguments_, cwd = fixtureRoot) => {
		const result = spawnSync("git", arguments_, { cwd, encoding: "utf8", env: environment });
		if (result.error) throw result.error;
		if (result.status !== 0) throw new Error(result.stderr);
		return result.stdout.trim();
	};
	const script = comparisonBaseScript
		.replaceAll(githubExpression("github.event_name"), eventName)
		.replaceAll(githubExpression("github.event.before"), before)
		.replaceAll(githubExpression("github.event.pull_request.base.sha"), before)
		.replaceAll(githubExpression("github.event.repository.default_branch"), defaultBranch);

	try {
		// A complete local Git fixture avoids lazy object downloads and never contacts the developer's origin.
		git(["init", "--bare", origin], outputDirectory);
		git(["init", `--initial-branch=${defaultBranch}`, fixtureRoot], outputDirectory);
		git(["config", "user.name", "Workflow test"]);
		git(["config", "user.email", "workflow@example.test"]);
		git(["remote", "add", "origin", origin]);
		git(["commit", "--allow-empty", "-m", "Shared ancestor"]);
		const expectedMergeBase = git(["rev-parse", "HEAD"]);
		git(["commit", "--allow-empty", "-m", "Default branch advance"]);
		git(["push", "origin", defaultBranch]);
		git(["checkout", "-b", "feature", expectedMergeBase]);
		git(["commit", "--allow-empty", "-m", "Feature branch advance"]);
		if (removeDefaultRef) {
			git(["update-ref", "-d", `refs/remotes/origin/${defaultBranch}`]);
			git(["tag", defaultBranch]);
		}

		const result = spawnSync("bash", ["-e", "-c", script], {
			cwd: fixtureRoot,
			encoding: "utf8",
			env: environment,
		});

		if (result.error) throw result.error;
		if (result.status !== 0) {
			throw new Error(result.stderr);
		}

		return { resolved: fs.readFileSync(outputPath, "utf8").trim().replace("sha=", ""), expectedMergeBase };
	} finally {
		fs.rmSync(outputDirectory, { force: true, recursive: true });
	}
};

describe("lint-and-format workflow", () => {
	it("uses read-only repository permissions", () => {
		expect(workflow).toMatch(/^permissions:\n\s+contents: read$/m);
		expect(workflow).toMatch(/persist-credentials: false/);
	});

	it("uses the default-branch merge base when an event has no comparison commit", () => {
		expect(workflow).toContain("github.event.repository.default_branch");
		expect(workflow).toContain("git merge-base HEAD");
	});

	it("fetches the default branch explicitly instead of a same-named tag", () => {
		expect(workflow).toContain(
			'git fetch --no-tags origin "refs/heads/$default_branch:refs/remotes/origin/$default_branch"',
		);
	});

	it("uses the default-branch merge base for a new branch push", () => {
		const { resolved, expectedMergeBase } = resolveComparisonBase("push", "0".repeat(40));
		expect(resolved).toBe(expectedMergeBase);
	});

	it("uses the default-branch merge base when a push comparison commit is unavailable", () => {
		const { resolved, expectedMergeBase } = resolveComparisonBase("push", "a".repeat(40));
		expect(resolved).toBe(expectedMergeBase);
	});

	it("fetches a missing default branch reference instead of the same-named local tag", () => {
		const { resolved, expectedMergeBase } = resolveComparisonBase("push", "0".repeat(40), {
			removeDefaultRef: true,
		});
		expect(resolved).toBe(expectedMergeBase);
	});

	it("does not mutate checked-out files or push commits", () => {
		expect(workflow).not.toMatch(/--write\b/);
		expect(workflow).not.toMatch(/git (add|commit|push)\b/);
		expect(workflow).not.toContain("locale-sort.sh");
	});

	it("runs backend and frontend tests from frozen Yarn Classic installs", () => {
		expect(workflow).toContain("yarn@1.22.22");
		expect(workflow).toContain("install --frozen-lockfile");
		expect(workflow).toMatch(/backend[\s\S]*test --run/);
		expect(workflow).toMatch(/frontend[\s\S]*test --run/);
	});

	it("checks backend JavaScript types before executing the tests", () => {
		expect(workflow).toContain(
			"- name: Check backend types\n        working-directory: backend\n        run: node node_modules/typescript/bin/tsc --noEmit",
		);
		expect(workflow.indexOf("- name: Check backend types")).toBeLessThan(
			workflow.indexOf("- name: Run backend tests"),
		);
	});

	it("blocks high and critical dependency findings without failing on lower severities", () => {
		expect(workflow).toContain("scripts/ci/audit-dependencies.mjs");
		expect(workflow).toContain('audit --json > "$RUNNER_TEMP/backend-audit.json"');
		expect(workflow).toContain('audit --json > "$RUNNER_TEMP/frontend-audit.json"');
		expect(workflow).toContain('scripts/ci/audit-dependencies.mjs" backend');
		expect(workflow).toContain('scripts/ci/audit-dependencies.mjs" frontend');
		expect(workflow).not.toContain("continue-on-error: true");
		expect(workflow).toContain("git diff --check");
	});

	it("runs Biome over both complete source trees as a blocking gate", () => {
		expect(workflow).toMatch(
			/Check complete backend source tree with Biome\n\s+working-directory: backend\n\s+run: \.\/node_modules\/\.bin\/biome check --error-on-warnings \./,
		);
		expect(workflow).toMatch(
			/Check complete frontend source tree with Biome\n\s+working-directory: frontend\n\s+run: \.\/node_modules\/\.bin\/biome check --error-on-warnings \./,
		);
		expect(workflow).not.toContain("git diff --name-only");
		expect(workflow).not.toContain("./backend/node_modules/.bin/biome check");
	});

	it("does not send package manifests to Biome", () => {
		expect(workflow).not.toContain("biome check --error-on-warnings *.json");
		expect(workflow).not.toContain("\\.(cjs|js|ts|tsx|json)$");
	});

	it("delegates added-line token scanning to its tested script", () => {
		expect(workflow).toContain("node backend/scripts/ci/scan-added-diff-secrets.js");
		expect(workflow).not.toContain("node --input-type=module <<'NODE'");
	});

	it("discovers and executes every MariaDB migration and runtime test from the backend directory", () => {
		const suite = workflow
			.split("      - name: Run complete MariaDB migration suite\n")[1]
			.split("\n\n  frontend-e2e:")[0];
		expect(suite).toContain('cd "$GITHUB_WORKSPACE/backend"');
		expect(suite).toContain("find test/migrations -maxdepth 1 -type f -name 'mariadb-*.spec.js' -print");
		expect(suite).toContain("find test/internal -maxdepth 1 -type f -name 'mariadb-*.spec.js' -print");
		const migrationTestsExpansion = ["$", "{migration_tests[@]}"].join("");
		const runtimeTestsExpansion = ["$", "{runtime_tests[@]}"].join("");
		expect(suite).toContain(`test --run "${migrationTestsExpansion}" "${runtimeTestsExpansion}"`);
	});

	it("passes the dynamic service port only to the MariaDB suite step", () => {
		expect(workflow).toContain("mariadb:");
		expect(workflow).toContain("mariadb:11.8.3");
		expect(workflow).toContain('SHIELDPM_TEST_MARIADB: "1"');
		expect(workflow).toMatch(
			/Run complete MariaDB migration suite\n {8}shell: bash\n {8}env:\n {10}SHIELDPM_TEST_MARIADB_PORT: \$\{\{ job\.services\.mariadb\.ports\['3306'\] \}\}/,
		);
		expect(workflow).not.toMatch(/^ {4}env:\n(?:.*\n)*? {6}SHIELDPM_TEST_MARIADB_PORT:/m);
	});

	it("enforces the compressed frontend bundle budget after producing the build", () => {
		expect(workflow).toContain("check-bundle-budget.cjs");
		expect(workflow.indexOf("check-bundle-budget.cjs")).toBeGreaterThan(workflow.indexOf("Build frontend"));
	});

	it("runs the browser smoke test against the built frontend in a dedicated Chromium job", () => {
		expect(workflow).toContain("frontend-e2e:");
		expect(workflow).toContain("node node_modules/@playwright/test/cli.js install --with-deps chromium");
		expect(workflow).toContain("test:e2e:ci");
	});
});
