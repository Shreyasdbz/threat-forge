import { afterEach, describe, expect, it, vi } from "vitest";
import { useLocalStudyStore } from "./local-study-store";

const study = useLocalStudyStore.getState;

afterEach(() => {
	study().reset();
	vi.restoreAllMocks();
});

describe("local study timing", () => {
	it("does not read the clock before an opted-in participant starts a model", () => {
		const now = vi.spyOn(performance, "now");
		expect(study().startReview()).toBeUndefined();
		study().confirmExplanation();
		expect(study().session).toEqual({ phase: "off" });
		study().arm();
		expect(now).not.toHaveBeenCalled();
	});

	it("ends at the first confirmation, not when a finding becomes available", () => {
		const now = vi.spyOn(performance, "now").mockReturnValue(200);
		study().arm();
		const reportFinding = study().startReview();
		expect(study().startReview()).toBeUndefined();
		now.mockReturnValue(1100);
		study().confirmExplanation();
		expect(study().session.phase).toBe("reviewing");
		reportFinding?.();
		expect(study().session.phase).toBe("ready");
		now.mockReturnValue(2600);
		study().confirmExplanation();
		now.mockReturnValue(3900);
		study().confirmExplanation();
		expect(study().session).toEqual({ phase: "finished", elapsedMs: 2400 });
	});

	it("ignores results arriving from a reset session", () => {
		study().arm();
		const reportOldFinding = study().startReview();
		study().reset();
		study().arm();
		const reportNewFinding = study().startReview();
		reportOldFinding?.();
		expect(study().session.phase).toBe("reviewing");
		reportNewFinding?.();
		expect(study().session.phase).toBe("ready");
	});
});
