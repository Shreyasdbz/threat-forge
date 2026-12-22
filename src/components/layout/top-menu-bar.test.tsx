import { act, render, screen } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportActiveDiagram, presentActiveDiagram } from "@/lib/export/active-diagram";
import { saveDiagram } from "@/lib/export/diagram-export";
import { useDocumentRegistry } from "@/stores/document-registry";
import { createDocumentStores, setActiveStores } from "@/stores/document-stores";
import { useModelStore } from "@/stores/model-store";
import { useUiStore } from "@/stores/ui-store";
import type { ThreatModel } from "@/types/threat-model";
import { ActionErrorBar } from "./action-error-bar";
import { TopMenuBar } from "./top-menu-bar";

vi.mock("@/lib/export/diagram-export", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/export/diagram-export")>()),
	saveDiagram: vi.fn().mockRejectedValue(new Error("disk full")),
	renderDiagramSvg: vi.fn(() => new Promise(() => {})),
}));

function createTestModel(title: string, overrides: Partial<ThreatModel> = {}): ThreatModel {
	return {
		version: "1.0",
		metadata: {
			title,
			author: "Test",
			created: "2026-01-01",
			modified: "2026-01-01",
			description: "",
		},
		elements: [],
		data_flows: [],
		trust_boundaries: [],
		threats: [],
		diagrams: [],
		...overrides,
	};
}

beforeEach(() => {
	useDocumentRegistry.setState({ documents: {}, openDocumentIds: [], activeDocumentId: null });
	setActiveStores(createDocumentStores());
});

describe("TopMenuBar title", () => {
	it("shows a Windows path's basename, not the whole backslash path", () => {
		useDocumentRegistry.getState().createDocument({
			model: createTestModel("Metadata Title"),
			filePath: "C:\\models\\payments.thf",
			pendingLayout: null,
		});

		render(<TopMenuBar />);

		expect(screen.getByText("payments")).toBeInTheDocument();
		// The pre-change code split only on "/", leaving the entire backslash path on screen.
		expect(screen.queryByText(/C:\\models/)).not.toBeInTheDocument();
	});

	it("appends an asterisk to the title when the active document is dirty", () => {
		useDocumentRegistry.getState().createDocument({
			model: createTestModel("Draft"),
			filePath: null,
			pendingLayout: null,
		});
		useModelStore.getState().markDirty();

		render(<TopMenuBar />);

		expect(screen.getByText("Draft *")).toBeInTheDocument();
	});

	it("strips a bidi override from a hostile metadata title (#175)", () => {
		useDocumentRegistry.getState().createDocument({
			model: createTestModel("Evil\u202Etitle"),
			filePath: null,
			pendingLayout: null,
		});

		render(<TopMenuBar />);

		expect(screen.getByText("Eviltitle")).toBeInTheDocument();
		expect(screen.queryByText(/\u202E/)).not.toBeInTheDocument();
	});
});

describe("TopMenuBar canvas count badge", () => {
	it("shows component, data-flow, threat and mitigated totals, without text notes", () => {
		const registry = useDocumentRegistry.getState();
		const model = createTestModel("Overview", {
			elements: [
				...Array.from({ length: 2 }, (_, index) => ({
					id: `component-${index + 1}`,
					type: "process",
					name: `Component ${index + 1}`,
					trust_zone: "",
					description: "",
					technologies: [],
				})),
				{
					id: "note",
					type: "text",
					name: "Note",
					trust_zone: "",
					description: "",
					technologies: [],
				},
			],
			data_flows: [
				{
					id: "flow-1",
					name: "Request",
					from: "component-1",
					to: "component-2",
					protocol: "HTTPS",
					data: [],
					authenticated: true,
				},
			],
			threats: [
				{
					id: "threat-1",
					title: "Mitigated threat",
					category: "Spoofing",
					severity: "high",
					description: "",
					mitigation: { status: "mitigated", description: "Fixed" },
				},
				{
					id: "threat-2",
					title: "Accepted threat",
					category: "Tampering",
					severity: "medium",
					description: "",
					mitigation: { status: "accepted", description: "Risk accepted" },
				},
				{
					id: "threat-3",
					title: "Open threat",
					category: "Repudiation",
					severity: "low",
					description: "",
				},
			],
		});
		const overviewId = registry.createDocument({
			model,
			filePath: null,
			pendingLayout: null,
		});

		render(<TopMenuBar />);

		const badge = screen.getByRole("region", {
			name: "Canvas summary: 2 components, 1 data flow, 3 identified threats, 1 mitigated threat",
		});
		expect(badge).toHaveTextContent("Components 2");
		expect(badge).toHaveTextContent("Data flows 1");
		expect(badge).toHaveTextContent("Threats 3");
		expect(badge).toHaveTextContent("Mitigated 1");

		act(() => {
			registry.createDocument({
				model: createTestModel("Empty"),
				filePath: null,
				pendingLayout: null,
			});
		});
		expect(screen.getByTestId("canvas-count-badge")).toHaveTextContent(
			"Components 0Data flows 0Threats 0Mitigated 0",
		);

		act(() => {
			registry.activateDocument(overviewId);
		});
		expect(screen.getByTestId("canvas-count-badge")).toHaveTextContent(
			"Components 2Data flows 1Threats 3Mitigated 1",
		);
	});
});

describe("TopMenuBar shared dialogs", () => {
	beforeAll(() => {
		Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
			configurable: true,
			value(this: HTMLDialogElement) {
				this.open = true;
			},
		});
	});

	afterAll(() => {
		Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
	});

	const editor = (
		<>
			<TopMenuBar />
			<ActionErrorBar />
		</>
	);

	it.each(["exit", "retry", "PNG export"])(
		"handles a pending SVG failure after %s",
		async (action) => {
			useDocumentRegistry.getState().createDocument({
				model: createTestModel("Draft"),
				filePath: null,
				pendingLayout: null,
			});
			const { unmount } = render(editor);
			let fail = () => {};
			vi.mocked(saveDiagram).mockImplementationOnce(
				() =>
					new Promise((_, reject) => {
						fail = () => reject(new Error("late failure"));
					}),
			);
			const pending = exportActiveDiagram("svg");
			if (action === "exit") {
				unmount();
				render(editor);
			} else {
				vi.mocked(saveDiagram).mockResolvedValueOnce(true);
				await act(() => exportActiveDiagram(action === "retry" ? "svg" : "png"));
			}
			await act(async () => {
				fail();
				await pending;
			});
			if (action === "PNG export") {
				expect(screen.getByRole("alert")).toHaveTextContent("SVG export failed.");
			} else {
				expect(screen.queryByRole("alert")).not.toBeInTheDocument();
			}
		},
	);

	it("shows a failed export started elsewhere, and closes everything on leaving the editor", async () => {
		useDocumentRegistry.getState().createDocument({
			model: createTestModel("Draft"),
			filePath: null,
			pendingLayout: null,
		});
		const { unmount } = render(editor);

		await act(() => exportActiveDiagram("svg"));
		expect(screen.getByRole("alert")).toHaveTextContent("SVG export failed.");
		vi.mocked(saveDiagram).mockResolvedValueOnce(false);
		await act(() => exportActiveDiagram("svg"));
		expect(screen.getByRole("alert")).toBeInTheDocument();
		vi.mocked(saveDiagram).mockResolvedValueOnce(true);
		await act(() => exportActiveDiagram("svg"));
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		await act(() => exportActiveDiagram("svg"));
		act(() => {
			presentActiveDiagram();
			useUiStore.getState().setToursOpen(true);
		});

		unmount();
		render(editor);
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		expect(useUiStore.getState()).toMatchObject({ toursOpen: false, presentation: null });
	});
});
