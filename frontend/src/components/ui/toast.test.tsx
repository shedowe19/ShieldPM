import { cleanup, render, screen } from "@testing-library/react";
import { changeLocale } from "src/locale";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "./toast";

describe("ToastClose", () => {
	beforeEach(async () => {
		await changeLocale("de");
	});

	afterEach(async () => {
		cleanup();
		await changeLocale("en");
	});

	it("gives the icon-only close control an accessible name", () => {
		render(
			<ToastProvider>
				<Toast open>
					<ToastTitle>Gespeichert</ToastTitle>
					<ToastDescription>Der Proxy-Host wurde gespeichert.</ToastDescription>
					<ToastClose />
				</Toast>
				<ToastViewport />
			</ToastProvider>,
		);

		expect(screen.getByRole("button", { name: "Schließen" })).toBeInTheDocument();
	});
});
