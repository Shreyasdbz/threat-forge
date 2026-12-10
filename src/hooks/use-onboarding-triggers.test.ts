import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useModelStore } from "@/stores/model-store";
import { useOnboardingStore } from "@/stores/onboarding-store";
import type { ThreatModel } from "@/types/threat-model";
import { useOnboardingTriggers } from "./use-onboarding-triggers";

const mockModel: ThreatModel = {
	version: "1.0",
	metadata: {
		title: "Test Model",
		author: "Test Author",
		created: "2026-03-15",
		modified: "2026-03-15",
		description: "",
	},
	elements: [],
	data_flows: [],
	trust_boundaries: [],
	threats: [],
	diagrams: [{ id: "main-dfd", name: "Level 0 DFD" }],
};

// Zustand shallow-merges action spies into later snapshots, so restoreAllMocks cannot restore
// this action. Capture the implementation once and install a fresh wrapper per test.
const realStartGuide = useOnboardingStore.getState().startGuide;

function spyOnStartGuide(): ReturnType<typeof vi.fn> {
	const spy = vi.fn(realStartGuide);
	useOnboardingStore.setState({ startGuide: spy });
	return spy;
}

describe("useOnboardingTriggers", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		localStorage.clear();
		useOnboardingStore.getState().resetAll();
		useOnboardingStore.setState({ startGuide: realStartGuide });
		useModelStore.setState({ model: null, filePath: null });
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("does not start a tour on the launcher under StrictMode", () => {
		const startGuide = spyOnStartGuide();
		renderHook(() => useOnboardingTriggers(), { wrapper: StrictMode });
		act(() => vi.advanceTimersByTime(1000));
		expect(startGuide).not.toHaveBeenCalled();
	});

	describe("dfd-basics guide", () => {
		it("does not start when the first document is the guided starter", () => {
			const { rerender } = renderHook(({ guided }) => useOnboardingTriggers(guided), {
				initialProps: { guided: false },
			});
			act(() => {
				useModelStore.setState({ model: mockModel });
				rerender({ guided: true });
			});
			act(() => vi.advanceTimersByTime(800));
			expect(useOnboardingStore.getState().activeGuide).toBeNull();
		});

		it("starts 800ms after the model transitions from null to non-null", () => {
			renderHook(() => useOnboardingTriggers());

			act(() => {
				useModelStore.setState({ model: mockModel, filePath: null });
			});
			act(() => {
				vi.advanceTimersByTime(800);
			});

			expect(useOnboardingStore.getState().activeGuide?.id).toBe("dfd-basics");
		});

		it("does not fire again on a later model change once already handled", () => {
			renderHook(() => useOnboardingTriggers());

			act(() => {
				useModelStore.setState({ model: mockModel, filePath: null });
			});
			act(() => {
				vi.advanceTimersByTime(800);
			});
			useOnboardingStore.getState().dismissGuide();

			const startGuideSpy = spyOnStartGuide();
			act(() => {
				useModelStore.setState({
					model: { ...mockModel, metadata: { ...mockModel.metadata, title: "Renamed" } },
					filePath: null,
				});
			});
			act(() => {
				vi.advanceTimersByTime(800);
			});

			expect(startGuideSpy).not.toHaveBeenCalled();
		});

		it("re-checks live state at fire time: a guide activated during its 800ms delay is not overwritten", () => {
			renderHook(() => useOnboardingTriggers());

			act(() => {
				useModelStore.setState({ model: mockModel, filePath: null });
			});

			// Halfway through the dfd-basics delay, something else takes the active guide slot.
			act(() => {
				vi.advanceTimersByTime(400);
			});
			act(() => {
				useOnboardingStore.getState().startGuide("stride-analysis");
			});
			act(() => {
				vi.advanceTimersByTime(400);
			});

			expect(useOnboardingStore.getState().activeGuide?.id).toBe("stride-analysis");
		});

		it.each(["completedGuideIds", "dismissedGuideIds"] as const)(
			"does not fire when dfd-basics is recorded in %s",
			(stateKey) => {
				useOnboardingStore.setState({ [stateKey]: ["dfd-basics"] });
				const startGuideSpy = spyOnStartGuide();

				renderHook(() => useOnboardingTriggers());
				act(() => {
					useModelStore.setState({ model: mockModel, filePath: null });
				});
				act(() => {
					vi.advanceTimersByTime(800);
				});

				expect(startGuideSpy).not.toHaveBeenCalled();
			},
		);
	});
});
