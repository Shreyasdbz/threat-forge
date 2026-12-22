import { useEffect, useState } from "react";
import { diagramFailureReason, renderDiagramSvg } from "@/lib/export/diagram-export";
import type { ThreatModel } from "@/types/threat-model";

/** The diagram as Present and exports draw it. A new model keeps the last drawing until its own is ready. */
export function useDiagramImage(model: ThreatModel, diagramId?: string) {
	const [image, setImage] = useState<{ url: string; width: number }>();
	const [error, setError] = useState<string>();

	useEffect(() => {
		let cancelled = false;
		void renderDiagramSvg(model, diagramId)
			.then((svg) => {
				if (cancelled) return;
				setImage({
					url: URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })),
					// The renderer shrinks large drawings, so the view box holds the full-size width.
					width: Number(svg.match(/viewBox="\S+ \S+ (\S+)/)?.[1]),
				});
				setError(undefined);
			})
			.catch((cause) => {
				if (cancelled) return;
				setImage(undefined);
				setError(diagramFailureReason(cause) ?? "The diagram could not be rendered.");
			});
		return () => {
			cancelled = true;
		};
	}, [model, diagramId]);

	useEffect(() => {
		if (image) return () => URL.revokeObjectURL(image.url);
	}, [image]);

	return { image, error };
}
