import { IconArrowsCross, IconBolt, IconBoltOff, IconDisc } from "@tabler/icons-react";
import { m, useReducedMotion } from "framer-motion";
import { AlertCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { FormattedNumber } from "react-intl";
import { Link } from "react-router-dom";
import { HasPermission } from "src/components/HasPermission";
import { Alert, AlertDescription, AlertTitle } from "src/components/ui/alert";
import { Button } from "src/components/ui/button";
import { Card, CardContent } from "src/components/ui/card";
import { Skeleton } from "src/components/ui/skeleton";
import { useHostReport } from "src/hooks/useHostReport";
import { useUser } from "src/hooks/useUser";
import { intl, T } from "src/locale";
import AuthStore from "src/modules/AuthStore";
import { DEAD_HOSTS, PROXY_HOSTS, REDIRECTION_HOSTS, STREAMS, VIEW } from "src/modules/Permissions";
import { CertificateExpiryWidget } from "./CertificateExpiryWidget";
import { DashboardNotesWidget } from "./DashboardNotesWidget";
import { TopHostsRankingsWidget } from "./TopHostsWidget";

const MotionCard = m(Card);
const container = {
	hidden: { opacity: 0 },
	show: {
		opacity: 1,
		transition: {
			staggerChildren: 0.1,
		},
	},
};

const item = {
	hidden: { opacity: 0, y: 20 },
	show: { opacity: 1, y: 0 },
};

const HostCountValue = ({
	value,
	isLoading,
	hasError,
}: {
	value: number | undefined;
	isLoading: boolean;
	hasError: boolean;
}) => {
	if (isLoading) {
		return <Skeleton className="h-10 w-16" data-testid="dashboard-count-loading" />;
	}
	if (hasError) {
		return (
			<span aria-label={intl.formatMessage({ id: "dashboard.value-unavailable" })} role="img">
				—
			</span>
		);
	}
	return <FormattedNumber value={value ?? 0} />;
};

const Dashboard = () => {
	const reduceMotion = useReducedMotion();
	const { data: hostReport, error: hostReportError, isLoading: hostReportLoading, refetch } = useHostReport();
	const [userId, setUserId] = useState<number>(0);
	const { data: userData } = useUser(userId, { enabled: userId !== 0 });

	useEffect(() => {
		const storedId = AuthStore.userId;
		if (storedId) {
			setUserId(storedId);
		}
	}, []);

	const date = new Date();
	const hours = date.getHours();
	let greeting = "dashboard.greeting.evening";
	if (hours < 12) greeting = "dashboard.greeting.morning";
	else if (hours < 18) greeting = "dashboard.greeting.afternoon";

	return (
		<m.div
			variants={container}
			initial={reduceMotion ? false : "hidden"}
			animate={reduceMotion ? false : "show"}
			className="space-y-8"
		>
			<div className="flex flex-col space-y-2">
				<h1 className="text-3xl font-bold tracking-tight">
					<T id={greeting} />, {userData?.nickname || userData?.name || "User"}
				</h1>
				<p className="text-muted-foreground">
					{date.toLocaleDateString(undefined, {
						weekday: "long",
						year: "numeric",
						month: "long",
						day: "numeric",
					})}
				</p>
			</div>

			{hostReportError ? (
				<Alert variant="destructive">
					<AlertCircle className="h-4 w-4" />
					<AlertTitle>
						<T id="error.title" />
					</AlertTitle>
					<AlertDescription className="flex flex-wrap items-center gap-3">
						<span>
							<T id="dashboard.host-report-error" />
						</span>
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
			) : null}

			<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
				<HasPermission section={PROXY_HOSTS} permission={VIEW} hideError>
					<Link
						to="/nginx/proxy"
						className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<MotionCard
							variants={item}
							className="cursor-pointer hover:shadow-md transition-all border-none bg-gradient-to-br from-green-500/10 to-transparent dark:from-green-500/20"
							whileHover={reduceMotion ? undefined : { scale: 1.02 }}
							whileTap={reduceMotion ? undefined : { scale: 0.98 }}
						>
							<CardContent className="p-6">
								<div className="flex items-center justify-between space-x-4">
									<div className="space-y-1">
										<p className="text-sm font-medium text-muted-foreground">
											<T id="proxy_hosts.count_label" />
										</p>
										<div className="text-4xl font-bold text-success-text">
											<HostCountValue
												value={hostReport?.proxy}
												isLoading={hostReportLoading}
												hasError={Boolean(hostReportError)}
											/>
										</div>
									</div>
									<div className="p-3 bg-green-500/20 rounded-xl text-success-text">
										<IconBolt className="h-8 w-8" />
									</div>
								</div>
							</CardContent>
						</MotionCard>
					</Link>
				</HasPermission>
				<HasPermission section={REDIRECTION_HOSTS} permission={VIEW} hideError>
					<Link
						to="/nginx/redirection"
						className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<MotionCard
							variants={item}
							className="cursor-pointer hover:shadow-md transition-all border-none bg-gradient-to-br from-yellow-500/10 to-transparent dark:from-yellow-500/20"
							whileHover={reduceMotion ? undefined : { scale: 1.02 }}
							whileTap={reduceMotion ? undefined : { scale: 0.98 }}
						>
							<CardContent className="p-6">
								<div className="flex items-center justify-between space-x-4">
									<div className="space-y-1">
										<p className="text-sm font-medium text-muted-foreground">
											<T id="redirection_hosts.count_label" />
										</p>
										<div className="text-4xl font-bold text-warning-text">
											<HostCountValue
												value={hostReport?.redirection}
												isLoading={hostReportLoading}
												hasError={Boolean(hostReportError)}
											/>
										</div>
									</div>
									<div className="p-3 bg-yellow-500/20 rounded-xl text-warning-text">
										<IconArrowsCross className="h-8 w-8" />
									</div>
								</div>
							</CardContent>
						</MotionCard>
					</Link>
				</HasPermission>
				<HasPermission section={STREAMS} permission={VIEW} hideError>
					<Link
						to="/nginx/stream"
						className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<MotionCard
							variants={item}
							className="cursor-pointer hover:shadow-md transition-all border-none bg-gradient-to-br from-blue-500/10 to-transparent dark:from-blue-500/20"
							whileHover={reduceMotion ? undefined : { scale: 1.02 }}
							whileTap={reduceMotion ? undefined : { scale: 0.98 }}
						>
							<CardContent className="p-6">
								<div className="flex items-center justify-between space-x-4">
									<div className="space-y-1">
										<p className="text-sm font-medium text-muted-foreground">
											<T id="streams.count_label" />
										</p>
										<div className="text-4xl font-bold text-blue-600 dark:text-blue-400">
											<HostCountValue
												value={hostReport?.stream}
												isLoading={hostReportLoading}
												hasError={Boolean(hostReportError)}
											/>
										</div>
									</div>
									<div className="p-3 bg-blue-500/20 rounded-xl text-blue-600 dark:text-blue-400">
										<IconDisc className="h-8 w-8" />
									</div>
								</div>
							</CardContent>
						</MotionCard>
					</Link>
				</HasPermission>
				<HasPermission section={DEAD_HOSTS} permission={VIEW} hideError>
					<Link
						to="/nginx/404"
						className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<MotionCard
							variants={item}
							className="cursor-pointer hover:shadow-md transition-all border-none bg-gradient-to-br from-red-500/10 to-transparent dark:from-red-500/20"
							whileHover={reduceMotion ? undefined : { scale: 1.02 }}
							whileTap={reduceMotion ? undefined : { scale: 0.98 }}
						>
							<CardContent className="p-6">
								<div className="flex items-center justify-between space-x-4">
									<div className="space-y-1">
										<p className="text-sm font-medium text-muted-foreground">
											<T id="dead_hosts.count_label" />
										</p>
										<div className="text-4xl font-bold text-destructive">
											<HostCountValue
												value={hostReport?.dead}
												isLoading={hostReportLoading}
												hasError={Boolean(hostReportError)}
											/>
										</div>
									</div>
									<div className="p-3 bg-red-500/20 rounded-xl text-destructive">
										<IconBoltOff className="h-8 w-8" />
									</div>
								</div>
							</CardContent>
						</MotionCard>
					</Link>
				</HasPermission>
			</div>

			<div className="grid gap-4 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3">
				<CertificateExpiryWidget />
				<DashboardNotesWidget />
				<TopHostsRankingsWidget />
			</div>
		</m.div>
	);
};

export default Dashboard;
