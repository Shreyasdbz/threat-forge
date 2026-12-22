import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useDiagramImage } from "@/hooks/use-diagram-image";
import { moveSequenceRow, nextSequenceId, type SequenceDiagram } from "@/lib/sequence-views";
import { useActiveStores } from "@/stores/document-stores";
import type {
	SequenceMessage,
	SequenceParticipant,
	SequenceView,
	ThreatModel,
} from "@/types/threat-model";

/** The drawing's text is 13 to 14 px at full size. */
const MIN_SCALE = 0.7;

interface SequenceEditorProps {
	diagram: SequenceDiagram;
	model: ThreatModel;
	onChange: (diagram: SequenceDiagram) => void;
	onDelete: () => void;
	onOpenFlow: (id: string) => void;
}

export function SequenceEditor({
	diagram,
	model,
	onChange,
	onDelete,
	onOpenFlow,
}: SequenceEditorProps) {
	const { participants, messages } = diagram.sequence;
	const elements = new Map(model.elements.map((element) => [element.id, element.name]));
	const unused = model.elements.filter(
		(element) =>
			element.type !== "text" && !participants.some((row) => row.element_id === element.id),
	);
	const update = (change: Partial<SequenceView>) =>
		onChange({ ...diagram, sequence: { ...diagram.sequence, ...change } });
	const nameOf = (id: string) => {
		const participant = participants.find((row) => row.id === id);
		return participant && (elements.get(participant.element_id) ?? participant.element_id);
	};

	return (
		<section aria-label="Sequence editor" className="flex h-full flex-col bg-editor-canvas">
			<SequenceDrawing diagram={diagram} model={model} />
			<div className="@container/sequence min-h-0 flex-1 overflow-auto px-4 py-6">
				<div className="mx-auto grid max-w-5xl gap-6">
					<header className="flex flex-wrap items-end justify-between gap-2">
						<Field label="Name">
							{(id) => (
								<CommitInput
									id={id}
									value={diagram.name}
									onCommit={(name) => {
										if (name.trim()) onChange({ ...diagram, name: name.trim() });
									}}
								/>
							)}
						</Field>
						<Button variant="outline" size="sm" onClick={onDelete}>
							Delete sequence
						</Button>
					</header>
					<section aria-labelledby="sequence-lifelines">
						<h2 tabIndex={-1} id="sequence-lifelines" className="mb-2 text-editor-headline">
							Lifelines
						</h2>
						<ol className="divide-y divide-editor-line border-y border-editor-line">
							{participants.map((participant, index) => (
								<li
									key={participant.id}
									className="flex min-h-editor-row flex-wrap items-center justify-between gap-2 py-1"
								>
									<span>
										{index + 1}. {nameOf(participant.id)}
									</span>
									<RowActions
										label={nameOf(participant.id) ?? participant.id}
										index={index}
										size={participants.length}
										onMove={(offset) =>
											update({ participants: moveSequenceRow(participants, index, offset) })
										}
										onRemove={() =>
											update({
												participants: participants.filter((row) => row.id !== participant.id),
											})
										}
										removeDisabled={messages.some(
											(row) => row.from === participant.id || row.to === participant.id,
										)}
									/>
								</li>
							))}
						</ol>
						<NativeSelect
							data-sequence-add
							className="mt-2"
							aria-label="Add lifeline"
							value=""
							disabled={!unused.length}
							onChange={(event) => {
								const element_id = event.target.value;
								if (element_id)
									update({
										participants: [
											...participants,
											{ id: nextSequenceId("lifeline", participants), element_id },
										],
									});
							}}
						>
							<option value="">Add lifeline</option>
							{unused.map((element) => (
								<option key={element.id} value={element.id}>
									{element.name}
								</option>
							))}
						</NativeSelect>
					</section>
					<section aria-labelledby="sequence-messages">
						<h2 id="sequence-messages" className="mb-2 text-editor-headline">
							Messages
						</h2>
						<ol className="divide-y divide-editor-line border-y border-editor-line">
							{messages.map((message, index) => (
								<li
									key={message.id}
									className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 py-2 @min-[42rem]/sequence:grid-cols-[auto_minmax(0,1fr)_auto]"
								>
									<span className="w-4 self-start text-editor-caption tabular-nums">
										{index + 1}.
									</span>
									<MessageFields
										message={message}
										index={index}
										participants={participants}
										nameOf={nameOf}
										model={model}
										onOpenFlow={onOpenFlow}
										onChange={(edited) =>
											update({
												messages: messages.map((row) => (row.id === message.id ? edited : row)),
											})
										}
									/>
									<RowActions
										// Level with the first row of fields, below their labels.
										className="@min-[42rem]/sequence:mt-5.5"
										label={`message ${index + 1}`}
										index={index}
										size={messages.length}
										onMove={(offset) =>
											update({ messages: moveSequenceRow(messages, index, offset) })
										}
										onRemove={() =>
											update({ messages: messages.filter((row) => row.id !== message.id) })
										}
									/>
								</li>
							))}
						</ol>
						<Button
							data-sequence-add
							className="mt-2"
							variant="outline"
							size="sm"
							disabled={!participants.length}
							onClick={() => {
								const first = participants[0];
								if (!first) return;
								update({
									messages: [
										...messages,
										{
											id: nextSequenceId("message", messages),
											from: first.id,
											to: (participants[1] ?? first).id,
											label: "New message",
										},
									],
								});
							}}
						>
							Add message
						</Button>
					</section>
				</div>
			</div>
		</section>
	);
}

function SequenceDrawing({ diagram, model }: { diagram: SequenceDiagram; model: ThreatModel }) {
	const { image, error } = useDiagramImage(model, diagram.id);
	const empty = !diagram.sequence.participants.length;
	return (
		<section
			aria-label="Sequence diagram"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable area needs keyboard access
			tabIndex={0}
			className="flex h-2/5 shrink-0 overflow-auto border-b border-editor-line focus-visible:-outline-offset-2"
		>
			{image && !empty ? (
				<img
					src={image.url}
					width={image.width}
					alt={`Diagram of ${diagram.name}`}
					// Shrinks to fit until its text would be too small to read, then scrolls.
					style={{ maxWidth: `max(100%, ${image.width * MIN_SCALE}px)` }}
					className="m-auto h-auto shrink-0 dark:hue-rotate-180 dark:invert-90"
				/>
			) : (
				<p
					role={error && !empty ? "alert" : "status"}
					className="m-auto px-4 text-editor-body text-muted-foreground"
				>
					{empty ? "Add a lifeline to start." : (error ?? "Loading…")}
				</p>
			)}
		</section>
	);
}

function MessageFields({
	message,
	index,
	participants,
	nameOf,
	model,
	onChange,
	onOpenFlow,
}: {
	message: SequenceMessage;
	index: number;
	participants: SequenceParticipant[];
	nameOf: (id: string) => string | undefined;
	model: ThreatModel;
	onChange: (message: SequenceMessage) => void;
	onOpenFlow: (id: string) => void;
}) {
	const elementOf = (id: string) =>
		participants.find((participant) => participant.id === id)?.element_id;
	const matchingFlows = model.data_flows.filter(
		(flow) => flow.from === elementOf(message.from) && flow.to === elementOf(message.to),
	);
	const choices = participants.map(({ id }) => (
		<option key={id} value={id}>
			{nameOf(id)}
		</option>
	));
	return (
		<fieldset
			aria-label={`Message ${index + 1}`}
			className="grid min-w-0 grid-cols-2 items-end gap-2 @min-[42rem]/sequence:grid-cols-[1.3fr_1fr_1fr_1fr]"
		>
			<Field label="Label">
				{(id) => (
					<CommitInput
						id={id}
						value={message.label}
						onCommit={(label) => onChange({ ...message, label })}
					/>
				)}
			</Field>
			<Field label="Flow">
				{(id) => (
					<NativeSelect
						className="h-editor-control rounded-editor-control"
						id={id}
						value={message.flow_id ?? ""}
						onChange={(event) => {
							const { flow_id: _previous, ...rest } = message;
							const id = event.target.value;
							onChange(id ? { ...rest, flow_id: id } : rest);
						}}
					>
						<option value="">None</option>
						{matchingFlows.map((flow) => (
							<option key={flow.id} value={flow.id}>
								{flow.name ? `${flow.name} (${flow.id})` : flow.id}
							</option>
						))}
					</NativeSelect>
				)}
			</Field>
			{(["from", "to"] as const).map((end) => (
				<Field key={end} label={end === "from" ? "From" : "To"}>
					{(id) => (
						<NativeSelect
							id={id}
							value={message[end]}
							disabled={!!message.flow_id}
							onChange={(event) => onChange({ ...message, [end]: event.target.value })}
						>
							{choices}
						</NativeSelect>
					)}
				</Field>
			))}
			{message.flow_id && (
				<Button
					variant="ghost"
					size="sm"
					className="col-span-full justify-self-start"
					onClick={() => {
						if (message.flow_id) onOpenFlow(message.flow_id);
					}}
				>
					Show flow
				</Button>
			)}
		</fieldset>
	);
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
	const id = useId();
	return (
		<label htmlFor={id} className="grid min-w-0 gap-1 text-editor-caption">
			{label}
			{children(id)}
		</label>
	);
}

function CommitInput({
	id,
	value,
	onCommit,
}: {
	id: string;
	value: string;
	onCommit: (value: string) => void;
}) {
	const { pendingDrafts } = useActiveStores();
	const draftId = useId();
	const input = useRef<HTMLInputElement>(null);
	// Apply undo and redo without replacing the field that Save just refocused.
	useLayoutEffect(() => {
		if (input.current && input.current.value !== value) input.current.value = value;
		return () => {
			pendingDrafts.delete(draftId);
		};
	}, [value, draftId, pendingDrafts]);
	return (
		<Input
			id={id}
			className="h-editor-control rounded-editor-control"
			data-commit-on-save
			ref={input}
			defaultValue={value}
			onChange={(event) => {
				if (event.target.value === value) pendingDrafts.delete(draftId);
				else pendingDrafts.add(draftId);
			}}
			onBlur={(event) => {
				pendingDrafts.delete(draftId);
				if (event.target.value !== value) onCommit(event.target.value);
			}}
			onKeyDown={(event) => {
				if (event.key === "Enter") event.currentTarget.blur();
			}}
		/>
	);
}

function RowActions({
	label,
	index,
	size,
	onMove,
	onRemove,
	removeDisabled,
	className = "",
}: {
	className?: string;
	label: string;
	index: number;
	size: number;
	onMove: (offset: -1 | 1) => void;
	onRemove: () => void;
	removeDisabled?: boolean;
}) {
	/** Moving a row to either end disables the button that moved it, so its opposite takes focus. */
	const move = (button: HTMLButtonElement, offset: -1 | 1) => {
		onMove(offset);
		requestAnimationFrame(() => {
			const next = button.disabled
				? button.parentElement?.querySelector<HTMLElement>("button:enabled")
				: button;
			next?.focus();
		});
	};
	/** A legacy text lifeline can leave both Remove and Add disabled. */
	const remove = (button: HTMLButtonElement) => {
		const row = button.closest("li");
		const neighbor = row?.nextElementSibling ?? row?.previousElementSibling;
		const section = button.closest("section");
		onRemove();
		requestAnimationFrame(() => {
			const next =
				neighbor?.querySelector<HTMLElement>("[data-sequence-remove]:enabled") ??
				section?.querySelector<HTMLElement>("[data-sequence-add]:enabled") ??
				neighbor?.querySelector<HTMLElement>("button:enabled") ??
				section?.querySelector("h2");
			next?.focus();
		});
	};
	return (
		<div
			className={`col-start-2 flex flex-wrap gap-1 @min-[42rem]/sequence:col-start-auto ${className}`}
		>
			<Button
				variant="ghost"
				size="sm"
				aria-label={`Move ${label} up`}
				disabled={index === 0}
				onClick={(event) => move(event.currentTarget, -1)}
			>
				↑
			</Button>
			<Button
				variant="ghost"
				size="sm"
				aria-label={`Move ${label} down`}
				disabled={index === size - 1}
				onClick={(event) => move(event.currentTarget, 1)}
			>
				↓
			</Button>
			<Button
				data-sequence-remove
				variant="ghost"
				size="sm"
				aria-label={`Remove ${label}`}
				disabled={removeDisabled}
				onClick={(event) => remove(event.currentTarget)}
			>
				Remove
			</Button>
		</div>
	);
}
