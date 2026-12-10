import { useEffect, useRef } from "react";
import { useModelStore } from "@/stores/model-store";
import { useOnboardingStore } from "@/stores/onboarding-store";

const DFD_BASICS_GUIDE_ID = "dfd-basics";
const DFD_BASICS_DELAY_MS = 800;

function isGuideEligible(guideId: string): boolean {
	const { activeGuide, completedGuideIds, dismissedGuideIds } = useOnboardingStore.getState();
	return (
		!activeGuide && !completedGuideIds.includes(guideId) && !dismissedGuideIds.includes(guideId)
	);
}

export function useOnboardingTriggers(guided = false) {
	const model = useModelStore((s) => s.model);
	// Track whether a model was previously null (to detect first creation)
	const hadNoModel = useRef(true);

	// First-model-created: trigger DFD basics when model transitions from null to non-null
	useEffect(() => {
		if (!model) {
			hadNoModel.current = true;
			return;
		}
		if (!hadNoModel.current) return;
		hadNoModel.current = false;

		if (guided || !isGuideEligible(DFD_BASICS_GUIDE_ID)) return;

		// Delay to let the canvas render after model creation
		const timer = setTimeout(() => {
			if (!isGuideEligible(DFD_BASICS_GUIDE_ID)) return;
			useOnboardingStore.getState().startGuide(DFD_BASICS_GUIDE_ID);
		}, DFD_BASICS_DELAY_MS);
		return () => clearTimeout(timer);
	}, [model, guided]);
}
