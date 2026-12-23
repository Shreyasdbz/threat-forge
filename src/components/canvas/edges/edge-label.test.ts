import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLabelSize } from "./edge-label";

const observe = vi.fn();
const disconnect = vi.fn();
let resize: (inlineSize: number, blockSize: number) => void;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe = observe;
			disconnect = disconnect;
			constructor(report: (entries: { borderBoxSize: ResizeObserverSize[] }[]) => void) {
				resize = (inlineSize, blockSize) =>
					report([{ borderBoxSize: [{ inlineSize, blockSize }] }]);
			}
		},
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
	vi.clearAllMocks();
});

it("starts observing next frame and applies only the latest label size per frame", () => {
	const ref = { current: document.createElement("button") };
	const { result, rerender } = renderHook((visible) => useLabelSize(ref, visible), {
		initialProps: true,
	});
	expect(observe).not.toHaveBeenCalled();
	vi.advanceTimersToNextFrame();
	expect(observe).toHaveBeenCalledExactlyOnceWith(ref.current, { box: "border-box" });

	resize(60.6, 20.3);
	act(() => {
		vi.advanceTimersToNextFrame();
	});
	expect(result.current).toEqual({ width: 61, height: 20 });
	resize(75, 20);
	resize(100, 25);
	expect(vi.getTimerCount()).toBe(1);
	act(() => {
		vi.advanceTimersToNextFrame();
	});
	expect(result.current).toEqual({ width: 100, height: 25 });

	resize(120, 30);
	rerender(false);
	expect(disconnect).toHaveBeenCalledOnce();
	expect(vi.getTimerCount()).toBe(0);
	expect(result.current).toEqual({ width: 100, height: 25 });
});

it("cancels observation when the label unmounts before the next frame", () => {
	const ref = { current: document.createElement("span") };
	const { unmount } = renderHook(() => useLabelSize(ref, true));
	unmount();
	vi.advanceTimersToNextFrame();
	expect(observe).not.toHaveBeenCalled();
	expect(disconnect).toHaveBeenCalledOnce();
});
