import type { DfdNode } from "@/lib/canvas-projection";
import { nodeToRect } from "@/lib/canvas-utils";

export type NodeRect = ReturnType<typeof nodeToRect>;

type Geometry = { byId: ReadonlyMap<string, NodeRect>; obstacles: readonly NodeRect[] };

const projections = new WeakMap<readonly DfdNode[], Geometry>();
let latest: Geometry | undefined;

function sameGeometry(a: Geometry["byId"], b: Geometry["byId"]) {
	return (
		a.size === b.size &&
		[...a].every(([id, rect]) => {
			const other = b.get(id);
			return (
				other?.x === rect.x &&
				other.y === rect.y &&
				other.width === rect.width &&
				other.height === rect.height
			);
		})
	);
}

export function getLabelObstacles(nodes: readonly DfdNode[]) {
	const existing = projections.get(nodes);
	if (existing) return existing;

	const nodesById = new Map(nodes.map((node) => [node.id, node]));
	const byId = new Map<string, NodeRect>();
	for (const node of nodes) {
		if (node.data.isBoundary || node.type === "architectureGroup") continue;
		const rect = nodeToRect(node);
		const parent = node.parentId ? nodesById.get(node.parentId) : undefined;
		byId.set(
			node.id,
			parent ? { ...rect, x: rect.x + parent.position.x, y: rect.y + parent.position.y } : rect,
		);
	}
	// An edit that moves nothing, such as a rename, gives connectors the geometry they already have.
	const geometry =
		latest && sameGeometry(byId, latest.byId) ? latest : { byId, obstacles: [...byId.values()] };
	latest = geometry;
	projections.set(nodes, geometry);
	return geometry;
}
