import { expect, it } from "vitest";
import type { DataFlow, Relationship } from "@/types/threat-model";
import { relationshipEdges } from "./canvas-projection";

const flow = (from: string, to: string) => ({ id: `${from}-${to}`, from, to }) as DataFlow;
const relationship = (id: string, from: string, to: string, name?: string): Relationship => ({
	id,
	type: "depends_on",
	from,
	to,
	name,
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
