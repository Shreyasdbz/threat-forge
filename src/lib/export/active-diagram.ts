import { captureCanvasIntoModel } from "@/lib/model-capture";
import { sequenceDiagrams } from "@/lib/sequence-views";
import { useCanvasStore } from "@/stores/canvas-store";
import { useModelStore } from "@/stores/model-store";
import { useUiStore } from "@/stores/ui-store";
import { type DiagramFormat, saveDiagram } from "./diagram-export";

/** The diagram on screen, including canvas changes not yet written to the model. */
function activeDiagram() {
	const { model, isDirty, selectedSequenceId } = useModelStore.getState();
	if (!model) return;
	return {
		model: isDirty ? captureCanvasIntoModel(model, useCanvasStore.getState()) : model,
		diagramId: sequenceDiagrams(model).find(({ id }) => id === selectedSequenceId)?.id,
	};
}

export function presentActiveDiagram() {
	const diagram = activeDiagram();
	if (diagram) useUiStore.getState().openPresentation(diagram);
}

let exportAttempt = 0;

export function clearDiagramExportError() {
	exportAttempt++;
	useUiStore.getState().setDiagramExportError(null);
}

export async function exportActiveDiagram(format: DiagramFormat) {
	const diagram = activeDiagram();
	if (!diagram) return;
	clearDiagramExportError();
	const attempt = exportAttempt;
	try {
		await saveDiagram(diagram.model, format, diagram.diagramId);
	} catch {
		if (attempt === exportAttempt)
			useUiStore
				.getState()
				.setDiagramExportError(`The ${format.toUpperCase()} export could not be saved.`);
	}
}
