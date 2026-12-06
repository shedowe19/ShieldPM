import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ApiError } from "src/api/backend/base";
import { initializeLocale } from "src/locale";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	claimOidcToken: vi.fn(),
	getOidcStepUp: vi.fn(),
	login: vi.fn(),
	setCsrfToken: vi.fn(),
}));

vi.mock("src/api/backend", () => ({
	claimOidcToken: mocks.claimOidcToken,
	getOidcStepUp: mocks.getOidcStepUp,
}));
vi.mock("src/components/LocalePicker", () => ({ LocalePicker: () => null }));
vi.mock("src/components/ThemeSwitcher", () => ({ ThemeSwitcher: () => null }));
vi.mock("src/context", () => ({
	useAuthState: () => ({ completeLogin: vi.fn(), login: mocks.login }),
}));
vi.mock("src/hooks", () => ({ useHealth: () => ({ data: { version: "4.5.2" } }) }));
vi.mock("src/modules/AuthStore", () => ({
	default: {
		csrfToken: null,
		setCsrfToken: mocks.setCsrfToken,
	},
}));
vi.mock("./TwoFAStep", () => ({ default: () => null }));

import Login from "./index";

describe("localized login errors", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		window.localStorage.setItem("locale", "de-DE");
		await initializeLocale();
		mocks.getOidcStepUp.mockResolvedValue(null);
		mocks.claimOidcToken.mockRejectedValue(new Error("No pending OIDC login"));
		mocks.login.mockRejectedValue(
			new ApiError({
				code: 400,
				message: "error.invalid-auth",
				messageId: "error.invalid-auth",
				status: 400,
			}),
		);
	});

	afterEach(() => {
		cleanup();
		window.localStorage.removeItem("locale");
	});

	it("renders the German message for a localized backend error", async () => {
		render(<Login />);

		fireEvent.change(screen.getByRole("textbox", { name: "Email Addresse" }), {
			target: { value: "admin@example.test" },
		});
		fireEvent.change(document.getElementById("password") as HTMLInputElement, {
			target: { value: "wrong password" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Login" }));

		expect(await screen.findByText("Ungültige E-Mail-Adresse oder Passwort")).toBeInTheDocument();
		expect(screen.queryByText("Invalid email or password")).not.toBeInTheDocument();
	});
});
