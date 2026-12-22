/**
 * Command registry for the Cmd+K command palette.
 * Each command has an id, label, category, optional shortcut, and action callback.
 */

import { insertOnGraph } from "@/lib/component-position";
import { exportActiveDiagram, presentActiveDiagram } from "@/lib/export/active-diagram";
import { newModelShortcutKeys } from "@/lib/new-model-shortcut";
import { addSequence } from "@/lib/new-sequence";
import { listComponents } from "@/lib/registry/registry";
import { useCanvasInstanceStore } from "@/stores/canvas-instance-store";
import { useCanvasStore } from "@/stores/canvas-store";
import { useClipboardStore } from "@/stores/clipboard-store";
import { getActiveStores } from "@/stores/document-stores";
import { useModelStore } from "@/stores/model-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import type { DocumentId } from "@/types/document";

/** One open document, as the palette's document commands need to see it. */
export interface OpenDocumentCommandInfo {
	id: DocumentId;
	title: string;
}

export interface Command {
	id: string;
	label: string;
	category: "file" | "view" | "canvas" | "navigate" | "settings" | "component";
	/** Optional keyboard shortcut hint displayed in the palette */
	shortcut?: string;
	/** Callback executed when the command is selected */
	action: () => void;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** Format a shortcut for display: use symbols on Mac, text on others */
function fmt(mac: string, win: string): string {
	return isMac ? mac : win;
}

/**
 * Build the full command list.
 * Each call returns a fresh array since actions close over current store state.
 */
export function buildCommands(deps: {
	newModel: () => void;
	openModel: () => void;
	importModel: () => void;
	saveModel: () => void;
	saveModelAs: () => void;
	exportAsHtml: () => void;
	exportAsMarkdown: () => void;
	hasModel: boolean;
	canvasLocked: boolean;
	/** Whether the interview is closed with answers to pick up */
	resumableInterview: boolean;
	/** A free position in the visible canvas for a new component. */
	getComponentPosition: () => { x: number; y: number };
	recoverWorkspace?: () => void;
	/** Close the active document (through its dirty guard). */
	closeDocument: () => void;
	/** Activate the next / previous open document in tab order. */
	nextDocument: () => void;
	previousDocument: () => void;
	/** Activate a specific open document by id. */
	switchToDocument: (id: DocumentId) => void;
	/** The open documents, in tab order, for the `Switch to` list. */
	openDocuments: readonly OpenDocumentCommandInfo[];
}): Command[] {
	const { macKeys, winKeys } = newModelShortcutKeys();
	const commands: Command[] = [
		...(deps.recoverWorkspace
			? [
					{
						id: "file:recovery",
						label: "Workspace recovery",
						category: "file" as const,
						action: deps.recoverWorkspace,
					},
				]
			: []),
		// File commands
		{
			id: "file:new",
			label: "New model",
			category: "file",
			shortcut: fmt(macKeys, winKeys),
			action: deps.newModel,
		},
		{
			id: "file:open",
			label: "Open file",
			category: "file",
			shortcut: fmt("\u2318O", "Ctrl+O"),
			action: deps.openModel,
		},
		{
			id: "file:import",
			label: "Import Microsoft .tm7\u2026",
			category: "file",
			action: deps.importModel,
		},
		...(deps.hasModel
			? [
					{
						id: "file:save",
						label: "Save",
						category: "file" as const,
						shortcut: fmt("\u2318S", "Ctrl+S"),
						action: deps.saveModel,
					},
					{
						id: "file:save-as",
						label: "Save as\u2026",
						category: "file" as const,
						shortcut: fmt("\u2318\u21e7S", "Ctrl+Shift+S"),
						action: deps.saveModelAs,
					},
					{
						id: "file:export-svg",
						label: "Export SVG",
						category: "file" as const,
						action: () => void exportActiveDiagram("svg"),
					},
					{
						id: "file:export-png",
						label: "Export PNG",
						category: "file" as const,
						action: () => void exportActiveDiagram("png"),
					},
					{
						id: "file:export-html",
						label: "Export HTML",
						category: "file" as const,
						shortcut: fmt("\u2318\u21e7E", "Ctrl+Shift+E"),
						action: deps.exportAsHtml,
					},
					{
						id: "file:export-markdown",
						label: "Export Markdown",
						category: "file" as const,
						action: deps.exportAsMarkdown,
					},
				]
			: []),

		// View commands
		{
			id: "view:toggle-left-panel",
			label: "Toggle library",
			category: "view",
			shortcut: fmt("\u2318B", "Ctrl+B"),
			action: () => useUiStore.getState().toggleLeftPanel(),
		},
		{
			id: "view:toggle-right-panel",
			label: "Toggle inspector",
			category: "view",
			shortcut: fmt("\u2318I", "Ctrl+I"),
			action: () => useUiStore.getState().toggleRightPanel(),
		},
		...(deps.hasModel
			? [
					{
						id: "view:fit-view",
						label: "Fit view",
						category: "view" as const,
						shortcut: fmt("\u23180", "Ctrl+0"),
						action: () => useCanvasInstanceStore.getState().rfFitView?.(),
					},
					{
						id: "view:zoom-in",
						label: "Zoom in",
						category: "view" as const,
						shortcut: "+",
						action: () => useCanvasInstanceStore.getState().rfZoomIn?.(),
					},
					{
						id: "view:zoom-out",
						label: "Zoom out",
						category: "view" as const,
						shortcut: "\u2212",
						action: () => useCanvasInstanceStore.getState().rfZoomOut?.(),
					},
					{
						id: "view:present",
						label: "Present",
						category: "view" as const,
						action: presentActiveDiagram,
					},
				]
			: []),

		// Navigate commands
		{
			id: "navigate:properties",
			label: "View properties",
			category: "navigate",
			shortcut: "1",
			action: () => useUiStore.getState().openRightPanel("properties"),
		},
		{
			id: "navigate:threats",
			label: "View threats",
			category: "navigate",
			shortcut: "2",
			action: () => useUiStore.getState().openRightPanel("threats"),
		},
		{
			id: "navigate:ai-chat",
			label: "View AI",
			category: "navigate",
			shortcut: fmt("\u2318L", "Ctrl+L"),
			action: () => useUiStore.getState().openRightPanel("ai"),
		},

		// Canvas commands
		...(deps.hasModel
			? [
					{
						id: "canvas:run-stride",
						label: "Run STRIDE",
						category: "canvas" as const,
						action: () => {
							// The interview covers the inspector, where the results appear.
							getActiveStores().interview.getState().hide();
							useUiStore.getState().openRightPanel("threats");
							const { model, analyzeThreats } = useModelStore.getState();
							if (model?.elements.length) void analyzeThreats();
						},
					},
					{
						id: "canvas:select-all",
						label: "Select all",
						category: "canvas" as const,
						shortcut: fmt("\u2318A", "Ctrl+A"),
						action: () => useClipboardStore.getState().selectAll(),
					},
					{
						id: "canvas:new-sequence",
						label: "New sequence",
						category: "canvas" as const,
						action: addSequence,
					},
					{
						id: "canvas:interview",
						label: deps.resumableInterview ? "Resume interview" : "Guided interview",
						category: "canvas" as const,
						action: () => {
							const { visible, start, hide } = getActiveStores().interview.getState();
							if (visible) hide();
							else start();
						},
					},
				]
			: []),
		{
			id: "canvas:lock-unlock",
			label: deps.canvasLocked ? "Unlock canvas" : "Lock canvas",
			category: "canvas",
			shortcut: fmt("\u2318\u21e7L", "Ctrl+Shift+L"),
			action: () => useUiStore.getState().toggleCanvasLock(),
		},

		// Settings commands
		{
			id: "settings:open",
			label: "Open settings",
			category: "settings",
			shortcut: fmt("\u2318,", "Ctrl+,"),
			action: () => useSettingsStore.getState().openSettingsDialog(),
		},
		{
			id: "settings:shortcuts",
			label: "Keyboard shortcuts",
			category: "settings",
			shortcut: "?",
			action: () => useUiStore.getState().openKeyboardShortcutsDialog(),
		},
		{
			id: "settings:tours",
			label: "Tours",
			category: "settings",
			action: () => useUiStore.getState().setToursOpen(true),
		},
	];

	// Document commands, built from the open set so the list tracks it (`#54` step 10). Inserted
	// after the existing file commands so the palette renders one "File" group.
	const documentCommands: Command[] = [];
	if (deps.openDocuments.length > 0) {
		documentCommands.push({
			id: "file:close-document",
			label: "Close document",
			category: "file",
			action: deps.closeDocument,
		});
	}
	if (deps.openDocuments.length > 1) {
		documentCommands.push(
			{
				id: "file:next-document",
				label: "Next document",
				category: "file",
				action: deps.nextDocument,
			},
			{
				id: "file:previous-document",
				label: "Previous document",
				category: "file",
				action: deps.previousDocument,
			},
		);
	}
	for (const doc of deps.openDocuments) {
		documentCommands.push({
			id: `file:switch-to:${doc.id}`,
			label: `Switch to ${doc.title}`,
			category: "file",
			action: () => deps.switchToDocument(doc.id),
		});
	}
	if (documentCommands.length > 0) {
		const lastFileIndex = commands.reduce(
			(last, cmd, i) => (cmd.category === "file" ? i : last),
			-1,
		);
		commands.splice(lastFileIndex + 1, 0, ...documentCommands);
	}

	// Component placement commands — only available when a model is open
	if (deps.hasModel) {
		for (const comp of listComponents()) {
			if (comp.id === "generic") continue;
			commands.push({
				id: `component:${comp.id}`,
				label: `Add ${comp.label}`,
				category: "component",
				action: () =>
					insertOnGraph(() => {
						useCanvasStore.getState().addElement(comp.id, deps.getComponentPosition(), {
							icon: comp.iconId,
							name: comp.label,
						});
					}),
			});
		}
	}

	return commands;
}

/**
 * Simple fuzzy search: check if all characters of the query appear in order in the target.
 */
export function fuzzyMatch(query: string, target: string): boolean {
	const q = query.toLowerCase();
	const t = target.toLowerCase();
	let qi = 0;
	for (let ti = 0; ti < t.length && qi < q.length; ti++) {
		if (t[ti] === q[qi]) qi++;
	}
	return qi === q.length;
}

/**
 * Filter and score commands by a search query. Returns matched commands sorted by relevance.
 */
export function searchCommands(commands: Command[], query: string): Command[] {
	if (!query.trim()) return commands;
	return commands.filter((cmd) => fuzzyMatch(query, cmd.label) || fuzzyMatch(query, cmd.id));
}
