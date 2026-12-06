import fs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const readFile = (path) => fs.readFileSync(join(repoRoot, path), "utf8");
const dockerfile = readFile("Dockerfile");
const dockerignore = readFile(".dockerignore");
const debianImageVariable = "$" + "{DEBIAN_IMAGE}";

const stage = (start, end) => {
	const from = dockerfile.indexOf(start);
	const to = end ? dockerfile.indexOf(end, from) : dockerfile.length;
	expect(from, `missing Dockerfile marker: ${start}`).toBeGreaterThanOrEqual(0);
	return dockerfile.slice(from, to);
};
const position = (text, needle) => {
	const index = text.indexOf(needle);
	expect(index, `missing Dockerfile instruction: ${needle}`).toBeGreaterThanOrEqual(0);
	return index;
};

describe("Docker build cache layout", () => {
	it("installs backend dependencies before copying the backend source", () => {
		const backend = stage(`FROM ${debianImageVariable} AS backend`, "# Final Stage");
		const packageCopy = position(backend, "COPY backend/package.json backend/yarn.lock backend/.yarnrc.yml ./");
		const install = position(backend, "RUN yarn install --frozen-lockfile --production=true");
		const sourceCopy = position(backend, "COPY backend /app");

		expect(packageCopy).toBeLessThan(install);
		expect(install).toBeLessThan(sourceCopy);
		// The source copy must be the last backend-stage instruction so code edits
		// cannot invalidate the dependency or helper-binary layers above it.
		expect(backend.slice(sourceCopy).trim().startsWith("COPY backend /app")).toBe(true);
	});

	it("separates apt packages and pinned downloads from dependency installation", () => {
		const backend = stage(`FROM ${debianImageVariable} AS backend`, "# Final Stage");
		const apt = position(
			backend,
			"apt-get install -y --no-install-recommends ca-certificates binutils file curl make g++ python3",
		);
		const anubis = position(backend, "github.com/TecharoHQ/anubis/releases/download");
		const oauth2 = position(backend, "github.com/oauth2-proxy/oauth2-proxy/releases/download");
		const install = position(backend, "RUN yarn install --frozen-lockfile --production=true");

		expect(apt).toBeLessThan(anubis);
		expect(anubis).toBeLessThan(oauth2);
		expect(oauth2).toBeLessThan(install);
		const installBlock = backend.slice(install, backend.indexOf("\n\n", install));
		expect(installBlock).not.toContain("apt-get");
		expect(installBlock).not.toContain("curl");
	});

	it("keeps the frontend dependency layer ahead of the frontend source copy", () => {
		const frontend = stage(
			`FROM --platform="$BUILDPLATFORM" ${debianImageVariable} AS frontend`,
			"# ==========================================\n# Stage 2",
		);
		expect(position(frontend, "COPY frontend/package.json frontend/yarn.lock frontend/.yarnrc ./")).toBeLessThan(
			position(frontend, "RUN yarn install --frozen-lockfile --production=false"),
		);
		expect(position(frontend, "RUN yarn install --frozen-lockfile --production=false")).toBeLessThan(
			position(frontend, "COPY frontend /app"),
		);
	});

	it("keeps generated, test and documentation trees out of the build context", () => {
		for (const entry of [
			"**/node_modules",
			"**/dist",
			"**/coverage",
			"**/playwright-report",
			"**/test-results",
			"backend/test",
			"frontend/e2e",
			"llm-wiki",
			"docs",
		]) {
			expect(dockerignore.split("\n")).toContain(entry);
		}
	});
});
