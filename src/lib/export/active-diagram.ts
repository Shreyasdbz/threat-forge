import { captureCanvasIntoModel } from "@/lib/model-capture";
import { sequenceDiagrams } from "@/lib/sequence-views";
import { useCanvasStore } from "@/stores/canvas-store";
import { useModelStore } from "@/stores/model-store";
import { useUiStore } from "@/stores/ui-store";
import { type DiagramFormat, diagramFailureReason, saveDiagram } from "./diagram-export";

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

const attempts = { png: 0, svg: 0 };

export function retireDiagramExports() {
	attempts.png++;
	attempts.svg++;
}

export async function exportActiveDiagram(format: DiagramFormat) {
	const diagram = activeDiagram();
	if (!diagram) return;
	const { reportActionError, resolveActionError } = useUiStore.getState();
	const action = format === "png" ? "PNG export" : "SVG export";
	const attempt = ++attempts[format];
	try {
		const saved = await saveDiagram(diagram.model, format, diagram.diagramId);
		if (saved && attempts[format] === attempt) resolveActionError(action);
	} catch (error) {
		if (attempts[format] === attempt) reportActionError(action, diagramFailureReason(error));
	}
}
