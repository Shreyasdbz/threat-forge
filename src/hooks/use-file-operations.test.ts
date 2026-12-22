import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDocumentId } from "@/lib/document-id";
import { useCanvasStore } from "@/stores/canvas-store";
import { useDocumentRegistry } from "@/stores/document-registry";
import { createDocumentStores, setActiveStores } from "@/stores/document-stores";
import { useHistoryStore } from "@/stores/history-store";
import { useModelStore } from "@/stores/model-store";
import { useUiStore } from "@/stores/ui-store";
import type { DocumentId } from "@/types/document";
import type { ThreatModel } from "@/types/threat-model";

// A single controllable fake file adapter. Each test configures what it returns.
const adapter = vi.hoisted(() => ({
	createNewModel: vi.fn(),
	openThreatModel: vi.fn(),
	importThreatModel: vi.fn(),
	saveThreatModel: vi.fn(),
	openLayout: vi.fn(),
	saveLayout: vi.fn(),
	exportAsHtml: vi.fn(),
	exportAsMarkdown: vi.fn(),
	confirmDiscard: vi.fn(),
}));

vi.mock("@/lib/adapters/get-file-adapter", () => ({
	getFileAdapter: () => Promise.resolve(adapter),
}));

const { useFileOperations } = await import("@/hooks/use-file-operations");

function makeModel(title: string): ThreatModel {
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
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	useDocumentRegistry.setState({
		documents: {},
		openDocumentIds: [],
		activeDocumentId: null,
	});
	setActiveStores(createDocumentStores());
	adapter.confirmDiscard.mockResolvedValue(true);
	adapter.openLayout.mockResolvedValue(null);
	useUiStore.setState({ actionErrors: [] });
});

describe("useFileOperations lifecycle through the document registry", () => {
	it("exports the unsaved model as a Markdown review without saving it", async () => {
		const model = makeModel("Updated Review");
		adapter.createNewModel.mockResolvedValue(model);
		const { result } = renderHook(() => useFileOperations());
		await act(async () => {
			await result.current.newModel();
			useModelStore.getState().updateMetadata({ description: "Unsaved review details" });
		});
		await act(async () => {
			await result.current.exportAsMarkdown();
		});
		expect(adapter.exportAsMarkdown).toHaveBeenCalledWith(
			expect.objectContaining({
				metadata: expect.objectContaining({ description: "Unsaved review details" }),
			}),
			"updated-review",
		);
		expect(adapter.saveThreatModel).not.toHaveBeenCalled();
	});

	it("Autosave keeps the selection and an unfinished sequence field", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Doc"));
		adapter.saveThreatModel.mockResolvedValue("/doc.thf");
		const { result } = renderHook(() => useFileOperations());
		await act(() => result.current.newModel());
		act(() => {
			useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
		});
		const id = useModelStore.getState().model?.elements[0]?.id ?? null;
		act(() => useModelStore.getState().setSelectedElement(id));
		const field = document.createElement("input");
		field.setAttribute("data-commit-on-save", "");
		document.body.append(field);
		field.focus();
		const commit = vi.fn();
		field.addEventListener("blur", commit);

		await act(() => result.current.autosaveModel());
		expect(useModelStore.getState().isDirty).toBe(false);
		expect(useModelStore.getState().selectedElementId).toBe(id);
		expect(commit).not.toHaveBeenCalled();
		await act(() => result.current.saveModel());
		expect(commit).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(field);
		field.remove();
	});

	it("a save asked for during another starts from its result", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Doc"));
		const { result } = renderHook(() => useFileOperations());
		await act(() => result.current.newModel());
		act(() => useModelStore.setState({ filePath: "/doc.thf", fileRevision: "1" }));
		let finish = () => {};
		adapter.saveThreatModel
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finish = () => resolve({ path: "/doc.thf", revision: "2" });
					}),
			)
			.mockResolvedValueOnce({ path: "/doc.thf", revision: "3" });

		await act(async () => {
			const autosave = result.current.autosaveModel();
			const save = result.current.saveModel();
			await vi.waitFor(() => expect(adapter.saveThreatModel).toHaveBeenCalledOnce());
			finish();
			await Promise.all([autosave, save]);
		});
		expect(adapter.saveThreatModel).toHaveBeenLastCalledWith(expect.anything(), "/doc.thf", "2");
		expect(useModelStore.getState().fileRevision).toBe("3");
	});

	it("a save still waiting when its document closes writes nothing", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Doc"));
		const { result } = renderHook(() => useFileOperations());
		await act(() => result.current.newModel());
		let finish = () => {};
		adapter.saveThreatModel.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = () => resolve("/doc.thf");
				}),
		);

		await act(async () => {
			const first = result.current.saveModel();
			const waiting = result.current.saveModel();
			await vi.waitFor(() => expect(adapter.saveThreatModel).toHaveBeenCalledOnce());
			await result.current.closeModel();
			finish();
			await Promise.all([first, waiting]);
		});
		expect(adapter.saveThreatModel).toHaveBeenCalledOnce();
	});

	it("ignores a late failure after close while preserving the other tab's error", async () => {
		const { result } = renderHook(() => useFileOperations());
		adapter.createNewModel.mockResolvedValueOnce(makeModel("Open"));
		await act(() => result.current.newModel());
		adapter.saveThreatModel.mockRejectedValueOnce(new Error("disk full"));
		await act(() => result.current.saveModel());
		adapter.createNewModel.mockResolvedValueOnce(makeModel("Closing"));
		await act(() => result.current.newModel());
		let fail = () => {};
		adapter.saveThreatModel.mockImplementationOnce(
			() =>
				new Promise((_, reject) => {
					fail = () => reject(new Error("late failure"));
				}),
		);
		await act(async () => {
			const pending = result.current.saveModel();
			await vi.waitFor(() => expect(adapter.saveThreatModel).toHaveBeenCalledTimes(2));
			await result.current.closeModel();
			fail();
			expect(await pending).toBe(false);
		});
		expect(useUiStore.getState().actionErrors.map((error) => error.message)).toEqual([
			"Save failed for Open: disk full",
		]);
	});

	it("keeps a document unsaved when a component moves during the save", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Doc"));
		const { result } = renderHook(() => useFileOperations());
		await act(() => result.current.newModel());
		act(() => {
			useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
			useCanvasStore.getState().syncFromModel();
		});
		const moveNodes = (x: number) =>
			useCanvasStore.setState(({ nodes }) => ({
				nodes: nodes.map((node) => ({ ...node, position: { x, y: 0 } })),
			}));

		adapter.saveThreatModel.mockImplementationOnce(async () => {
			moveNodes(320);
			return "/doc.thf";
		});
		await act(() => result.current.autosaveModel());
		expect(useModelStore.getState().isDirty).toBe(true);
		expect(useModelStore.getState().filePath).toBe("/doc.thf");
		expect(useCanvasStore.getState().nodes[0]?.position.x).toBe(320);

		// A redraw that moves nothing isn't a later edit.
		adapter.saveThreatModel.mockImplementationOnce(async () => {
			moveNodes(320);
			return "/doc.thf";
		});
		await act(() => result.current.autosaveModel());
		expect(useModelStore.getState().isDirty).toBe(false);
	});

	it("keeps a document unsaved when a connector label moves during the save", async () => {
		const model = makeModel("Doc");
		adapter.createNewModel.mockResolvedValue({
			...model,
			elements: ["a", "b"].map((id) => ({
				id,
				type: "process",
				name: id,
				trust_zone: "",
				description: "",
				technologies: [],
				position: { x: 0, y: 0 },
			})),
			data_flows: [
				{ id: "f", name: "f", from: "a", to: "b", protocol: "", data: [], authenticated: false },
			],
		});
		const { result } = renderHook(() => useFileOperations());
		await act(() => result.current.newModel());
		act(() => useCanvasStore.getState().syncFromModel());

		adapter.saveThreatModel.mockImplementationOnce(async () => {
			useCanvasStore.setState(({ edges }) => ({
				edges: edges.map((edge) => ({
					...edge,
					data: { ...edge.data, labelOffsetX: 40, labelOffsetY: 0 },
				})) as typeof edges,
			}));
			return "/doc.thf";
		});
		act(() => useModelStore.setState({ isDirty: true }));
		await act(() => result.current.autosaveModel());
		expect(useModelStore.getState().isDirty).toBe(true);
	});

	it("closing asks when the only change is an unfinished field", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Doc"));
		const { result } = renderHook(() => useFileOperations());
		await act(() => result.current.newModel());
		const id = useDocumentRegistry.getState().activeDocumentId;
		if (!id) throw new Error("no active document");
		useDocumentRegistry.getState().getDocumentStores(id)?.pendingDrafts.add("field");
		useModelStore.setState({ isDirty: false });

		adapter.confirmDiscard.mockResolvedValueOnce(false);
		await act(() => result.current.closeModel());
		expect(adapter.confirmDiscard).toHaveBeenCalledWith("Doc");
		expect(useDocumentRegistry.getState().activeDocumentId).toBe(id);
	});

	it("New opens an active registry document with a clean history and no file path", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Untitled Threat Model"));
		const { result } = renderHook(() => useFileOperations());

		await act(async () => {
			await result.current.newModel();
		});

		const registry = useDocumentRegistry.getState();
		expect(registry.activeDocumentId).not.toBeNull();
		expect(registry.openDocumentIds).toHaveLength(1);
		expect(useModelStore.getState().model?.metadata.title).toBe("Untitled Threat Model");
		expect(useModelStore.getState().filePath).toBeNull();
		expect(useHistoryStore.getState().past).toEqual([]);
	});

	it("Save As to two different paths keeps the same document id and preserves undo depth", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Doc"));
		const { result } = renderHook(() => useFileOperations());

		await act(async () => {
			await result.current.newModel();
		});
		const id = useDocumentRegistry.getState().openDocumentIds[0];

		// One history-pushing edit gives the document a non-empty undo stack.
		act(() => {
			useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
		});
		expect(useHistoryStore.getState().past).toHaveLength(1);

		adapter.saveThreatModel.mockResolvedValueOnce("/a.thf");
		await act(async () => {
			await result.current.saveModelAs();
		});
		expect(useDocumentRegistry.getState().activeDocumentId).toBe(id);
		expect(useModelStore.getState().filePath).toBe("/a.thf");
		expect(useHistoryStore.getState().past).toHaveLength(1);

		adapter.saveThreatModel.mockResolvedValueOnce("/b.thf");
		await act(async () => {
			await result.current.saveModelAs();
		});
		expect(useDocumentRegistry.getState().activeDocumentId).toBe(id);
		expect(useDocumentRegistry.getState().openDocumentIds).toEqual([id]);
		expect(useModelStore.getState().filePath).toBe("/b.thf");
		expect(useHistoryStore.getState().past).toHaveLength(1);
	});

	it("passes the current native source snapshot to Save As and adopts the saved snapshot", async () => {
		adapter.openThreatModel.mockResolvedValue({
			model: makeModel("Source"),
			path: "/source.thf",
			revision: "source-revision",
			sourceYaml: "source snapshot",
		});
		const { result } = renderHook(() => useFileOperations());
		await act(async () => {
			await result.current.openModel();
		});

		adapter.saveThreatModel.mockResolvedValueOnce({
			path: "/copy.thf",
			revision: "copy-revision",
			sourceYaml: "copy snapshot",
		});
		await act(async () => {
			await result.current.saveModelAs();
		});

		expect(adapter.saveThreatModel).toHaveBeenCalledWith(
			expect.objectContaining({ metadata: expect.objectContaining({ title: "Source" }) }),
			"/source.thf",
			"source-revision",
			true,
			"source snapshot",
		);
		expect(useModelStore.getState()).toMatchObject({
			filePath: "/copy.thf",
			fileRevision: "copy-revision",
			sourceYaml: "copy snapshot",
		});
	});

	it("Open adds a new active tab and leaves the edited previous document open (#54 step 6)", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("First"));
		const { result } = renderHook(() => useFileOperations());

		await act(async () => {
			await result.current.newModel();
		});
		const firstId = useDocumentRegistry.getState().openDocumentIds[0];
		act(() => {
			useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
		});
		expect(useHistoryStore.getState().past).toHaveLength(1);

		adapter.openThreatModel.mockResolvedValue({ model: makeModel("Second"), path: "/second.thf" });
		await act(async () => {
			await result.current.openModel();
		});

		const registry = useDocumentRegistry.getState();
		// The opened document is a NEW active tab; the first document is untouched, not disposed.
		expect(registry.openDocumentIds).toHaveLength(2);
		expect(registry.documents[firstId]).toBeDefined();
		expect(registry.activeDocumentId).not.toBe(firstId);
		expect(useModelStore.getState().model?.metadata.title).toBe("Second");
		expect(useModelStore.getState().filePath).toBe("/second.thf");
		// The active (new) document has its own empty canvas and history.
		expect(useHistoryStore.getState().past).toEqual([]);
		expect(useCanvasStore.getState().nodes.map((n) => n.id)).not.toContain("comp-1");
		// The first document keeps its node and undo depth on its own bundle.
		const firstStores = registry.getDocumentStores(firstId);
		expect(firstStores?.canvas.getState().nodes.map((n) => n.id)).toContain("comp-1");
		expect(firstStores?.history.getState().past).toHaveLength(1);
		// Opening is no longer destructive, so nothing is confirmed.
		expect(adapter.confirmDiscard).not.toHaveBeenCalled();
	});

	it("keeps the opened revision through canvas edits and leaves a conflicted save dirty", async () => {
		adapter.openThreatModel.mockResolvedValue({
			model: makeModel("Opened"),
			path: "/opened.thf",
			revision: "revision-1",
		});
		adapter.saveThreatModel.mockRejectedValueOnce("The document changed on disk.");
		const { result } = renderHook(() => useFileOperations());
		await act(async () => {
			await result.current.openModel();
		});
		act(() => {
			useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
		});
		await act(async () => {
			expect(await result.current.saveModel()).toBe(false);
		});
		expect(adapter.saveThreatModel).toHaveBeenLastCalledWith(
			expect.anything(),
			"/opened.thf",
			"revision-1",
		);
		expect(useModelStore.getState().isDirty).toBe(true);
		expect(useUiStore.getState().actionErrors[0]?.message).toBe(
			"Save failed for opened: The document changed on disk.",
		);
	});

	it("Import adds a new unsaved tab, leaving the previous document open (#54 step 6)", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("First"));
		const { result } = renderHook(() => useFileOperations());

		await act(async () => {
			await result.current.newModel();
		});
		const firstId = useDocumentRegistry.getState().openDocumentIds[0];

		adapter.importThreatModel.mockResolvedValue({ model: makeModel("Imported") });
		await act(async () => {
			await result.current.importModel();
		});

		const registry = useDocumentRegistry.getState();
		expect(registry.documents[firstId]).toBeDefined();
		expect(registry.openDocumentIds).toHaveLength(2);
		expect(registry.activeDocumentId).not.toBe(firstId);
		expect(useModelStore.getState().model?.metadata.title).toBe("Imported");
		expect(useModelStore.getState().filePath).toBeNull();
		expect(adapter.confirmDiscard).not.toHaveBeenCalled();
	});

	it("Close disposes the active document and returns to an empty scratch view", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Doc"));
		const { result } = renderHook(() => useFileOperations());

		await act(async () => {
			await result.current.newModel();
		});
		act(() => {
			useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
		});

		await act(async () => {
			await result.current.closeModel();
		});

		const registry = useDocumentRegistry.getState();
		expect(registry.activeDocumentId).toBeNull();
		expect(registry.openDocumentIds).toEqual([]);
		expect(registry.documents).toEqual({});
		expect(useModelStore.getState().model).toBeNull();
		expect(useCanvasStore.getState().nodes).toEqual([]);
		expect(useHistoryStore.getState().past).toEqual([]);
	});

	it("New opens a second tab without prompting, leaving a dirty first document intact (#54 step 6)", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("First"));
		const { result } = renderHook(() => useFileOperations());

		await act(async () => {
			await result.current.newModel();
		});
		const firstId = useDocumentRegistry.getState().openDocumentIds[0];
		// Make the first document dirty with one undo step.
		act(() => {
			useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
		});
		const firstStores = useDocumentRegistry.getState().getDocumentStores(firstId);
		expect(firstStores?.model.getState().isDirty).toBe(true);

		adapter.createNewModel.mockResolvedValue(makeModel("Second"));
		await act(async () => {
			await result.current.newModel();
		});

		const registry = useDocumentRegistry.getState();
		// A second tab opened and is active; the first stays open — pre-change code prompted and
		// closed the first, so this discriminates the new lifecycle.
		expect(registry.openDocumentIds).toHaveLength(2);
		expect(registry.openDocumentIds[0]).toBe(firstId);
		expect(registry.activeDocumentId).not.toBe(firstId);
		expect(adapter.confirmDiscard).not.toHaveBeenCalled();
		expect(adapter.createNewModel).toHaveBeenCalledTimes(2);
		// The first document is untouched: still dirty, still holding its node and undo depth.
		expect(firstStores?.model.getState().isDirty).toBe(true);
		expect(firstStores?.model.getState().model?.metadata.title).toBe("First");
		expect(firstStores?.canvas.getState().nodes.map((n) => n.id)).toContain("comp-1");
		expect(firstStores?.history.getState().past).toHaveLength(1);
	});

	it("closeModel prompts with the active document's title and keeps it open when declined (#54 step 6)", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Draft"));
		const { result } = renderHook(() => useFileOperations());

		await act(async () => {
			await result.current.newModel();
		});
		const id = useDocumentRegistry.getState().activeDocumentId;
		// Give the document a path (so its display title is the basename) and dirty it.
		act(() => {
			useModelStore.getState().setModel(makeModel("Draft"), "/reports/quarterly.thf");
			useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
		});

		adapter.confirmDiscard.mockResolvedValueOnce(false);
		await act(async () => {
			await result.current.closeModel();
		});

		// The prompt names the document by its basename, and declining leaves it open.
		expect(adapter.confirmDiscard).toHaveBeenCalledWith("quarterly");
		expect(useDocumentRegistry.getState().activeDocumentId).toBe(id);
		expect(id && useDocumentRegistry.getState().documents[id]).toBeDefined();
	});
});

describe("useFileOperations surfaces open rejections without partial loads", () => {
	it("alerts the rejection message and leaves the current document intact", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Kept"));
		const { result } = renderHook(() => useFileOperations());
		await act(async () => {
			await result.current.newModel();
		});
		const keptId = useDocumentRegistry.getState().openDocumentIds[0];

		// The browser validator and the desktop reader both reject with the same message string;
		// `openModel` shows it and returns early. A duplicate-ID rejection is used as the exemplar.
		adapter.openThreatModel.mockRejectedValue(
			new Error("Duplicate ID 'app' in section 'elements'"),
		);

		await act(async () => {
			await result.current.openModel();
		});

		expect(useUiStore.getState().actionErrors[0]?.message).toBe(
			"Open failed: Duplicate ID 'app' in section 'elements'",
		);
		// Discriminating against a partial-load regression: the previously-open document survives.
		const registry = useDocumentRegistry.getState();
		expect(registry.activeDocumentId).toBe(keptId);
		expect(registry.openDocumentIds).toEqual([keptId]);
		expect(useModelStore.getState().model?.metadata.title).toBe("Kept");
	});

	it.each([
		["HTML export", "exportAsHtml"],
		["Markdown export", "exportAsMarkdown"],
	] as const)("keeps a failed %s until one is saved", async (action, method) => {
		adapter.createNewModel.mockResolvedValue(makeModel("First"));
		const { result } = renderHook(() => useFileOperations());
		await act(async () => {
			await result.current.newModel();
		});
		const run = (outcome: () => Promise<string | null>) => {
			adapter[method].mockImplementationOnce(outcome);
			return act(() => result.current[method]());
		};
		const failure = () => useUiStore.getState().actionErrors[0]?.message;

		await run(() => Promise.reject(new Error("disk full")));
		expect(failure()).toBe(`${action} failed.`);
		await run(() => Promise.resolve(null));
		expect(failure()).toBe(`${action} failed.`);
		await run(() => Promise.resolve("/saved"));
		expect(failure()).toBeUndefined();
	});

	it("keeps a failed save until its own document is saved or closed", async () => {
		const { result } = renderHook(() => useFileOperations());
		const ids: DocumentId[] = [];
		for (const title of ["Alpha", "Beta"]) {
			adapter.createNewModel.mockResolvedValue(makeModel(title));
			await act(() => result.current.newModel());
			ids.push(useDocumentRegistry.getState().activeDocumentId as DocumentId);
		}
		const [alpha, beta] = ids;
		const save = async (id: DocumentId, outcome: () => Promise<string>) => {
			act(() => useDocumentRegistry.getState().activateDocument(id));
			adapter.saveThreatModel.mockImplementationOnce(outcome);
			await act(() => result.current.saveModel());
		};
		const failure = () => useUiStore.getState().actionErrors[0]?.message;
		const fail = () => Promise.reject(new Error("disk full"));

		await save(alpha, fail);
		expect(failure()).toBe("Save failed for Alpha: disk full");
		await save(beta, () => Promise.resolve("/beta.thf"));
		expect(failure()).toBe("Save failed for Alpha: disk full");
		await save(alpha, () => Promise.resolve("/alpha.thf"));
		expect(failure()).toBeUndefined();

		await save(alpha, fail);
		expect(failure()).toBe("Save failed for alpha: disk full");
		adapter.confirmDiscard.mockResolvedValue(true);
		await act(() => result.current.closeDocumentById(alpha));
		expect(failure()).toBeUndefined();
	});

	it("clears a failed import once one succeeds", async () => {
		const { result } = renderHook(() => useFileOperations());
		adapter.importThreatModel.mockRejectedValueOnce(new Error("Choose a .tm7 file."));
		await act(() => result.current.importModel());
		expect(useUiStore.getState().actionErrors[0]?.message).toBe(
			"Import failed: Choose a .tm7 file.",
		);
		adapter.importThreatModel.mockResolvedValue({ model: makeModel("Imported") });
		await act(() => result.current.importModel());
		expect(useUiStore.getState().actionErrors).toEqual([]);
	});

	it("announces a repeated failure again unless Autosave repeats it", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("Alpha"));
		const { result } = renderHook(() => useFileOperations());
		await act(() => result.current.newModel());
		adapter.saveThreatModel.mockRejectedValue(new Error("disk full"));
		const attempt = () => useUiStore.getState().actionErrors[0]?.attempt;

		await act(() => result.current.autosaveModel());
		expect(attempt()).toBe(1);
		await act(() => result.current.autosaveModel());
		expect(attempt()).toBe(1);
		await act(() => result.current.saveModel());
		expect(attempt()).toBe(2);
		adapter.saveThreatModel.mockRejectedValue(new Error("file changed"));
		await act(() => result.current.autosaveModel());
		expect(attempt()).toBe(3);
	});

	it("keeps an earlier failure when a later one is resolved or dismissed", () => {
		const { reportActionError, resolveActionError, dismissActionError } = useUiStore.getState();
		const alpha = { id: createDocumentId(), title: "Alpha" };
		const beta = { id: createDocumentId(), title: "Beta" };
		const shown = () => useUiStore.getState().actionErrors[0]?.message;

		reportActionError("Save", "disk full", alpha);
		reportActionError("Save", "disk full", beta);
		reportActionError("Copy");
		expect(shown()).toBe("Copy failed.");
		resolveActionError("Save", beta.id);
		expect(shown()).toBe("Copy failed.");
		dismissActionError();
		expect(shown()).toBe("Save failed for Alpha: disk full");

		reportActionError("Open", "Duplicate ID");
		reportActionError("Save", "file changed", alpha);
		expect(useUiStore.getState().actionErrors.map((e) => e.message)).toEqual([
			"Save failed for Alpha: file changed",
			"Open failed: Duplicate ID",
		]);
	});

	it("doesn't bring back an Autosave failure that is already listed", () => {
		const { reportActionError } = useUiStore.getState();
		const alpha = { id: createDocumentId(), title: "Alpha" };
		reportActionError("Save", "disk full", alpha, true);
		reportActionError("Copy");
		reportActionError("Save", "disk full", alpha, true);
		expect(useUiStore.getState().actionErrors.map((e) => e.action)).toEqual(["Copy", "Save"]);
	});

	it("reports an Autosave failure for another document with the same title", () => {
		const { reportActionError, resolveActionError } = useUiStore.getState();
		const first = { id: createDocumentId(), title: "Untitled" };
		const second = { id: createDocumentId(), title: "Untitled" };
		reportActionError("Save", "disk full", first, true);
		reportActionError("Save", "disk full", second, true);
		resolveActionError("Save", first.id);
		expect(useUiStore.getState().actionErrors[0]?.documentId).toBe(second.id);
	});

	it("clears a failed open once one succeeds", async () => {
		adapter.createNewModel.mockResolvedValue(makeModel("First"));
		const { result } = renderHook(() => useFileOperations());
		await act(async () => {
			await result.current.newModel();
		});

		useUiStore.getState().reportActionError("Open", "Duplicate ID");
		adapter.saveThreatModel.mockResolvedValue("/first.thf");
		await act(async () => {
			await result.current.saveModel();
		});
		expect(useUiStore.getState().actionErrors[0]?.action).toBe("Open");
		await act(async () => {
			await result.current.exportAsHtml();
		});
		expect(useUiStore.getState().actionErrors[0]?.action).toBe("Open");

		adapter.openThreatModel.mockResolvedValue({ model: makeModel("Second"), path: "/second.thf" });

		await act(async () => {
			await result.current.openModel();
		});

		expect(useUiStore.getState().actionErrors).toEqual([]);
		expect(useModelStore.getState().model?.metadata.title).toBe("Second");
	});
});
