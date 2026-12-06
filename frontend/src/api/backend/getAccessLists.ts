import * as api from "./base";
import type { AccessListExpansion } from "./expansions";
import type { AccessList } from "./models";

export interface AccessListPage {
	items: AccessList[];
	pagination: {
		limit: number;
		page: number;
		totalItems: number;
		totalPages: number;
	};
}

export interface AccessListPageParams {
	limit: number;
	page: number;
	query?: string;
}

export async function getAccessLists(expand?: AccessListExpansion[], params = {}): Promise<AccessList[]> {
	return await api.get({
		url: "/nginx/access-lists",
		params: {
			expand: expand?.join(","),
			...params,
		},
	});
}

export async function getAccessListsPage(
	expand: AccessListExpansion[] | undefined,
	params: AccessListPageParams,
): Promise<AccessListPage> {
	return await api.get({
		url: "/nginx/access-lists",
		params: {
			expand: expand?.join(","),
			...params,
		},
	});
}
