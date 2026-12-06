import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	hostReport: vi.fn(),
	refetch: vi.fn(),
	user: vi.fn(),
}));

vi.mock("react-intl", () => ({
	FormattedNumber: ({ value }: { value: number }) => <output>{value}</output>,
}));
vi.mock("src/components/HasPermission", () => ({
	HasPermission: ({ children }: PropsWithChildren) => <>{children}</>,
}));
vi.mock("src/hooks/useHostReport", () => ({ useHostReport: mocks.hostReport }));
vi.mock("src/hooks/useUser", () => ({ useUser: mocks.user }));
vi.mock("src/locale", () => ({
	intl: { formatMessage: ({ id }: { id: string }) => (id === "dashboard.value-unavailable" ? "Not available" : id) },
	T: ({ id }: { id: string }) => {
		if (id === "action.retry") return "Retry";
		if (id === "dashboard.host-report-error") return "Host counts could not be loaded.";
		if (id === "error.title") return "Error";
		return id;
	},
}));
vi.mock("src/modules/AuthStore", () => ({ default: { userId: 1 } }));
vi.mock("./CertificateExpiryWidget", () => ({ CertificateExpiryWidget: () => null }));
vi.mock("./DashboardNotesWidget", () => ({ DashboardNotesWidget: () => null }));
vi.mock("./TopHostsWidget", () => ({ TopHostsRankingsWidget: () => null }));

import Dashboard from "./index";

const renderDashboard = () =>
	render(
		<MemoryRouter>
			<Dashboard />
		</MemoryRouter>,
	);

describe("Dashboard host counts", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.user.mockReturnValue({ data: { name: "Admin", nickname: "Admin" } });
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it("shows skeletons instead of zero values while the host report is loading", () => {
		mocks.hostReport.mockReturnValue({
			data: undefined,
			error: null,
			isLoading: true,
			refetch: mocks.refetch,
		});

		render(
			<MemoryRouter>
				<Dashboard />
			</MemoryRouter>,
		);

		expect(screen.getAllByTestId("dashboard-count-loading")).toHaveLength(4);
		expect(screen.queryByText("0")).not.toBeInTheDocument();
	});

	it("shows an error with retry and no misleading zero values", () => {
		mocks.hostReport.mockReturnValue({
			data: undefined,
			error: new Error("Host report unavailable"),
			isLoading: false,
			refetch: mocks.refetch,
		});

		render(
			<MemoryRouter>
				<Dashboard />
			</MemoryRouter>,
		);

		expect(screen.getByText("Host counts could not be loaded.")).toBeInTheDocument();
		expect(screen.getAllByRole("img", { name: "Not available" })).toHaveLength(4);
		expect(screen.queryByText("0")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(mocks.refetch).toHaveBeenCalledOnce();
	});

	it("renders real counts once the host report has data", () => {
		mocks.hostReport.mockReturnValue({
			data: { dead: 1, proxy: 4, redirection: 2, stream: 3 },
			error: null,
			isLoading: false,
			refetch: mocks.refetch,
		});

		render(
			<MemoryRouter>
				<Dashboard />
			</MemoryRouter>,
		);

		expect(screen.getByText("4")).toBeInTheDocument();
		expect(screen.getByText("2")).toBeInTheDocument();
		expect(screen.getByText("3")).toBeInTheDocument();
		expect(screen.getByText("1")).toBeInTheDocument();
		expect(screen.queryByText("Host counts could not be loaded.")).not.toBeInTheDocument();
	});

	it.each([
		["2026-12-06T08:00:00", "dashboard.greeting.morning"],
		["2026-12-06T14:00:00", "dashboard.greeting.afternoon"],
		["2026-12-06T20:00:00", "dashboard.greeting.evening"],
	])("selects the greeting for %s", (now, greeting) => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(now));
		mocks.hostReport.mockReturnValue({ data: undefined, error: null, isLoading: true, refetch: mocks.refetch });

		renderDashboard();

		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`${greeting}, Admin`);
	});

	it("falls back from nickname to name and then to a generic user label", () => {
		mocks.hostReport.mockReturnValue({ data: undefined, error: null, isLoading: false, refetch: mocks.refetch });
		mocks.user.mockReturnValue({ data: { name: "Operator" } });
		renderDashboard();
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Operator");

		cleanup();
		mocks.user.mockReturnValue({ data: {} });
		renderDashboard();
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("User");
	});
});
