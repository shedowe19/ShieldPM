import { expect, type Page, type Route } from "@playwright/test";

export interface ApiRequest {
	body?: unknown;
	method: string;
	path: string;
}

export interface DashboardNote {
	color: string;
	content: string;
	id: number;
	position: number;
}

interface MockApiOptions {
	/** Render the first-run setup wizard instead of the login screen. */
	setup?: boolean;
}

const localE2eOrigin = "http://127.0.0.1:4173";

const auditEvent = {
	action: "updated",
	created_on: "2026-10-04T12:10:00Z",
	id: 73,
	meta: { name: "E2E Firewall List" },
	modified_on: "2026-10-04T12:10:00Z",
	object_id: 12,
	object_type: "firewall-list",
	user: { avatar: "", email: "admin@e2e.test", id: 1, name: "E2E Administrator" },
	user_id: 1,
};

const mockHost = {
	id: 7,
	domain_names: ["api.e2e.test"],
	forward_scheme: "http",
	forward_host: "127.0.0.1",
	forward_port: 8080,
	enabled: true,
	certificate_id: 0,
	access_list_id: 0,
	advanced_config: "",
	locations: [],
	created_on: "2026-10-17T12:00:00Z",
	modified_on: "2026-10-17T12:00:00Z",
	owner: { id: 1, name: "E2E Administrator", email: "admin@e2e.test", avatar: "" },
	meta: {
		retained: { custom_value: "preserved" },
		waf_ruleset: "base",
		upstream_pool: {
			enabled: true,
			connect_timeout: 5,
			read_timeout: 60,
			tls_verify: true,
			targets: [
				{
					id: "primary",
					label: "Primary",
					host: "127.0.0.1",
					port: 8080,
					weight: 1,
					backup: false,
					max_fails: 1,
					fail_timeout: 10,
				},
			],
		},
		cache_policy: {
			enabled: true,
			assets_only: true,
			cache_key: "uri",
			ttl_seconds: 3600,
			max_size_mb: 256,
			inactive_seconds: 86400,
			routes: [{ path: "/", ttl_seconds: 3600 }],
		},
	},
};

export async function installMockApi(page: Page, options: MockApiOptions = {}) {
	const setupComplete = options.setup ?? true;
	let authenticated = false;
	const notes: DashboardNote[] = [];
	const requests: ApiRequest[] = [];
	const topHostSorts: string[] = [];
	const backupJobs: unknown[] = [];

	const fulfill = async (route: Route, body: unknown, status = 200) => {
		await route.fulfill({
			body: JSON.stringify(body),
			contentType: "application/json",
			status,
		});
	};

	await page.routeWebSocket("**", (webSocket) => webSocket.close());
	await page.route("**", async (route) => {
		const request = route.request();
		const method = request.method();
		const url = new URL(request.url());
		const path = url.pathname;
		if (url.origin !== localE2eOrigin) {
			return route.abort("blockedbyclient");
		}
		if (!path.startsWith("/api/")) {
			return route.continue();
		}
		const body = request.postDataJSON();
		requests.push({ body, method, path });

		if (method === "GET" && path === "/api/") {
			return fulfill(route, { setup: setupComplete, status: "OK", version: "4.3.2-e2e" });
		}

		if (method === "POST" && path === "/api/tokens/refresh") {
			if (authenticated) {
				return fulfill(route, { expires: Date.now() + 3_600_000, user: { id: 1 } });
			}
			return fulfill(route, { error: { message: "No mocked session" } }, 401);
		}

		if (method === "POST" && path === "/api/oidc/claim") {
			return fulfill(route, { error: { message: "No mocked OIDC token" } }, 404);
		}

		if (method === "GET" && path === "/api/oidc/step-up") {
			return fulfill(route, { error: { message: "No mocked OIDC step-up" } }, 404);
		}

		if (method === "POST" && path === "/api/tokens") {
			authenticated = true;
			return fulfill(route, { expires: Date.now() + 3_600_000, user: { id: 1 } });
		}

		if (method === "GET" && (path === "/api/users/me" || path === "/api/users/1")) {
			return fulfill(route, {
				email: "admin@e2e.test",
				id: 1,
				name: "E2E Administrator",
				nickname: "E2E Administrator",
				permissions: {},
				roles: ["admin"],
			});
		}

		if (method === "GET" && path === "/api/reports/hosts") {
			return fulfill(route, { dead: 0, proxy: 0, redirection: 0, stream: 0 });
		}

		if (method === "GET" && path === "/api/analytics/top-hosts") {
			const sort = url.searchParams.get("sort") ?? "requests";
			topHostSorts.push(sort);
			return fulfill(route, [
				{
					bytes: sort === "bytes" ? 1536 : 0,
					domain_name: "api.e2e.test",
					id: 7,
					requests: 42,
					server_errors: sort === "server_errors" ? 3 : 0,
				},
			]);
		}

		if (method === "GET" && path === "/api/nginx/certificates") {
			return fulfill(route, []);
		}

		if (method === "GET" && path === "/api/nginx/proxy-hosts")
			return fulfill(route, {
				items: [mockHost],
				pagination: { page: 1, limit: 100, total_items: 1, total_pages: 1 },
			});
		if (method === "GET" && path === "/api/nginx/proxy-hosts/options")
			return fulfill(route, [{ id: 7, domain_names: ["api.e2e.test"] }]);
		if (method === "GET" && path === "/api/nginx/proxy-hosts/monitors/status")
			return fulfill(route, [{ host_id: 7, state: "up", checked_at: "2026-10-17T12:00:00Z", response_ms: 25 }]);
		if (method === "GET" && path === "/api/nginx/proxy-hosts/7") return fulfill(route, mockHost);
		if (method === "PUT" && path === "/api/nginx/proxy-hosts/7")
			return fulfill(route, { ...mockHost, ...(body as object) });
		if (method === "GET" && path === "/api/nginx/access-lists") return fulfill(route, []);
		if (method === "GET" && path === "/api/nginx/proxy-hosts/7/upstream-pool/status")
			return fulfill(route, {
				enabled: true,
				observation: "tcp",
				checked_at: "2026-10-17T12:00:00Z",
				targets: [
					{
						...mockHost.meta.upstream_pool.targets[0],
						state: "up",
						response_ms: 4,
						observed_requests: 12,
						monitor: {
							state: "up",
							response_ms: 25,
							checked_at: "2026-10-17T12:00:00Z",
							status_code: 200,
							message: "HTTP 200",
						},
					},
				],
			});
		if (method === "GET" && path === "/api/nginx/proxy-hosts/7/cache/status")
			return fulfill(route, {
				enabled: true,
				protected_bypass: false,
				policy: mockHost.meta.cache_policy,
				counts: { HIT: 8, MISS: 2 },
				hit_ratio: 0.8,
				sample_requests: 10,
				sample_limit_bytes: 1048576,
			});
		if (method === "DELETE" && path === "/api/nginx/proxy-hosts/7/cache")
			return fulfill(route, { removed: 2, path: url.searchParams.get("path") });
		if (method === "GET" && path === "/api/incidents/hosts")
			return fulfill(route, [{ id: 7, domain_names: ["api.e2e.test"], enabled: true, owned: true }]);
		if (method === "GET" && path === "/api/incidents")
			return fulfill(route, [
				{
					id: 11,
					host_id: 7,
					opened_at: "2026-10-17T12:00:00Z",
					resolved_at: null,
					last_seen_at: "2026-10-17T12:05:00Z",
					resolution: null,
					failure_count: 3,
					message: "E2E origin unavailable",
				},
			]);
		if (method === "GET" && ["/api/incidents/targets", "/api/incidents/deliveries"].includes(path))
			return fulfill(route, []);
		if (method === "GET" && path === "/api/incidents/hosts/7")
			return fulfill(route, {
				host_id: 7,
				mute: null,
				current: { state: "down", checked_at: "2026-10-17T12:05:00Z" },
				daily: [
					{
						day: "2026-10-17",
						up_ms: 600000,
						down_ms: 60000,
						unknown_ms: 0,
						coverage_percent: 100,
						uptime_percent: 90.9,
						checks: 11,
					},
				],
				latency: [
					{ bucket: "2026-10-17T12:00:00Z", samples: 1, avg_ms: 25, min_ms: 25, max_ms: 25 },
					{ bucket: "2026-10-17T12:01:00Z", samples: 1, avg_ms: 40, min_ms: 40, max_ms: 40 },
				],
			});
		if (method === "GET" && path === "/api/backups")
			return fulfill(route, {
				backups: [
					{
						id: "backup-e2e",
						name: "E2E encrypted backup",
						created_on: "2026-10-17T12:00:00Z",
						app_version: "4.4.1",
						database: "sqlite",
						size: 4096,
					},
				],
				jobs: backupJobs,
				pending: null,
				limits: { max_bytes: 1073741824 },
				activation: "next_restart",
			});
		if (method === "POST" && path === "/api/backups/backup-e2e/preflight") {
			const job = {
				id: "job-e2e",
				kind: "preflight",
				phase: "completed",
				status: "completed",
				created_on: "2026-10-17T12:00:00Z",
				error: null,
				result: { valid: true, activation: null },
			};
			backupJobs.push(job);
			return fulfill(route, job);
		}

		if (method === "GET" && path === "/api/audit-log") {
			return fulfill(route, {
				items: [auditEvent],
				pagination: { limit: 100, page: 1, total_items: 1, total_pages: 1 },
			});
		}

		if (method === "GET" && path === "/api/audit-log/73") {
			return fulfill(route, auditEvent);
		}

		if (method === "GET" && path === "/api/dashboard/notes") {
			return fulfill(route, notes);
		}

		if (method === "POST" && path === "/api/dashboard/notes") {
			const note = { id: notes.length + 1, ...(body as Omit<DashboardNote, "id">) };
			notes.push(note);
			return fulfill(route, note);
		}

		if (method === "GET" && path === "/api/version/check") {
			return fulfill(route, { current: "4.3.2-e2e", latest: null, updateAvailable: false });
		}

		await route.abort("blockedbyclient");
		throw new Error(`Unexpected API request in browser smoke test: ${method} ${path}`);
	});

	return { requests, topHostSorts };
}

export async function signIn(page: Page) {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "Login to your account" })).toBeVisible();
	await expect(page.getByLabel("Email address")).toBeFocused();
	await page.getByLabel("Email address").fill("admin@e2e.test");
	await page.getByLabel("Password").fill("a-safe-test-password");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByTestId("app-content")).toBeVisible();
}
