import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settings-store";
import { useUpdateStore } from "@/stores/update-store";
import { DEFAULT_USER_SETTINGS } from "@/types/settings";
import { SettingsDialog } from "./settings-dialog";

beforeAll(() => {
	Object.defineProperties(HTMLDialogElement.prototype, {
		showModal: {
			configurable: true,
			value(this: HTMLDialogElement) {
				this.open = true;
			},
		},
		close: {
			configurable: true,
			value(this: HTMLDialogElement) {
				this.open = false;
			},
		},
	});
});

afterAll(() => {
	Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
	Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

beforeEach(() => {
	useSettingsStore.setState({
		settings: { ...DEFAULT_USER_SETTINGS },
		settingsDialogOpen: true,
		settingsDialogInitialTab: null,
	});
});

describe("SettingsDialog", () => {
	it("renders with General tab active by default", () => {
		render(<SettingsDialog />);

		const dialog = screen.getByTestId("settings-dialog");
		expect(dialog).toBeInTheDocument();
		// General section content should be visible
		expect(screen.getByText("Autosave")).toBeInTheDocument();
		expect(screen.getByText("Confirm before delete")).toBeInTheDocument();
	});

	it("switches to Appearance tab on click", () => {
		render(<SettingsDialog />);

		fireEvent.click(screen.getByRole("button", { name: /Appearance/ }));

		expect(screen.getByText("Show shortcuts")).toBeInTheDocument();
		expect(screen.getByText("Reduce motion")).toBeInTheDocument();
	});

	it("shows canvas settings in Appearance tab", () => {
		render(<SettingsDialog />);

		fireEvent.click(screen.getByRole("button", { name: /Appearance/ }));

		expect(screen.getByText("Grid snap")).toBeInTheDocument();
		expect(screen.getByText("Grid size")).toBeInTheDocument();
		expect(screen.getByText("Show minimap")).toBeInTheDocument();
	});

	it("lets users finish typing a valid grid size from an out-of-range prefix", () => {
		render(<SettingsDialog />);
		fireEvent.click(screen.getByRole("button", { name: /Appearance/ }));
		const field = screen.getByRole("spinbutton", { name: "Grid size" });

		fireEvent.change(field, { target: { value: "2" } });
		expect(field).toHaveValue(2);
		expect(useSettingsStore.getState().settings.gridSize).toBe(16);
		fireEvent.change(field, { target: { value: "24" } });
		expect(useSettingsStore.getState().settings.gridSize).toBe(24);
		fireEvent.change(field, { target: { value: "99" } });
		fireEvent.blur(field);
		expect(field).toHaveValue(24);
	});

	it("opens at AI tab when initialTab is set", () => {
		useSettingsStore.setState({ settingsDialogInitialTab: "ai" });
		render(<SettingsDialog />);

		expect(screen.getByRole("combobox", { name: "API key provider" })).toBeInTheDocument();
		expect(screen.queryByRole("combobox", { name: "Model" })).not.toBeInTheDocument();
	});

	it("toggles autosave setting via switch", () => {
		render(<SettingsDialog />);

		// Autosave is the first switch on the General tab (default: false)
		const switches = screen.getAllByRole("switch");
		const autosaveSwitch = switches[0];
		expect(autosaveSwitch).toHaveAccessibleName("Autosave");
		expect(autosaveSwitch).toHaveAttribute("aria-checked", "false");

		fireEvent.click(autosaveSwitch);

		expect(useSettingsStore.getState().settings.autosaveEnabled).toBe(true);
		expect(autosaveSwitch).toHaveAttribute("aria-checked", "true");
	});

	it("calls closeSettingsDialog on Escape", () => {
		render(<SettingsDialog />);

		const dialog = screen.getByTestId("settings-dialog");
		fireEvent.keyDown(dialog, { key: "Escape" });

		expect(useSettingsStore.getState().settingsDialogOpen).toBe(false);
	});

	it("resets to defaults when Reset button is clicked", () => {
		// Change a setting first
		useSettingsStore.getState().updateSetting("gridSize", 32);
		expect(useSettingsStore.getState().settings.gridSize).toBe(32);

		render(<SettingsDialog />);

		fireEvent.click(screen.getByText("Reset to defaults"));

		expect(useSettingsStore.getState().settings.gridSize).toBe(DEFAULT_USER_SETTINGS.gridSize);
	});

	it("groups only the five sections and marks the current one", () => {
		render(<SettingsDialog />);

		const nav = within(screen.getByRole("navigation", { name: "Settings sections" }));
		expect(nav.getAllByRole("button").map((button) => button.textContent)).toEqual([
			"General",
			"Appearance",
			"AI",
			"Updates",
			"Support",
		]);
		expect(nav.getByRole("button", { current: true })).toHaveAccessibleName("General");
		fireEvent.click(nav.getByRole("button", { name: "Support" }));
		expect(nav.getByRole("button", { current: true })).toHaveAccessibleName("Support");
	});

	describe("Updates section after a failed check", () => {
		beforeEach(() => {
			useUpdateStore.setState({
				isChecking: false,
				isInstalling: false,
				updateAvailable: null,
				restartRequired: false,
				lastCheckTime: Date.now(),
				skippedVersion: null,
				dismissed: false,
				installError: null,
				checkError: "Could not fetch a valid release JSON",
			});
		});

		function openUpdates(): void {
			render(<SettingsDialog />);
			fireEvent.click(screen.getByRole("button", { name: /Updates/ }));
		}

		it("does not also claim the version is current", () => {
			openUpdates();

			// A check that errored found nothing because it never completed. Saying both at once
			// is how the privacy page came to describe an updater that works (#259).
			expect(screen.getByText(/Last attempt failed/)).toBeInTheDocument();
			expect(screen.queryByText(/running the latest version/)).not.toBeInTheDocument();
		});

		it("prompts for a restart instead of offering another check after installation", () => {
			useUpdateStore.setState({ restartRequired: true, checkError: null });
			openUpdates();

			expect(screen.getByText(/Quit and reopen Threat Forge/)).toBeInTheDocument();
			expect(screen.getByRole("button", { name: "Check now" })).toBeDisabled();
			expect(screen.queryByText(/running the latest version/)).not.toBeInTheDocument();
			act(() => useUpdateStore.setState({ restartRequired: false }));
		});

		it("explains signature verification and the fallback when no signed update is available", () => {
			openUpdates();

			expect(screen.queryByText(/verified with a cryptographic signature/)).not.toBeInTheDocument();
			expect(
				screen.getByText(/verifies an update's signature before installing it/),
			).toBeInTheDocument();
			expect(
				screen.getByText(/no signed update is available for your platform/),
			).toBeInTheDocument();
		});
	});
});
