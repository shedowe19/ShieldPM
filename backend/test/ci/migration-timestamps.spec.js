import fs from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { backendSourcePath } from "../helpers/source-path.js";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const fixturePath = fileURLToPath(new URL("./fixtures/legacy-migration-timestamps.json", import.meta.url));
const migrationsDir = backendSourcePath("migrations");
const migrationFilePattern = /^(\d{14})_[a-z0-9_]+\.js$/;

const readAllowlist = () => JSON.parse(fs.readFileSync(fixturePath, "utf8"));
const readWorkflow = () => fs.readFileSync(join(repoRoot, ".github/workflows/lint-and-format.yml"), "utf8");

const listMigrations = () =>
	fs
		.readdirSync(migrationsDir)
		.filter((name) => name.endsWith(".js"))
		.sort();

const groupByTimestamp = (files) => {
	const groups = new Map();
	for (const file of files) {
		const match = migrationFilePattern.exec(file);
		expect(match, `${file} must follow YYYYMMDDHHMMSS_description.js`).not.toBeNull();
		const timestamp = match[1];
		groups.set(timestamp, [...(groups.get(timestamp) ?? []), file]);
	}
	return groups;
};

const expectedAllowlist = (allowlist) =>
	Object.fromEntries(allowlist.entries.map(({ timestamp, files }) => [timestamp, [...files].sort()]));

describe("migration timestamp contract", () => {
	it("names every migration with a unique full filename and a 14-digit timestamp", () => {
		const files = listMigrations();
		expect(files.length).toBeGreaterThan(100);
		expect(new Set(files).size).toBe(files.length);
		for (const file of files) expect(file).toMatch(migrationFilePattern);
	});

	it("allows duplicate timestamps only for the frozen historical allowlist", () => {
		const allowlist = readAllowlist();
		const duplicates = Object.fromEntries(
			[...groupByTimestamp(listMigrations())]
				.filter(([, files]) => files.length > 1)
				.map(([timestamp, files]) => [timestamp, [...files].sort()]),
		);

		// A new duplicate timestamp or a new file inside an allowlisted timestamp
		// fails this assertion. Add a new migration with a unique timestamp
		// instead of extending the allowlist.
		expect(duplicates).toEqual(expectedAllowlist(allowlist));
	});

	it("keeps every allowlisted file at its historical name", () => {
		const allowlist = readAllowlist();
		const files = new Set(listMigrations());
		expect(allowlist.entries).toHaveLength(5);
		expect(allowlist.description).toMatch(/full filename/i);
		for (const entry of allowlist.entries) {
			expect(entry.reason.trim().length).toBeGreaterThan(20);
			expect(entry.files.length).toBeGreaterThan(1);
			for (const file of entry.files) {
				expect(file.startsWith(`${entry.timestamp}_`)).toBe(true);
				expect(files.has(file), `${file} is allowlisted but missing`).toBe(true);
			}
		}
	});

	it("keeps lexicographic order deterministic inside duplicate timestamps", () => {
		const groups = [...groupByTimestamp(listMigrations()).values()].filter((files) => files.length > 1);
		for (const files of groups) {
			expect(files).toEqual([...files].sort());
			expect(new Set(files).size).toBe(files.length);
		}
	});

	it("runs as its own CI gate before the backend suite", () => {
		const workflow = readWorkflow();
		const step = "- name: Check migration timestamp contract";
		expect(workflow).toContain(step);
		expect(workflow.indexOf(step)).toBeLessThan(workflow.indexOf("- name: Run backend tests"));
	});
});
