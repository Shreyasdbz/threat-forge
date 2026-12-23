import { useCallback, useEffect, useRef } from "react";
import { useFileOperations } from "@/hooks/use-file-operations";
import { hasUnloadedLegacyLayout } from "@/lib/model-layout-utils";
import { isTauri } from "@/lib/platform";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useActiveStores } from "@/stores/document-stores";
import { useModelStore } from "@/stores/model-store";
import { useSettingsStore } from "@/stores/settings-store";
import type { DocumentId } from "@/types/document";

/**
 * Autosave hook — saves a dirty document a fixed delay after its first unsaved edit, so steady
 * editing can't put the save off. After a failed save, the next change starts the delay again. Only
 * saves if the model has a previously-saved filePath (won't trigger Save As).
 *
 * Reports status via the returned object for status bar display.
 */
export function useAutosave(): AutosaveStatus {
	const activeDocumentId = useDocumentRegistry((s) => s.activeDocumentId);
	const isDirty = useModelStore((s) => s.isDirty);
	const filePath = useModelStore((s) => s.filePath);
	const fileSync = useModelStore((s) => s.fileSync);
	const layoutNotLoaded = useModelStore((s) => isTauri() && hasUnloadedLegacyLayout(s.model));
	const enabled = useSettingsStore((s) => s.settings.autosaveEnabled);
	const intervalSeconds = useSettingsStore((s) => s.settings.autosaveIntervalSeconds);
	const { autosaveModel } = useFileOperations();
	const stores = useActiveStores();

	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const savingRef = useRef(new Set<DocumentId | null>());
	const lastSavedRef = useRef<string | null>(null);

	const clearTimer = useCallback(() => {
		if (timerRef.current !== null) {
			clearTimeout(timerRef.current);
			timerRef.current = null;
		}
	}, []);

	useEffect(() => {
		if (
			!enabled ||
			!isDirty ||
			!filePath ||
			layoutNotLoaded ||
			fileSync === "conflict" ||
			fileSync === "unavailable" ||
			fileSync === "layout-unavailable"
		) {
			clearTimer();
			return;
		}

		const save = () => {
			timerRef.current = null;
			if (useDocumentRegistry.getState().activeDocumentId !== activeDocumentId) return;
			// One at a time, so a slow save doesn't leave a queue of them behind it.
			if (savingRef.current.has(activeDocumentId)) {
				schedule();
				return;
			}
			savingRef.current.add(activeDocumentId);
			void autosaveModel()
				.then((saved) => {
					if (!saved) return;
					const now = new Date();
					lastSavedRef.current = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
				})
				.finally(() => {
					savingRef.current.delete(activeDocumentId);
				});
		};
		const schedule = () => {
			timerRef.current ??= setTimeout(save, intervalSeconds * 1000);
		};
		schedule();
		// After a failed save, the next change, even a new selection, starts the delay again.
		const unsubscribe = stores.model.subscribe(schedule);

		return () => {
			unsubscribe();
			clearTimer();
		};
	}, [
		stores,
		activeDocumentId,
		enabled,
		isDirty,
		filePath,
		fileSync,
		layoutNotLoaded,
		intervalSeconds,
		autosaveModel,
		clearTimer,
	]);

	return {
		enabled,
		lastSaved: lastSavedRef.current,
	};
}

export interface AutosaveStatus {
	enabled: boolean;
	lastSaved: string | null;
}
