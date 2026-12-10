import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useLocalStudyStore } from "@/stores/local-study-store";

export function LocalStudyControls() {
	const session = useLocalStudyStore((state) => state.session);
	const arm = useLocalStudyStore((state) => state.arm);
	const confirmExplanation = useLocalStudyStore((state) => state.confirmExplanation);
	const reset = useLocalStudyStore((state) => state.reset);
	const [showResult, setShowResult] = useState(false);

	return (
		<section aria-labelledby="local-study-title" className="space-y-2 border-t border-border pt-4">
			<h3 id="local-study-title" className="text-editor-footnote">
				Local study timer
			</h3>
			<p className="text-editor-caption text-muted-foreground">
				Time your first review. The timer stays in this app until you reset it or close the app.
				Nothing is sent or saved.
			</p>
			<p role="status" className="text-editor-caption">
				{session.phase === "armed" &&
					"Open an architecture starter or create a new model to begin."}
				{session.phase === "reviewing" && "Run STRIDE in the model you started with."}
				{session.phase === "ready" && "Explain one STRIDE finding, then confirm below."}
				{session.phase === "finished" &&
					(showResult
						? `Elapsed time: ${(session.elapsedMs / 1000).toFixed(1)} s`
						: "Timing complete.")}
			</p>
			<div className="flex flex-wrap gap-2">
				{session.phase === "off" && (
					<Button type="button" variant="secondary" onClick={arm}>
						Start local study
					</Button>
				)}
				{session.phase === "ready" && (
					<Button type="button" variant="secondary" onClick={confirmExplanation}>
						I explained a finding
					</Button>
				)}
				{session.phase === "finished" && !showResult && (
					<Button type="button" variant="secondary" onClick={() => setShowResult(true)}>
						Show elapsed time
					</Button>
				)}
				{session.phase !== "off" && (
					<Button
						type="button"
						variant="ghost"
						onClick={() => {
							setShowResult(false);
							reset();
						}}
					>
						Reset study
					</Button>
				)}
			</div>
		</section>
	);
}
