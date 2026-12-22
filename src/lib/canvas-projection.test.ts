import { expect, it } from "vitest";
import type { DataFlow, Element, Relationship, ThreatModel } from "@/types/threat-model";
import { projectCanvas, relationshipEdges } from "./canvas-projection";

const flow = (from: string, to: string) => ({ id: `${from}-${to}`, from, to }) as DataFlow;
const relationship = (id: string, from: string, to: string, name?: string): Relationship => ({
	id,
	type: "depends_on",
	from,
	to,
	name,
});

it("replaces only the entries an edit changed, and keeps them selected and measured", () => {
	const element = (id: string, name: string) =>
		({ id, type: "process", name, position: { x: 0, y: 0 } }) as Element;
	const model = {
		elements: [element("a", "A"), element("b", "B")],
		data_flows: [flow("a", "b")],
		trust_boundaries: [{ id: "zone", name: "Zone", contains: ["a"] }],
	} as unknown as ThreatModel;
	const first = projectCanvas(model, { nodes: [], edges: [] }, null);
	const measured = { width: 140, height: 60 };
	const current = {
		nodes: first.nodes.map((node) => ({ ...node, selected: true, measured })),
		edges: first.edges.map((edge) => ({ ...edge, selected: true })),
	};

	const renamed = { ...model, elements: [element("a", "Renamed"), model.elements[1]] };
	const next = projectCanvas(renamed, current, null);
	const changed = next.nodes.filter((node, index) => node !== current.nodes[index]);
	expect(changed).toEqual([
		expect.objectContaining({ id: "a", parentId: "zone", selected: true, measured }),
	]);
	expect(changed[0].data.label).toBe("Renamed");
	expect(next.edges[0]).toBe(current.edges[0]);

	// An element taken out of its boundary doesn't keep the parent it had.
	const freed = { ...model, trust_boundaries: [{ ...model.trust_boundaries[0], contains: [] }] };
	const [, node] = projectCanvas(freed, current, null).nodes;
	expect(node).toMatchObject({ id: "a", selected: true });
	expect(node.parentId).toBeUndefined();
});

it("names a relationship by its type when it has no name", () => {
	const [named, unnamed] = relationshipEdges({
		data_flows: [],
		relationships: [relationship("r1", "a", "b", "Schema"), relationship("r2", "a", "b")],
	});
	expect([named.data?.name, unnamed.data?.name]).toEqual(["Schema", "depends_on"]);
});

it("counts connectors in the same direction so parallel ones do not overlap", () => {
	const lanes = relationshipEdges({
		data_flows: [flow("a", "b"), flow("b", "a")],
		relationships: [
			relationship("r1", "a", "b"),
			relationship("r2", "a", "b"),
			relationship("r3", "a", "c"),
		],
	}).map(({ data }) => data?.lane);
	expect(lanes).toEqual([1, 2, 0]);
});

it("stops yielding past 32 labels so a crowded pair cannot chain too many updates", () => {
	const edges = relationshipEdges({
		data_flows: [],
		relationships: Array.from({ length: 80 }, (_, i) => relationship(`r${i}`, "a", "b")),
	});
	expect(edges[32].data?.yieldsTo).toHaveLength(32);
	expect(edges.slice(33).every(({ data }) => data?.yieldsTo?.length === 0)).toBe(true);
});

it("keeps placed labels still and moves the others clear of them", () => {
	const placed = { ...relationship("placed", "b", "a"), label_offset: { x: 0, y: -56 } };
	const edges = relationshipEdges({
		data_flows: [flow("a", "b"), flow("a", "c")],
		relationships: [relationship("r1", "a", "b"), placed, relationship("r2", "a", "b")],
	});
	expect(edges.map(({ data }) => data?.yieldsTo)).toEqual([
		["a-b", "placed"],
		[],
		["a-b", "r1", "placed"],
	]);
});
