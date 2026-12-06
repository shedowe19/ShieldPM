import { IconChevronLeft, IconChevronRight, IconHelp, IconPlus, IconSearch, IconShieldLock } from "@tabler/icons-react";
import { AlertCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { deleteAccessList } from "src/api/backend";
import { HasPermission, LoadingPage } from "src/components";
import { Alert, AlertDescription, AlertTitle } from "src/components/ui/alert";
import { Button } from "src/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "src/components/ui/card";
import { Input } from "src/components/ui/input";
import { useAccessListsPage } from "src/hooks";
import { intl, T } from "src/locale";
import { ACCESS_LISTS, MANAGE } from "src/modules/Permissions";
import { showObjectSuccess } from "src/notifications";
import { AUDIT_LOG_OBJECT_TYPE } from "src/types/enums";
import { showAccessListModal, showDeleteConfirmModal, showHelpModal } from "./lazy";
import Table from "./Table";

export default function TableWrapper() {
	const [search, setSearch] = useState("");
	const [querySearch, setQuerySearch] = useState("");
	const [page, setPage] = useState(1);
	const normalizedSearch = search.trim().toLowerCase();
	const { isFetching, isLoading, isError, error, data } = useAccessListsPage(["owner"], {
		limit: 50,
		page,
		query: querySearch,
	});
	const rows = data?.items ?? [];
	const pagination = data?.pagination;

	useEffect(() => {
		if (normalizedSearch === querySearch) return;
		const timeout = window.setTimeout(() => {
			setPage(1);
			setQuerySearch(normalizedSearch);
		}, 300);
		return () => window.clearTimeout(timeout);
	}, [normalizedSearch, querySearch]);

	useEffect(() => {
		if (!isFetching && pagination?.page === page && page > Math.max(1, pagination.totalPages)) {
			setPage(Math.max(1, pagination.totalPages));
		}
	}, [isFetching, page, pagination]);

	if (isLoading) {
		return <LoadingPage />;
	}

	if (isError) {
		return (
			<Alert variant="destructive">
				<AlertCircle className="h-4 w-4" />
				<AlertTitle>Error</AlertTitle>
				<AlertDescription>{error?.message || <T id="error.unknown" />}</AlertDescription>
			</Alert>
		);
	}

	const handleDelete = async (id: number) => {
		await deleteAccessList(id);
		showObjectSuccess(AUDIT_LOG_OBJECT_TYPE.ACCESS_LIST, "deleted");
	};

	return (
		<Card className="mt-4 border-t-4 border-cyan-500/50">
			<CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
				<CardTitle className="text-2xl font-bold flex items-center gap-2">
					<IconShieldLock className="h-6 w-6" />
					<T id="access-lists" />
				</CardTitle>
				<div className="flex items-center space-x-2">
					{rows.length || search ? (
						<div className="relative w-full max-w-sm">
							<IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
							<Input
								type="search"
								value={search}
								placeholder={intl.formatMessage({ id: "search.placeholder" })}
								className="pl-8 h-9"
								onChange={(e) => setSearch(e.target.value.toLowerCase().trim())}
							/>
						</div>
					) : null}
					<Button
						variant="outline"
						size="icon"
						aria-label={intl.formatMessage({ id: "action.help" })}
						onClick={() => showHelpModal("AccessLists", "cyan")}
					>
						<IconHelp className="h-4 w-4" />
					</Button>
					<HasPermission section={ACCESS_LISTS} permission={MANAGE} hideError>
						{rows.length || search ? (
							<Button
								size="sm"
								className="bg-cyan-600/90 hover:bg-cyan-600 text-white shadow-sm"
								onClick={() => showAccessListModal("new")}
							>
								<IconPlus className="mr-2 h-4 w-4" />
								<T id="object.add" tData={{ object: AUDIT_LOG_OBJECT_TYPE.ACCESS_LIST }} />
							</Button>
						) : null}
					</HasPermission>
				</div>
			</CardHeader>
			<CardContent>
				<Table
					data={rows}
					isFetching={isFetching}
					isFiltered={!!search}
					onEdit={(id: number) => showAccessListModal(id)}
					onDelete={(id: number) =>
						showDeleteConfirmModal({
							title: <T id="object.delete" tData={{ object: AUDIT_LOG_OBJECT_TYPE.ACCESS_LIST }} />,
							onConfirm: () => handleDelete(id),
							invalidations: [["access-lists"], [AUDIT_LOG_OBJECT_TYPE.ACCESS_LIST, id]],
							children: (
								<T id="object.delete.content" tData={{ object: AUDIT_LOG_OBJECT_TYPE.ACCESS_LIST }} />
							),
						})
					}
					onNew={() => showAccessListModal("new")}
				/>
				{pagination && pagination.totalPages > 1 ? (
					<div className="mt-4 flex items-center justify-end gap-2" aria-live="polite">
						<Button
							variant="outline"
							size="icon"
							aria-label={intl.formatMessage({ id: "pagination.previous" })}
							disabled={page === 1}
							onClick={() => setPage(page - 1)}
						>
							<IconChevronLeft className="h-4 w-4" />
						</Button>
						<span className="text-sm text-muted-foreground">
							<T id="pagination.page-info" data={{ current: page, total: pagination.totalPages }} />
						</span>
						<Button
							variant="outline"
							size="icon"
							aria-label={intl.formatMessage({ id: "pagination.next" })}
							disabled={page === pagination.totalPages}
							onClick={() => setPage(page + 1)}
						>
							<IconChevronRight className="h-4 w-4" />
						</Button>
					</div>
				) : null}
			</CardContent>
		</Card>
	);
}
