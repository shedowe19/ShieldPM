import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	renderDashboard: vi.fn(),
}));

vi.mock("src/components/ErrorNotFound", () => ({
	ErrorNotFound: () => <div>Not found</div>,
}));
vi.mock("src/components/LoadingPage", () => ({
	LoadingPage: () => <div>Loading</div>,
}));
vi.mock("src/components/Page", () => ({
	Page: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("src/components/Sidebar", () => ({
	Sidebar: () => <div>Sidebar</div>,
}));
vi.mock("src/components/SiteContainer", () => ({
	SiteContainer: ({ children }: { children: React.ReactNode }) => (
		<main id="app-content" tabIndex={-1}>
			{children}
		</main>
	),
}));
vi.mock("src/components/SiteFooter", () => ({
	SiteFooter: () => <div>Footer</div>,
}));
vi.mock("src/components/SiteHeader", () => ({
	SiteHeader: () => <div>Header</div>,
}));
vi.mock("src/components/Unhealthy", () => ({
	Unhealthy: () => <div>Unhealthy</div>,
}));
vi.mock("src/context", () => ({
	useAuthState: () => ({ authenticated: true, loading: false }),
}));
vi.mock("src/hooks/useHealth", () => ({
	useHealth: () => ({
		data: { setup: true, status: "OK" },
		isError: false,
		isLoading: false,
	}),
}));
vi.mock("src/hooks/useUser", () => ({
	useUser: () => ({ data: { roles: ["admin"], permissions: {} }, isLoading: false }),
}));
vi.mock("src/pages/DuoCallback", () => ({
	default: () => <div>Duo callback</div>,
}));
vi.mock("src/pages/Dashboard", () => ({
	default: () => {
		mocks.renderDashboard();
		return <div>Dashboard</div>;
	},
}));

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	window.history.replaceState({}, "", "/");
});

describe("route navigation", () => {
	it("mounts the next route immediately instead of waiting for an exit animation", async () => {
		// happy-dom's WAAPI rejects `finished` on cancel. A controllable fake keeps
		// the exit animation pending, so a reintroduced mode="wait" cannot mount the
		// next route while the test itself never waits for timers.
		vi.spyOn(HTMLElement.prototype, "animate").mockImplementation(() => {
			const animation = {
				currentTime: 0,
				startTime: 0,
				playbackRate: 1,
				playState: "running",
				onfinish: null,
				effect: { getComputedTiming: () => ({ duration: 200 }), updateTiming: vi.fn() },
				finished: new Promise(() => {}),
				cancel: vi.fn(),
				finish: vi.fn(),
				play: vi.fn(),
				pause: vi.fn(),
				commitStyles: vi.fn(),
			};
			return animation as unknown as Animation;
		});
		window.history.replaceState({}, "", "/");
		const { default: Router } = await import("./Router");
		render(<Router />);
		expect(await screen.findByText("Dashboard")).toBeInTheDocument();

		await act(async () => {
			window.history.pushState({}, "", "/duo-callback");
			window.dispatchEvent(new PopStateEvent("popstate"));
			await Promise.resolve();
		});

		// No timers are advanced: the next route must already be mounted. The old
		// AnimatePresence mode="wait" kept the previous page for the 300 ms exit.
		expect(screen.getByText("Duo callback")).toBeInTheDocument();
		expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
	});
});
