import { type RefObject, useEffect, useState } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { NodeRect } from "./label-obstacles";

export function clearLabelPosition(
	x: number,
	y: number,
	width: number,
	height: number,
	nodes: readonly NodeRect[],
	fallback?: { x: number; y: number },
) {
	const overlaps = (cx: number, cy: number, node: NodeRect) =>
		cx + width / 2 + 6 > node.x &&
		cx - width / 2 - 6 < node.x + node.width &&
		cy + height / 2 + 6 > node.y &&
		cy - height / 2 - 6 < node.y + node.height;
	const blocking = nodes.filter((node) => overlaps(x, y, node));
	if (!blocking.length) return { x, y };
	if (fallback && !nodes.some((node) => overlaps(fallback.x, fallback.y, node))) return fallback;

	const outside = (rects: typeof nodes) => [
		{ x: Math.min(...rects.map((node) => node.x)) - width / 2 - 7, y },
		{ x: Math.max(...rects.map((node) => node.x + node.width)) + width / 2 + 7, y },
		{ x, y: Math.min(...rects.map((node) => node.y)) - height / 2 - 7 },
		{ x, y: Math.max(...rects.map((node) => node.y + node.height)) + height / 2 + 7 },
	];
	return (
		[...outside(blocking), ...outside(nodes)]
			.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
			.find((point) => !nodes.some((node) => overlaps(point.x, point.y, node))) ?? { x, y }
	);
}

/** The rendered size of an edge label, updated as its text or font changes. */
export function useLabelSize(ref: RefObject<HTMLElement | null>, visible: boolean) {
	const [size, setSize] = useState({ width: 0, height: 0 });
	useEffect(() => {
		const label = ref.current;
		if (!visible || !label) return;
		let frame = 0;
		const observer = new ResizeObserver(([entry]) => {
			const { inlineSize, blockSize } = entry.borderBoxSize[0];
			const width = Math.round(inlineSize);
			const height = Math.round(blockSize);
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				setSize((size) =>
					size.width === width && size.height === height ? size : { width, height },
				);
			});
		});
		// React Flow can mount labels during node resize delivery. Observing them in that
		// same cycle can leave the browser with undelivered resize notifications.
		frame = requestAnimationFrame(() => observer.observe(label, { box: "border-box" }));
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	}, [ref, visible]);
	return size;
}

const useLabelBounds = create<Record<string, NodeRect>>(() => ({}));

/** Where the labels of these edges are now, so another label can stay clear of them. */
export function useBoundsOfLabels(ids: readonly string[]) {
	return useLabelBounds(
		useShallow((bounds) => ids.flatMap((id) => (bounds[id] ? [bounds[id]] : []))),
	);
}

export function usePublishLabelBounds(
	id: string,
	{ x, y }: { x: number; y: number },
	{ width, height }: { width: number; height: number },
	enabled: boolean,
) {
	useEffect(() => {
		if (!enabled || !width) return;
		useLabelBounds.setState({
			[id]: { x: x - width / 2, y: y - height / 2, width, height },
		});
	}, [id, x, y, width, height, enabled]);
	useEffect(() => {
		if (!enabled) return;
		return () => useLabelBounds.setState(({ [id]: _, ...rest }) => rest, true);
	}, [id, enabled]);
}
