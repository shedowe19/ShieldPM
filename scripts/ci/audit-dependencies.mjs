#!/usr/bin/env node
/**
 * Blocking dependency audit for High/Critical advisories.
 *
 * `yarn audit --level high` still exits non-zero for lower severities, so the
 * CI gate parses Yarn's NDJSON stream and decides on the advisory severity
 * itself. A missing audit summary fails closed: a network or registry failure
 * must not silently turn the gate green.
 *
 * Usage: audit-dependencies.mjs <label> <yarn-audit-json-file>
 */
import fs from "node:fs";

const [label, reportPath] = process.argv.slice(2);
if (!label || !reportPath) {
	console.error("Usage: audit-dependencies.mjs <label> <yarn-audit-json-file>");
	process.exit(2);
}

if (!fs.existsSync(reportPath)) {
	console.error(`${label}: audit report ${reportPath} does not exist`);
	process.exit(1);
}

const findings = new Map();
let summary = null;
for (const line of fs.readFileSync(reportPath, "utf8").split(/\r?\n/)) {
	if (!line.trim().startsWith("{")) continue;
	let event;
	try {
		event = JSON.parse(line);
	} catch {
		console.error(`${label}: audit output contains invalid JSON`);
		process.exit(1);
	}
	if (event.type === "auditSummary") {
		summary = event.data;
		continue;
	}
	if (event.type !== "auditAdvisory") continue;
	const advisory = event.data?.advisory;
	if (!advisory) continue;
	const key = String(advisory.id ?? `${advisory.module_name}:${advisory.title}`);
	const existing = findings.get(key);
	if (existing) {
		existing.paths.add(event.data?.resolution?.path ?? "unknown");
	} else {
		findings.set(key, {
			severity: advisory.severity,
			module: advisory.module_name,
			title: advisory.title,
			patched: advisory.patched_versions,
			paths: new Set([event.data?.resolution?.path ?? "unknown"]),
		});
	}
}

if (!summary) {
	console.error(`${label}: yarn audit did not produce a summary; refusing to pass the gate`);
	process.exit(1);
}

const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
for (const finding of findings.values()) {
	if (finding.severity in counts) counts[finding.severity] += 1;
}
const blocking = [...findings.values()].filter(
	(finding) => finding.severity === "high" || finding.severity === "critical",
);

console.log(
	`${label}: ${findings.size} advisories (critical=${counts.critical}, high=${counts.high}, moderate=${counts.moderate}, low=${counts.low}, info=${counts.info})`,
);
for (const finding of blocking) {
	console.error(
		`${label}: BLOCKING ${finding.severity} ${finding.module}: ${finding.title} (patched: ${finding.patched})`,
	);
	for (const path of finding.paths) console.error(`  ${path}`);
}
if (blocking.length > 0) {
	console.error(`${label}: dependency audit failed with High/Critical advisories`);
	process.exit(1);
}
console.log(`${label}: dependency_audit=PASS`);
