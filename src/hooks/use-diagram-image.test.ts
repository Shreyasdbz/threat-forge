import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { renderDiagramSvg } from "@/lib/export/diagram-export";
import type { ThreatModel } from "@/types/threat-model";
import { useDiagramImage } from "./use-diagram-image";

vi.mock("@/lib/export/diagram-export", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/export/diagram-export")>()),
	renderDiagramSvg: vi.fn(),
}));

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
	const older = {} as ThreatModel;
	const newer = {} as ThreatModel;
	const { result, rerender, unmount } = renderHook(({ model }) => useDiagramImage(model), {
		initialProps: { model: older },
	});
	rerender({ model: newer });
	await act(async () => finish[1](svg(2)));
	await act(async () => finish[0](svg(1)));
	expect(result.current.image?.width).toBe(2);
	rerender({ model: {} as ThreatModel });
	expect(result.current.image?.width).toBe(2);
	unmount();
	expect(live.size).toBe(0);
});

it("says when a diagram is too large, and never shows another renderer error", async () => {
	const { result, rerender } = renderHook(({ model }) => useDiagramImage(model), {
		initialProps: { model: {} as ThreatModel },
	});
	const fail = async (cause: unknown) => {
		vi.mocked(renderDiagramSvg).mockRejectedValueOnce(cause);
		rerender({ model: {} as ThreatModel });
		await act(async () => {});
		return result.current.error;
	};
	const tooLarge = "This diagram is too large to draw.";
	expect(await fail(new Error("The diagram is too large to render."))).toBe(tooLarge);
	expect(await fail("The diagram is too large to render.")).toBe(tooLarge);
	expect(await fail(new Error("secret"))).toBe("The diagram could not be rendered.");
});
