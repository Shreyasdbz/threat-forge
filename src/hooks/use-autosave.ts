import { useCallback, useEffect, useRef } from "react";
import { useFileOperations } from "@/hooks/use-file-operations";
import { hasUnloadedLegacyLayout } from "@/lib/model-layout-utils";
import { isTauri } from "@/lib/platform";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useActiveStores } from "@/stores/document-stores";
import { useModelStore } from "@/stores/model-store";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * Autosave hook — saves a dirty document once no edit has come for the delay, so a failed save is
 * tried again after the next edit. Only saves if the model has a previously-saved filePath (won't
 * trigger Save As).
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

		const schedule = () => {
			clearTimer();
			timerRef.current = setTimeout(() => {
				if (useDocumentRegistry.getState().activeDocumentId !== activeDocumentId) return;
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
			}, intervalSeconds * 1000);
		};
		schedule();

		// Selection changes aren't edits, so they don't put the save off.
		const unsubscribeModel = stores.model.subscribe((state, previous) => {
			if (state.model !== previous.model) schedule();
		});
		const unsubscribeCanvas = stores.canvas.subscribe((state, previous) => {
			if (
				state.passiveUpdate === previous.passiveUpdate &&
				(state.nodes !== previous.nodes || state.edges !== previous.edges)
			) {
				schedule();
			}
		});

		return () => {
			unsubscribeModel();
			unsubscribeCanvas();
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
		if (isDirty) {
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
