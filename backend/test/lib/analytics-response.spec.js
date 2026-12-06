import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serializeAnalyticsSeries, serializeAnalyticsSummary } from "../../lib/analytics-response.js";

describe("analytics API response serialization", () => {
	beforeEach(() => vi.stubEnv("TZ", "UTC"));
	afterEach(() => vi.unstubAllEnvs());

	it("maps database-shaped summary fields to the frontend contract", () => {
		expect(
			serializeAnalyticsSummary({
				stats: { count: "12", status_2xx: "9", status_3xx: "1", status_4xx: "1", status_5xx: "1" },
				top_countries: [{ country_code: "DE", count: "5" }],
				top_ips: [{ country_code: "DE", count: "4", ip: "198.51.100.7" }],
				top_paths: [{ count: "3", path: "/health" }],
				top_referers: [{ count: "2", referer: "https://example.test/" }],
				top_user_agents: [{ count: "1", user_agent: "ShieldPM test agent" }],
				recent_requests: [
					{
						country_code: "DE",
						duration: 12,
						ip: "198.51.100.7",
						method: "GET",
						path: "/health",
						status: 200,
						time: "2026-09-18T12:00:00.000Z",
					},
				],
			}),
		).toEqual({
			count: 12,
			recentRequests: [
				{
					countryCode: "DE",
					duration: 12,
					ip: "198.51.100.7",
					method: "GET",
					path: "/health",
					status: 200,
					time: "2026-09-18T12:00:00.000Z",
				},
			],
			status2xx: 9,
			status3xx: 1,
			status4xx: 1,
			status5xx: 1,
			topCountries: [{ countryCode: "DE", count: 5 }],
			topIps: [{ countryCode: "DE", count: 4, ip: "198.51.100.7" }],
			topPaths: [{ count: 3, path: "/health" }],
			topReferers: [{ count: 2, referer: "https://example.test/" }],
			topUserAgents: [{ count: 1, userAgent: "ShieldPM test agent" }],
		});
	});

	it("maps snake_case aggregate rows to chart points without relying on ORM casing", () => {
		expect(
			serializeAnalyticsSeries([
				{
					bytes_sent: "1024",
					request_count: "6",
					status_code_2xx: "5",
					status_code_3xx: "1",
					status_code_4xx: "0",
					status_code_5xx: "0",
					timestamp: "2026-09-18T12:00:00.000Z",
				},
			]),
		).toEqual([
			{
				bytes: 1024,
				count: 6,
				s2xx: 5,
				s3xx: 1,
				s4xx: 0,
				s5xx: 0,
				timestamp: "2026-09-18T12:00:00.000Z",
			},
		]);
	});

	it("downsamples long-range raw minute rows into bounded bucket totals", () => {
		expect(
			serializeAnalyticsSeries(
				[
					{
						bytes_sent: 100,
						request_count: 1,
						status_code_2xx: 1,
						status_code_3xx: 0,
						status_code_4xx: 0,
						status_code_5xx: 0,
						timestamp: "2026-09-18T12:01:00.000Z",
					},
					{
						bytes_sent: 200,
						request_count: 2,
						status_code_2xx: 1,
						status_code_3xx: 1,
						status_code_4xx: 0,
						status_code_5xx: 0,
						timestamp: "2026-09-18T12:59:00.000Z",
					},
				],
				"hour",
			),
		).toEqual([
			{
				bytes: 300,
				count: 3,
				s2xx: 2,
				s3xx: 1,
				s4xx: 0,
				s5xx: 0,
				timestamp: "2026-09-18T12:00:00.000Z",
			},
		]);
	});

	it("downsamples 24-hour minute rows into 288 five-minute buckets", () => {
		const rows = Array.from({ length: 1440 }, (_, minute) => ({
			bytes_sent: 10,
			request_count: 1,
			status_code_2xx: minute % 2 === 0 ? 1 : 0,
			status_code_3xx: minute % 2 === 0 ? 0 : 1,
			status_code_4xx: 0,
			status_code_5xx: 0,
			timestamp: new Date(Date.UTC(2026, 8, 18, 0, minute)).toISOString(),
		}));

		const points = serializeAnalyticsSeries(rows, "5min");

		expect(points).toHaveLength(288);
		expect(points[0]).toEqual({
			bytes: 50,
			count: 5,
			s2xx: 3,
			s3xx: 2,
			s4xx: 0,
			s5xx: 0,
			timestamp: "2026-09-18T00:00:00.000Z",
		});
		expect(points[287].timestamp).toBe("2026-09-18T23:55:00.000Z");
		expect(points.reduce((total, point) => total + point.count, 0)).toBe(1440);
	});

	it("exposes the aggregate KPI window and the shorter detail window", () => {
		const summary = serializeAnalyticsSummary({
			detail_window: {
				complete: false,
				range: "30d",
				retention_hours: 24,
				since: "2026-10-24T12:00:00.000Z",
				source: "details",
				until: "2026-11-23T12:00:00.000Z",
			},
			kpi_window: {
				range: "30d",
				resolution: "day",
				since: "2026-10-24T12:00:00.000Z",
				source: "aggregates",
				until: "2026-11-23T12:00:00.000Z",
			},
			stats: { count: "5" },
		});

		expect(summary.kpi_window).toMatchObject({ range: "30d", resolution: "day", source: "aggregates" });
		expect(summary.detail_window).toMatchObject({ complete: false, retention_hours: 24, source: "details" });
	});
});
