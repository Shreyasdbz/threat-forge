import type { ReactFlowInstance } from "@xyflow/react";
import { DEFAULT_NODE_HEIGHT, DEFAULT_NODE_WIDTH, nodeToRect } from "@/lib/canvas-utils";
import { useCanvasStore } from "@/stores/canvas-store";

/** Get the center of the visible canvas area in flow coordinates */
export function getCanvasCenter(screenToFlowPosition: ReactFlowInstance["screenToFlowPosition"]) {
	const canvasEl = document.querySelector(".react-flow");
	if (!canvasEl) return { x: 200, y: 200 };
	const rect = canvasEl.getBoundingClientRect();
	return screenToFlowPosition({
		x: rect.left + rect.width / 2,
		y: rect.top + rect.height / 2,
	});
}

/** The visible canvas centre, moved down past anything already there. */
export function getComponentPosition({
	screenToFlowPosition,
	getInternalNode,
}: Pick<ReactFlowInstance, "screenToFlowPosition" | "getInternalNode">) {
	const { nodes } = useCanvasStore.getState();
	const { x, y: centerY } = getCanvasCenter(screenToFlowPosition);
	const gap = 32;
	const blocked = nodes
		.filter((node) => node.type !== "architectureGroup")
		.flatMap((node) => {
			const rect = nodeToRect({
				...node,
				position: getInternalNode(node.id)?.internals.positionAbsolute ?? node.position,
			});
			const bottom = rect.y + rect.height;
			const right = rect.x + rect.width;
			if (node.data.isBoundary) {
				if (x < rect.x || x > right) return [];
				return [
					{
						start:
							x + DEFAULT_NODE_WIDTH > right
								? rect.y
								: Math.max(rect.y, bottom - DEFAULT_NODE_HEIGHT),
						end: bottom + gap,
					},
				];
			}
			return x < right + gap && x + DEFAULT_NODE_WIDTH + gap > rect.x
				? [{ start: rect.y - DEFAULT_NODE_HEIGHT - gap, end: bottom + gap }]
				: [];
		})
		.sort((a, b) => a.start - b.start);
	let y = centerY;
	for (const { start, end } of blocked) {
		if (y < start) break;
		y = Math.max(y, end);
	}
	return { x, y };
}
