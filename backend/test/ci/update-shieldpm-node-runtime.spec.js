import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { backendSourcePath } from "../helpers/source-path.js";

const nodePackageVersionVariable = "$" + "{NODE_PACKAGE_VERSION}";
const dataPathVariable = "$" + "{DATA_PATH:-/data}";
const updater = fs.readFileSync(backendSourcePath("..", "rootfs", "usr", "local", "bin", "update-shieldpm"), "utf8");
const nativeInstaller = fs.readFileSync(backendSourcePath("..", "scripts", "install.sh"), "utf8");
const nodePackageVersionAssignment = updater
	.split("\n")
	.find((line) => line.includes('NODE_PACKAGE_VERSION="$(apt-cache madison nodejs'));
const backendHealthCheck = updater.match(/wait_for_backend_health\(\) \{[\s\S]*?^\}/m)?.[0];
const nativeBinaryPreflight = updater.match(/^stage_native_binaries\(\) \{[\s\S]*?^\}/m)?.[0];
const nativeBinaryApply = updater.match(/^apply_staged_native_binaries\(\) \{[\s\S]*?^\}/m)?.[0];
const updateActions = updater.slice(updater.indexOf('echo "--> [1/9] Updating System'));
const databaseRecoveryCheckpoint = updater.match(
	/confirm_database_recovery_checkpoint\(\) \{[\s\S]*?^\}(?=\n\ninstall_node_26)/m,
)?.[0];
const temporaryDirectories = [];

if (!nodePackageVersionAssignment) {
	throw new Error("The updater must determine a Node.js package version from apt-cache madison output.");
}

if (!backendHealthCheck) {
	throw new Error("The updater must define the native backend health check.");
}

if (!databaseRecoveryCheckpoint) {
	throw new Error("The updater must define the database recovery checkpoint.");
}

if (!nativeBinaryPreflight || !nativeBinaryApply) {
	throw new Error("The updater must prepare native binaries separately from their installation.");
}

const createAptCacheFixture = () => {
	const directory = fs.mkdtempSync(join(tmpdir(), "shieldpm-update-apt-cache-"));
	temporaryDirectories.push(directory);
	const aptCachePath = join(directory, "apt-cache");

	fs.writeFileSync(
		aptCachePath,
		[
			"#!/bin/sh",
			"i=0",
			'while [ "$i" -lt 100000 ]; do',
			"    printf '%s\\n' 'nodejs | 26.99.0-1nodesource1 | https://deb.nodesource.com/node_26.x nodistro/main amd64 Packages'",
			"    i=$((i + 1))",
			"done",
			"",
		].join("\n"),
	);
	fs.chmodSync(aptCachePath, 0o755);

	return directory;
};

afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		fs.rmSync(directory, { force: true, recursive: true });
	}
});

describe("update-shieldpm Node 26 runtime contract", () => {
	it("replaces an existing NodeSource major source with Node 26 before installing Node.js", () => {
		expect(updater).toContain("NODE_MAJOR=26");
		expect(updater).toContain("https://deb.nodesource.com/node_%s.x nodistro main");
		expect(updater).toContain("deb[.]nodesource[.]com/node_[0-9]+[.]x");
		expect(updater).toContain("apt-cache madison nodejs");
		expect(updater).toContain(`"nodejs=\${NODE_PACKAGE_VERSION}"`);
	});

	it("consumes the complete NodeSource version listing under pipefail", () => {
		const aptCacheDirectory = createAptCacheFixture();
		const result = spawnSync(
			"bash",
			[
				"-c",
				[
					"set -euo pipefail",
					nodePackageVersionAssignment.trim(),
					'test "$NODE_PACKAGE_VERSION" = "26.99.0-1nodesource1"',
				].join("\n"),
			],
			{
				encoding: "utf8",
				env: { ...process.env, PATH: `${aptCacheDirectory}:${process.env.PATH}` },
			},
		);

		expect(result.status, result.stderr).toBe(0);
	});

	it("uses the signed NodeSource repository instead of Debian npm packages", () => {
		expect(updater).toContain("https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key");
		expect(updater).toContain("gpg --dearmor");
		expect(updater).not.toContain("apt-get install -y npm");
	});

	it("also configures NodeSource Node 26 for fresh native installations", () => {
		expect(nativeInstaller).toContain("NODE_MAJOR=26");
		expect(nativeInstaller).toContain("https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key");
		expect(nativeInstaller).toContain(`"nodejs=${nodePackageVersionVariable}"`);
	});

	it("uses Node's system CA store for the Yarn bootstrap without weakening TLS", () => {
		for (const script of [updater, nativeInstaller]) {
			expect(script).toContain("enable_node_system_ca()");
			expect(script).toMatch(/install_node_26\(\) \{[\s\S]*enable_node_system_ca/);
			expect(script).toMatch(/export NODE_OPTIONS=.*--use-system-ca/);
			expect(script).not.toContain("NODE_TLS_REJECT_UNAUTHORIZED=0");
			expect(script).not.toContain("strict-ssl=false");
		}
	});

	it("removes only stale Corepack shims before the npm Yarn fallback", () => {
		for (const script of [updater, nativeInstaller]) {
			expect(script).toContain("remove_stale_corepack_shims()");
			expect(script).toContain("*corepack/dist/*");
			expect(script).toContain('rm -f "$shim"');
			expect(script).toContain('[ -x "$COREPACK_BIN" ]');
			expect(script).toMatch(
				/else[\s\S]*remove_stale_corepack_shims[\s\S]*npm install --global --allow-scripts=yarn yarn@1\.22\.22/,
			);
		}
	});

	it("pins Yarn Classic through Corepack when available and npm otherwise", () => {
		expect(updater).toContain("command -v corepack");
		for (const script of [updater, nativeInstaller]) {
			expect(script).toContain("npm install --global --allow-scripts=yarn yarn@1.22.22");
		}
		expect(updater).toContain('[[ ! "$NODE_VERSION" =~ ^v26\\. ]]');
		expect(updater).toContain("yarn --version");
	});

	it("rebuilds existing installations exactly from committed lockfiles", () => {
		expect(updater).toContain("yarn install --frozen-lockfile --production --silent");
		expect(updater).toContain("yarn install --frozen-lockfile --production=false --silent");
		expect(updater).toContain('find "$BACKEND_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +');
		expect(updater).toContain('cp -a "$TEMP_DIR/backend/." "$BACKEND_DIR/"');
		expect(updater).toContain('find "$FRONTEND_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +');
		expect(updater).toContain('cp -a "$TEMP_DIR/frontend/dist/." "$FRONTEND_DIR/"');
	});

	it("installs the bundled terminal vendor assets during native updates", () => {
		expect(updater).toContain("install_terminal_assets()");
		expect(updater).toContain('$(dirname "$FRONTEND_DIR")/terminal/vendor');
		for (const asset of [
			"xterm/lib/xterm.js",
			"xterm/css/xterm.css",
			"addon-fit/lib/addon-fit.js",
			"addon-web-links/lib/addon-web-links.js",
		]) {
			expect(updater).toContain(asset);
		}
	});

	it("defaults to the latest published release instead of a moving branch", () => {
		expect(updater).toContain("resolve_release_ref()");
		expect(updater).toContain("releases/latest");
		expect(updater).toContain("^v[0-9]+\\.[0-9]+\\.[0-9]+$");
		expect(updater).toContain("Pass --branch <ref> to update from a specific branch or tag deliberately.");
		expect(updater).not.toContain('BRANCH="develop" # Default branch for content');
	});

	it("checks the native backend health endpoint at the socket root", () => {
		const commandDirectory = fs.mkdtempSync(join(tmpdir(), "shieldpm-update-health-check-"));
		temporaryDirectories.push(commandDirectory);
		const curlArgumentsPath = join(commandDirectory, "curl-arguments");
		const curlPath = join(commandDirectory, "curl");
		const jqPath = join(commandDirectory, "jq");

		fs.writeFileSync(
			curlPath,
			[
				"#!/bin/sh",
				'printf "%s\\n" "$@" > "$HEALTH_CHECK_CURL_ARGUMENTS"',
				`printf '%s\\n' '{"status":"OK"}'`,
			].join("\n"),
		);
		fs.writeFileSync(jqPath, ["#!/bin/sh", "cat >/dev/null"].join("\n"));
		fs.chmodSync(curlPath, 0o755);
		fs.chmodSync(jqPath, 0o755);

		const result = spawnSync("bash", ["-c", `set -euo pipefail\n${backendHealthCheck}\nwait_for_backend_health`], {
			encoding: "utf8",
			env: {
				...process.env,
				HEALTH_CHECK_CURL_ARGUMENTS: curlArgumentsPath,
				PATH: `${commandDirectory}:${process.env.PATH}`,
			},
		});

		expect(result.status, result.stderr).toBe(0);
		const curlArguments = fs.readFileSync(curlArgumentsPath, "utf8").split("\n");
		expect(curlArguments).toContain("http://localhost/");
		expect(curlArguments).not.toContain("http://localhost/api/");
		expect(curlArguments[curlArguments.indexOf("--max-time") + 1]).toBe("2");
	});

	it("stops retrying when the health-check wall-clock budget has elapsed", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				`set -euo pipefail
${backendHealthCheck}
curl() { printf 'attempt\\n' >&2; return 22; }
jq() { cat >/dev/null; return 1; }
sleep() { SECONDS=$((SECONDS + 361)); }
wait_for_backend_health
`,
			],
			{ encoding: "utf8", timeout: 5000 },
		);
		expect(result.status).toBe(1);
		expect(result.stdout).toContain("did not become healthy within 360s");
	});

	it("allows the GeoIP download budget before backend startup finishes", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				`set -euo pipefail
${backendHealthCheck}
SECONDS=0
curl() { ((SECONDS >= 242)) && printf '{"status":"OK"}'; }
jq() { body=$(cat); [[ "$body" == '{"status":"OK"}' ]]; }
sleep() { if ((SECONDS < 241)); then SECONDS=241; else SECONDS=$((SECONDS + 1)); fi; }
wait_for_backend_health
printf 'elapsed=%s' "$SECONDS"
`,
			],
			{ encoding: "utf8", timeout: 5000 },
		);
		expect(result.status, result.stderr).toBe(0);
		const elapsed = Number.parseInt(result.stdout.match(/elapsed=(\d+)/)?.[1] ?? "", 10);
		// The faked clock jumps to 241, but real wall-clock seconds keep counting
		// while the pipeline forks, so the exact final value is not deterministic.
		expect(elapsed).toBeGreaterThanOrEqual(242);
		expect(elapsed).toBeLessThan(360);
	});

	it("updates optional runtime binaries and waits for migrations to become healthy", () => {
		expect(nativeBinaryPreflight).toMatch(/version=1\.27\.0[\s\S]*https:\/\/github\.com\/TecharoHQ\/anubis/);
		expect(nativeBinaryPreflight).toMatch(
			/version=7\.15\.3[\s\S]*https:\/\/github\.com\/oauth2-proxy\/oauth2-proxy/,
		);
		expect(nativeBinaryPreflight).toContain('python3 "$helper" binary');
		expect(updater).toContain("wait_for_backend_health()");
		expect(updater).toContain("--unix-socket /run/shieldpm/shieldpm.sock");
		expect(updater).toContain('.status == "OK"');
		expect(updater).toContain("systemctl restart shieldpm");
		expect(updater).toContain("jq");
		expect(updater).toContain("journalctl --no-pager -u shieldpm -n 100");
		expect(nativeInstaller).toContain("THIRD_PARTY_ANUBIS_VERSION");
		expect(nativeInstaller).toContain("THIRD_PARTY_OAUTH2_PROXY_VERSION");
		expect(nativeInstaller).toMatch(
			/releases\/download\/v\$\{THIRD_PARTY_ANUBIS_VERSION\}\/anubis-\$\{THIRD_PARTY_ANUBIS_VERSION\}-linux-\$arch\.tar\.gz/,
		);
		expect(nativeInstaller).toMatch(
			/releases\/download\/v\$\{THIRD_PARTY_OAUTH2_PROXY_VERSION\}\/oauth2-proxy-v\$\{THIRD_PARTY_OAUTH2_PROXY_VERSION\}\.linux-\$arch\.tar\.gz/,
		);
		expect(nativeInstaller).toContain('verify_third_party_sha256 "$INSTALL_TMP_DIR/anubis.tar.gz" anubis "$arch"');
		expect(nativeInstaller).toContain(
			'verify_third_party_sha256 "$INSTALL_TMP_DIR/oauth2.tar.gz" oauth2-proxy "$arch"',
		);
		expect(nativeInstaller).not.toContain("SHOULD_UPDATE_OAUTH2");
	});

	it("prepares binaries before downtime and installs only staged local files after the stop", () => {
		const prepareAt = updateActions.indexOf("\nstage_native_binaries\n");
		const stopAt = updateActions.indexOf("\nsystemctl stop shieldpm\n");
		const applyAt = updateActions.indexOf("\napply_staged_native_binaries\n");
		expect(prepareAt).toBeGreaterThanOrEqual(0);
		expect(stopAt).toBeGreaterThan(prepareAt);
		expect(applyAt).toBeGreaterThan(stopAt);
		expect(nativeBinaryPreflight).toContain("--connect-timeout 10 --max-time 900");
		expect(nativeBinaryApply).not.toMatch(/\b(?:curl|read|tar)\b/);
	});

	it("requires a database recovery checkpoint before replacing application files", () => {
		expect(updater).toContain("confirm_database_recovery_checkpoint()");
		expect(updater).toContain(`local data_path="${dataPathVariable}"`);
		expect(updater).toContain("external database backup");
		expect(updater).toContain("database-backup-checkpoint");
		const checkpointAt = updateActions.indexOf("if ! confirm_database_recovery_checkpoint; then");
		expect(checkpointAt).toBeGreaterThanOrEqual(0);
		expect(checkpointAt).toBeLessThan(
			updateActions.indexOf('cp -a "$BACKEND_DIR" "$UPDATE_RUN_DIR/backend-backup"'),
		);
		expect(checkpointAt).toBeLessThan(updateActions.indexOf("\nsystemctl stop shieldpm\n"));
	});

	it("uses a custom DATA_PATH for recovery detection without exposing its external database details", () => {
		const directory = fs.mkdtempSync(join(tmpdir(), "shieldpm-update-custom-data-path-"));
		temporaryDirectories.push(directory);
		const dataPath = join(directory, "private-data");
		const updateRunDirectory = join(directory, "update-run");
		fs.mkdirSync(join(dataPath, "shieldpm"), { recursive: true });
		fs.mkdirSync(updateRunDirectory);
		fs.writeFileSync(
			join(dataPath, "shieldpm", "default.json"),
			JSON.stringify({ database: { engine: "mysql2", host: "private-db.example.test" } }),
		);
		const script = `set -euo pipefail
${databaseRecoveryCheckpoint}
umask 0022
DATA_PATH=${JSON.stringify(dataPath)} UPDATE_RUN_DIR=${JSON.stringify(updateRunDirectory)} confirm_database_recovery_checkpoint <<< "y"
test "$(umask)" = "0022"
grep -Fx 'database_kind=external' ${JSON.stringify(join(updateRunDirectory, "database-backup-checkpoint"))}`;
		const result = spawnSync("bash", ["-c", script], { encoding: "utf8" });

		expect(result.status, result.stderr).toBe(0);
		expect(`${result.stdout}\n${result.stderr}`).not.toContain("private-db.example.test");
	});

	it("creates a data-preserving snapshot from a custom SQLite DATA_PATH containing URI delimiters", () => {
		const directory = fs.mkdtempSync(join(tmpdir(), "shieldpm-update-custom-sqlite-"));
		temporaryDirectories.push(directory);
		const dataPath = join(directory, "private?data");
		const updateRunDirectory = join(directory, "update-run");
		const databasePath = join(dataPath, "shieldpm", "database.sqlite");
		fs.mkdirSync(join(dataPath, "shieldpm"), { recursive: true });
		fs.mkdirSync(updateRunDirectory);
		const script = `set -euo pipefail
python3 - ${JSON.stringify(databasePath)} <<'PY'
import sqlite3
import sys
connection = sqlite3.connect(sys.argv[1])
connection.execute("CREATE TABLE proof (value TEXT)")
connection.execute("INSERT INTO proof VALUES ('preserved')")
connection.commit()
connection.close()
PY
${databaseRecoveryCheckpoint}
umask 0022
DATA_PATH=${JSON.stringify(dataPath)} UPDATE_RUN_DIR=${JSON.stringify(updateRunDirectory)} confirm_database_recovery_checkpoint
test "$(umask)" = "0022"
test -s ${JSON.stringify(join(updateRunDirectory, "database-backup.sqlite"))}
python3 - ${JSON.stringify(join(updateRunDirectory, "database-backup.sqlite"))} <<'PY'
import sqlite3
import sys
connection = sqlite3.connect(sys.argv[1])
try:
    value = connection.execute("SELECT value FROM proof").fetchone()[0]
    assert value == "preserved", value
finally:
    connection.close()
PY
grep -Fx 'database_kind=sqlite' ${JSON.stringify(join(updateRunDirectory, "database-backup-checkpoint"))}`;
		const result = spawnSync("bash", ["-c", script], { encoding: "utf8" });

		expect(result.status, result.stderr).toBe(0);
	});
});
