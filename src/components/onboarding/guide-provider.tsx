import { Dialog } from "@base-ui/react/dialog";
import { useLayoutEffect, useState } from "react";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { useUiStore } from "@/stores/ui-store";
import type { OnboardingStep } from "@/types/onboarding";
import { GuideOverlay } from "./guide-overlay";
import { GuideTooltip } from "./guide-tooltip";

/**
 * Shows the side panel holding a tour target, so a step never points at a hidden panel. Compact
 * windows show panels as drawers over a document, so without one there is nothing to reveal.
 */
function revealPanel({ targetSelector, inspectorTab }: OnboardingStep) {
	const compact = window.matchMedia?.("(width < 48rem)").matches ?? false;
	if (compact && !useDocumentRegistry.getState().activeDocumentId) return;
	const target = document.querySelector(targetSelector);
	if (target && target.getClientRects().length > 0) return;
	const { openRightPanel, rightPanelTab, toggleLeftPanel } = useUiStore.getState();
	if (inspectorTab) openRightPanel(inspectorTab);
	else if (target?.closest("#editor-inspector")) openRightPanel(rightPanelTab);
	else if (target?.closest("#editor-library")) toggleLeftPanel();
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
	const [revealed, setRevealed] = useState<{ selector: string }>();
	const [target, setTarget] = useState<DOMRect | null>(null);

	// Crossing a breakpoint can move the inspector into a closed drawer.
	useLayoutEffect(() => {
		if (!step) {
			setRevealed(undefined);
			return;
		}
		const reveal = () => {
			revealPanel(step);
			setRevealed({ selector: step.targetSelector });
		};
		reveal();
		window.addEventListener("resize", reveal);
		return () => window.removeEventListener("resize", reveal);
	}, [step]);

	// Once the panel renders, measure the same target for the card and the spotlight.
	useLayoutEffect(() => {
		if (!revealed) {
			setTarget(null);
			return;
		}
		const element = document.querySelector(revealed.selector);
		element?.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "instant" });
		const measure = () => {
			const rect = element?.getBoundingClientRect();
			setTarget(rect?.width && rect.height ? rect : null);
		};
		measure();
		window.addEventListener("scroll", measure, true);
		return () => window.removeEventListener("scroll", measure, true);
	}, [revealed]);

	if (!activeGuide || !step) return null;

	return (
		<Dialog.Root
			open
			onOpenChange={(open) => {
				if (!open) dismissGuide();
			}}
		>
			<Dialog.Portal>
				<GuideOverlay target={target} onClickOutside={dismissGuide} />
				<GuideTooltip
					step={step}
					target={target}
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
