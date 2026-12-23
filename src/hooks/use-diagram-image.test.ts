import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { renderDiagramSvg } from "@/lib/export/diagram-export";
import type { ThreatModel } from "@/types/threat-model";
import { useDiagramImage } from "./use-diagram-image";

vi.mock("@/lib/export/diagram-export", () => ({ renderDiagramSvg: vi.fn() }));

const svg = (width: number) => `<svg viewBox="0.00 0.00 ${width}.00 10.00"></svg>`;

it("ignores a render that finishes after a newer one, and releases every drawing", async () => {
	const finish: ((svg: string) => void)[] = [];
	vi.mocked(renderDiagramSvg).mockImplementation(
		() => new Promise((resolve) => finish.push(resolve)),
	);
	const live = new Set<string>();
	let created = 0;
	vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
		const url = `blob:${++created}`;
		live.add(url);
		return url;
	});
	vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void live.delete(url));
	const older: ThreatModel = {
		version: "1.1",
		metadata: { title: "Preview", author: "", created: "", modified: "", description: "" },
		elements: [],
		data_flows: [],
		trust_boundaries: [],
		threats: [],
		diagrams: [],
	};
	const { result, rerender, unmount } = renderHook(({ model }) => useDiagramImage(model), {
		initialProps: { model: older },
	});
	rerender({ model: { ...older } });
	await act(async () => finish[1](svg(2)));
	await act(async () => finish[0](svg(1)));
	expect(result.current.image?.width).toBe(2);
	rerender({ model: { ...older } });
	expect(result.current.image?.width).toBe(2);
	expect(live).toEqual(new Set(["blob:1"]));
	await act(async () => finish[2](svg(3)));
	expect(result.current.image).toEqual({ url: "blob:2", width: 3 });
	expect(live).toEqual(new Set(["blob:2"]));
	unmount();
	expect(live.size).toBe(0);
});
