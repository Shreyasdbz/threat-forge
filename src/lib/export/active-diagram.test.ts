import { beforeEach, expect, it } from "vitest";
import { useCanvasStore } from "@/stores/canvas-store";
import { createDocumentStores, setActiveStores } from "@/stores/document-stores";
import { useModelStore } from "@/stores/model-store";
import { useUiStore } from "@/stores/ui-store";
import type { ThreatModel } from "@/types/threat-model";
import { presentActiveDiagram } from "./active-diagram";

const model: ThreatModel = {
	version: "1.1",
	metadata: {
		title: "Shop",
		author: "",
		created: "2026-01-01",
		modified: "2026-01-01",
		description: "",
	},
	elements: [
		{
			id: "api",
			type: "process",
			name: "API",
			trust_zone: "",
			description: "",
			technologies: [],
			position: { x: 0, y: 0 },
		},
	],
	data_flows: [],
	trust_boundaries: [],
	threats: [],
	diagrams: [
		{
			id: "checkout",
			name: "Checkout",
			kind: "sequence",
			sequence: { participants: [], messages: [] },
		},
	],
};

beforeEach(() => {
	setActiveStores(createDocumentStores());
	useUiStore.setState({ presentation: null });
	useModelStore.getState().setModel(model, null);
	useCanvasStore.getState().syncFromModel();
});

it("presents the canvas as it is now, before it is saved", () => {
	useCanvasStore.setState(({ nodes }) => ({
		nodes: nodes.map((node) => ({ ...node, position: { x: 240, y: 80 } })),
	}));
	useModelStore.getState().markDirty();
	presentActiveDiagram();
	expect(useUiStore.getState().presentation?.model.elements[0].position).toEqual({ x: 240, y: 80 });
});

it("presents the sequence on screen", () => {
	useModelStore.getState().selectSequence("checkout");
	presentActiveDiagram();
	expect(useUiStore.getState().presentation?.diagramId).toBe("checkout");
});
