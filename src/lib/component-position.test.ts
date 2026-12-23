import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_NODE_HEIGHT, DEFAULT_NODE_WIDTH } from "@/lib/canvas-utils";
import { useCanvasStore } from "@/stores/canvas-store";
import { getComponentPosition } from "./component-position";

const canvas = document.createElement("div");
canvas.className = "react-flow";

afterEach(() => {
	canvas.remove();
	useCanvasStore.setState({ nodes: [] });
	vi.restoreAllMocks();
});

it("centres the first component in flow coordinates before any automatic fitting", () => {
	document.body.append(canvas);
	vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(224, 88, 896, 776));
	const position = getComponentPosition({
		getZoom: () => 2,
		screenToFlowPosition: ({ x, y }) => ({ x: (x - 224) / 2 - 80, y: (y - 88) / 2 + 50 }),
		getInternalNode: () => undefined,
	});
	expect(position.x + DEFAULT_NODE_WIDTH / 2).toBe(144);
	expect(position.y + DEFAULT_NODE_HEIGHT / 2).toBe(244);
});

it("uses the active snap grid for the first component's top-left corner", () => {
	document.body.append(canvas);
	vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 896, 776));
	const position = getComponentPosition({
		getZoom: () => 1,
		screenToFlowPosition: ({ x, y }, options) =>
			options?.snapToGrid === false
				? { x, y }
				: { x: Math.round(x / 16) * 16, y: Math.round(y / 16) * 16 },
		getInternalNode: () => undefined,
	});
	expect(position).toEqual({ x: 352, y: 352 });
});

it("continues past the last component when the entire viewport is occupied", () => {
	document.body.append(canvas);
	vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(
		new DOMRect(0, 0, DEFAULT_NODE_WIDTH, DEFAULT_NODE_HEIGHT),
	);
	useCanvasStore.getState().addElement("web_server", { x: 0, y: 0 });
	const position = getComponentPosition({
		getZoom: () => 1,
		screenToFlowPosition: (point) => point,
		getInternalNode: () => undefined,
	});
	expect(position.y).toBeGreaterThan(DEFAULT_NODE_HEIGHT);
});
