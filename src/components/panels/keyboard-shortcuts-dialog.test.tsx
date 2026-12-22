import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useUiStore } from "@/stores/ui-store";
import { KeyboardShortcutsDialog } from "./keyboard-shortcuts-dialog";

beforeEach(() => {
	useUiStore.setState({ keyboardShortcutsDialogOpen: true });
});

describe("KeyboardShortcutsDialog", () => {
	it("renders shortcuts grouped by category", () => {
		render(<KeyboardShortcutsDialog />);

		const dialog = screen.getByTestId("keyboard-shortcuts-dialog");
		expect(dialog).toBeInTheDocument();
		expect(within(dialog).getByText("Keyboard shortcuts")).toBeInTheDocument();
		expect(within(dialog).getByText("File")).toBeInTheDocument();
		expect(within(dialog).getByText("View")).toBeInTheDocument();
		expect(within(dialog).getByText("New model")).toBeInTheDocument();
		expect(within(dialog).getByText("Command palette")).toBeInTheDocument();
	});

	it("filters shortcuts using the search box", () => {
		render(<KeyboardShortcutsDialog />);

		fireEvent.change(screen.getByTestId("keyboard-shortcuts-search"), {
			target: { value: "save as" },
		});

		expect(screen.getByText("Save as")).toBeInTheDocument();
		expect(screen.queryByText("New model")).not.toBeInTheDocument();
	});

	it("finds the AI panel by what it does", () => {
		render(<KeyboardShortcutsDialog />);

		fireEvent.change(screen.getByTestId("keyboard-shortcuts-search"), {
			target: { value: "chat" },
		});

		expect(screen.getAllByText("View AI")).toHaveLength(3);
	});

	it("closes on Escape", () => {
		render(<KeyboardShortcutsDialog />);

		fireEvent.keyDown(screen.getByTestId("keyboard-shortcuts-dialog"), { key: "Escape" });

		expect(useUiStore.getState().keyboardShortcutsDialogOpen).toBe(false);
	});
});
