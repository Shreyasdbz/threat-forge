import { Dialog } from "@base-ui/react/dialog";
import { useLayoutEffect } from "react";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { useUiStore } from "@/stores/ui-store";
import { GuideOverlay } from "./guide-overlay";
import { GuideTooltip } from "./guide-tooltip";

/** Shows the side panel holding a tour target, so a step never points at a hidden panel. */
function revealPanel(targetSelector: string) {
	const target = document.querySelector(targetSelector);
	if (!target || target.getClientRects().length > 0) return;
	const { openRightPanel, rightPanelTab, toggleLeftPanel } = useUiStore.getState();
	if (target.closest("#editor-inspector")) openRightPanel(rightPanelTab);
	else if (target.closest("#editor-library")) toggleLeftPanel();
}

/**
 * Renders the onboarding overlay and tooltip when a guide is active.
 * Place this at the top level of the app layout.
 */
export function GuideProvider() {
	const activeGuide = useOnboardingStore((s) => s.activeGuide);
	const activeStepIndex = useOnboardingStore((s) => s.activeStepIndex);
	const nextStep = useOnboardingStore((s) => s.nextStep);
	const prevStep = useOnboardingStore((s) => s.prevStep);
	const dismissGuide = useOnboardingStore((s) => s.dismissGuide);

	const step = activeGuide?.steps[activeStepIndex];
	const targetSelector = step?.targetSelector;

	useLayoutEffect(() => {
		if (targetSelector) revealPanel(targetSelector);
	}, [targetSelector]);

	if (!activeGuide || !step) return null;

	return (
		<Dialog.Root
			open
			onOpenChange={(open) => {
				if (!open) dismissGuide();
			}}
		>
			<Dialog.Portal>
				<GuideOverlay targetSelector={step.targetSelector} onClickOutside={dismissGuide} />
				<GuideTooltip
					step={step}
					stepIndex={activeStepIndex}
					totalSteps={activeGuide.steps.length}
					onNext={nextStep}
					onPrev={prevStep}
					onDismiss={dismissGuide}
				/>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
