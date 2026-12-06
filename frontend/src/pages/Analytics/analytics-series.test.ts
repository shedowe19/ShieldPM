import type { TimeSeriesPoint } from "src/api/backend";
import { describe, expect, it } from "vitest";
import { downsampleSeries } from "./analytics-series";

const point = (timestamp: string, count: number): TimeSeriesPoint => ({
	bytes: count * 10,
	count,
	s2xx: count,
	s3xx: 0,
	s4xx: 0,
	s5xx: 0,
	timestamp,
});

describe("downsampleSeries", () => {
	it("reduces a 24-hour minute series to 288 five-minute buckets and sums counters", () => {
		const series = Array.from({ length: 1440 }, (_, minute) =>
			point(new Date(Date.UTC(2026, 8, 18, 0, minute)).toISOString(), 1),
		);

		const result = downsampleSeries(series, "24h");

		expect(result).toHaveLength(288);
		expect(result[0]).toMatchObject({ count: 5, s2xx: 5, timestamp: "2026-09-18T00:00:00.000Z" });
		expect(result[result.length - 1]?.timestamp).toBe("2026-09-18T23:55:00.000Z");
		expect(result.reduce((total, entry) => total + entry.count, 0)).toBe(1440);
	});

	it("keeps 1h minute resolution untouched", () => {
		const series = Array.from({ length: 60 }, (_, minute) =>
			point(new Date(Date.UTC(2026, 8, 18, 12, minute)).toISOString(), 1),
		);

		expect(downsampleSeries(series, "1h")).toBe(series);
	});

	it("groups a 7d series hourly without increasing point count", () => {
		const series = Array.from({ length: 168 }, (_, hour) =>
			point(new Date(Date.UTC(2026, 8, 12, hour)).toISOString(), 2),
		);

		const result = downsampleSeries(series, "7d");

		expect(result).toHaveLength(168);
		expect(result[0]).toMatchObject({ count: 2, timestamp: "2026-09-12T00:00:00.000Z" });
	});
});
