import fs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

const packageVersions = (lockfilePath, packageName) => {
	const selector = new RegExp(`^\\"?${packageName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}@`);
	const versions = [];
	let selected = false;

	for (const line of fs.readFileSync(lockfilePath, "utf8").replace(/\r\n?/g, "\n").split("\n")) {
		if (line && !line.startsWith(" ") && !line.startsWith("\t") && line.endsWith(":")) {
			selected = selector.test(line);
			continue;
		}
		if (selected && line.trimStart().startsWith("version ")) {
			versions.push(line.trim().split(" ", 2)[1].replaceAll('"', ""));
			selected = false;
		}
	}

	return [...new Set(versions)];
};

const versionAtLeast = (version, minimum) => {
	const actual = version.split(".").map(Number);
	const expected = minimum.split(".").map(Number);

	for (let index = 0; index < expected.length; index++) {
		if (actual[index] > expected[index]) return true;
		if (actual[index] < expected[index]) return false;
	}
	return true;
};

const assertPatched = (manifest, packageName, minimumVersion) => {
	const versions = packageVersions(join(repoRoot, manifest), packageName);

	expect(versions, `${manifest} must resolve ${packageName}`).not.toEqual([]);
	for (const version of versions) {
		expect(
			versionAtLeast(version, minimumVersion),
			`${manifest}: ${packageName}@${version} must be >= ${minimumVersion}`,
		).toBe(true);
	}
};

describe("Dependabot security resolutions", () => {
	it("keeps every resolved package above the current GitHub advisory fixed versions", () => {
		assertPatched("backend/yarn.lock", "axios", "1.20.0");
		assertPatched("backend/yarn.lock", "basic-ftp", "6.2.4");
		assertPatched("backend/yarn.lock", "brace-expansion", "5.0.12");
		assertPatched("backend/yarn.lock", "fast-uri", "3.1.9");
		assertPatched("backend/yarn.lock", "follow-redirects", "1.16.1");
		assertPatched("backend/yarn.lock", "@grpc/grpc-js", "1.14.5");
		assertPatched("backend/yarn.lock", "ip-address", "10.7.4");
		assertPatched("backend/yarn.lock", "minimatch", "11.0.10");
		assertPatched("backend/yarn.lock", "qs", "6.16.0");
		assertPatched("backend/yarn.lock", "proxy-addr", "2.0.8");
		assertPatched("backend/yarn.lock", "source-map-js", "1.2.2");
		assertPatched("backend/yarn.lock", "nanoid", "3.3.18");
		assertPatched("backend/yarn.lock", "js-yaml", "4.3.2");
		assertPatched("frontend/yarn.lock", "d3-color", "3.1.0");
		assertPatched("frontend/yarn.lock", "source-map-js", "1.2.2");
		assertPatched("frontend/yarn.lock", "seroval", "1.6.3");
		assertPatched("frontend/yarn.lock", "ws", "8.23.1");
	});
});
