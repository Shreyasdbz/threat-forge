import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
	effectiveInterviewBoundary,
	type InterviewAnswers,
	indexInterviewMembership,
	interviewElements,
	interviewExistingBoundaries,
	isInterviewElementAnswer,
} from "@/lib/interview-proposal";
import { reviewInterview } from "@/lib/interview-review";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useActiveStores } from "@/stores/document-stores";
import { type InterviewDraft, isResumable } from "@/stores/interview-store";
import { useUiStore } from "@/stores/ui-store";
import type { ThreatModel } from "@/types/threat-model";
import { InterviewReviewPanel } from "./interview-review-panel";

const STEPS = [
	"Scope and assets",
	"Actors and services",
	"Data stores",
	"Directional flows",
	"Trust boundaries",
	"Proposal",
];

/** Pressing a button can remove it, which drops focus to the page. */
function takeLostFocus(element: HTMLElement | null) {
	if (document.activeElement === document.body) element?.focus();
}

/** Removing a row removes this button too, so focus moves to the step's Add button. */
function RemoveButton({ label, onRemove }: { label: string; onRemove: () => void }) {
	return (
		<Button
			className="justify-self-start"
			variant="ghost"
			aria-label={label}
			onClick={(event) => {
				const add = event.currentTarget
					.closest("fieldset")
					?.parentElement?.querySelector<HTMLElement>("[data-interview-add]");
				onRemove();
				requestAnimationFrame(() => takeLostFocus(add ?? null));
			}}
		>
			Remove
		</Button>
	);
}

export function InterviewControl() {
	const { interview } = useActiveStores();
	const button = useRef<HTMLButtonElement>(null);
	useEffect(
		() =>
			interview.subscribe((state, previous) => {
				if (previous.visible && !state.visible) {
					requestAnimationFrame(() => takeLostFocus(button.current));
				}
			}),
		[interview],
	);
	const visible = useStore(interview, (state) => state.visible);
	const resumable = useStore(interview, isResumable);
	const { start, hide } = interview.getState();
	return (
		<div className="flex h-10 shrink-0 items-center border-b border-editor-line pr-2 @max-xl/main:grow @max-xl/main:pl-2">
			<Button
				ref={button}
				variant="outline"
				size="sm"
				className="aria-pressed:bg-muted dark:aria-pressed:bg-muted"
				aria-pressed={visible}
				onClick={visible ? hide : start}
			>
				{resumable && !visible ? "Resume interview" : "Guided interview"}
			</Button>
		</div>
	);
}

export function InterviewWorkspace({ children }: { children: ReactNode }) {
	const stores = useActiveStores();
	const { interview, model: modelStore } = stores;
	const draft = useStore(interview, (state) => (state.visible ? state.draft : null));
	const applied = useStore(interview, (state) => state.visible && state.applied);
	const model = useStore(modelStore, (state) => state.model);
	const { update, hide, discard } = interview.getState();
	const formId = useId();
	const documentId = useDocumentRegistry((state) => state.activeDocumentId);
	const showing = (!!draft || applied) && !!model;
	const advance = () =>
		update((state) => ({
			...state,
			step: state.step + 1,
			review: state.step === STEPS.length - 2 ? reviewInterview(stores, state.answers) : null,
		}));
	return (
		<div className="relative h-full">
			<div className={showing ? "invisible h-full" : "h-full"} inert={showing}>
				{children}
			</div>
			{applied && (
				<section
					aria-label="Interview additions applied"
					className="absolute inset-0 space-y-4 overflow-auto bg-editor-surface p-6"
				>
					<h2 ref={takeLostFocus} tabIndex={-1} className="text-editor-title3 outline-none">
						Interview additions applied
					</h2>
					<p className="text-editor-body">One undo removes them all.</p>
					<div className="flex flex-wrap gap-2">
						<Button variant="outline" onClick={discard}>
							Done
						</Button>
						<Button
							onClick={() => {
								discard();
								modelStore.getState().selectSequence(null);
								useUiStore.getState().openRightPanel("threats");
								requestAnimationFrame(() =>
									document.querySelector<HTMLButtonElement>('[data-testid="tab-threats"]')?.focus(),
								);
							}}
						>
							View threats
						</Button>
					</div>
				</section>
			)}
			{draft && model && (
				<section
					aria-label="Guided interview"
					className="absolute inset-0 overflow-auto bg-editor-surface p-6"
				>
					<div className="mx-auto max-w-2xl space-y-4">
						<div className="flex flex-wrap items-start justify-between gap-2">
							<div>
								<p className="text-editor-caption text-muted-foreground">
									Guided interview · {draft.step + 1} of {STEPS.length}
								</p>
								<h2
									key={draft.step}
									ref={takeLostFocus}
									tabIndex={-1}
									className="text-editor-title3 outline-none"
								>
									{STEPS[draft.step]}
								</h2>
							</div>
							<Button size="sm" variant="outline" onClick={hide}>
								Close
							</Button>
						</div>
						{draft.step === 0 && (
							<p className="text-editor-caption text-muted-foreground">
								Answers stay in this tab and aren't saved to the file. They're lost if you discard
								them, reload or close the tab.
							</p>
						)}
						{draft.step === STEPS.length - 1 ? (
							<InterviewReviewPanel key={draft.review?.documentId} stores={stores} draft={draft} />
						) : (
							<form
								key={documentId}
								id={formId}
								noValidate
								onSubmit={(event) => {
									event.preventDefault();
									const form = event.currentTarget;
									if (form.checkValidity()) advance();
									else form.querySelector<HTMLElement>("input:invalid, select:invalid")?.focus();
								}}
							>
								<Questions model={model} draft={draft} update={update} />
							</form>
						)}
						<div className="flex flex-wrap items-center gap-2 border-t border-editor-line pt-3">
							<Button variant="ghost" onClick={discard}>
								Discard
							</Button>
							<div className="flex-1" />
							<Button
								variant="outline"
								disabled={draft.step === 0}
								onClick={() =>
									update((state) => ({ ...state, step: state.step - 1, review: null }))
								}
							>
								Back
							</Button>
							{draft.step < STEPS.length - 1 && (
								<>
									<Button variant="ghost" onClick={advance}>
										Skip
									</Button>
									<Button type="submit" form={formId}>
										{draft.step === STEPS.length - 2 ? "Review" : "Continue"}
									</Button>
								</>
							)}
						</div>
					</div>
				</section>
			)}
		</div>
	);
}

/** `missing` says what an unfilled field needs. It shows once the form has been checked. */
function Field({
	label,
	missing,
	children,
}: {
	label: string;
	missing?: string;
	children: (
		id: string,
		check: {
			ref: (field: HTMLInputElement | HTMLSelectElement | null) => void;
			required: true;
			"aria-invalid": boolean;
			"aria-describedby"?: string;
		},
	) => ReactNode;
}) {
	const id = useId();
	const [checked, setChecked] = useState(false);
	const error = checked ? missing : undefined;
	return (
		<div className="grid gap-1 text-editor-caption" onInvalidCapture={() => setChecked(true)}>
			<label htmlFor={id}>{label}</label>
			{children(id, {
				ref: (field) => field?.setCustomValidity(missing ?? ""),
				required: true,
				"aria-invalid": !!error,
				"aria-describedby": error && `${id}-error`,
			})}
			{error && (
				<p id={`${id}-error`} className="text-editor-danger">
					{error}
				</p>
			)}
		</div>
	);
}

function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
	return (
		<Field label="Name" missing={value.trim() ? undefined : "Enter a name."}>
			{(id, check) => (
				<Input
					id={id}
					{...check}
					value={value}
					onChange={(event) => onChange(event.target.value)}
				/>
			)}
		</Field>
	);
}

function Questions({
	model,
	draft,
	update,
}: {
	model: ThreatModel;
	draft: InterviewDraft;
	update: (change: (draft: InterviewDraft) => InterviewDraft) => void;
}) {
	const { answers, step } = draft;
	function edit<K extends keyof InterviewAnswers>(
		key: K,
		mutate: (value: InterviewAnswers[K]) => InterviewAnswers[K],
	) {
		update((state) => ({
			...state,
			answers: { ...state.answers, [key]: mutate(state.answers[key]) },
		}));
	}
	function add<K extends "elements" | "flows" | "boundaries">(
		key: K,
		row: InterviewAnswers[K][number],
	) {
		update((state) => ({
			...state,
			nextKey: state.nextKey + 1,
			answers: { ...state.answers, [key]: [...state.answers[key], { ...row, key: state.nextKey }] },
		}));
	}
	const endpoints = interviewElements(model, answers);
	const membershipByRef = indexInterviewMembership(answers.elements);
	function assignBoundary(ref: string, boundary: number | undefined) {
		edit("elements", (items) => {
			const { answer, direct } = indexInterviewMembership(items).get(ref) ?? {};
			const entry =
				answer && (boundary !== undefined || answer.boundary !== undefined) ? answer : direct;
			if (entry) {
				return items.flatMap((item) => {
					if (item !== entry) return [item];
					if (isInterviewElementAnswer(item)) return [{ ...item, boundary }];
					return boundary === undefined ? [] : [{ ...item, boundary }];
				});
			}
			const existing = model.elements.find(({ id }) => ref === `existing:${id}`);
			return existing && boundary !== undefined
				? [...items, { existing: existing.id, boundary }]
				: items;
		});
	}
	function removeBoundary(key: number) {
		update((state) => ({
			...state,
			answers: {
				...state.answers,
				boundaries: state.answers.boundaries.filter((row) => row.key !== key),
				elements: state.answers.elements.flatMap((entry) => {
					if (entry.boundary !== key) return [entry];
					return isInterviewElementAnswer(entry) ? [{ ...entry, boundary: undefined }] : [];
				}),
			},
		}));
	}
	if (step === 0)
		return (
			<div className="grid gap-3">
				<Field label="What system are you modeling?">
					{(id) => (
						<Input
							id={id}
							value={answers.scope}
							onChange={(event) => edit("scope", () => event.target.value)}
						/>
					)}
				</Field>
				<Field label="Which assets need protection?">
					{(id) => (
						<Input
							id={id}
							value={answers.assets}
							onChange={(event) => edit("assets", () => event.target.value)}
						/>
					)}
				</Field>
			</div>
		);
	if (step === 1 || step === 2) {
		const stores = step === 2;
		const rows = answers.elements
			.filter(isInterviewElementAnswer)
			.filter(({ role }) => (role === "data_store") === stores);
		return (
			<div className="space-y-3">
				<p className="text-editor-body">
					{stores
						? "Where is data stored?"
						: "Who uses the system, and which services handle their requests?"}
				</p>
				{rows.map((row, index) => {
					const label = stores ? `Store ${index + 1}` : `Actor or service ${index + 1}`;
					const change = (patch: Partial<typeof row>) =>
						edit("elements", (items) =>
							items.map((item) =>
								isInterviewElementAnswer(item) && item.key === row.key
									? { ...item, ...patch }
									: item,
							),
						);
					return (
						<fieldset key={row.key} className="grid gap-2 border-t border-editor-line pt-2">
							<legend className="pr-2 text-editor-headline">{label}</legend>
							<Field label="Create or reuse">
								{(id) => (
									<NativeSelect
										id={id}
										value={row.reuse}
										onChange={(event) => change({ reuse: event.target.value })}
									>
										<option value="">Create a new element</option>
										{model.elements.map(({ id, name }) => {
											const usedBy = membershipByRef.get(`existing:${id}`)?.answer;
											return (
												<option
													key={id}
													value={id}
													disabled={usedBy !== undefined && usedBy.key !== row.key}
												>
													Reuse {name}
												</option>
											);
										})}
									</NativeSelect>
								)}
							</Field>
							{!row.reuse && (
								<>
									<NameField value={row.name} onChange={(name) => change({ name })} />
									{!stores && (
										<Field label="Role">
											{(id) => (
												<NativeSelect
													id={id}
													value={row.role}
													onChange={(event) =>
														change({
															role:
																event.target.value === "process" ? "process" : "external_entity",
														})
													}
												>
													<option value="external_entity">Actor</option>
													<option value="process">Service</option>
												</NativeSelect>
											)}
										</Field>
									)}
								</>
							)}
							<RemoveButton
								label={`Remove ${label.toLowerCase()}`}
								onRemove={() =>
									edit("elements", (items) =>
										items.filter((item) => !isInterviewElementAnswer(item) || item.key !== row.key),
									)
								}
							/>
						</fieldset>
					);
				})}
				<Button
					data-interview-add
					variant="outline"
					onClick={() =>
						add("elements", {
							key: 0,
							name: "",
							reuse: "",
							role: stores ? "data_store" : "external_entity",
						})
					}
				>
					{stores ? "Add data store" : "Add actor or service"}
				</Button>
			</div>
		);
	}
	if (step === 3)
		return (
			<div className="space-y-3">
				<p className="text-editor-body">What data moves, and in which direction?</p>
				{answers.flows.map((row, index) => {
					const change = (patch: Partial<typeof row>) =>
						edit("flows", (items) =>
							items.map((item) => (item.key === row.key ? { ...item, ...patch } : item)),
						);
					return (
						<fieldset key={row.key} className="grid gap-2 border-t border-editor-line pt-2">
							<legend className="pr-2 text-editor-headline">Flow {index + 1}</legend>
							<NameField value={row.name} onChange={(name) => change({ name })} />
							{(["from", "to"] as const).map((end) => (
								<Field
									key={end}
									label={end === "from" ? "Source" : "Destination"}
									missing={
										endpoints.some(({ ref }) => ref === row[end]) ? undefined : "Choose an element."
									}
								>
									{(id, check) => (
										<NativeSelect
											id={id}
											{...check}
											value={row[end]}
											onChange={(event) => change({ [end]: event.target.value })}
										>
											<option value="">Choose an element</option>
											{endpoints.map(({ ref, name }) => (
												<option key={ref} value={ref}>
													{name}
												</option>
											))}
										</NativeSelect>
									)}
								</Field>
							))}
							<Field label="Data carried (comma separated)">
								{(id) => (
									<Input
										id={id}
										value={row.data}
										onChange={(event) => change({ data: event.target.value })}
									/>
								)}
							</Field>
							<RemoveButton
								label={`Remove flow ${index + 1}`}
								onRemove={() =>
									edit("flows", (items) => items.filter(({ key }) => key !== row.key))
								}
							/>
						</fieldset>
					);
				})}
				<Button
					data-interview-add
					variant="outline"
					onClick={() => add("flows", { key: 0, from: "", to: "", name: "", data: "" })}
				>
					Add flow
				</Button>
			</div>
		);
	if (step === 4) {
		const { boundaries } = answers;
		const existingBoundaries = interviewExistingBoundaries(model);
		return (
			<div className="space-y-3">
				<p className="text-editor-body">
					Which elements share a trust boundary? Flows between members and non-members cross it.
				</p>
				{boundaries.map((row, index) => {
					return (
						<fieldset key={row.key} className="grid gap-2 border-t border-editor-line pt-2">
							<legend className="pr-2 text-editor-headline">Boundary {index + 1}</legend>
							<NameField
								value={row.name}
								onChange={(name) =>
									edit("boundaries", (items) =>
										items.map((item) => (item.key === row.key ? { ...item, name } : item)),
									)
								}
							/>
							<RemoveButton
								label={`Remove boundary ${index + 1}`}
								onRemove={() => removeBoundary(row.key)}
							/>
						</fieldset>
					);
				})}
				<Button
					data-interview-add
					variant="outline"
					onClick={() => add("boundaries", { key: 0, name: "" })}
				>
					Add boundary
				</Button>
				{boundaries.length > 0 && (
					<fieldset className="grid gap-2 border-t border-editor-line pt-2">
						<legend className="pr-2 text-editor-headline">Boundary membership</legend>
						{endpoints.map(({ ref, name }) => {
							const membership = membershipByRef.get(ref);
							const hasOverride = membership?.direct && membership.answer?.boundary !== undefined;
							const owner = existingBoundaries.get(ref);
							if (owner !== undefined) {
								return (
									<p key={ref} className="text-editor-caption">
										{name} stays in {owner}.
									</p>
								);
							}
							return (
								<Field key={ref} label={`Boundary for ${name}`}>
									{(id) => (
										<NativeSelect
											id={id}
											value={effectiveInterviewBoundary(membership) ?? ""}
											onChange={(event) =>
												assignBoundary(
													ref,
													event.target.value ? Number(event.target.value) : undefined,
												)
											}
										>
											<option value="">
												{hasOverride ? "Use direct assignment" : "No boundary"}
											</option>
											{boundaries.map(({ key, name }, index) => (
												<option key={key} value={key}>
													{name.trim() || `Boundary ${index + 1}`}
												</option>
											))}
										</NativeSelect>
									)}
								</Field>
							);
						})}
					</fieldset>
				)}
			</div>
		);
	}
	return null;
}
