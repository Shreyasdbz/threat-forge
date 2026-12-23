import type { ReactFlowInstance } from "@xyflow/react";
import {
	DEFAULT_NODE_HEIGHT,
	DEFAULT_NODE_WIDTH,
	type NodeRect,
	nodeToRect,
} from "@/lib/canvas-utils";
import { useCanvasStore } from "@/stores/canvas-store";
import { getActiveStores } from "@/stores/document-stores";
import { useUiStore } from "@/stores/ui-store";

export function insertOnGraph(insert: () => void) {
	const stores = getActiveStores();
	const model = stores.model.getState();
	const interview = stores.interview.getState();
	const ui = useUiStore.getState();
	if (ui.compactPanel) ui.closeCompactPanel();
	if (model.selectedSequenceId) model.selectSequence(null);
	if (!interview.visible) return insert();
	interview.hide();
	// React Flow measures the restored docked panels before it fits the first node.
	requestAnimationFrame(() => {
		if (getActiveStores() === stores) insert();
	});
}

/** Get the center of the visible canvas area in flow coordinates */
export function getCanvasCenter(
	screenToFlowPosition: ReactFlowInstance["screenToFlowPosition"],
	rect = document.querySelector(".react-flow")?.getBoundingClientRect(),
) {
	if (!rect) return { x: 200, y: 200 };
	return screenToFlowPosition({
		x: rect.left + rect.width / 2,
		y: rect.top + rect.height / 2,
	});
}

const gap = 32;

function freeRow(x: number, y: number, obstacles: (NodeRect & { boundary: boolean })[]) {
	const blocked = obstacles
		.flatMap((rect) => {
			const bottom = rect.y + rect.height;
			const right = rect.x + rect.width;
			if (x >= right + gap || x + DEFAULT_NODE_WIDTH + gap <= rect.x) return [];
			const start = rect.y - DEFAULT_NODE_HEIGHT - gap;
			const end = bottom + gap;
			// A component can sit inside a trust boundary, but must not straddle its edges.
			if (rect.boundary && x >= rect.x && x + DEFAULT_NODE_WIDTH <= right) {
				return [
					{ start, end: rect.y },
					{ start: bottom - DEFAULT_NODE_HEIGHT, end },
				];
			}
			return [{ start, end }];
		})
		.sort((a, b) => a.start - b.start);
	for (const { start, end } of blocked) {
		if (y <= start) break;
		y = Math.max(y, end);
	}
	return y;
}

/** Fill the centre column first, then search adjacent columns while they fit. */
export function getComponentPosition({
	screenToFlowPosition,
	getInternalNode,
	getZoom,
}: Pick<ReactFlowInstance, "screenToFlowPosition" | "getInternalNode" | "getZoom">) {
	const obstacles = useCanvasStore
		.getState()
		.nodes.filter((node) => node.type !== "architectureGroup")
		.map((node) => ({
			...nodeToRect({
				...node,
				position: getInternalNode(node.id)?.internals.positionAbsolute ?? node.position,
			}),
			boundary: !!node.data.isBoundary,
		}));

	const canvas = document.querySelector(".react-flow")?.getBoundingClientRect();
	if (canvas && !obstacles.length) {
		const zoom = getZoom();
		return screenToFlowPosition({
			x: canvas.left + (canvas.width - DEFAULT_NODE_WIDTH * zoom) / 2,
			y: canvas.top + (canvas.height - DEFAULT_NODE_HEIGHT * zoom) / 2,
		});
	}
	const center = getCanvasCenter(screenToFlowPosition, canvas);
	if (!canvas) return { x: center.x, y: freeRow(center.x, center.y, obstacles) };
	const topLeft = screenToFlowPosition({ x: canvas.left, y: canvas.top }, { snapToGrid: false });
	const bottomRight = screenToFlowPosition(
		{ x: canvas.right, y: canvas.bottom },
		{ snapToGrid: false },
	);
	const centerX = (topLeft.x + bottomRight.x - DEFAULT_NODE_WIDTH) / 2;

	// Keep the library's snapped insertion column (and its boundary membership) where it fits.
	const firstX = center.x + DEFAULT_NODE_WIDTH <= bottomRight.x ? center.x : centerX;
	for (let dx = 0; dx <= bottomRight.x - topLeft.x; dx += DEFAULT_NODE_WIDTH + gap) {
		for (const x of dx === 0 ? [firstX] : [firstX - dx, firstX + dx]) {
			if (x < topLeft.x || x + DEFAULT_NODE_WIDTH > bottomRight.x) continue;
			for (const start of [center.y, topLeft.y]) {
				const y = freeRow(x, start, obstacles);
				if (y + DEFAULT_NODE_HEIGHT <= bottomRight.y) return { x, y };
			}
		}
	}
	// A full viewport still needs a non-overlapping insertion.
	return { x: firstX, y: freeRow(firstX, center.y, obstacles) };
}
