import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from "@xyflow/react";
import { useRef } from "react";
import type { DfdEdge } from "@/lib/canvas-projection";
import { useCanvasStore } from "@/stores/canvas-store";
import {
	clearLabelPosition,
	useBoundsOfLabels,
	useLabelSize,
	usePublishLabelBounds,
} from "./edge-label";
import { getLabelObstacles, type NodeRect } from "./label-obstacles";

const LANE_OFFSET = 36;

function center({ x, y, width, height }: NodeRect) {
	return { x: x + width / 2, y: y + height / 2 };
}

/** Where a line from the middle of `rect` towards `target` leaves it. */
function borderPoint(rect: NodeRect, target: { x: number; y: number }) {
	const from = center(rect);
	const dx = target.x - from.x;
	const dy = target.y - from.y;
	const scale = Math.max(Math.abs(dx) / (rect.width / 2), Math.abs(dy) / (rect.height / 2), 1);
	return { x: from.x + dx / scale, y: from.y + dy / scale };
}

/** Matches the geometry of `Edge::draw` in `scene.rs` for lines between components. */
function relationshipPath(source: NodeRect, target: NodeRect, loops: boolean, lane: number) {
	const offset = lane * LANE_OFFSET;
	if (loops) {
		const { x } = center(source);
		const top = source.y;
		const peak = top - 54 - offset;
		return {
			start: { x: x - 16, y: top },
			end: { x: x + 16, y: top },
			path: `M${x - 16} ${top} C${x - 36} ${peak} ${x + 36} ${peak} ${x + 16} ${top}`,
			label: { x, y: top - 40.5 - offset * 0.75 },
		};
	}
	const start = borderPoint(source, center(target));
	const end = borderPoint(target, center(source));
	const vertical = Math.abs(end.y - start.y) > Math.abs(end.x - start.x);
	const control = {
		x: (start.x + end.x) / 2 + (vertical ? offset : 0),
		y: (start.y + end.y) / 2 + (vertical ? 0 : offset),
	};
	return {
		start,
		end,
		path: `M${start.x} ${start.y} Q${control.x} ${control.y} ${end.x} ${end.y}`,
		label: {
			x: ((start.x + end.x) / 2 + control.x) / 2,
			y: ((start.y + end.y) / 2 + control.y) / 2,
		},
	};
}

const none: string[] = [];

export function RelationshipEdge({ id, source, target, markerEnd, data }: EdgeProps<DfdEdge>) {
	const { byId, obstacles } = useCanvasStore((state) => getLabelObstacles(state.nodes));
	const labelRef = useRef<HTMLSpanElement>(null);
	const labels = useBoundsOfLabels(data?.yieldsTo ?? none);
	const from = byId.get(source);
	const to = byId.get(target);
	const line = from && to && relationshipPath(from, to, source === target, data?.lane ?? 0);
	const showLabel = Boolean(line && data?.name);
	const size = useLabelSize(labelRef, showLabel);
	const offsetX = data?.labelOffsetX ?? 0;
	const offsetY = data?.labelOffsetY ?? 0;
	const label = clearLabelPosition(
		(line ? line.label.x : 0) + offsetX,
		(line ? line.label.y : 0) + offsetY,
		size.width,
		size.height,
		labels.length ? [...obstacles, ...labels] : obstacles,
	);
	usePublishLabelBounds(id, label, size, showLabel);
	if (!line || !data) return null;

	const { start, end } = line;
	const path =
		offsetX !== 0 || offsetY !== 0
			? `M${start.x} ${start.y} Q${2 * label.x - (start.x + end.x) / 2} ${2 * label.y - (start.y + end.y) / 2} ${end.x} ${end.y}`
			: line.path;

	return (
		<>
			<BaseEdge
				path={path}
				markerEnd={markerEnd}
				interactionWidth={0}
				className="!stroke-[1.25] !stroke-muted-foreground/50"
				style={{ strokeDasharray: "6 4" }}
			/>
			{showLabel && (
				<EdgeLabelRenderer>
					<span
						ref={labelRef}
						className="pointer-events-none absolute top-0 left-0 w-max max-w-48 truncate rounded-editor-control bg-editor-canvas px-2 py-1 text-editor-footnote text-muted-foreground"
						style={{ transform: `translate(-50%, -50%) translate(${label.x}px,${label.y}px)` }}
					>
						{data.name}
					</span>
				</EdgeLabelRenderer>
			)}
		</>
	);
}
