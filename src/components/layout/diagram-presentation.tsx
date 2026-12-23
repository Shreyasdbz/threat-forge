import { Download, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDiagramImage } from "@/hooks/use-diagram-image";
import { type DiagramFormat, saveDiagram } from "@/lib/export/diagram-export";
import type { ThreatModel } from "@/types/threat-model";

export function DiagramPresentation({
	model,
	diagramId,
	onClose,
}: {
	model: ThreatModel;
	diagramId?: string;
	onClose: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const { image, error: renderError } = useDiagramImage(model, diagramId);
	const [pending, setPending] = useState<DiagramFormat>();
	const [exportError, setExportError] = useState<string>();
	const error = exportError ?? renderError;
	const title = model.diagrams.find(({ id }) => id === diagramId)?.name ?? model.metadata.title;

	useEffect(() => {
		dialog.current?.showModal();
	}, []);

	async function exportAs(format: DiagramFormat) {
		setPending(format);
		setExportError(undefined);
		try {
			await saveDiagram(model, format, diagramId);
		} catch {
			setExportError(`The ${format.toUpperCase()} export could not be saved.`);
		} finally {
			setPending(undefined);
		}
	}

	return (
		<dialog
			ref={dialog}
			aria-labelledby="presentation-title"
			onClose={onClose}
			onKeyDown={(event) => event.stopPropagation()}
			className="fixed inset-0 m-auto h-[calc(100%-2rem)] max-h-none w-[calc(100%-2rem)] max-w-none overflow-hidden rounded-editor-dialog border border-editor-separator bg-editor-raised p-0 text-foreground shadow-editor-dialog backdrop:bg-black/50"
		>
			<div className="flex h-full flex-col">
				<header className="flex shrink-0 items-center gap-1 border-b border-editor-line px-3 py-2 sm:gap-4 sm:px-6 sm:py-4">
					<div className="min-w-0 flex-1">
						<h2 id="presentation-title" className="truncate text-editor-title3">
							{title}
						</h2>
					</div>
					{(["svg", "png"] as const).map((format) => (
						<button
							key={format}
							type="button"
							disabled={!image || pending != null}
							onClick={() => void exportAs(format)}
							className="flex shrink-0 items-center gap-1 rounded-editor-control px-2 py-3 text-editor-body hover:bg-editor-hover disabled:opacity-50 sm:gap-2 sm:px-3 sm:py-2"
						>
							<Download className="size-4" aria-hidden="true" />
							<span>
								<span className="sr-only sm:not-sr-only">Export </span>
								{format.toUpperCase()}
							</span>
						</button>
					))}
					<button
						type="button"
						aria-label="Exit presentation"
						title="Exit presentation (Esc)"
						className="shrink-0 rounded-md p-3 hover:bg-accent sm:p-2"
						onClick={() => dialog.current?.close()}
					>
						<X className="size-4" aria-hidden="true" />
					</button>
				</header>
				{error && (
					<p role="alert" className="px-4 py-2 text-editor-body text-editor-danger">
						{error}
					</p>
				)}
				<div className="grid min-h-0 flex-1 place-items-center overflow-hidden bg-editor-canvas p-8">
					{image ? (
						<img
							src={image.url}
							alt={`Diagram of ${title}`}
							className="h-full min-h-0 w-full object-contain"
						/>
					) : !error ? (
						<p role="status" className="text-editor-body text-muted-foreground">
							Loading…
						</p>
					) : null}
				</div>
			</div>
		</dialog>
	);
}
