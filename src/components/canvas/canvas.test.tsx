import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderDiagramSvg } from "@/lib/export/diagram-export";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useModelStore } from "@/stores/model-store";
import type { ThreatModel } from "@/types/threat-model";
import { Canvas } from "./canvas";

vi.mock("./dfd-canvas", () => ({ DfdCanvas: () => null }));
vi.mock("@/lib/export/diagram-export", () => ({ renderDiagramSvg: vi.fn() }));

afterEach(() => {
	vi.restoreAllMocks();
});

function openSequence(name: string) {
	const model: ThreatModel = {
		version: "1.1",
		metadata: { title: name, author: "", created: "", modified: "", description: "" },
		elements: [
			{ id: "app", name, type: "process", trust_zone: "", description: "", technologies: [] },
		],
		data_flows: [],
		trust_boundaries: [],
		threats: [],
		diagrams: [
			{
				id: "sequence-1",
				kind: "sequence",
				name,
				sequence: { participants: [{ id: "lifeline-1", element_id: "app" }], messages: [] },
			},
		],
	};
	const id = useDocumentRegistry
		.getState()
		.createDocument({ model, filePath: null, pendingLayout: null });
	useModelStore.getState().selectSequence("sequence-1");
	return id;
}

it("keeps the drawing during edits but clears it when another document uses the same sequence ID", async () => {
	const finish: ((svg: string) => void)[] = [];
	vi.mocked(renderDiagramSvg).mockImplementation(
		() => new Promise((resolve) => finish.push(resolve)),
	);
	vi.spyOn(URL, "createObjectURL")
		.mockReturnValueOnce("blob:orders")
		.mockReturnValueOnce("blob:refunds");
	const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
	const refunds = openSequence("Refunds");
	openSequence("Orders");
	render(<Canvas guided={false} onGuidedDocument={vi.fn()} />);
	await act(async () => finish[0]('<svg viewBox="0 0 200 50" />'));
	expect(screen.getByRole("img", { name: "Diagram of Orders" })).toHaveAttribute(
		"src",
		"blob:orders",
	);

	act(() => useModelStore.getState().updateElement("app", { name: "Order service" }));
	expect(screen.getByRole("img")).toHaveAttribute("src", "blob:orders");
	act(() => useDocumentRegistry.getState().activateDocument(refunds));
	expect(screen.getByLabelText("Sequence name")).toHaveValue("Refunds");
	expect(screen.queryByRole("img")).toBeNull();
	expect(screen.getByRole("status")).toHaveTextContent("Loading");
	expect(revoke).toHaveBeenCalledWith("blob:orders");

	await act(async () => finish[1]('<svg viewBox="0 0 300 50" />'));
	expect(screen.queryByRole("img")).toBeNull();
	await act(async () => finish[2]('<svg viewBox="0 0 400 50" />'));
	expect(screen.getByRole("img", { name: "Diagram of Refunds" })).toHaveAttribute(
		"src",
		"blob:refunds",
	);
});
