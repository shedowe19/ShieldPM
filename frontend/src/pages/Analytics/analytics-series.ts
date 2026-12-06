import type { TimeSeriesPoint } from "src/api/backend";

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * Defensive chart-side downsampling. The backend already returns 5-minute
 * buckets for 24h and hourly buckets for 7d, but grouping here keeps the
 * chart bounded when an older backend, a cached response or an integration
 * returns raw minute rows.
 */
export const downsampleSeries = (series: TimeSeriesPoint[], range: string): TimeSeriesPoint[] => {
	const bucketMs = range === "24h" ? FIVE_MINUTES_MS : range === "7d" ? ONE_HOUR_MS : null;
	if (!bucketMs) return series;

	const buckets = new Map<number, TimeSeriesPoint>();
	for (const entry of series) {
		const ms = entry.timestamp ? Date.parse(entry.timestamp) : Number.NaN;
		if (!Number.isFinite(ms)) continue;
		const bucket = Math.floor(ms / bucketMs) * bucketMs;
		const current = buckets.get(bucket);
		if (current) {
			current.bytes += entry.bytes;
			current.count += entry.count;
			current.s2xx += entry.s2xx;
			current.s3xx += entry.s3xx;
			current.s4xx += entry.s4xx;
			current.s5xx += entry.s5xx;
		} else {
			buckets.set(bucket, { ...entry, timestamp: new Date(bucket).toISOString() });
		}
	}

	return [...buckets.values()].sort((left, right) => (left.timestamp || "").localeCompare(right.timestamp || ""));
};
