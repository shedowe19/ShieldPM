import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getAll: vi.fn(),
	listHandler: null,
	validator: vi.fn(),
}));

vi.mock("express", () => ({
	default: {
		Router: () => {
			const router = {
				use: vi.fn(),
				route: (path) => {
					const route = {
						all: () => route,
						delete: () => route,
						get: (handler) => {
							if (path === "/") mocks.listHandler = handler;
							return route;
						},
						options: () => route,
						post: () => route,
						put: () => route,
					};
					return route;
				},
			};
			return router;
		},
	},
}));
vi.mock("../../internal/access-list.js", () => ({ default: { getAll: mocks.getAll } }));
vi.mock("../../lib/express/jwt-decode.js", () => ({ default: () => () => undefined }));
vi.mock("../../lib/validator/api.js", () => ({ default: vi.fn() }));
vi.mock("../../lib/validator/index.js", () => ({ default: mocks.validator }));
vi.mock("../../schema/index.js", () => ({ getValidationSchema: vi.fn() }));

import "../../routes/nginx/access_lists.js";

const createResponse = (access) => ({
	locals: { access },
	send: vi.fn(),
	status: vi.fn().mockReturnThis(),
});

describe("access list route pagination contract", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getAll.mockResolvedValue({
			items: [{ id: 1 }],
			pagination: { limit: 50, page: 1, totalItems: 51, totalPages: 2 },
		});
	});

	it("passes requested page parameters through unchanged", async () => {
		mocks.validator.mockResolvedValue({ expand: ["owner"], limit: 25, page: 2, query: "office" });
		const access = {};
		const res = createResponse(access);

		await mocks.listHandler({ query: { expand: "owner", limit: "25", page: "2", query: "office" } }, res);

		expect(mocks.getAll).toHaveBeenCalledWith(access, ["owner"], "office", { limit: 25, page: 2 });
		expect(res.status).toHaveBeenCalledWith(200);
		expect(res.send).toHaveBeenCalledWith({
			items: [{ id: 1 }],
			pagination: { limit: 50, page: 1, totalItems: 51, totalPages: 2 },
		});
	});

	it("defaults to the first 50 rows when only a page is requested", async () => {
		mocks.validator.mockResolvedValue({ expand: null, limit: null, page: 2, query: null });
		const access = {};
		const res = createResponse(access);

		await mocks.listHandler({ query: { page: "2" } }, res);

		expect(mocks.getAll).toHaveBeenCalledWith(access, null, null, { limit: 50, page: 2 });
	});

	it("defaults to page one when only a limit is requested", async () => {
		mocks.validator.mockResolvedValue({ expand: null, limit: 20, page: null, query: null });
		const access = {};
		const res = createResponse(access);

		await mocks.listHandler({ query: { limit: "20" } }, res);

		expect(mocks.getAll).toHaveBeenCalledWith(access, null, null, { limit: 20, page: 1 });
	});

	it("keeps the legacy array response when pagination is not requested", async () => {
		const legacyRows = [{ id: 1 }];
		mocks.validator.mockResolvedValue({ expand: null, limit: null, page: null, query: null });
		mocks.getAll.mockResolvedValue(legacyRows);
		const access = {};
		const res = createResponse(access);

		await mocks.listHandler({ query: {} }, res);

		expect(mocks.getAll).toHaveBeenCalledWith(access, null, null, undefined);
		expect(res.send).toHaveBeenCalledWith(legacyRows);
	});
});
