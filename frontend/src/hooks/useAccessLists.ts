import { useQuery } from "@tanstack/react-query";
import {
	type AccessList,
	type AccessListExpansion,
	type AccessListPage,
	type AccessListPageParams,
	getAccessLists,
	getAccessListsPage,
} from "src/api/backend";

const fetchAccessLists = (expand?: AccessListExpansion[]) => {
	return getAccessLists(expand);
};

const useAccessLists = (expand?: AccessListExpansion[], options = {}) => {
	return useQuery<AccessList[], Error>({
		queryKey: ["access-lists", { expand }],
		queryFn: () => fetchAccessLists(expand),
		staleTime: 60 * 1000,
		...options,
	});
};

const fetchAccessListsPage = (expand: AccessListExpansion[] | undefined, params: AccessListPageParams) => {
	return getAccessListsPage(expand, params);
};

const useAccessListsPage = (expand: AccessListExpansion[] | undefined, params: AccessListPageParams, options = {}) => {
	return useQuery<AccessListPage, Error>({
		queryKey: ["access-lists", { expand, ...params }],
		queryFn: () => fetchAccessListsPage(expand, params),
		staleTime: 60 * 1000,
		...options,
	});
};

export { fetchAccessLists, fetchAccessListsPage, useAccessLists, useAccessListsPage };
