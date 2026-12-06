#!/usr/bin/env node

process.on("unhandledRejection", (reason, promise) => {
	logger.error("Unhandled Rejection at:", promise, "reason:", reason);
});

process.on("uncaughtException", (err) => {
	logger.error("Uncaught Exception:", err);
	process.exit(1);
});

import app from "./app.js";
import analyticsService from "./internal/analytics.js";
import analyticsRollup from "./internal/analytics-rollup.js";
import internalSessionCleanup from "./internal/auth-session-cleanup.js";
import internalCertificate from "./internal/certificate.js";
import internalChat from "./internal/chat.js";
import internalCloudflared from "./internal/cloudflared.js";
import internalDdns from "./internal/ddns.js";
import internalDocker from "./internal/docker.js";
import internalFirewallList from "./internal/firewall-list.js";
import internalGitDeploy from "./internal/git-deploy.js";
import internalGitOps from "./internal/gitops.js";
import internalHostTraffic from "./internal/host-traffic-policy.js";
import internalIncidents from "./internal/incidents.js";
import internalBackups from "./internal/instance-backups.js";
import internalIpRanges from "./internal/ip_ranges.js";
import internalMaintenance from "./internal/maintenance.js";
import internalNginx from "./internal/nginx.js";
import internalOAuth2Proxy from "./internal/oauth2-proxy.js";
import internalProxyHostMonitor from "./internal/proxy-host-monitor.js";
import securityDetection from "./internal/security-detection.js";
import internalTerminal from "./internal/terminal.js";
import internalTor from "./internal/tor.js";
import internalUploadRelay from "./internal/upload-relay.js";
import internalWireguard from "./internal/wireguard.js";
import migrateFromSqliteToNewDb from "./lib/db-migrate.js";
import { global as logger } from "./logger.js";
import { migrateUp } from "./migrate.js";
import { getCompiledSchema } from "./schema/index.js";
import setup from "./setup.js";

const IP_RANGES_FETCH_ENABLED = process.env.SKIP_IP_RANGES === "false";

async function appStart() {
	try {
		await migrateFromSqliteToNewDb();
		await migrateUp();
		securityDetection.install();
		await analyticsService.init();
		await analyticsRollup.init();
		internalUploadRelay.init();
		await setup();
		await getCompiledSchema();
		await internalSessionCleanup.initTimer();

		if (!IP_RANGES_FETCH_ENABLED) {
			logger.info("IP Ranges fetch is disabled by environment variable");
		} else {
			logger.info("IP Ranges fetch is enabled");
			internalIpRanges.initTimer();
			try {
				await internalIpRanges.fetch();
			} catch (err) {
				logger.error("IP Ranges fetch failed, continuing anyway:", err.message);
			}
		}

		await internalCertificate.initTimer();
		internalMaintenance.initTimer();
		try {
			await internalNginx.repinDelegatedUpstreams();
		} catch (error) {
			logger.error("Delegated upstream repin failed at startup:", error.message);
		}
		await internalNginx.withConfigurationLock(() => internalNginx.reload());
		internalFirewallList.initTimer();
		internalCloudflared.init();
		internalTor.init();
		internalWireguard.init();
		await internalOAuth2Proxy.init();
		internalDocker.init();
		internalGitOps.init();
		internalDdns.initTimer();
		await internalChat.init();
		internalGitDeploy.init();

		// The request context middleware is registered at the top of app.js,
		// before auth and routes.
		const server = app.listen("/run/shieldpm/shieldpm.sock", async (err) => {
			if (err) {
				logger.error("Backend socket failed to listen:", err);
				process.exit(1);
				return;
			}
			logger.info(`Backend PID ${process.pid} listening on unix socket...`);
			try {
				await internalBackups.commitStartupRestore();
			} catch (error) {
				logger.error("Restore activation could not be committed", error);
				server.close(() => process.exit(1));
				return;
			}
			internalIncidents.init();
			internalHostTraffic.init();
			internalProxyHostMonitor.init();

			// Initialize Terminal WebSocket (needs server instance)
			internalTerminal.init(server);

			process.on("SIGTERM", () => {
				logger.info(`PID ${process.pid} received SIGTERM`);
				const monitoringStopped = Promise.resolve(internalProxyHostMonitor.stop());
				internalFirewallList.stopTimer();
				server.close(async () => {
					await monitoringStopped;
					await internalDocker.stop();
					await internalIncidents.stop();
					await internalHostTraffic.stop();
					await internalSessionCleanup.stop();
					await internalFirewallList.stopTimer();
					await analyticsService.stop();
					await analyticsRollup.stop();
					await internalUploadRelay.stop();
					logger.info("Stopping.");
					process.exit(0);
				});
			});
		});
	} catch (err) {
		logger.error(`Startup Error: ${err.message}`, err);
		setTimeout(appStart, 1000);
	}
}

try {
	appStart();
} catch (err) {
	logger.fatal(err);
	process.exit(1);
}
