import { useCanvasStore } from "@/stores/canvas-store";
import { type RightPanelTab, useUiStore } from "@/stores/ui-store";

/**
 * Opens the inspector at a tab and focuses that tab once it has rendered, since a compact drawer
 * covers what had focus.
 */
export function showInspector(tab: RightPanelTab) {
	useUiStore.getState().openRightPanel(tab);
	requestAnimationFrame(() =>
		document.querySelector<HTMLButtonElement>(`[data-testid="tab-${tab}"]`)?.focus(),
	);
}

export function inspectElement(nodeId: string) {
	useCanvasStore.getState().selectOnly({ nodeId });
	showInspector("properties");
}
