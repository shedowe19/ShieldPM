import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { changeLocale } from "src/locale";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	deleteAccessList: vi.fn(),
	getAccessListsPage: vi.fn(),
}));

vi.mock("src/api/backend", () => ({
	deleteAccessList: mocks.deleteAccessList,
	getAccessListsPage: mocks.getAccessListsPage,
}));
vi.mock("src/components", () => ({
	HasPermission: ({ children }: { children?: ReactNode }) => children,
	LoadingPage: () => <span>Loading</span>,
}));
vi.mock("src/notifications", () => ({ showObjectSuccess: vi.fn() }));
vi.mock("./lazy", () => ({
	showAccessListModal: vi.fn(),
	showDeleteConfirmModal: vi.fn(),
	showHelpModal: vi.fn(),
}));
vi.mock("./Table", () => ({ default: () => <span>Access table</span> }));

const row = { id: 7, name: "Office", ownerUserId: 1, meta: {}, satisfyAny: false, passAuth: false };
const pageOf = (page: number, query = "") => ({
	items: [{ ...row, name: query ? `Office ${query}` : row.name }],
	pagination: { limit: 50, page, totalItems: 51, totalPages: 2 },
});

let client: QueryClient;

beforeEach(async () => {
	await changeLocale("en");
	client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
	mocks.getAccessListsPage.mockImplementation((_expand, params) =>
		Promise.resolve(pageOf(params.page, params.query)),
	);
});

afterEach(() => {
	cleanup();
	client.clear();
	vi.clearAllMocks();
});

describe("Access list pagination", () => {
	it("requests the first page with counts and moves to the next page", async () => {
		const { default: TableWrapper } = await import("./TableWrapper");
		render(
			<QueryClientProvider client={client}>
				<TableWrapper />
			</QueryClientProvider>,
		);

		await screen.findByText("Access table");
		expect(mocks.getAccessListsPage).toHaveBeenLastCalledWith(["owner"], { limit: 50, page: 1, query: "" });
		expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Next page" }));

		await waitFor(() =>
			expect(mocks.getAccessListsPage).toHaveBeenLastCalledWith(["owner"], { limit: 50, page: 2, query: "" }),
		);
	});

	it("searches on the server and resets to the first page", async () => {
		const { default: TableWrapper } = await import("./TableWrapper");
		render(
			<QueryClientProvider client={client}>
				<TableWrapper />
			</QueryClientProvider>,
		);

		await screen.findByText("Access table");
		fireEvent.click(screen.getByRole("button", { name: "Next page" }));
		await waitFor(() =>
			expect(mocks.getAccessListsPage).toHaveBeenLastCalledWith(["owner"], { limit: 50, page: 2, query: "" }),
		);
		await screen.findByText("Access table");

		fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Office" } });

		await waitFor(
			() =>
				expect(mocks.getAccessListsPage).toHaveBeenLastCalledWith(["owner"], {
					limit: 50,
					page: 1,
					query: "office",
				}),
			{ timeout: 2000 },
		);
	});
});
