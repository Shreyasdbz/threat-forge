import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStrideAdapter } from "@/lib/adapters/get-stride-adapter";
import { copyTextToClipboard } from "@/lib/platform";
import { createDocumentStores, setActiveStores } from "@/stores/document-stores";
import { useModelStore } from "@/stores/model-store";
import { useUiStore } from "@/stores/ui-store";
import type { Threat, ThreatModel } from "@/types/threat-model";
import { ThreatsTab } from "./threats-tab";

vi.mock("@/lib/platform", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/platform")>();
	return {
		...actual,
		copyTextToClipboard: vi.fn(),
	};
});

const mockedCopyTextToClipboard = vi.mocked(copyTextToClipboard);

function makeModel(threats: Threat[]): ThreatModel {
	return {
		version: "1.0",
		metadata: {
			title: "Test Model",
			author: "Test Author",
			created: "2026-03-15",
			modified: "2026-03-15",
			description: "",
		},
		elements: [
			{
				id: "api-gateway",
				type: "process",
				name: "API Gateway",
				trust_zone: "internal",
				description: "",
				technologies: [],
			},
		],
		data_flows: [],
		trust_boundaries: [],
		threats,
		diagrams: [],
	};
}

const threatWithMitigation: Threat = {
	id: "threat-1",
	title: "SQL Injection on payment queries",
	category: "Tampering",
	element: "api-gateway",
	severity: "high",
	description: "Unsanitized input reaches the payment query builder.",
	mitigation: {
		status: "mitigated",
		description: "Parameterized queries via ORM",
	},
};

beforeEach(() => {
	setActiveStores(createDocumentStores());
	useUiStore.setState({ actionErrors: [] });
	mockedCopyTextToClipboard.mockReset();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ThreatsTab empty results", () => {
	it("shows zero only after a successful current run", async () => {
		const adapter = await getStrideAdapter();
		const analyze = vi.spyOn(adapter, "analyze").mockResolvedValueOnce([]);
		useModelStore.getState().setModel(makeModel([]), null);
		render(<ThreatsTab />);
		const run = screen.getByRole("button", { name: "Run STRIDE" });
		expect(screen.getByText(/No current STRIDE results/)).toBeVisible();
		fireEvent.click(run);
		expect(await screen.findByText(/STRIDE found nothing/)).toBeVisible();

		act(() => useModelStore.getState().updateElement("api-gateway", { name: "New gateway" }));
		expect(screen.getByText(/No current STRIDE results/)).toBeVisible();
		expect(screen.queryByText(/STRIDE found nothing/)).not.toBeInTheDocument();

		analyze.mockRejectedValueOnce(new Error("failed"));
		fireEvent.click(run);
		expect(await screen.findByText(/STRIDE couldn't finish/)).toBeVisible();
		expect(screen.queryByText(/STRIDE found nothing/)).not.toBeInTheDocument();
	});

	it("reports an empty selection filter without implying a completed run", () => {
		useModelStore
			.getState()
			.setModel(makeModel([{ ...threatWithMitigation, element: "other" }]), null);
		useModelStore.getState().setSelectedElement("api-gateway");
		render(<ThreatsTab />);
		fireEvent.click(screen.getByRole("button", { name: "Filter by selected element" }));
		expect(screen.getByRole("heading", { name: "Threats 0 of 1" })).toBeVisible();
		expect(screen.getByText(/No findings match this filter/)).toBeVisible();
		expect(screen.queryByText(/No current STRIDE results/)).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Show all" }));
		expect(screen.getByRole("heading", { name: "Threats 1" })).toBeVisible();
		expect(screen.getByText(threatWithMitigation.title)).toBeVisible();
	});

	it("can clear the filter after deleting the only finding", () => {
		useModelStore.getState().setModel(makeModel([threatWithMitigation]), null);
		useModelStore.getState().setSelectedElement("api-gateway");
		render(<ThreatsTab />);
		fireEvent.click(screen.getByRole("button", { name: "Filter by selected element" }));
		fireEvent.click(screen.getByText(threatWithMitigation.title));
		fireEvent.click(screen.getByRole("button", { name: "Delete threat" }));
		expect(screen.getByRole("heading", { name: "Threats 0 of 0" })).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Show all" }));
		expect(screen.getByText("No current STRIDE results.")).toBeVisible();
		expect(screen.getByRole("button", { name: "Run STRIDE" })).toHaveFocus();
	});

	it("counts matches for an unnamed flow and keeps the filter control focused", () => {
		const model = makeModel([
			threatWithMitigation,
			{
				id: "t2",
				flow: "loop",
				title: "In transit",
				category: "Tampering",
				severity: "high",
				description: "",
			},
		]);
		model.data_flows.push({
			id: "loop",
			from: "api-gateway",
			to: "api-gateway",
			name: "",
			protocol: "HTTPS",
			data: [],
			authenticated: true,
		});
		useModelStore.getState().setModel(model, null);
		useModelStore.getState().setSelectedEdge("loop");
		render(<ThreatsTab />);
		const toggle = screen.getByRole("button", { name: "Filter by selected flow" });
		toggle.focus();
		fireEvent.click(toggle);
		expect(screen.getByRole("heading", { name: "Threats 1 of 2" })).toBeVisible();
		expect(screen.getByText("Selected flow")).toBeVisible();
		expect(screen.getByText("In transit")).toBeVisible();
		expect(screen.queryByText(threatWithMitigation.title)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Show all" })).toHaveFocus();
		fireEvent.click(toggle);
		expect(screen.getByRole("button", { name: "Filter by selected flow" })).toHaveFocus();
		expect(screen.getByRole("heading", { name: "Threats 2" })).toBeVisible();
	});
});

describe("ThreatsTab context menu", () => {
	it("exposes a Copy as YAML action on right-click and copies only that threat's YAML", async () => {
		useModelStore.setState({ model: makeModel([threatWithMitigation]) });
		mockedCopyTextToClipboard.mockResolvedValue(undefined);

		render(<ThreatsTab />);

		fireEvent.contextMenu(screen.getByText("SQL Injection on payment queries"));

		const menuItem = await screen.findByText("Copy as YAML");
		fireEvent.click(menuItem);

		expect(mockedCopyTextToClipboard).toHaveBeenCalledExactlyOnceWith(
			`- id: threat-1
  title: SQL Injection on payment queries
  category: Tampering
  element: api-gateway
  severity: high
  description: Unsanitized input reaches the payment query builder.
  mitigation:
    status: mitigated
    description: Parameterized queries via ORM
`,
		);
	});

	it("does not expose Copy as YAML before a right-click", () => {
		useModelStore.setState({ model: makeModel([threatWithMitigation]) });

		render(<ThreatsTab />);

		expect(screen.queryByText("Copy as YAML")).not.toBeInTheDocument();
	});

	it("preserves the native context menu for editable threat fields", () => {
		useModelStore.setState({
			model: makeModel([threatWithMitigation]),
			selectedThreatId: threatWithMitigation.id,
		});

		render(<ThreatsTab />);

		fireEvent.contextMenu(screen.getByRole("textbox", { name: "Title" }));

		expect(screen.queryByText("Copy as YAML")).not.toBeInTheDocument();
	});

	it("closes the menu and leaves other threats' clipboard payload untouched when copying one of several", async () => {
		const other: Threat = {
			id: "threat-2",
			title: "Unrelated threat",
			category: "Spoofing",
			severity: "low",
			description: "Some other threat description",
		};
		useModelStore.setState({ model: makeModel([threatWithMitigation, other]) });
		mockedCopyTextToClipboard.mockResolvedValue(undefined);

		render(<ThreatsTab />);

		fireEvent.contextMenu(screen.getByText("Unrelated threat"));
		fireEvent.click(await screen.findByText("Copy as YAML"));

		expect(mockedCopyTextToClipboard).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining("id: threat-2"),
		);
		expect(mockedCopyTextToClipboard.mock.calls[0][0]).not.toContain("threat-1");
		// Menu closes after the action fires.
		expect(screen.queryByText("Copy as YAML")).not.toBeInTheDocument();
	});

	it("reports a clipboard failure instead of swallowing it", async () => {
		useModelStore.setState({ model: makeModel([threatWithMitigation]) });
		mockedCopyTextToClipboard.mockRejectedValue(new Error("Clipboard write was denied"));

		render(<ThreatsTab />);

		fireEvent.contextMenu(screen.getByText("SQL Injection on payment queries"));
		fireEvent.click(await screen.findByText("Copy as YAML"));

		await vi.waitFor(() => {
			expect(useUiStore.getState().actionErrors[0]?.message).toBe(
				"Copy failed: Allow clipboard access and try again.",
			);
		});

		mockedCopyTextToClipboard.mockResolvedValue(undefined);
		fireEvent.contextMenu(screen.getByText("SQL Injection on payment queries"));
		fireEvent.click(await screen.findByText("Copy as YAML"));
		await vi.waitFor(() => expect(useUiStore.getState().actionErrors).toEqual([]));
	});
});
