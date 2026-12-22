import { AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useUiStore } from "@/stores/ui-store";

/** Reports a failed file or copy action until it is dismissed or the same action succeeds. */
export function ActionErrorBar() {
	const error = useUiStore((s) => s.actionError);
	if (!error) return null;
	const dismiss = () => {
		// This button is about to go, so leave focus somewhere that stays.
		const { activeDocumentId } = useDocumentRegistry.getState();
		(
			document.getElementById(`tab-${activeDocumentId}`) ??
			document.querySelector<HTMLElement>('[data-testid="btn-open"]')
		)?.focus();
		useUiStore.getState().dismissActionError();
	};
	return (
		<div className="flex shrink-0 items-start gap-2 border-b border-editor-line bg-editor-surface py-1 pr-2 pl-4">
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
			<Button variant="ghost" size="icon-sm" aria-label="Dismiss" title="Dismiss" onClick={dismiss}>
				<X aria-hidden="true" />
			</Button>
		</div>
	);
}
