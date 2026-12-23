import { AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiStore } from "@/stores/ui-store";

/** Reports a failed file or copy action until it is dismissed or the same action succeeds. */
export function ActionErrorBar() {
	const message = useUiStore((s) => s.actionError?.message);
	const dismiss = useUiStore((s) => s.dismissActionError);
	if (!message) return null;
	return (
		<div className="flex shrink-0 items-start gap-2 border-b border-editor-line bg-editor-surface py-1 pr-2 pl-4">
			<AlertCircle aria-hidden="true" className="mt-1.5 shrink-0 text-destructive-foreground" />
			<p
				role="alert"
				className="max-h-24 min-w-0 flex-1 overflow-y-auto py-1 text-editor-body break-words"
			>
				{message}
			</p>
			<Button variant="ghost" size="icon-sm" aria-label="Dismiss" title="Dismiss" onClick={dismiss}>
				<X aria-hidden="true" />
			</Button>
		</div>
	);
}
