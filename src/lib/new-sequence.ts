import { nextSequenceId } from "@/lib/sequence-views";
import { useModelStore } from "@/stores/model-store";

/** Add an empty sequence to the open model and show it. */
export function addSequence() {
	const { model, editSequenceDiagrams, selectSequence } = useModelStore.getState();
	if (!model) return;
	const id = nextSequenceId("sequence", model.diagrams);
	const added = editSequenceDiagrams([
		...model.diagrams,
		{ id, name: "New sequence", kind: "sequence", sequence: { participants: [], messages: [] } },
	]);
	if (added) selectSequence(id);
}
