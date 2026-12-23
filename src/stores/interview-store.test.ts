import { expect, it } from "vitest";
import { buildInterviewProposal } from "@/lib/interview-proposal";
import { readThreatModelText } from "@/lib/thf-validation";
import fixture from "../../tests/fixtures/thf/v1.1-sequence.thf?raw";
import { createDocumentStores } from "./document-stores";
import { createInterviewStore, isResumable } from "./interview-store";

it("resumes unfinished answers but never a completion notice", () => {
	const interview = createInterviewStore();
	const { start, update, hide, complete } = interview.getState();
	start();
	update((draft) => ({ ...draft, answers: { ...draft.answers, scope: "Checkout" } }));
	hide();
	expect(isResumable(interview.getState())).toBe(true);
	start();
	expect(interview.getState().draft?.answers.scope).toBe("Checkout");
	complete();
	expect(isResumable(interview.getState())).toBe(false);
	hide();
	expect(interview.getState().applied).toBe(false);
	start();
	expect(interview.getState().draft?.answers.scope).toBe("");
});

it("maps explicit reuse and new elements deterministically without writing the graph", () => {
	const { model, interview, history } = createDocumentStores();
	const before = readThreatModelText(fixture);
	model.getState().setModel(before, null);
	interview.getState().start();
	interview.getState().update((state) => ({
		...state,
		answers: {
			...state.answers,
			elements: [
				{ key: 1, role: "external_entity", name: "", reuse: "customer" },
				{ key: 2, role: "process", name: " Checkout ", reuse: "", boundary: 4 },
			],
			flows: [
				{ key: 3, name: "Order", from: "existing:customer", to: "answer:2", data: "order, ID" },
			],
			boundaries: [{ key: 4, name: "Orders" }],
		},
	}));
	const draft = interview.getState().draft;
	if (!draft) throw new Error("Missing interview");
	const proposal = buildInterviewProposal(before, draft.answers);
	expect(proposal).toEqual(buildInterviewProposal(before, draft.answers));
	expect(proposal.changes).toMatchObject([
		{ kind: "element", key: "element-2", value: { name: "Checkout" }, requires: [] },
		{
			kind: "flow",
			value: { from: "customer", to: "interview-element-2-1", data: ["order", "ID"] },
			requires: ["element-2"],
		},
		{ kind: "boundary", value: { contains: ["interview-element-2-1"] }, requires: ["element-2"] },
	]);
	expect(proposal.gaps).toEqual(["System scope", "Assets", "Data stores"]);
	expect(model.getState().model).toBe(before);
	expect(history.getState().past).toEqual([]);
});

it("proposes boundaries with remaining valid members when a reference is no longer available", () => {
	const model = readThreatModelText(fixture);
	const proposal = buildInterviewProposal(model, {
		scope: "",
		assets: "",
		elements: [
			{ key: 3, role: "process", name: "", reuse: "missing", boundary: 1 },
			{ key: 4, role: "process", name: "", reuse: "checkout", boundary: 1 },
			{ key: 5, role: "process", name: "", reuse: "removed", boundary: 2 },
		],
		flows: [],
		boundaries: [
			{ key: 1, name: "Internal" },
			{ key: 2, name: "Empty" },
		],
	});
	expect(proposal.changes).toMatchObject([
		{ kind: "boundary", value: { name: "Internal", contains: ["checkout"] }, requires: [] },
	]);
	expect(proposal.gaps).toContain("A boundary needs a name and valid members.");
	expect(proposal.gaps).toContain("Boundary “Internal” has unavailable members.");
});

it("maps a retained boundary selection to the reused element without a create dependency", () => {
	const model = readThreatModelText(fixture);
	const proposal = buildInterviewProposal(model, {
		scope: "",
		assets: "",
		elements: [
			{ key: 1, role: "process", name: "Billing", reuse: "checkout", boundary: 2 },
			{ key: 3, role: "external_entity", name: "", reuse: "customer", boundary: 2 },
		],
		flows: [],
		boundaries: [{ key: 2, name: "Internal" }],
	});
	expect(proposal.changes).toMatchObject([
		{
			kind: "boundary",
			value: { name: "Internal", contains: ["checkout", "customer"] },
			requires: [],
		},
	]);
});
