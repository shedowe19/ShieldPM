import { IconAlertTriangle, IconChartBar, IconClock } from "@tabler/icons-react";
import { AlertCircle, Loader2 } from "lucide-react";
import { useState } from "react";
import { FormattedNumber } from "react-intl";
import { Link } from "react-router-dom";
import type { AnalyticsTopHostsSort } from "src/api/backend";
import { HasPermission } from "src/components/HasPermission";
import { Alert, AlertDescription, AlertTitle } from "src/components/ui/alert";
import { Button } from "src/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "src/components/ui/card";
import { useAnalyticsTopHosts } from "src/hooks/useAnalyticsTopHosts";
import { T } from "src/locale";
import { ANALYTICS, VIEW } from "src/modules/Permissions";

type TopHostsWidgetProps = {
	sort?: AnalyticsTopHostsSort;
};

const byteUnits = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;
const bytesPerUnit = 1000;

const getByteDisplay = (bytes: number) => {
	const unitIndex =
		bytes < bytesPerUnit ? 0 : Math.min(Math.floor(Math.log(bytes) / Math.log(bytesPerUnit)), byteUnits.length - 1);
	return { unit: byteUnits[unitIndex], value: bytes / bytesPerUnit ** unitIndex };
};

const TopHostsContent = ({ sort = "requests" }: Required<TopHostsWidgetProps>) => {
	const isBandwidthRanking = sort === "bytes";
	const isClientErrorRanking = sort === "client_errors";
	const isResponseTimeRanking = sort === "response_time";
	const isServerErrorRanking = sort === "server_errors";
	const isErrorRanking = isClientErrorRanking || isServerErrorRanking;
	const { data: hosts, error, isLoading, refetch } = useAnalyticsTopHosts(sort);

	return (
		<Card
			className={
				isServerErrorRanking
					? "h-full border-red-500/50"
					: isClientErrorRanking
						? "h-full border-amber-500/50"
						: isResponseTimeRanking
							? "h-full border-violet-500/50"
							: isBandwidthRanking
								? "h-full border-cyan-500/50"
								: "h-full border-blue-500/50"
			}
			data-testid={
				isServerErrorRanking
					? "dashboard-top-server-errors"
					: isClientErrorRanking
						? "dashboard-top-client-errors"
						: isResponseTimeRanking
							? "dashboard-top-response-time"
							: isBandwidthRanking
								? "dashboard-top-bandwidth"
								: "dashboard-top-hosts"
			}
		>
			<CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
				<CardTitle as="h2" className="text-xl font-bold flex items-center gap-2">
					{isErrorRanking ? (
						<IconAlertTriangle className="h-5 w-5 text-destructive" />
					) : isResponseTimeRanking ? (
						<IconClock className="h-5 w-5 text-violet-500" />
					) : (
						<IconChartBar
							className={
								isBandwidthRanking
									? "h-5 w-5 text-cyan-500"
									: "h-5 w-5 text-blue-600 dark:text-blue-400"
							}
						/>
					)}
					<T
						id={
							isServerErrorRanking
								? "dashboard.top-server-errors"
								: isClientErrorRanking
									? "dashboard.top-client-errors"
									: isResponseTimeRanking
										? "dashboard.top-response-time"
										: isBandwidthRanking
											? "dashboard.top-bandwidth"
											: "dashboard.top-hosts"
						}
					/>
				</CardTitle>
			</CardHeader>
			<CardContent className="pt-4">
				{isLoading ? (
					<div
						role="status"
						aria-busy="true"
						className="flex h-40 items-center justify-center gap-2 text-sm text-muted-foreground"
					>
						<Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
						<T id="loading" />
					</div>
				) : error ? (
					<Alert variant="destructive">
						<AlertCircle className="h-4 w-4" />
						<AlertTitle>
							<T id="error.title" />
						</AlertTitle>
						<AlertDescription className="space-y-3">
							<p>
								<T id="dashboard.top-hosts-error" />
							</p>
							<Button
								size="sm"
								variant="outline"
								onClick={() => {
									void refetch();
								}}
							>
								<T id="action.retry" />
							</Button>
						</AlertDescription>
					</Alert>
				) : hosts && hosts.length > 0 ? (
					<ol className="space-y-3">
						{hosts.map((host) => {
							const byteDisplay = isBandwidthRanking ? getByteDisplay(host.bytes) : null;
							const averageDuration = host.averageDuration ?? 0;

							return (
								<li key={host.id} className="flex items-center justify-between gap-4">
									<Link
										className="min-w-0 truncate text-sm font-medium hover:underline"
										to={`/analytics?host=${host.id}&range=24h`}
									>
										{host.domainName}
									</Link>
									<span
										className={
											isServerErrorRanking
												? "shrink-0 text-sm font-medium text-destructive"
												: isClientErrorRanking
													? "shrink-0 text-sm font-medium text-amber-500"
													: isResponseTimeRanking
														? "shrink-0 text-sm font-medium text-violet-500"
														: isBandwidthRanking
															? "shrink-0 text-sm font-medium text-cyan-500"
															: "shrink-0 text-sm text-muted-foreground"
										}
									>
										{byteDisplay ? (
											<FormattedNumber
												maximumFractionDigits={1}
												style="unit"
												unit={byteDisplay.unit}
												unitDisplay="short"
												value={byteDisplay.value}
											/>
										) : isResponseTimeRanking ? (
											<FormattedNumber
												maximumFractionDigits={1}
												style="unit"
												unit="millisecond"
												unitDisplay="short"
												value={averageDuration}
											/>
										) : (
											<FormattedNumber
												value={
													isServerErrorRanking
														? host.serverErrors
														: isClientErrorRanking
															? host.clientErrors
															: host.requests
												}
											/>
										)}
									</span>
								</li>
							);
						})}
					</ol>
				) : (
					<div className="text-sm text-muted-foreground text-center p-4">
						<T id="analytics.no-data-list" />
					</div>
				)}
			</CardContent>
		</Card>
	);
};

export const TopHostsWidget = ({ sort }: TopHostsWidgetProps) => (
	<HasPermission section={ANALYTICS} permission={VIEW} hideError>
		<TopHostsContent sort={sort ?? "requests"} />
	</HasPermission>
);

const rankingOptions: Array<[AnalyticsTopHostsSort, string]> = [
	["requests", "dashboard.top-hosts"],
	["bytes", "dashboard.top-bandwidth"],
	["client_errors", "dashboard.top-client-errors"],
	["response_time", "dashboard.top-response-time"],
	["server_errors", "dashboard.top-server-errors"],
];

export const TopHostsRankingsWidget = () => {
	const [sort, setSort] = useState<AnalyticsTopHostsSort>("requests");
	return (
		<HasPermission section={ANALYTICS} permission={VIEW} hideError>
			<div className="space-y-2">
				<div className="flex flex-wrap gap-1" role="tablist">
					{rankingOptions.map(([value, label]) => (
						<button
							key={value}
							type="button"
							role="tab"
							aria-selected={sort === value}
							className="rounded-md px-2 py-1 text-xs font-medium hover:bg-muted data-[active=true]:bg-muted"
							data-active={sort === value}
							onClick={() => setSort(value)}
						>
							<T id={label} />
						</button>
					))}
				</div>
				<TopHostsContent sort={sort} />
			</div>
		</HasPermission>
	);
};
