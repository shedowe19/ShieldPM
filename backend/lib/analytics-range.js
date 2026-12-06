const ranges = {
	"1h": { amount: 1, resolution: "minute", unit: "hour" },
	// 1,440 minute points per 10 s poll made chart updates the dominant cost.
	// Five-minute buckets keep 288 points for a 24-hour chart; 1h stays minute.
	"24h": { amount: 24, resolution: "5min", unit: "hour" },
	"7d": { amount: 7, resolution: "hour", unit: "day" },
	"30d": { amount: 30, resolution: "day", unit: "day" },
};

const resolveAnalyticsRange = (value, now) => {
	const range = Object.hasOwn(ranges, value) ? value : "24h";
	const policy = ranges[range];
	return {
		range,
		resolution: policy.resolution,
		since: now.subtract(policy.amount, policy.unit),
	};
};

export { resolveAnalyticsRange };
