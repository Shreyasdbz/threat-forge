import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDocumentId } from "@/lib/document-id";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useModelStore } from "@/stores/model-store";
import { useSettingsStore } from "@/stores/settings-store";
import type { ThreatModel } from "@/types/threat-model";

const mockSaveModel = vi.fn(() => Promise.resolve(true));

vi.mock("@/hooks/use-file-operations", () => ({
	useFileOperations: () => ({
		autosaveModel: mockSaveModel,
		saveModelAs: vi.fn(),
		openModel: vi.fn(),
		newModel: vi.fn(),
		closeModel: vi.fn(),
	}),
}));

// Import AFTER mocks are set up
const { useAutosave } = await import("./use-autosave");

describe("useAutosave", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mockSaveModel.mockClear();

		// Reset stores to known state
		useSettingsStore.setState({
			settings: {
				...useSettingsStore.getState().settings,
				autosaveEnabled: false,
				autosaveIntervalSeconds: 30,
			},
		});
		useModelStore.setState({
			isDirty: false,
			filePath: null,
		});
	});

	afterEach(() => {
		useDocumentRegistry.setState({ activeDocumentId: null });
		vi.useRealTimers();
	});

	it("returns enabled=false when autosave is disabled", () => {
		const { result } = renderHook(() => useAutosave());
		expect(result.current.enabled).toBe(false);
		expect(result.current.lastSaved).toBeNull();
	});

	it("returns enabled=true when autosave is enabled", () => {
		useSettingsStore.setState({
			settings: {
				...useSettingsStore.getState().settings,
				autosaveEnabled: true,
			},
		});
		const { result } = renderHook(() => useAutosave());
		expect(result.current.enabled).toBe(true);
	});

	it("does not call saveModel when disabled", () => {
		useModelStore.setState({ isDirty: true, filePath: "/tmp/test.yaml" });

		renderHook(() => useAutosave());
		vi.advanceTimersByTime(60_000);

		expect(mockSaveModel).not.toHaveBeenCalled();
	});

	it("does not call saveModel when not dirty", () => {
		useSettingsStore.setState({
			settings: {
				...useSettingsStore.getState().settings,
				autosaveEnabled: true,
			},
		});
		useModelStore.setState({ isDirty: false, filePath: "/tmp/test.yaml" });

		renderHook(() => useAutosave());
		vi.advanceTimersByTime(60_000);

		expect(mockSaveModel).not.toHaveBeenCalled();
	});

	it("does not call saveModel when no filePath (new unsaved model)", () => {
		useSettingsStore.setState({
			settings: {
				...useSettingsStore.getState().settings,
				autosaveEnabled: true,
			},
		});
		useModelStore.setState({ isDirty: true, filePath: null });

		renderHook(() => useAutosave());
		vi.advanceTimersByTime(60_000);

		expect(mockSaveModel).not.toHaveBeenCalled();
	});

	it("calls saveModel after interval when enabled, dirty, and has filePath", async () => {
		useSettingsStore.setState({
			settings: {
				...useSettingsStore.getState().settings,
				autosaveEnabled: true,
				autosaveIntervalSeconds: 10,
			},
		});
		useModelStore.setState({ isDirty: true, filePath: "/tmp/test.yaml" });

		renderHook(() => useAutosave());

		// Advance past the interval
		await act(async () => {
			vi.advanceTimersByTime(10_000);
		});

		expect(mockSaveModel).toHaveBeenCalledOnce();
	});

	it("does not call saveModel before interval elapses", () => {
		useSettingsStore.setState({
			settings: {
				...useSettingsStore.getState().settings,
				autosaveEnabled: true,
				autosaveIntervalSeconds: 30,
			},
		});
		useModelStore.setState({ isDirty: true, filePath: "/tmp/test.yaml" });

		renderHook(() => useAutosave());
		vi.advanceTimersByTime(15_000); // Only half the interval

		expect(mockSaveModel).not.toHaveBeenCalled();
	});

	it("restarts the delay when switching dirty tabs with the same file path", async () => {
		useSettingsStore.setState({
			settings: {
				...useSettingsStore.getState().settings,
				autosaveEnabled: true,
				autosaveIntervalSeconds: 10,
			},
		});
		useModelStore.setState({ isDirty: true, filePath: "/tmp/test.thf" });
		useDocumentRegistry.setState({ activeDocumentId: createDocumentId() });
		renderHook(() => useAutosave());

		await act(async () => vi.advanceTimersByTime(9_000));
		act(() => useDocumentRegistry.setState({ activeDocumentId: createDocumentId() }));
		await act(async () => vi.advanceTimersByTime(1_000));
		expect(mockSaveModel).not.toHaveBeenCalled();
		await act(async () => vi.advanceTimersByTime(9_000));
		expect(mockSaveModel).toHaveBeenCalledOnce();
	});

	it("respects custom interval setting", async () => {
		useSettingsStore.setState({
			settings: {
				...useSettingsStore.getState().settings,
				autosaveEnabled: true,
				autosaveIntervalSeconds: 5,
			},
		});
		useModelStore.setState({ isDirty: true, filePath: "/tmp/test.yaml" });

		renderHook(() => useAutosave());

		await act(async () => {
			vi.advanceTimersByTime(5_000);
		});

		expect(mockSaveModel).toHaveBeenCalledOnce();
	});

	describe("after an edit", () => {
		beforeEach(() => {
			useSettingsStore.setState({
				settings: {
					...useSettingsStore.getState().settings,
					autosaveEnabled: true,
					autosaveIntervalSeconds: 10,
				},
			});
			useModelStore.setState({ isDirty: true, filePath: "/tmp/test.thf" });
		});
		const edit = () =>
			act(() =>
				useModelStore.setState({
					model: {
						version: "1.1",
						metadata: {
							title: "T",
							author: "A",
							created: "2026-01-04",
							modified: "2026-01-04",
							description: "",
						},
						elements: [],
						data_flows: [],
						trust_boundaries: [],
						threats: [],
						diagrams: [],
					} satisfies ThreatModel,
				}),
			);

		it("tries again when the last save failed", async () => {
			mockSaveModel.mockResolvedValueOnce(false);
			renderHook(() => useAutosave());
			await act(async () => vi.advanceTimersByTime(10_000));
			expect(mockSaveModel).toHaveBeenCalledOnce();

			edit();
			await act(async () => vi.advanceTimersByTime(10_000));
			expect(mockSaveModel).toHaveBeenCalledTimes(2);
		});

		it("saves on time while edits keep coming", async () => {
			renderHook(() => useAutosave());
			for (let second = 0; second < 30; second += 1) {
				edit();
				await act(async () => vi.advanceTimersByTime(1_000));
			}
			expect(mockSaveModel.mock.calls.length).toBeGreaterThanOrEqual(2);
		});

		it("saves another document while the first one's save hangs", async () => {
			useDocumentRegistry.setState({ activeDocumentId: createDocumentId() });
			mockSaveModel.mockReturnValueOnce(new Promise<boolean>(() => {}));
			renderHook(() => useAutosave());
			await act(async () => vi.advanceTimersByTime(10_000));
			expect(mockSaveModel).toHaveBeenCalledOnce();

			act(() => useDocumentRegistry.setState({ activeDocumentId: createDocumentId() }));
			await act(async () => vi.advanceTimersByTime(10_000));
			expect(mockSaveModel).toHaveBeenCalledTimes(2);
		});

		it("doesn't start a save while one is running", async () => {
			let finish = (_saved: boolean) => {};
			mockSaveModel.mockImplementationOnce(
				() =>
					new Promise<boolean>((resolve) => {
						finish = resolve;
					}),
			);
			renderHook(() => useAutosave());
			await act(async () => vi.advanceTimersByTime(10_000));
			edit();
			await act(async () => vi.advanceTimersByTime(15_000));
			expect(mockSaveModel).toHaveBeenCalledOnce();
			await act(async () => finish(true));
			await act(async () => vi.advanceTimersByTime(10_000));
			expect(mockSaveModel).toHaveBeenCalledTimes(2);
		});
	});
});
