import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { renderDiagramSvg } from "@/lib/export/diagram-export";
import type { ThreatModel } from "@/types/threat-model";
import { useDiagramImage } from "./use-diagram-image";

vi.mock("@/lib/export/diagram-export", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/export/diagram-export")>()),
	renderDiagramSvg: vi.fn(),
}));

const svg = (width: number) => `<svg viewBox="0.00 0.00 ${width}.00 10.00"></svg>`;

const preview: ThreatModel = {
	version: "1.1",
	metadata: { title: "Preview", author: "", created: "", modified: "", description: "" },
	elements: [],
	data_flows: [],
	trust_boundaries: [],
	threats: [],
	diagrams: [],
};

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
	const { result, rerender, unmount } = renderHook(({ model }) => useDiagramImage(model), {
		initialProps: { model: preview },
	});
	rerender({ model: { ...preview } });
	await act(async () => finish[1](svg(2)));
	await act(async () => finish[0](svg(1)));
	expect(result.current.image?.width).toBe(2);
	rerender({ model: { ...preview } });
	expect(result.current.image?.width).toBe(2);
	expect(live).toEqual(new Set(["blob:1"]));
	await act(async () => finish[2](svg(3)));
	expect(result.current.image).toEqual({ url: "blob:2", width: 3 });
	expect(live).toEqual(new Set(["blob:2"]));
	unmount();
	expect(live.size).toBe(0);
});

const tooLarge = "This diagram is too large to draw.";
it.each([
	[new Error("The diagram is too large to render."), tooLarge],
	["The diagram is too large to render.", tooLarge],
	[new Error("secret"), "The diagram could not be rendered."],
] as const)("reports a safe drawing error for %s", async (cause, message) => {
	vi.mocked(renderDiagramSvg).mockRejectedValueOnce(cause);
	const { result } = renderHook(() => useDiagramImage(preview));
	await waitFor(() => expect(result.current.error).toBe(message));
});
