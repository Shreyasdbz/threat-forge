import { useEffect, useState } from "react";
import { renderDiagramSvg } from "@/lib/export/diagram-export";
import type { ThreatModel } from "@/types/threat-model";

/** The diagram as Present and exports draw it. A new model keeps the last drawing until its own is ready. */
export function useDiagramImage(model: ThreatModel, diagramId?: string) {
	const [image, setImage] = useState<string>();
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let cancelled = false;
		void renderDiagramSvg(model, diagramId)
			.then((svg) => {
				if (cancelled) return;
				setImage(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })));
				setFailed(false);
			})
			.catch(() => {
				if (cancelled) return;
				setImage(undefined);
				setFailed(true);
			});
		return () => {
			cancelled = true;
		};
	}, [model, diagramId]);

	useEffect(() => {
		if (image) return () => URL.revokeObjectURL(image);
	}, [image]);

	return { image, failed };
}
