import { Button } from "@/components/ui/button";
import { sanitizeDisplayText } from "@/lib/document-display-title";
import { hasUnloadedLegacyLayout, RESTORE_LEGACY_LAYOUT } from "@/lib/model-layout-utils";
import type { DocumentPersistenceState, WorkspaceUnavailableReason } from "@/lib/persistence/types";
import { isTauri } from "@/lib/platform";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useHistoryStore } from "@/stores/history-store";
import { useKeyResidueStore } from "@/stores/key-residue-store";
import { useModelStore } from "@/stores/model-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

/**
 * The clear-text key indicator's detail text (#233).
 *
 * Only a `retained` reading reaches this surface. `unverified` means the check itself was
 * refused, which may describe a profile that never had a clear-text slot at all, and a claim
 * that uncertain does not earn permanent application chrome — it stays in AI settings.
 *
 * It does not promise removal. `retained` means ThreatForge already tried to erase the slot and
 * the browser refused, so the panel this routes to offers a retry that may fail again and the
 * site-data remedy — not a button that removes the key.
 */
const CLEAR_TEXT_KEY_DETAIL =
	"An API key saved before ThreatForge encrypted keys is still readable in this browser. Open AI settings to deal with it.";

/**
 * What the local-persistence indicator says. `attention` states are announced to assistive
 * technology; routine saving/saved transitions are not, so an edit burst does not produce a
 * screen-reader announcement every second.
 */
interface LocalPersistenceIndicator {
	text: string;
	detail: string;
	attention: boolean;
}

/**
 * Describe browser workspace persistence in one coalesced indicator (issue #56, D5).
 *
 * Scope: this reports fail-visible state only. Acting on it — inspecting, exporting, or clearing
 * a corrupt or oversized workspace — is `#55`'s recovery screen.
 *
 * Returns null when there is nothing to say: on the desktop, where the filesystem is the source
 * of truth and no workspace body is stored, and before the first local write of a session.
 */
function describeLocalPersistence(
	persistenceAvailable: boolean,
	unavailableReason: WorkspaceUnavailableReason | null,
	state: DocumentPersistenceState | undefined,
): LocalPersistenceIndicator | null {
	if (!persistenceAvailable) {
		if (!unavailableReason) return null;
		if (unavailableReason === "migration-failed" || unavailableReason === "corrupt") {
			return {
				text: "Recovery needed",
				detail:
					"Local storage could not be opened. Your work is safe in this tab until you close it.",
				attention: true,
			};
		}
		return {
			text: "This session won't be saved",
			detail:
				"This browser blocks local storage, so edits stay in this tab only. Save or export before closing it.",
			attention: true,
		};
	}

	switch (state?.status) {
		case "pending":
			return {
				text: "Changes pending",
				detail: "This document has changes queued for local storage.",
				attention: false,
			};
		case "writing":
			return {
				text: "Saving locally...",
				detail: "Saving this document to local storage.",
				attention: false,
			};
		case "saved":
			return {
				text: "Saved in this browser",
				detail: "This copy stays in this browser. Use Save As to download a portable .thf file.",
				attention: false,
			};
		case "error":
			return {
				text: "Not saved locally",
				detail:
					state.errorKind === "quota-exceeded"
						? "Local storage is full, so recent changes are not being saved. Your work is still open here."
						: "Recent changes are not being saved locally. Your work is still open here.",
				attention: true,
			};
		case "corrupt":
			return {
				text: "Recovery needed",
				detail: "This document's stored copy could not be read. Nothing has been deleted.",
				attention: true,
			};
		default:
			return null;
	}
}

export function StatusBar({
	onReloadExternal,
	onRecoverWorkspace,
}: {
	onReloadExternal?: () => Promise<void>;
	onRecoverWorkspace?: () => void;
}) {
	const model = useModelStore((s) => s.model);
	const isDirty = useModelStore((s) => s.isDirty);
	const filePath = useModelStore((s) => s.filePath);
	const fileSync = useModelStore((s) => s.fileSync);
	const autosaveEnabled = useSettingsStore((s) => s.settings.autosaveEnabled);
	const pastLength = useHistoryStore((s) => s.past.length);
	const futureLength = useHistoryStore((s) => s.future.length);
	const activeDocumentId = useDocumentRegistry((s) => s.activeDocumentId);
	const persistenceAvailable = useWorkspaceStore((s) => s.persistenceAvailable);
	const unavailableReason = useWorkspaceStore((s) => s.unavailableReason);
	const persistenceState = useWorkspaceStore((s) =>
		activeDocumentId ? s.persistence[activeDocumentId] : undefined,
	);
	// True only where a provider's pre-encryption clear-text slot is known to be readable, read
	// across every provider the store tracks rather than a second list of them. On desktop the
	// keychain adapter carries no residue check at all, so this is always false.
	const clearTextKeyRetained = useKeyResidueStore((s) =>
		Object.values(s.residue).some((residue) => residue === "retained"),
	);
	const openSettingsDialogAtTab = useSettingsStore((s) => s.openSettingsDialogAtTab);

	// The file save status and the local persistence status are distinct: one tracks the on-disk
	// `.thf` file, the other the browser workspace copy.
	const localPersistence = describeLocalPersistence(
		persistenceAvailable,
		unavailableReason,
		persistenceState,
	);
	const displayFilePath = filePath ? sanitizeDisplayText(filePath) : null;
	const missingSidecar = hasUnloadedLegacyLayout(model);
	const desktopMissingSidecar = isTauri() && missingSidecar;
	const syncNotice =
		fileSync === "conflict"
			? desktopMissingSidecar
				? "File changed on disk."
				: "File changed on disk. Use Save As to keep your edits."
			: fileSync === "layout-unavailable" && !desktopMissingSidecar
				? "Layout sidecar unavailable on disk. Restore it and reopen, or use Save As to keep the loaded layout."
				: fileSync === "unavailable"
					? desktopMissingSidecar
						? "File unavailable on disk."
						: "File unavailable on disk. Use Save As to keep a copy."
					: fileSync === "updated" && !desktopMissingSidecar
						? "Reloaded external changes"
						: null;

	function renderSaveStatus() {
		if (isDirty) {
			if (desktopMissingSidecar || (fileSync && fileSync !== "updated")) return "Unsaved changes";
			return autosaveEnabled && filePath ? "Autosave pending..." : "Unsaved changes";
		}
		if (!isTauri()) return filePath ? "No unsaved changes" : "No .thf file yet";
		return "Saved";
	}

	return (
		<footer
			data-testid="status-bar"
			className="flex min-h-8 shrink-0 flex-wrap items-center border-t border-editor-line bg-editor-surface px-4 py-1 text-editor-caption text-muted-foreground"
		>
			{localPersistence?.attention && onRecoverWorkspace && (
				<div className="mb-1 flex basis-full flex-wrap items-center gap-x-3 border-b border-editor-line pb-1 text-editor-body">
					<p className="flex-1 text-destructive-foreground">{localPersistence.detail}</p>
					<Button type="button" variant="outline" onClick={onRecoverWorkspace}>
						Workspace recovery
					</Button>
				</div>
			)}
			{model ? (
				<>
					{!localPersistence && <span data-testid="file-save-status">{renderSaveStatus()}</span>}
					{missingSidecar && (
						<>
							{!localPersistence && <Separator />}
							<span
								role="status"
								title={
									desktopMissingSidecar
										? undefined
										: "Open and save in the desktop app to migrate the layout."
								}
							>
								{desktopMissingSidecar ? RESTORE_LEGACY_LAYOUT : "Layout sidecar not loaded"}
							</span>
						</>
					)}
					{syncNotice && (
						<>
							{!localPersistence && <Separator />}
							<span role="status">{syncNotice}</span>
							{fileSync === "conflict" && onReloadExternal && (
								<button
									type="button"
									className="ml-2 font-medium text-foreground underline underline-offset-2"
									onClick={() => void onReloadExternal()}
								>
									Reload disk version
								</button>
							)}
						</>
					)}
					{(pastLength > 0 || futureLength > 0) && (
						<>
							{(!localPersistence || fileSync) && <Separator />}
							<span className="tabular-nums">
								Undo: {pastLength} / Redo: {futureLength}
							</span>
						</>
					)}
				</>
			) : (
				<span>No model open</span>
			)}

			{/* Rendered whether or not a document is open: an unusable local store is worth knowing
			    about before the user starts working, not after. */}
			{localPersistence && (
				<>
					{(!model || missingSidecar || fileSync || pastLength > 0 || futureLength > 0) && (
						<Separator />
					)}
					<span
						data-testid="local-persistence-status"
						className={localPersistence.attention ? "text-destructive" : undefined}
						title={
							model && isDirty && filePath
								? `${localPersistence.detail} Changes have not been saved to the .thf file.`
								: localPersistence.detail
						}
					>
						{localPersistence.text}
					</span>
				</>
			)}

			{/* A live region that is always mounted, so a state appearing for the first time is
			    still announced. It carries only the states that need attention: narrating every
			    routine save transitions would talk over the user as they type. */}
			<span data-testid="local-persistence-alert" role="status" className="sr-only">
				{localPersistence?.attention ? localPersistence.detail : ""}
			</span>
			{!isTauri() && !localPersistence?.attention && onRecoverWorkspace && (
				<>
					<Separator />
					<Button
						type="button"
						variant="ghost"
						size="sm"
						className="text-editor-caption"
						onClick={onRecoverWorkspace}
					>
						Workspace recovery
					</Button>
				</>
			)}

			{/* A readable clear-text API key is worth knowing about from anywhere in the app: the
			    user may have deleted the key, been told once that a copy survived, and never
			    reopened settings (#233). */}
			{clearTextKeyRetained && (
				<>
					<Separator />
					<button
						type="button"
						data-testid="clear-text-key-status"
						onClick={() => openSettingsDialogAtTab("ai")}
						title={CLEAR_TEXT_KEY_DETAIL}
						className="rounded text-destructive underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-destructive"
					>
						Clear-text API key
					</button>
				</>
			)}

			{/* Its live region, mounted whether or not the condition holds, for the same
			    announce-once reason as the persistence region above. Separate from that one
			    because the two states are independent: coalescing them would let a save failure
			    silence a standing claim about a readable credential, or re-announce it on every
			    persistence transition. */}
			<span data-testid="clear-text-key-alert" role="status" className="sr-only">
				{clearTextKeyRetained ? CLEAR_TEXT_KEY_DETAIL : ""}
			</span>

			{model && displayFilePath && (
				<>
					<div className="flex-1" />
					<span className="truncate max-w-64 text-right" title={displayFilePath}>
						{displayFilePath}
					</span>
				</>
			)}
		</footer>
	);
}

function Separator() {
	return <span aria-hidden="true" className="mx-3 h-3 w-px shrink-0 bg-editor-line" />;
}
