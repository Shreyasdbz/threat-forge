import { Dialog } from "@base-ui/react/dialog";
import { useLayoutEffect, useRef, useState } from "react";
import type { OnboardingStep } from "@/types/onboarding";

interface GuideTooltipProps {
	target: DOMRect | null;
	step: OnboardingStep;
	stepIndex: number;
	totalSteps: number;
	onNext: () => void;
	onPrev: () => void;
	onDismiss: () => void;
}

const ARROW_OFFSET = 12;
const TOOLTIP_MARGIN = 16;

function positionCard(target: DOMRect, card: DOMRect, preferred: OnboardingStep["placement"]) {
	const maxLeft = window.innerWidth - card.width - TOOLTIP_MARGIN;
	const maxTop = window.innerHeight - card.height - TOOLTIP_MARGIN;
	const centerX = target.left + target.width / 2;
	const centerY = target.top + target.height / 2;
	const left = Math.max(TOOLTIP_MARGIN, Math.min(centerX - card.width / 2, maxLeft));
	const top = Math.max(TOOLTIP_MARGIN, Math.min(centerY - card.height / 2, maxTop));
	const positions = {
		left: { left: target.left - card.width - ARROW_OFFSET, top },
		right: { left: target.right + ARROW_OFFSET, top },
		top: { left, top: target.top - card.height - ARROW_OFFSET },
		bottom: { left, top: target.bottom + ARROW_OFFSET },
	};
	const fits = (position: { left: number; top: number }) =>
		position.left >= TOOLTIP_MARGIN &&
		position.left <= maxLeft &&
		position.top >= TOOLTIP_MARGIN &&
		position.top <= maxTop;
	if (fits(positions[preferred])) return positions[preferred];
	// If a drawer fills the viewport, the opposite corner minimizes overlap on both axes.
	return (
		Object.values(positions).find(fits) ?? {
			left: centerX >= window.innerWidth / 2 ? TOOLTIP_MARGIN : maxLeft,
			top: centerY >= window.innerHeight / 2 ? TOOLTIP_MARGIN : maxTop,
		}
	);
}

/**
 * Positioned tooltip showing the current onboarding step content.
 * Anchors to the target element based on the step's placement setting.
 */
export function GuideTooltip({
	step,
	target,
	stepIndex,
	totalSteps,
	onNext,
	onPrev,
	onDismiss,
}: GuideTooltipProps) {
	const tooltipRef = useRef<HTMLDivElement>(null);
	const [previousFocus] = useState(() => document.activeElement);
	const [position, setPosition] = useState<{ left: number; top: number }>();
	const isLastStep = stepIndex === totalSteps - 1;

	useLayoutEffect(() => {
		const card = tooltipRef.current;
		if (target && card)
			setPosition(positionCard(target, card.getBoundingClientRect(), step.placement));
	}, [target, step.placement]);

	return (
		<Dialog.Popup
			ref={tooltipRef}
			data-testid="guide-tooltip"
			aria-label={step.ariaLabel ?? step.title}
			aria-modal="true"
			tabIndex={-1}
			className="fixed z-[9999] max-h-[calc(100dvh-32px)] w-72 max-w-[calc(100vw-32px)] overflow-y-auto rounded-lg border border-border bg-card p-4 shadow-xl outline-none"
			style={
				target && position
					? position
					: { top: "50%", left: "50%", transform: "translate(-50%, -50%)" }
			}
			finalFocus={() => {
				return previousFocus instanceof HTMLElement &&
					previousFocus !== document.body &&
					previousFocus.isConnected
					? previousFocus
					: document.querySelector<HTMLElement>("[data-testid='btn-new']");
			}}
		>
			{/* Step counter */}
			<div className="mb-1 text-editor-caption text-muted-foreground">
				Step {stepIndex + 1} of {totalSteps}
			</div>

			{/* Title */}
			<h3 className="mb-1.5 text-editor-headline text-foreground">{step.title}</h3>

			{/* Content */}
			<p className="mb-4 text-editor-caption leading-relaxed text-muted-foreground">
				{step.content}
			</p>

			{/* Navigation */}
			<div className="flex items-center justify-between">
				<button
					type="button"
					onClick={onDismiss}
					className="text-editor-caption text-muted-foreground hover:text-foreground"
				>
					Skip
				</button>
				<div className="flex gap-2">
					{stepIndex > 0 && (
						<button
							type="button"
							onClick={onPrev}
							className="rounded px-3 py-1 text-editor-caption text-muted-foreground hover:bg-accent hover:text-foreground"
						>
							Back
						</button>
					)}
					<button
						type="button"
						onClick={onNext}
						className="rounded bg-primary px-3 py-1 text-editor-footnote text-primary-foreground hover:bg-primary/90"
					>
						{isLastStep ? "Done" : "Next"}
					</button>
				</div>
			</div>
		</Dialog.Popup>
	);
}
