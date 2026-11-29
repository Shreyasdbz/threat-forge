import { describe, expect, it } from "vitest";
import type { AiAction } from "@/lib/ai-actions";
import type { ThreatModel } from "@/types/threat-model";
import { applyAction, sortActionsByDependency } from "./ai-action-executor";

const mockModel: ThreatModel = {
	version: "1.0",
	metadata: {
		title: "Test",
		author: "Test",
		created: "2026-01-01",
		modified: "2026-01-01",
		description: "",
	},
	elements: [
		{
			id: "web-app",
			type: "process",
			name: "Web App",
			trust_zone: "internal",
			description: "",
			technologies: [],
		},
		{
			id: "api-gw",
			type: "process",
			name: "API Gateway",
			trust_zone: "dmz",
			description: "",
			technologies: [],
		},
	],
	data_flows: [],
	trust_boundaries: [],
	threats: [],
	diagrams: [],
};

describe("sortActionsByDependency", () => {
	it("places add_element before add_data_flow", () => {
		const actions: AiAction[] = [
			{
				action: "add_data_flow",
				data_flow: { from: "web-app", to: "new-svc", protocol: "HTTPS", data: [] },
			},
			{
				action: "add_element",
				element: { type: "process", name: "New Service" },
			},
		];
		const sorted = sortActionsByDependency(actions);
		expect(sorted[0].action).toBe("add_element");
		expect(sorted[1].action).toBe("add_data_flow");
	});

	it("places updates after adds", () => {
		const actions: AiAction[] = [
			{ action: "update_element", id: "web-app", updates: { name: "Updated" } },
			{
				action: "add_element",
				element: { type: "process", name: "New" },
			},
		];
		const sorted = sortActionsByDependency(actions);
		expect(sorted[0].action).toBe("add_element");
		expect(sorted[1].action).toBe("update_element");
	});

	it("places delete_element after delete_data_flow", () => {
		const actions: AiAction[] = [
			{ action: "delete_element", id: "web-app" },
			{ action: "delete_data_flow", id: "flow-1" },
		];
		const sorted = sortActionsByDependency(actions);
		expect(sorted[0].action).toBe("delete_data_flow");
		expect(sorted[1].action).toBe("delete_element");
	});

	it("preserves relative order within the same priority", () => {
		const actions: AiAction[] = [
			{
				action: "add_element",
				element: { type: "process", name: "First" },
			},
			{
				action: "add_trust_boundary",
				trust_boundary: { name: "Second" },
			},
		];
		const sorted = sortActionsByDependency(actions);
		// Both priority 0 — should preserve input order (stable sort)
		expect(sorted[0].action).toBe("add_element");
		expect(sorted[1].action).toBe("add_trust_boundary");
	});

	it("handles empty array", () => {
		expect(sortActionsByDependency([])).toEqual([]);
	});

	it("does not mutate the input array", () => {
		const actions: AiAction[] = [
			{ action: "delete_element", id: "web-app" },
			{
				action: "add_element",
				element: { type: "process", name: "New" },
			},
		];
		const original = [...actions];
		sortActionsByDependency(actions);
		expect(actions).toEqual(original);
	});
});

describe("reference integrity on updates", () => {
	/** Model carrying one resolvable flow between the two mock elements. */
	const modelWithFlow: ThreatModel = {
		...mockModel,
		data_flows: [
			{
				id: "flow-1",
				flow_number: 1,
				name: "Request",
				from: "web-app",
				to: "api-gw",
				protocol: "HTTPS",
				data: [],
				authenticated: true,
			},
		],
		trust_boundaries: [{ id: "tb-1", name: "Internal", contains: ["web-app", "api-gw"] }],
	};

	it("rejects repointing a flow source at a nonexistent element", () => {
		const result = applyAction(modelWithFlow, {
			action: "update_data_flow",
			id: "flow-1",
			updates: { from: "ghost" },
		});
		expect(result).toBeNull();
		expect(modelWithFlow.data_flows[0].from).toBe("web-app");
	});

	it("rejects repointing a flow target at a nonexistent element", () => {
		const result = applyAction(modelWithFlow, {
			action: "update_data_flow",
			id: "flow-1",
			updates: { to: "ghost" },
		});
		expect(result).toBeNull();
		expect(modelWithFlow.data_flows[0].to).toBe("api-gw");
	});

	it("rejects repointing both endpoints at nonexistent elements", () => {
		const result = applyAction(modelWithFlow, {
			action: "update_data_flow",
			id: "flow-1",
			updates: { from: "ghost-a", to: "ghost-b" },
		});
		expect(result).toBeNull();
	});

	it("validates the resulting flow, so an unrelated field edit still checks endpoints", () => {
		// `protocol` alone is harmless, and both existing endpoints resolve, so this
		// must succeed — the check must not reject every update that omits from/to.
		const result = applyAction(modelWithFlow, {
			action: "update_data_flow",
			id: "flow-1",
			updates: { protocol: "gRPC" },
		});
		expect(result).not.toBeNull();
		expect(result?.data_flows[0].protocol).toBe("gRPC");
	});

	it("still allows repointing a flow at an element that exists", () => {
		const result = applyAction(modelWithFlow, {
			action: "update_data_flow",
			id: "flow-1",
			updates: { from: "api-gw", to: "web-app" },
		});
		expect(result).not.toBeNull();
		const flow = result?.data_flows[0];
		expect(flow?.from).toBe("api-gw");
		expect(flow?.to).toBe("web-app");
	});

	it("drops unresolvable trust boundary members instead of storing them", () => {
		const result = applyAction(modelWithFlow, {
			action: "update_trust_boundary",
			id: "tb-1",
			updates: { contains: ["web-app", "ghost"] },
		});
		expect(result).not.toBeNull();
		expect(result?.trust_boundaries[0].contains).toEqual(["web-app"]);
	});

	it("keeps resolvable trust boundary members on update", () => {
		const result = applyAction(modelWithFlow, {
			action: "update_trust_boundary",
			id: "tb-1",
			updates: { name: "Renamed" },
		});
		expect(result).not.toBeNull();
		const boundary = result?.trust_boundaries[0];
		expect(boundary?.name).toBe("Renamed");
		expect(boundary?.contains).toEqual(["web-app", "api-gw"]);
	});
});

describe("architecture reference integrity on element updates", () => {
	// layer/group refs are validated the same way flow endpoints are: the reader
	// rejects dangling ones, so an unchecked write would save an unopenable file.
	const modelWithArchitecture: ThreatModel = {
		...mockModel,
		layers: [{ id: "presentation", name: "Presentation" }],
		groups: [{ id: "frontend", name: "Frontend" }],
	};

	it("rejects assigning an element to a nonexistent layer", () => {
		const result = applyAction(modelWithArchitecture, {
			action: "update_element",
			id: "web-app",
			updates: { layer: "ghost" },
		});
		expect(result).toBeNull();
		expect(modelWithArchitecture.elements[0].layer).toBeUndefined();
	});

	it("rejects assigning an element to a nonexistent group", () => {
		const result = applyAction(modelWithArchitecture, {
			action: "update_element",
			id: "web-app",
			updates: { group: "ghost" },
		});
		expect(result).toBeNull();
	});

	it("assigns an element to a layer and group that exist", () => {
		const result = applyAction(modelWithArchitecture, {
			action: "update_element",
			id: "web-app",
			updates: { layer: "presentation", group: "frontend" },
		});
		expect(result).not.toBeNull();
		const el = result?.elements[0];
		expect(el?.layer).toBe("presentation");
		expect(el?.group).toBe("frontend");
	});

	it("validates the resulting element, so a later unrelated edit still checks refs", () => {
		const withLayer = applyAction(modelWithArchitecture, {
			action: "update_element",
			id: "web-app",
			updates: { layer: "presentation" },
		});
		// An unrelated rename must not be rejected by the existing valid ref.
		if (!withLayer) throw new Error("Expected a valid layer assignment");
		const result = applyAction(withLayer, {
			action: "update_element",
			id: "web-app",
			updates: { name: "Renamed" },
		});
		expect(result).not.toBeNull();
	});

	it("accepts tags without reference checks — they are labels, not refs", () => {
		const result = applyAction(modelWithArchitecture, {
			action: "update_element",
			id: "web-app",
			updates: { tags: ["pci", "external-facing"] },
		});
		expect(result).not.toBeNull();
		expect(result?.elements[0].tags).toEqual(["pci", "external-facing"]);
	});
});
