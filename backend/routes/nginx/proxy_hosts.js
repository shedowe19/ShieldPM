import express from "express";
import rateLimit from "express-rate-limit";
import internalGitDeploy from "../../internal/git-deploy.js";
import internalProxyHost from "../../internal/proxy-host.js";
import internalProxyHostDiagnostics from "../../internal/proxy-host-diagnostics.js";
import internalProxyHostMonitor from "../../internal/proxy-host-monitor.js";
import proxyHostOptions from "../../internal/proxy-host-options.js";
import internalProxyHostPreview from "../../internal/proxy-host-preview.js";
import errs from "../../lib/error.js";
import jwtdecode from "../../lib/express/jwt-decode.js";
import apiValidator from "../../lib/validator/api.js";
import validator from "../../lib/validator/index.js";
import { getValidationSchema } from "../../schema/index.js";
import hostTrafficRouter from "./host_traffic_policy.js";
import hostRevisionsRouter from "./proxy_host_revisions.js";

const router = express.Router({
	caseSensitive: true,
	strict: true,
	mergeParams: true,
});

router
	.route("/options")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(async (req, res) => {
		const data = await validator(
			{ type: "object", additionalProperties: false, properties: { query: { type: "string", maxLength: 255 } } },
			{ query: req.query.query ?? "" },
		);
		res.send(await proxyHostOptions.get(res.locals.access, data.query));
	});

router.use("/:host_id/revisions", hostRevisionsRouter);
router.use("/:host_id", hostTrafficRouter);

const diagnosisLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 6,
	standardHeaders: true,
	legacyHeaders: false,
	message: { error: { code: 429, message: "Too many diagnostics. Please try again shortly." } },
	validate: { trustProxy: false },
});

const parseMonitorHostId = async (raw) => {
	const data = await validator(
		{
			type: "object",
			required: ["id"],
			additionalProperties: false,
			properties: { id: { $ref: "common#/properties/id" } },
		},
		{ id: raw },
	);
	return Number(data.id);
};

// Manual probes consume network resources. Background checks have a separate concurrency cap.
const manualMonitorLimit = rateLimit({
	windowMs: 60_000,
	limit: 10,
	standardHeaders: true,
	legacyHeaders: false,
	validate: { trustProxy: false },
});

router
	.route("/monitors/status")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(async (req, res) => {
		const ids = await validator(
			{
				type: "object",
				required: ["ids"],
				additionalProperties: false,
				properties: {
					ids: { type: "array", maxItems: 100, uniqueItems: true, items: { type: "integer", minimum: 1 } },
				},
			},
			{ ids: typeof req.query.ids === "string" && req.query.ids ? req.query.ids.split(",") : [] },
		);
		res.status(200).send(await internalProxyHostMonitor.listStatus(res.locals.access, ids.ids));
	});

router
	.route("/:host_id/monitor")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.get(async (req, res) => {
		const id = await parseMonitorHostId(req.params.host_id);
		res.status(200).send(await internalProxyHostMonitor.get(res.locals.access, id));
	})
	.put(async (req, res) => {
		const id = await parseMonitorHostId(req.params.host_id);
		// The shared API validator coerces strings and null to booleans. This security-sensitive
		// opt-in must be an explicit JSON boolean before any schema coercion takes place.
		if (
			Object.hasOwn(req.body ?? {}, "skip_certificate_verification") &&
			typeof req.body.skip_certificate_verification !== "boolean"
		) {
			throw new errs.ValidationError("Skipping certificate verification requires a boolean");
		}
		const data = await apiValidator(getValidationSchema("/nginx/proxy-hosts/{hostID}/monitor", "put"), req.body);
		res.status(200).send(await internalProxyHostMonitor.update(res.locals.access, id, data));
	});

router
	.route("/:host_id/monitor/check")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(manualMonitorLimit, async (req, res) => {
		const id = await parseMonitorHostId(req.params.host_id);
		await apiValidator(getValidationSchema("/nginx/proxy-hosts/{hostID}/monitor/check", "post"), req.body ?? {});
		res.status(200).send(await internalProxyHostMonitor.check(res.locals.access, id));
	});

/**
 * /api/nginx/proxy-hosts
 */
router
	.route("/")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())

	/**
	 * GET /api/nginx/proxy-hosts
	 *
	 * Retrieve all proxy-hosts, optionally paginated
	 */
	.get(async (req, res) => {
		const data = await validator(
			{
				additionalProperties: false,
				properties: {
					expand: {
						$ref: "common#/properties/expand",
					},
					query: {
						$ref: "common#/properties/query",
					},
					page: {
						anyOf: [{ type: "null" }, { type: "integer", minimum: 1 }],
					},
					limit: {
						anyOf: [{ type: "null" }, { type: "integer", minimum: 1, maximum: 100 }],
					},
				},
			},
			{
				expand: typeof req.query.expand === "string" ? req.query.expand.split(",") : null,
				limit: req.query.limit ?? null,
				page: req.query.page ?? null,
				query: typeof req.query.query === "string" ? req.query.query : null,
			},
		);
		const hasPageParam = typeof req.query.page === "string";
		const hasLimitParam = typeof req.query.limit === "string";
		const pagination =
			!hasPageParam && !hasLimitParam
				? undefined
				: {
						limit: hasLimitParam ? data.limit : 100,
						page: hasPageParam ? data.page : 1,
					};
		const rows = await internalProxyHost.getAll(res.locals.access, data.expand, data.query, pagination);
		res.status(200).send(rows);
	})

	/**
	 * POST /api/nginx/proxy-hosts
	 *
	 * Create a new proxy-host
	 */
	.post(async (req, res) => {
		const payload = await apiValidator(getValidationSchema("/nginx/proxy-hosts", "post"), req.body);
		const result = await internalProxyHost.create(res.locals.access, payload);
		res.status(201).send(result);
	});

/** Render an unsaved host without changing the database or live Nginx. */
router
	.route("/preview")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(async (req, res) => {
		const payload = await apiValidator(getValidationSchema("/nginx/proxy-hosts/preview", "post"), req.body);
		res.status(200).send(await internalProxyHostPreview.preview(res.locals.access, payload));
	});

/** Render proposed changes for an authorized host and compare with its active config. */
router
	.route("/:host_id/preview")
	.options((_, res) => res.sendStatus(204))
	.all(jwtdecode())
	.post(async (req, res) => {
		const { host_id } = await validator(
			{
				required: ["host_id"],
				additionalProperties: false,
				properties: { host_id: { $ref: "common#/properties/id" } },
			},
			{ host_id: req.params.host_id },
		);
		const payload = await apiValidator(
			getValidationSchema("/nginx/proxy-hosts/{hostID}/preview", "post"),
			req.body,
		);
		res.status(200).send(await internalProxyHostPreview.preview(res.locals.access, payload, Number(host_id)));
	});

/**
 * Specific proxy-host
 *
 * /api/nginx/proxy-hosts/123
 */
router
	.route("/:host_id")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())

	/**
	 * GET /api/nginx/proxy-hosts/123
	 *
	 * Retrieve a specific proxy-host
	 */
	.get(async (req, res) => {
		const data = await validator(
			{
				required: ["host_id"],
				additionalProperties: false,
				properties: {
					host_id: {
						$ref: "common#/properties/id",
					},
					expand: {
						$ref: "common#/properties/expand",
					},
				},
			},
			{
				host_id: req.params.host_id,
				expand: typeof req.query.expand === "string" ? req.query.expand.split(",") : null,
			},
		);
		const row = await internalProxyHost.get(res.locals.access, {
			id: Number.parseInt(data.host_id, 10),
			expand: data.expand,
		});
		res.status(200).send(row);
	})

	/**
	 * PUT /api/nginx/proxy-hosts/123
	 *
	 * Update and existing proxy-host
	 */
	.put(async (req, res) => {
		const payload = await apiValidator(getValidationSchema("/nginx/proxy-hosts/{hostID}", "put"), req.body);
		payload.id = Number.parseInt(req.params.host_id, 10);
		const result = await internalProxyHost.update(res.locals.access, payload);
		res.status(200).send(result);
	})

	/**
	 * DELETE /api/nginx/proxy-hosts/123
	 *
	 * Update and existing proxy-host
	 */
	.delete(async (req, res) => {
		const result = await internalProxyHost.delete(res.locals.access, {
			id: Number.parseInt(req.params.host_id, 10),
		});
		res.status(200).send(result);
	});

/**
 * Enable proxy-host
 *
 * /api/nginx/proxy-hosts/123/enable
 */
router
	.route("/:host_id/enable")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())

	/**
	 * POST /api/nginx/proxy-hosts/123/enable
	 */
	.post(async (req, res) => {
		const result = await internalProxyHost.enable(res.locals.access, {
			id: Number.parseInt(req.params.host_id, 10),
		});
		res.status(200).send(result);
	});

/**
 * Reset the pinned SSH host key of a terminal proxy host.
 *
 * /api/nginx/proxy-hosts/123/terminal/host-key/reset
 */
router
	.route("/:host_id/terminal/host-key/reset")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())

	/**
	 * POST /api/nginx/proxy-hosts/123/terminal/host-key/reset
	 */
	.post(async (req, res) => {
		await apiValidator(
			getValidationSchema("/nginx/proxy-hosts/{hostID}/terminal/host-key/reset", "post"),
			req.body ?? {},
		);
		res.status(200).send(
			await internalProxyHost.resetTerminalHostKey(res.locals.access, {
				id: Number.parseInt(req.params.host_id, 10),
			}),
		);
	});

/**
 * Disable proxy-host
 *
 * /api/nginx/proxy-hosts/123/disable
 */
router
	.route("/:host_id/disable")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())

	/**
	 * POST /api/nginx/proxy-hosts/123/disable
	 */
	.post(async (req, res) => {
		const result = await internalProxyHost.disable(res.locals.access, {
			id: Number.parseInt(req.params.host_id, 10),
		});
		res.status(200).send(result);
	});

/** On-demand diagnosis of a configured proxy host (no caller-supplied target). */
router
	.route("/:host_id/diagnostics")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())
	.post(diagnosisLimiter, async (req, res) => {
		const params = await validator(
			{
				required: ["host_id"],
				additionalProperties: false,
				properties: { host_id: { $ref: "common#/properties/id" } },
			},
			{ host_id: req.params.host_id },
		);
		await apiValidator(getValidationSchema("/nginx/proxy-hosts/{hostID}/diagnostics", "post"), req.body ?? {});
		const diagnosis = await internalProxyHostDiagnostics.diagnose(res.locals.access, {
			id: params.host_id,
			websocket_path: req.body?.websocket_path,
		});
		res.status(200).send(diagnosis);
	});

/**
 * Git Sync - Trigger manual sync
 *
 * /api/nginx/proxy-hosts/123/git-sync
 */
router
	.route("/:host_id/git-sync")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())

	/**
	 * POST /api/nginx/proxy-hosts/123/git-sync
	 *
	 * Trigger a manual Git sync for a path-based proxy host
	 */
	.post(async (req, res) => {
		const hostId = Number.parseInt(req.params.host_id, 10);
		await res.locals.access.can("proxy_hosts:update", hostId);
		await apiValidator(getValidationSchema("/nginx/proxy-hosts/{hostID}/git-sync", "post"), req.body);
		const result = await internalGitDeploy.sync(res.locals.access, hostId);
		res.status(200).send(result);
	});

/**
 * Git Status - Get sync status
 *
 * /api/nginx/proxy-hosts/123/git-status
 */
router
	.route("/:host_id/git-status")
	.options((_, res) => {
		res.sendStatus(204);
	})
	.all(jwtdecode())

	/**
	 * GET /api/nginx/proxy-hosts/123/git-status
	 *
	 * Get Git sync status for a proxy host
	 */
	.get(async (req, res) => {
		const hostId = Number.parseInt(req.params.host_id, 10);
		await res.locals.access.can("proxy_hosts:get", hostId);
		const result = await internalGitDeploy.getStatus(res.locals.access, hostId);
		res.status(200).send(result);
	})

	/**
	 * PUT /api/nginx/proxy-hosts/123/git-status
	 *
	 * Update Git sync configuration for a proxy host
	 */
	.put(async (req, res) => {
		const hostId = Number.parseInt(req.params.host_id, 10);
		const payload = await apiValidator(
			getValidationSchema("/nginx/proxy-hosts/{hostID}/git-status", "put"),
			req.body,
		);
		const result = await internalGitDeploy.updateConfig(res.locals.access, hostId, payload);
		res.status(200).send(result);
	});

export default router;
