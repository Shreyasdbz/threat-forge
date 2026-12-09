import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useUpdateStore } from "@/stores/update-store";
import { UpdateBar } from "./update-bar";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@/lib/platform", () => ({ isTauri: () => true }));

beforeEach(() => {
	invoke.mockReset();
	useUpdateStore.setState(useUpdateStore.getInitialState());
	useUpdateStore.setState({
		updateAvailable: { version: "0.3.1", date: null, body: null },
	});
});

it("replaces Install Now with restart instructions only after a successful install", async () => {
	invoke.mockResolvedValue(undefined);
	render(<UpdateBar />);

	fireEvent.click(screen.getByRole("button", { name: "Install Now" }));

	expect(await screen.findByRole("status")).toHaveTextContent("Quit and reopen Threat Forge");
	expect(screen.queryByRole("button", { name: "Install Now" })).not.toBeInTheDocument();
	await useUpdateStore.getState().checkForUpdate();
	await useUpdateStore.getState().installUpdate();
	expect(invoke).toHaveBeenCalledExactlyOnceWith("install_update");
});

it("allows a retry without prompting a restart after a rejected update", async () => {
	invoke.mockRejectedValue(new Error("Invalid signature"));
	render(<UpdateBar />);

	fireEvent.click(screen.getByRole("button", { name: "Install Now" }));

	expect(await screen.findByText("Install failed: Invalid signature")).toBeInTheDocument();
	expect(screen.getByRole("button", { name: "Install Now" })).toBeEnabled();
	expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
