import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AiConfigPage from "./Ai";

vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }) }));
vi.mock("src/locale", () => ({ T: ({ id }: { id: string }) => id }));
vi.mock("src/notifications", () => ({ showObjectSuccess: vi.fn() }));
const config = {
	enabled: true,
	provider: "local",
	api_key: "********",
	api_key_configured: true,
	base_url: "https://ai.example.test",
	model: "model-a",
	num_ctx: 16384,
	num_batch: 256,
	num_thread: 8,
	keep_alive: "10m",
	system_prompt: "A custom prompt",
};
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it("loads and saves every persisted AI setting through the actual API casing conversion", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(config)))),
	);
	render(<AiConfigPage />);
	expect(await screen.findByLabelText("ai.base_url")).toHaveValue(config.base_url);
	const apiKeyInput = screen.getByLabelText("ai.api_key (Optional)");
	expect(apiKeyInput).toHaveValue("");
	expect(apiKeyInput).toHaveAttribute("placeholder", "form.secret.keep-existing");
	expect(screen.getByLabelText("ai.context_window")).toHaveValue(config.num_ctx);
	expect(screen.getByLabelText("ai.batch_size")).toHaveValue(config.num_batch);
	expect(screen.getByLabelText("ai.cpu_threads")).toHaveValue(config.num_thread);
	expect(screen.getByLabelText("ai.keep_alive")).toHaveValue(config.keep_alive);
	expect(screen.getByLabelText("ai.system_prompt")).toHaveValue(config.system_prompt);
	fireEvent.change(screen.getByLabelText("ai.context_window"), { target: { value: "32768" } });
	fireEvent.click(screen.getByRole("button", { name: "save" }));
	await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
	const { api_key: _maskedKey, api_key_configured: _configured, ...persistedConfig } = config;
	expect(JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body))).toEqual({
		...persistedConfig,
		num_ctx: 32768,
	});
	const unchangedBody = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
	expect(unchangedBody.api_key).toBeUndefined();
	expect(unchangedBody.api_key_configured).toBeUndefined();
});

it("sends a replacement key without ever displaying the stored secret", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(config)))),
	);
	render(<AiConfigPage />);
	const apiKeyInput = await screen.findByLabelText("ai.api_key (Optional)");
	fireEvent.change(apiKeyInput, { target: { value: "replacement-key" } });
	fireEvent.click(screen.getByRole("button", { name: "save" }));
	await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
	const body = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
	expect(body.api_key).toBe("replacement-key");
	expect(body.api_key_configured).toBeUndefined();
});

it("clears the stored key with the current form values and an explicit empty apiKey", async () => {
	const confirm = vi.fn().mockReturnValue(true);
	vi.stubGlobal("confirm", confirm);
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce(new Response(JSON.stringify(config)))
		.mockResolvedValueOnce(new Response(JSON.stringify({ ...config, api_key: "", api_key_configured: false })));
	vi.stubGlobal("fetch", fetchMock);
	render(<AiConfigPage />);
	const modelInput = await screen.findByLabelText("ai.model");
	fireEvent.change(modelInput, { target: { value: "changed-model" } });
	fireEvent.click(screen.getByRole("button", { name: "ai.api_key.clear" }));

	expect(confirm).toHaveBeenCalledWith("ai.api_key.clear-confirm");
	await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
	const body = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
	expect(body.api_key).toBe("");
	expect(body.model).toBe("changed-model");
	expect(body.api_key_configured).toBeUndefined();
	expect(screen.queryByRole("button", { name: "ai.api_key.clear" })).not.toBeInTheDocument();
});

it("does not clear the stored key when the confirmation is cancelled", async () => {
	const confirm = vi.fn().mockReturnValue(false);
	vi.stubGlobal("confirm", confirm);
	const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(config)));
	vi.stubGlobal("fetch", fetchMock);
	render(<AiConfigPage />);
	await screen.findByLabelText("ai.model");
	fireEvent.click(screen.getByRole("button", { name: "ai.api_key.clear" }));

	expect(confirm).toHaveBeenCalledWith("ai.api_key.clear-confirm");
	expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("does not allow a failed initial request to overwrite saved settings with defaults", async () => {
	vi.stubGlobal(
		"fetch",
		vi
			.fn()
			.mockResolvedValue(
				new Response(JSON.stringify({ error: { message: "Config unavailable" } }), { status: 503 }),
			),
	);
	render(<AiConfigPage />);
	expect(await screen.findByText("Config unavailable")).toBeInTheDocument();
	expect(screen.queryByRole("button", { name: "save" })).not.toBeInTheDocument();
});

it("ignores model lists fetched for a provider that is no longer selected", async () => {
	let finishModels: (response: Response) => void = () => undefined;
	const pendingModels = new Promise<Response>((resolve) => {
		finishModels = resolve;
	});
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce(new Response(JSON.stringify(config)))
		.mockReturnValueOnce(pendingModels);
	vi.stubGlobal("fetch", fetchMock);
	render(<AiConfigPage />);
	await screen.findByLabelText("ai.base_url");
	fireEvent.click(screen.getByRole("button", { name: "ai.fetch_models" }));
	await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
	fireEvent.click(screen.getByRole("radio", { name: "Google Gemini" }));
	finishModels(new Response(JSON.stringify([{ id: "stale-local-model", name: "Stale local model" }])));
	await waitFor(() => expect(screen.getByRole("radio", { name: "Google Gemini" })).toBeChecked());
	expect(screen.queryByRole("option", { name: "Stale local model" })).not.toBeInTheDocument();
});

it.each(["ai.base_url", "ai.api_key (Optional)"])(
	"discards pending model responses when %s changes, including after switching back",
	async (label) => {
		let finishModels!: (response: Response) => void;
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(new Response(JSON.stringify(config)))
			.mockImplementationOnce(
				() =>
					new Promise<Response>((resolve) => {
						finishModels = resolve;
					}),
			);
		vi.stubGlobal("fetch", fetchMock);
		render(<AiConfigPage />);
		const input = await screen.findByLabelText(label);
		const originalValue = (input as HTMLInputElement).value;
		fireEvent.click(screen.getByRole("button", { name: "ai.fetch_models" }));
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
		fireEvent.change(input, { target: { value: "https://replacement.example.test" } });
		fireEvent.change(input, { target: { value: originalValue } });
		await act(async () => {
			finishModels(new Response(JSON.stringify([{ id: "old-model", name: "Old server model" }])));
		});
		expect(screen.queryByRole("option", { name: "Old server model" })).not.toBeInTheDocument();
	},
);

it("clears loaded model options when connection settings change and ignores a stale failure", async () => {
	let finishModels!: (response: Response) => void;
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce(new Response(JSON.stringify(config)))
		.mockResolvedValueOnce(new Response(JSON.stringify([{ id: "old-model", name: "Old server model" }])))
		.mockImplementationOnce(
			() =>
				new Promise<Response>((resolve) => {
					finishModels = resolve;
				}),
		);
	vi.stubGlobal("fetch", fetchMock);
	render(<AiConfigPage />);
	const input = await screen.findByLabelText("ai.base_url");
	fireEvent.click(screen.getByRole("button", { name: "ai.fetch_models" }));
	await screen.findByRole("option", { name: "Old server model" });
	fireEvent.click(screen.getByRole("button", { name: "ai.fetch_models" }));
	await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
	fireEvent.change(input, { target: { value: "https://replacement.example.test" } });
	expect(screen.queryByRole("option", { name: "Old server model" })).not.toBeInTheDocument();
	await act(async () => {
		finishModels(new Response(JSON.stringify({ error: { message: "Old server failed" } }), { status: 503 }));
	});
	expect(screen.queryByText("Old server failed")).not.toBeInTheDocument();
});
