import { nextSequenceId } from "@/lib/sequence-views";
import { getActiveStores } from "@/stores/document-stores";
import { useModelStore } from "@/stores/model-store";

/** Add an empty sequence to the open model and show it. */
export function addSequence() {
	const { model, editSequenceDiagrams, selectSequence } = useModelStore.getState();
	if (!model) return;
	const id = nextSequenceId("sequence", model.diagrams);
	let number = 1;
	while (model.diagrams.some(({ name }) => name === `Sequence ${number}`)) number++;
	const added = editSequenceDiagrams([
		...model.diagrams,
		{
			id,
			name: `Sequence ${number}`,
			kind: "sequence",
			sequence: { participants: [], messages: [] },
		},
	]);
	if (!added) return;
	selectSequence(id);
	// An open interview would cover the new sequence.
	getActiveStores().interview.getState().hide();
}
