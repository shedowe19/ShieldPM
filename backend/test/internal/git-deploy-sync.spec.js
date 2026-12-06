import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	exists: vi.fn(),
	rm: vi.fn(),
	clone: vi.fn(),
	pull: vi.fn(),
	currentBranch: vi.fn(),
	getConfig: vi.fn(),
	query: vi.fn(),
	host: {},
	patch: vi.fn(),
	audit: vi.fn(),
}));
vi.mock("node:fs", () => ({
	default: {
		existsSync: mocks.exists,
		mkdirSync: vi.fn(),
		mkdtempSync: (prefix) => `${prefix}test`,
		statSync: () => ({ mode: 0o755 }),
		chmodSync: vi.fn(),
		renameSync: vi.fn(),
		rmSync: mocks.rm,
	},
}));
vi.mock("isomorphic-git", () => ({
	default: {
		clone: mocks.clone,
		pull: mocks.pull,
		currentBranch: mocks.currentBranch,
		getConfig: mocks.getConfig,
		log: async () => [{ oid: "latest" }],
	},
}));
vi.mock("isomorphic-git/http/node", () => ({ default: {} }));
vi.mock("../../lib/config.js", () => ({ isDemoMode: () => false }));
vi.mock("../../lib/encryption.js", () => ({ encrypt: vi.fn(), decrypt: vi.fn() }));
vi.mock("../../logger.js", () => ({ global: { info: vi.fn(), debug: vi.fn(), error: vi.fn() } }));
vi.mock("../../models/proxy_host.js", () => ({ default: { query: mocks.query } }));
vi.mock("../../internal/nginx.js", () => ({ default: { configure: vi.fn() } }));
vi.mock("../../internal/audit-log.js", () => ({ default: { add: mocks.audit } }));

import gitDeploy from "../../internal/git-deploy.js";

describe("Git Deploy synchronization", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.host = {
			id: 7,
			forward_scheme: "path",
			forward_host: "/data/websites/host-7",
			git_repo_url: "https://git.example/new.git",
			git_branch: "main",
		};
		mocks.query.mockImplementation(() => {
			const query = {
				findById: () => query,
				where: () => query,
				withGraphFetched: async () => mocks.host,
				patch: mocks.patch,
				// biome-ignore lint/suspicious/noThenProperty: Objection query builders are intentionally thenable.
				then: (resolve) => Promise.resolve(mocks.host).then(resolve),
			};
			return query;
		});
		mocks.patch.mockResolvedValue();
		mocks.audit.mockResolvedValue({ id: 1 });
		mocks.clone.mockResolvedValue();
		mocks.currentBranch.mockResolvedValue("main");
		mocks.getConfig.mockResolvedValue("https://git.example/old.git");
		mocks.exists.mockImplementation(() => true);
		mocks.rm.mockImplementation(() => mocks.exists.mockImplementation((path) => !path.endsWith("/.git")));
	});
	afterEach(() => gitDeploy.stopAllPolling());
	it("re-clones when the repository URL changes even if the branch is unchanged", async () => {
		const result = await gitDeploy.sync(null, 7);
		expect(result).toMatchObject({ success: true });
		expect(mocks.audit).toHaveBeenCalledWith(
			null,
			expect.objectContaining({
				action: "git_sync",
				object_type: "proxy-host",
				object_id: 7,
				outcome: "success",
				user_id: 0,
				actor_type: "system",
			}),
		);
		expect(mocks.clone).toHaveBeenCalledWith(expect.objectContaining({ url: "https://git.example/new.git" }));
		expect(mocks.pull).not.toHaveBeenCalled();
	});
	it("redacts embedded repository credentials from status and audit metadata", async () => {
		const repository = "https://user:ghp_secret@git.example/new.git?private_token=query-secret";
		mocks.host.git_repo_url = repository;

		expect(await gitDeploy.getStatus(null, 7)).toMatchObject({
			git_repo_url: "https://git.example/new.git",
		});
		await expect(gitDeploy.sync(null, 7)).resolves.toMatchObject({ success: true });

		// The raw URL is still used for the actual clone; only responses and
		// audit metadata are redacted.
		expect(mocks.clone).toHaveBeenCalledWith(expect.objectContaining({ url: repository }));
		const auditEntry = mocks.audit.mock.calls.at(-1)?.[1];
		expect(auditEntry.meta.repository).toBe("https://git.example/new.git");
		expect(JSON.stringify(auditEntry)).not.toContain("ghp_secret");
		expect(JSON.stringify(auditEntry)).not.toContain("query-secret");
	});
	it("rejects repository URLs with embedded credentials on update", async () => {
		const access = { can: vi.fn().mockResolvedValue(true), token: { getUserId: () => 1 } };
		await expect(
			gitDeploy.updateConfig(access, 7, {
				git_repo_url: "https://user:ghp_secret@git.example/new.git",
			}),
		).rejects.toMatchObject({ name: "ValidationError", status: 400 });
		await expect(
			gitDeploy.updateConfig(access, 7, {
				git_repo_url: "https://git.example/new.git?access_token=query-secret",
			}),
		).rejects.toMatchObject({ name: "ValidationError", status: 400 });
		expect(mocks.patch).not.toHaveBeenCalled();
	});
	it("shares concurrent syncs instead of cloning over the same directory twice", async () => {
		let release;
		mocks.clone.mockImplementation(
			() =>
				new Promise((resolve) => {
					release = resolve;
				}),
		);
		const first = gitDeploy.sync(null, 7);
		const second = gitDeploy.sync(null, 7);
		await vi.waitFor(() => expect(mocks.clone).toHaveBeenCalledTimes(1));
		release();
		await expect(first).resolves.toMatchObject({ success: true });
		await expect(second).resolves.toMatchObject({ success: true });
	});
	it.each(["deleted", "changed"])(
		"does not apply a checkout when the host was %s during the network request",
		async (state) => {
			let release;
			mocks.clone.mockImplementation(
				() =>
					new Promise((resolve) => {
						release = resolve;
					}),
			);
			const pending = gitDeploy.sync(null, 7);
			await vi.waitFor(() => expect(mocks.clone).toHaveBeenCalledOnce());
			mocks.host =
				state === "deleted"
					? undefined
					: { ...mocks.host, git_repo_url: "https://git.example/changed-again.git" };
			release();
			await expect(pending).resolves.toMatchObject({ success: false });
			expect(mocks.patch).not.toHaveBeenCalled();
		},
	);
});
