import dayjs from "dayjs";
import { useEffect, useState } from "react";
import { type AnalyticsSummary, getAnalyticsSeries, getAnalyticsSummary, type TimeSeriesPoint } from "src/api/backend";
import { getPollingInterval, isPollingAllowed } from "src/hooks/pollingPolicy";
import { downsampleSeries } from "./analytics-series";

type ChartSeriesPoint = TimeSeriesPoint & { timeDisplay: string };

const canPoll = () =>
	isPollingAllowed({ isDocumentVisible: document.visibilityState === "visible", isOnline: navigator.onLine });

const formatSeriesTime = (timestamp: string | undefined, range: string) => {
	const time = dayjs(timestamp);
	if (range === "30d") return time.format("MMM D");
	if (range === "7d") return time.format("ddd HH:mm");
	return time.format("HH:mm");
};

export const useAnalyticsData = (selectedHostId: string, range: string) => {
	const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
	const [series, setSeries] = useState<ChartSeriesPoint[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		setSummary(null);
		setSeries([]);
		setError(null);
		setLoading(false);
		let cancelled = false;
		let latestRequestId = 0;
		let timeout: ReturnType<typeof setTimeout> | undefined;
		let activeRequest: AbortController | undefined;

		const clearScheduledFetch = () => {
			if (timeout !== undefined) {
				clearTimeout(timeout);
				timeout = undefined;
			}
		};

		const fetchData = async (): Promise<boolean | undefined> => {
			if (!selectedHostId) return undefined;
			const requestId = ++latestRequestId;
			activeRequest?.abort();
			const controller = new AbortController();
			activeRequest = controller;
			setLoading(true);
			try {
				const hostId = Number.parseInt(selectedHostId, 10);
				const [summaryData, seriesData] = await Promise.all([
					getAnalyticsSummary(hostId, range, controller.signal),
					getAnalyticsSeries(hostId, range, controller.signal),
				]);
				if (cancelled || controller.signal.aborted || requestId !== latestRequestId) return undefined;
				setSummary(summaryData);
				setError(null);
				setSeries(
					downsampleSeries(seriesData, range).map((point) => ({
						...point,
						timeDisplay: formatSeriesTime(point.timestamp, range),
					})),
				);
				return true;
			} catch (error) {
				if (cancelled || requestId !== latestRequestId) return undefined;
				setError(error instanceof Error ? error.message : String(error));
				return false;
			} finally {
				if (!cancelled && requestId === latestRequestId) {
					setLoading(false);
				}
			}
		};

		const scheduleNextFetch = (failureCount: number) => {
			clearScheduledFetch();
			const interval = getPollingInterval({
				baseIntervalMs: ["7d", "30d"].includes(range) ? 60_000 : 10_000,
				failureCount,
				isDocumentVisible: document.visibilityState === "visible",
				isOnline: navigator.onLine,
			});
			if (interval !== false) {
				timeout = setTimeout(() => {
					void fetchAndSchedule(failureCount);
				}, interval);
			}
		};

		const fetchAndSchedule = async (failureCount: number) => {
			if (!canPoll()) return;
			const succeeded = await fetchData();
			if (!cancelled && succeeded !== undefined) {
				scheduleNextFetch(succeeded ? 0 : failureCount + 1);
			}
		};

		const fetchIfEligible = () => {
			clearScheduledFetch();
			if (canPoll()) void fetchAndSchedule(0);
		};
		const cancelPendingRequest = () => {
			latestRequestId += 1;
			activeRequest?.abort();
			activeRequest = undefined;
			setLoading(false);
			clearScheduledFetch();
		};

		const handleVisibilityChange = () => {
			if (canPoll()) {
				fetchIfEligible();
			} else {
				cancelPendingRequest();
			}
		};
		const handleOnline = () => fetchIfEligible();
		const handleOffline = () => cancelPendingRequest();

		fetchIfEligible();

		document.addEventListener("visibilitychange", handleVisibilityChange);
		window.addEventListener("online", handleOnline);
		window.addEventListener("offline", handleOffline);
		return () => {
			cancelled = true;
			activeRequest?.abort();
			clearScheduledFetch();
			document.removeEventListener("visibilitychange", handleVisibilityChange);
			window.removeEventListener("online", handleOnline);
			window.removeEventListener("offline", handleOffline);
		};
	}, [selectedHostId, range]);

	return { loading, series, summary, error };
};
