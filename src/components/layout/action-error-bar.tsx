import { AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useUiStore } from "@/stores/ui-store";

/**
 * Reports failed file and copy actions, newest first. Each stays until it is dismissed or the same
 * action on the same document succeeds.
 */
export function ActionErrorBar() {
	const error = useUiStore((s) => s.actionErrors[0]);

	if (!error) return null;
	return (
		<div
			ref={keepFocus}
			className="flex shrink-0 items-start gap-2 border-b border-editor-line bg-editor-surface py-1 pr-2 pl-4"
		>
			<AlertCircle aria-hidden="true" className="mt-1.5 shrink-0 text-editor-danger" />
			<p
				role="alert"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a long message scrolls and needs keyboard access
				tabIndex={0}
				className="max-h-24 min-w-0 flex-1 overflow-y-auto py-1 text-editor-body break-words"
			>
				{/* A new node, so a repeat is announced; the alert keeps any focus. */}
				<span key={error.attempt}>{error.message}</span>
			</p>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label="Dismiss"
				title="Dismiss"
				onClick={(event) => {
					// Safari doesn't focus a clicked button.
					event.currentTarget.focus();
					useUiStore.getState().dismissActionError();
				}}
			>
				<X aria-hidden="true" />
			</Button>
		</div>
	);
}

/** React calls this before it removes the bar, while the bar still has focus. */
function keepFocus(bar: HTMLDivElement | null) {
	return () => {
		// Wait for the rest of the update, since a file that just opened has no tab yet.
		if (bar?.contains(document.activeElement)) queueMicrotask(focusStableControl);
	};
}

/** On phones an open panel covers the tabs, so its toggle comes first; it's hidden once wider. */
function focusStableControl() {
	const { activeDocumentId } = useDocumentRegistry.getState();
	const candidates = [
		document.querySelector<HTMLElement>('[aria-controls^="editor-"][aria-expanded="true"]'),
		document.getElementById(`tab-${activeDocumentId}`),
		document.querySelector<HTMLElement>('[data-testid="btn-open"]'),
	];
	candidates.find((control) => control && control.getClientRects().length > 0)?.focus();
}
