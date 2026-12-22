import { useCallback, useEffect, useRef } from "react";
import { useFileOperations } from "@/hooks/use-file-operations";
import { hasUnloadedLegacyLayout } from "@/lib/model-layout-utils";
import { isTauri } from "@/lib/platform";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useActiveStores } from "@/stores/document-stores";
import { useModelStore } from "@/stores/model-store";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * Autosave hook — saves a dirty document a fixed delay after its first unsaved edit, so steady
 * editing can't put the save off. After a failed save, the next edit starts the delay again. Only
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
	const statusRef = useRef<"idle" | "saving" | "saved">("idle");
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
			// A second save would start from the old revision and look like a conflict.
			if (statusRef.current === "saving") {
				schedule();
				return;
			}
			statusRef.current = "saving";
			void autosaveModel().then((saved) => {
				if (!saved) {
					statusRef.current = "idle";
					return;
				}
				statusRef.current = "saved";
				const now = new Date();
				lastSavedRef.current = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
			});
		};
		const schedule = () => {
			timerRef.current ??= setTimeout(save, intervalSeconds * 1000);
		};
		schedule();
		// After a failed save, the next change to the document starts the delay again.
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

	// Reset status when dirty changes (user edits after an autosave)
	useEffect(() => {
		if (isDirty && statusRef.current !== "saving") {
			statusRef.current = "idle";
		}
	}, [isDirty]);

	return {
		enabled,
		lastSaved: lastSavedRef.current,
	};
}

export interface AutosaveStatus {
	enabled: boolean;
	lastSaved: string | null;
}
