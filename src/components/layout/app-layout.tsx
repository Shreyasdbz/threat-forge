import { ReactFlowProvider } from "@xyflow/react";
import { LucideProvider } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { useAutosave } from "@/hooks/use-autosave";
import { useCloseGuard } from "@/hooks/use-close-guard";
import { useDocumentSync } from "@/hooks/use-document-sync";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useNativeMenu } from "@/hooks/use-native-menu";
import { useOnboardingTriggers } from "@/hooks/use-onboarding-triggers";
import { useWindowTitle } from "@/hooks/use-window-title";
import { useWorkspacePersistence } from "@/hooks/use-workspace-persistence";
import { useWorkspaceRestore } from "@/hooks/use-workspace-restore";
import { getKeychainAdapter } from "@/lib/adapters/get-keychain-adapter";
import { isTauri } from "@/lib/platform";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useActiveStores } from "@/stores/document-stores";
import { RESIDUE_PROVIDERS, useKeyResidueStore } from "@/stores/key-residue-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import { checkOnLaunch } from "@/stores/update-store";
import { FONT_SIZE_PX } from "@/types/settings";
import { Canvas } from "../canvas/canvas";
import { CommandPalette } from "../command-palette";
import { GuideProvider } from "../onboarding/guide-provider";

import { ComponentPalette } from "../palette/component-palette";
import { KeyboardShortcutsDialog } from "../panels/keyboard-shortcuts-dialog";
import { RightPanel } from "../panels/right-panel";
import { SettingsDialog } from "../panels/settings-dialog";
import { ResizeHandle } from "../ui/resize-handle";
import { ActionErrorBar } from "./action-error-bar";
import { DiagramViewControl } from "./diagram-view-control";
import { DocumentTabStrip } from "./document-tab-strip";
import { InterviewControl, InterviewWorkspace } from "./interview-workspace";
import { StatusBar } from "./status-bar";
import { TopMenuBar } from "./top-menu-bar";
import { UpdateBar } from "./update-bar";
import { WorkspaceRecoveryDialog } from "./workspace-recovery-dialog";

/**
 * A medium window caps panels in CSS, so a saved width can be wider than the panel on screen.
 * Shrinking starts from what is on screen. Growing never reduces the saved width.
 */
function resizedPaneWidth(saved: number, pane: HTMLElement | null, growth: number) {
	if (growth === 0) return saved;
	const cap = (pane && Number.parseFloat(getComputedStyle(pane).maxWidth)) || saved;
	const width = Math.min(saved, cap) + growth;
	return growth > 0 ? Math.max(saved, width) : width;
}

export function AppLayout() {
	const leftPanelOpen = useUiStore((s) => s.leftPanelOpen);
	const leftPanelWidth = useUiStore((s) => s.leftPanelWidth);
	const rightPanelOpen = useUiStore((s) => s.rightPanelOpen);
	const rightPanelWidth = useUiStore((s) => s.rightPanelWidth);
	const commandPaletteOpen = useUiStore((s) => s.commandPaletteOpen);
	const closeCommandPalette = useUiStore((s) => s.closeCommandPalette);
	const [recoveryOpen, setRecoveryOpen] = useState(false);
	const compactPanel = useUiStore((s) => s.compactPanel);
	const preferredPanel = useUiStore((s) => s.preferredPanel);
	const bothPanelsOpen = leftPanelOpen && rightPanelOpen;
	const toggleLeftPanel = useUiStore((s) => s.toggleLeftPanel);
	const toggleRightPanel = useUiStore((s) => s.toggleRightPanel);
	const openRecovery = useCallback(() => setRecoveryOpen(true), []);
	const activeDocumentId = useDocumentRegistry((s) => s.activeDocumentId);
	const [guidedDocumentId, setGuidedDocumentId] = useState<string | null>(null);
	const guided = guidedDocumentId !== null && guidedDocumentId === activeDocumentId;
	const { interview } = useActiveStores();
	const interviewVisible = useStore(interview, (state) => state.visible);
	const keyboardShortcutsDialogOpen = useUiStore((s) => s.keyboardShortcutsDialogOpen);
	const settingsDialogOpen = useSettingsStore((s) => s.settingsDialogOpen);
	useKeyboardShortcuts();
	useNativeMenu();
	useAutosave();
	const reloadExternalChanges = useDocumentSync();
	// Browser workspace persistence: restore reads storage after first paint and marks
	// availability; the autosave hook only writes once it reports available.
	useWorkspaceRestore();
	useWorkspacePersistence();
	useOnboardingTriggers(guided);
	useWindowTitle();
	// Window/application close guards. Returns the desktop close-summary modal (or null).
	const closeGuardModal = useCloseGuard();
	useEffect(() => checkOnLaunch(), []);

	// Browser only: a clear-text API key left by a pre-encryption version is a condition the
	// user may never open AI settings to find, so the status bar has to be able to report it
	// from launch (#233). Measured cost and the decision not to defer it behind idle time are
	// in the plan's replan log (2026-07-27, "Step 5 measurement recorded").
	useEffect(() => {
		if (isTauri()) return;
		void (async () => {
			try {
				const adapter = await getKeychainAdapter();
				// Probe first, and pay for the vault only if there is something to migrate. The
				// slot read is a `localStorage` read that never opens the keychain database,
				// while `hasKey` does — so calling `hasKey` unconditionally created that database
				// at launch for every browser profile, including the ones that never touch AI.
				// The answer is deliberately not committed to the store: `migrateLegacyKey` may
				// be about to erase the slot it just reported.
				const probes = await Promise.allSettled(
					RESIDUE_PROVIDERS.map((name) => adapter.readLegacyResidue?.(name)),
				);
				const anySlot = probes.some((probe) => probe.status === "fulfilled" && probe.value != null);
				// Settle the migration before the read that *is* committed. `hasKey` is what
				// moves a pre-#133 key into the vault and erases the slot, and at launch the
				// adapter's per-provider lock orders a read behind nothing, so a committed read
				// issued first would answer "retained" for a slot the very next call removes — a
				// standing red indicator, for every upgrading user, over a resolved condition.
				// Settled independently so one provider's fault does not skip the other's.
				if (anySlot) {
					await Promise.allSettled(RESIDUE_PROVIDERS.map((name) => adapter.hasKey(name)));
				}
			} catch (err) {
				// Logged rather than swallowed: the authored `KEYCHAIN_LOAD_ERROR` reaches a user
				// who opens AI settings, and a permanently broken chunk has to leave a trace for
				// one who never does. The refresh below leaves the previous value rather than
				// claiming absence.
				console.warn("Clear-text key check could not load key storage:", err);
			}
			await useKeyResidueStore.getState().refreshAllResidue();
		})();
	}, []);

	// Apply font size preference to <html> so rem-based sizes cascade
	const fontSize = useSettingsStore((s) => s.settings.fontSize);
	useEffect(() => {
		const px = FONT_SIZE_PX[fontSize];
		if (px != null) {
			document.documentElement.style.fontSize = `${px}px`;
		}
		return () => {
			document.documentElement.style.fontSize = "";
		};
	}, [fontSize]);

	const libraryRef = useRef<HTMLElement>(null);
	const inspectorRef = useRef<HTMLElement>(null);
	const handleLeftResize = useCallback((delta: number) => {
		const { leftPanelWidth, setLeftPanelWidth } = useUiStore.getState();
		setLeftPanelWidth(resizedPaneWidth(leftPanelWidth, libraryRef.current, delta));
	}, []);

	const handleRightResize = useCallback((delta: number) => {
		const { rightPanelWidth, setRightPanelWidth } = useUiStore.getState();
		setRightPanelWidth(resizedPaneWidth(rightPanelWidth, inspectorRef.current, -delta));
	}, []);

	return (
		<ReactFlowProvider>
			<LucideProvider size={16} strokeWidth={1.5} absoluteStrokeWidth>
				<div
					data-testid="app-layout"
					className="editor-workspace flex h-full w-full flex-col bg-editor-canvas font-sans text-editor-body text-foreground"
				>
					<TopMenuBar />
					<UpdateBar />
					<ActionErrorBar />

					{activeDocumentId && !interviewVisible && (
						<div className="flex shrink-0 gap-1 border-b border-editor-separator bg-editor-surface px-2 md:hidden">
							{(["library", "inspector"] as const).map((panel) => (
								<button
									key={panel}
									type="button"
									aria-expanded={compactPanel === panel}
									aria-controls={`editor-${panel}`}
									onClick={panel === "library" ? toggleLeftPanel : toggleRightPanel}
									className="min-h-11 rounded-editor-control px-3 text-editor-body hover:bg-editor-hover aria-expanded:bg-editor-selection"
								>
									{panel === "library" ? "Add" : "Inspector"}
								</button>
							))}
						</div>
					)}
					<div className="relative flex min-h-0 flex-1 overflow-hidden">
						{/* Left sidebar — Component palette */}
						{!interviewVisible && (
							<aside
								ref={libraryRef}
								id="editor-library"
								className={`${activeDocumentId && compactPanel === "library" ? "block" : "hidden"} ${leftPanelOpen ? "md:block" : "md:hidden"} ${bothPanelsOpen && preferredPanel === "inspector" ? "md:max-xl:hidden" : ""} absolute inset-y-0 left-0 z-20 w-full max-w-80 overflow-y-auto border-r border-editor-separator bg-editor-grouped-background shadow-lg md:relative md:z-auto md:w-(--pane-width) md:max-w-none md:max-xl:max-w-[calc(100vw-28rem)] md:shrink-0 md:overflow-visible md:shadow-none`}
								style={{ "--pane-width": `${leftPanelWidth}px` } as React.CSSProperties}
							>
								<ComponentPalette />
								<div className="hidden md:block">
									<ResizeHandle side="right" onResize={handleLeftResize} />
								</div>
							</aside>
						)}

						{/* Main canvas area: the tab strip sits above the canvas, which becomes the tabpanel
					    the tablist controls. The role/labelling go on the wrapper, not on <main>, so the
					    main landmark survives (`#54` D4). */}
						<main className="flex min-h-0 @container/main min-w-0 flex-1 flex-col overflow-hidden">
							<div className="flex shrink-0 bg-editor-surface @max-xl/main:flex-wrap">
								<div className="min-w-0 flex-1 @max-xl/main:basis-full">
									<DocumentTabStrip />
								</div>
								<DiagramViewControl />
								{activeDocumentId && <InterviewControl />}
							</div>
							<div
								className="flex-1 overflow-hidden"
								{...(activeDocumentId
									? {
											id: "document-panel",
											role: "tabpanel",
											"aria-labelledby": `tab-${activeDocumentId}`,
										}
									: {})}
							>
								<InterviewWorkspace>
									<Canvas guided={guided} onGuidedDocument={setGuidedDocumentId} />
								</InterviewWorkspace>
							</div>
						</main>

						{/* Right panel — Properties / Threats */}
						{!interviewVisible && (
							<aside
								ref={inspectorRef}
								id="editor-inspector"
								className={`${activeDocumentId && compactPanel === "inspector" ? "block" : "hidden"} ${rightPanelOpen ? "md:block" : "md:hidden"} ${bothPanelsOpen && preferredPanel === "library" ? "md:max-xl:hidden" : ""} absolute inset-y-0 right-0 z-20 w-full max-w-80 border-l border-editor-separator bg-editor-grouped-background shadow-lg md:relative md:z-auto md:w-(--pane-width) md:max-w-none md:max-xl:max-w-[calc(100vw-28rem)] md:shrink-0 md:shadow-none`}
								style={{ "--pane-width": `${rightPanelWidth}px` } as React.CSSProperties}
							>
								<div className="hidden md:block">
									<ResizeHandle side="left" onResize={handleRightResize} />
								</div>
								<RightPanel />
							</aside>
						)}
					</div>

					<StatusBar onReloadExternal={reloadExternalChanges} onRecoverWorkspace={openRecovery} />

					{/* Dialogs */}
					{settingsDialogOpen && <SettingsDialog />}
					{keyboardShortcutsDialogOpen && <KeyboardShortcutsDialog />}
					<CommandPalette
						open={commandPaletteOpen}
						onClose={closeCommandPalette}
						onRecoverWorkspace={isTauri() ? undefined : openRecovery}
					/>
					{recoveryOpen && <WorkspaceRecoveryDialog onClose={() => setRecoveryOpen(false)} />}
					<GuideProvider />
					{closeGuardModal}
				</div>
			</LucideProvider>
		</ReactFlowProvider>
	);
}
