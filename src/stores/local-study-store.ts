import { create } from "zustand";

type StudySession =
	| { phase: "off" | "armed" }
	| { phase: "reviewing"; startedAt: number; token: symbol }
	| { phase: "ready"; startedAt: number }
	| { phase: "finished"; elapsedMs: number };

interface LocalStudyState {
	session: StudySession;
	arm: () => void;
	startReview: () => (() => void) | undefined;
	confirmExplanation: () => void;
	reset: () => void;
}

export const useLocalStudyStore = create<LocalStudyState>((set, get) => ({
	session: { phase: "off" },
	arm: () => {
		if (get().session.phase === "off") set({ session: { phase: "armed" } });
	},
	startReview: () => {
		if (get().session.phase !== "armed") return;
		const token = Symbol();
		set({ session: { phase: "reviewing", startedAt: performance.now(), token } });
		return () => {
			const session = get().session;
			if (session.phase === "reviewing" && session.token === token) {
				set({ session: { phase: "ready", startedAt: session.startedAt } });
			}
		};
	},
	confirmExplanation: () => {
		const session = get().session;
		if (session.phase !== "ready") return;
		set({ session: { phase: "finished", elapsedMs: performance.now() - session.startedAt } });
	},
	reset: () => set({ session: { phase: "off" } }),
}));
