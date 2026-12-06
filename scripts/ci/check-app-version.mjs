#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const readVersion = (relativePath) => {
	const filename = path.join(repositoryRoot, relativePath);
	const version = fs.readFileSync(filename, "utf8").trim();
	if (!semver.test(version)) {
		throw new Error(`${relativePath} does not contain a semantic version: ${JSON.stringify(version)}`);
	}
	return version;
};

const versionFile = readVersion(".version");
const manifests = ["frontend/package.json", "backend/package.json"].map((relativePath) => {
	const manifest = JSON.parse(fs.readFileSync(path.join(repositoryRoot, relativePath), "utf8"));
	if (!semver.test(manifest.version)) {
		throw new Error(`${relativePath} has an invalid version: ${JSON.stringify(manifest.version)}`);
	}
	if (manifest.version !== versionFile) {
		throw new Error(`${relativePath} (${manifest.version}) does not match .version (${versionFile})`);
	}
	return relativePath;
});

console.log(`Application version ${versionFile} is consistent across .version, ${manifests.join(", ")}.`);
