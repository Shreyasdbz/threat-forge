import { isTauri } from "@/lib/platform";
import { validateThreatModel } from "@/lib/thf-validation";
import { loadThreatModelWasm } from "@/lib/threat-model-wasm";
import type { ThreatModel } from "@/types/threat-model";

export type DiagramFormat = "svg" | "png";

export async function renderDiagramSvg(model: ThreatModel, diagramId?: string): Promise<string> {
	if (isTauri()) {
		const { renderDiagram } = await import("@/lib/adapters/tauri-file-adapter");
		return renderDiagram(model, diagramId);
	}
	const renderer = await loadThreatModelWasm();
	return renderer.render_svg(JSON.stringify(validateThreatModel(model)), diagramId);
}

const TOO_LARGE = "The diagram is too large to render.";

/** Why a diagram wasn't drawn, when the renderer's reason is one the user can act on. */
export function diagramFailureReason(error: unknown): string | undefined {
	// The browser renderer throws an `Error`; the desktop command rejects with its text.
	const message = error instanceof Error ? error.message : error;
	return message === TOO_LARGE ? "This diagram is too large to draw." : undefined;
}

/** Resolves to whether the diagram was saved; closing the desktop save dialog saves nothing. */
export async function saveDiagram(
	model: ThreatModel,
	format: DiagramFormat,
	diagramId?: string,
): Promise<boolean> {
	const filename =
		(diagramId
			? (model.diagrams.find(({ id }) => id === diagramId)?.name ?? model.metadata.title)
			: model.metadata.title
		)
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "") || "diagram";
	if (isTauri()) {
		const { exportDiagram } = await import("@/lib/adapters/tauri-file-adapter");
		return (await exportDiagram(model, format, filename, diagramId)) !== null;
	}
	const renderer = await loadThreatModelWasm();
	const json = JSON.stringify(validateThreatModel(model));
	const blob =
		format === "png"
			? new Blob([renderer.render_png(json, diagramId)], { type: "image/png" })
			: new Blob([renderer.render_svg(json, diagramId)], { type: "image/svg+xml" });
	const { downloadBlob } = await import("@/lib/adapters/browser-file-adapter");
	downloadBlob(blob, `${filename}.${format}`);
	return true;
}
