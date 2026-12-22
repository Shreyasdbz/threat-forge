import { YAMLException } from "js-yaml";
import { loadThfYaml, narrowThreatModel, parseThreatModelYaml } from "@/lib/thf-yaml";
import type { ThreatModel } from "@/types/threat-model";

/**
 * Browser read-path validation for `.thf` documents.
 *
 * This is the TypeScript mirror of the desktop reader `read_threat_model`
 * (`src-tauri/src/file_io/reader.rs`). The two must not be able to disagree silently about what
 * counts as a valid document; the shared fixture corpus enforces that. Every invalid fixture in
 * `tests/fixtures/thf/invalid/` that `read_threat_model` rejects must be rejected here with a
 * corresponding class, and every valid fixture it accepts must be accepted here. The per-fixture
 * manifest lives in `src/lib/thf-validation.test.ts`; the Rust counterpart is
 * `invalid_fixtures_are_rejected_with_the_expected_error` in
 * `src-tauri/src/file_io/fixtures_test.rs`. When a new reader rule and its fixture land, the
 * manifest turns a not-yet-mirrored fixture into a failing test, forcing this module to grow in
 * lockstep — the anti-staleness mechanism, not a frozen rule list. The architecture rules from #57
 * (`#123`) were added this way: duplicate IDs in `layers`/`groups`/`relationships`, group and
 * relationship namespace collisions, `element.layer`/`element.group`/`group.parent` and
 * relationship-endpoint references, and iterative group-cycle detection.
 *
 * Two intentional, documented differences from the desktop reader remain (see
 * `docs/knowledge/file-format.md`):
 *
 * - Message parity is byte-identical only for the content-determined classes
 *   (`unsupported-version`, `duplicate-id`, `invalid-reference`, `circular-group-nesting`), whose
 *   desktop `Display` strings carry no filesystem path or parser text. For `parse` and
 *   `missing-section` the desktop message embeds a path and `serde_yaml` internals that do not
 *   exist in the browser, so parity there is class-level with an actionable, path-free,
 *   secret-free message.
 * - Shape narrowing is skeleton-depth: it verifies the version, metadata, and the entry fields the
 *   semantic checks read (an `id` per collection entry, flow/relationship endpoints, layer/group
 *   membership, group parents, boundary members, threat references). Unknown fields are tolerated,
 *   matching serde's non-`deny_unknown_fields` behavior.
 */

const SUPPORTED_VERSIONS: readonly string[] = ["1.0", "1.1"];

/** A path-free, parser-free message for a document `js-yaml` could not parse at all. */
const PARSE_MESSAGE = "This is not a valid Threat Forge file.";

export type ThfValidationErrorKind =
	| "parse"
	| "missing-section"
	| "unsupported-version"
	| "duplicate-id"
	| "invalid-reference"
	| "invalid-sequence"
	| "circular-group-nesting";

/**
 * A read-path rejection carrying the class the corpus contract test asserts against `reader.rs`.
 * The `message` is always safe to show the user: no filesystem path, no parser internals, no
 * secrets.
 */
export class ThfValidationError extends Error {
	readonly kind: ThfValidationErrorKind;

	constructor(kind: ThfValidationErrorKind, message: string) {
		super(message);
		this.name = "ThfValidationError";
		this.kind = kind;
	}
}

/**
 * Parse and validate `.thf` text the way the desktop reader does: parse, check a text version, narrow
 * the shape, then run the reference checks. Returns the parsed object unchanged (unknown fields intact) or
 * throws a `ThfValidationError`.
 *
 * This is the single browser read entry point, used by both `BrowserFileAdapter.openThreatModel`
 * and the corpus contract test so a divergence surfaces in one place.
 */
export function readThreatModelText(text: string): ThreatModel {
	let model: ThreatModel;
	try {
		const document = loadThfYaml(text);
		// Before the rest is read: another version may differ anywhere else.
		const version = (document as { version?: unknown } | null | undefined)?.version;
		if (typeof version === "string") validateThreatModelVersion(version);
		model = narrowThreatModel(document);
	} catch (err) {
		if (err instanceof ThfValidationError) throw err;
		if (err instanceof YAMLException) {
			throw new ThfValidationError("parse", PARSE_MESSAGE);
		}
		// A shape-narrowing failure. `narrowThreatModel` already produced a user-safe, path-free
		// message (missing `metadata`, a non-list section, or a malformed date).
		throw new ThfValidationError(
			"missing-section",
			err instanceof Error ? err.message : PARSE_MESSAGE,
		);
	}

	return validateThreatModel(model);
}

/**
 * Run the desktop reader's semantic checks against an already shape-narrowed model, in
 * `read_threat_model` order: version exact-match, then duplicate IDs and reference integrity.
 * Returns the same object (unknown fields intact — never a reconstructed copy) or throws.
 *
 * Exported so the semantic layer can be exercised directly, independently of YAML parsing.
 */
export function validateThreatModel(model: ThreatModel): ThreatModel {
	for (const section of ["elements", "trust_boundaries"] as const) {
		for (const [index, entry] of model[section].entries()) {
			const field = `${section}[${index}]`;
			const { position, size } = asRecord(entry, field);
			requireOptionalNumericPair(position, `${field}.position`, "x", "y");
			requireOptionalNumericPair(size, `${field}.size`, "width", "height");
		}
	}
	validateThreatModelVersion(requireString(model.version, "version"));
	validateReferences(model);
	validateSequences(model);
	return model;
}

function requireOptionalNumericPair(value: unknown, field: string, first: string, second: string) {
	if (value == null) return;
	const pair = asRecord(value, field);
	if (typeof pair[first] !== "number" || typeof pair[second] !== "number") {
		throw new ThfValidationError(
			"missing-section",
			`${field} must contain numeric ${first} and ${second}.`,
		);
	}
}

/** Exact-match version gate. Mirrors `validate_version` (`reader.rs`) and ADR-009's fail-closed rule. */
export function validateThreatModelVersion(version: string): void {
	if (!SUPPORTED_VERSIONS.includes(version)) {
		throw new ThfValidationError(
			"unsupported-version",
			isNewerVersion(version)
				? `Unsupported file version ${version}. Update Threat Forge to open it.`
				: "Unsupported file version.",
		);
	}
}

/** Only short numbers count, so the message never repeats untrusted text from the file. */
function isNewerVersion(version: string): boolean {
	const match = /^(\d{1,4})\.(\d{1,4})$/.exec(version);
	if (!match) return false;
	const [major, minor] = SUPPORTED_VERSIONS[SUPPORTED_VERSIONS.length - 1].split(".").map(Number);
	return Number(match[1]) > major || (Number(match[1]) === major && Number(match[2]) > minor);
}

export function assertSequencePromotionAllowed(model: ThreatModel, sourceYaml?: string): void {
	if (model.version !== "1.0") return;
	const source = sourceYaml === undefined ? undefined : parseThreatModelYaml(sourceYaml);
	if (
		[...model.diagrams, ...(source?.diagrams ?? [])].some(
			(diagram) =>
				diagram != null && typeof diagram === "object" && Object.hasOwn(diagram, "sequence"),
		)
	) {
		throw new ThfValidationError(
			"invalid-sequence",
			"Cannot create a typed sequence view: this 1.0 document already contains the opaque diagrams[].sequence field.",
		);
	}
}

export function validateSequences(model: ThreatModel): void {
	if (model.version !== "1.1") return;
	const diagrams = model.diagrams.map((diagram, index) => asRecord(diagram, `diagrams[${index}]`));
	const diagramIds = diagrams.map((diagram, index) =>
		requireString(diagram.id, `diagrams[${index}].id`),
	);
	const elementIds = model.elements.map(({ id }) => id);
	const flows = new Map(model.data_flows.map((flow) => [flow.id, flow]));
	for (const [index, diagram] of diagrams.entries()) {
		if (diagram.sequence == null) continue;
		const id = diagramIds[index];
		const path = `diagrams[${id}].sequence`;
		if (diagram.kind !== "sequence") {
			throw invalidSequence(path, "requires kind: sequence");
		}
		requireSequenceId(id, `diagrams[${index}].id`);
		if (diagramIds.indexOf(id) !== diagramIds.lastIndexOf(id)) {
			throw duplicateIdError(id, "diagrams");
		}
		const sequence = asRecord(diagram.sequence, path);
		const participants = requireSequenceList(sequence.participants, `${path}.participants`);
		const messages = requireSequenceList(sequence.messages, `${path}.messages`);
		const participantIds = participants.map((entry, i) =>
			requireSequenceId(entry.id, `${path}.participants[${i}].id`),
		);
		assertNoDuplicateIds(participantIds, `${path}.participants`);
		const participantElements = participants.map((entry, i) =>
			requireString(entry.element_id, `${path}.participants[${i}].element_id`),
		);
		assertNoDuplicateIds(participantElements, `${path}.participants.element_id`);
		participantElements.forEach((element, i) => {
			requireKnownId(element, elementIds, `${path}.participants[${participantIds[i]}].element_id`);
		});
		const endpoints = new Map(
			participantIds.map((participant, i) => [participant, participantElements[i]]),
		);
		const messageIds = messages.map((entry, i) =>
			requireSequenceId(entry.id, `${path}.messages[${i}].id`),
		);
		assertNoDuplicateIds(messageIds, `${path}.messages`);
		messages.forEach((message, i) => {
			const field = `${path}.messages[${messageIds[i]}]`;
			const from = requireString(message.from, `${field}.from`);
			const to = requireString(message.to, `${field}.to`);
			requireString(message.label, `${field}.label`);
			requireKnownId(from, participantIds, `${field}.from`);
			requireKnownId(to, participantIds, `${field}.to`);
			if (message.flow_id == null) return;
			const flowId = requireString(message.flow_id, `${field}.flow_id`);
			const flow = flows.get(flowId);
			if (!flow) requireKnownId(flowId, [...flows.keys()], `${field}.flow_id`);
			if (flow?.from !== endpoints.get(from) || flow?.to !== endpoints.get(to)) {
				throw invalidSequence(`${field}.flow_id`, "flow endpoints must match message direction");
			}
		});
	}
}

function invalidSequence(field: string, reason: string): ThfValidationError {
	return new ThfValidationError(
		"invalid-sequence",
		`Invalid sequence field '${field}': ${reason}.`,
	);
}

function requireSequenceId(value: unknown, field: string): string {
	const id = requireString(value, field);
	if (!id.trim()) throw invalidSequence(field, "ID must not be blank");
	return id;
}

function requireSequenceList(value: unknown, field: string): Record<string, unknown>[] {
	if (!Array.isArray(value)) {
		throw new ThfValidationError("missing-section", `${field} is not a list.`);
	}
	return value.map((item, i) => asRecord(item, `${field}[${i}]`));
}

/**
 * Mirror of `validate_references` (`reader.rs`), in the reader's exact order, first failure wins:
 *
 * 1. Duplicate IDs within `elements`, `data_flows`, `layers`, `groups`, `relationships`.
 * 2. Namespace collisions: a group ID that collides with an element or trust-boundary ID (shared
 *    ReactFlow node ID space), a relationship ID that collides with a data-flow ID (shared edge ID
 *    space). Both are scoped to the new sections so no pre-existing file is invalidated.
 * 3. Reference integrity: data-flow endpoints, `element.layer`/`element.group`, `group.parent`,
 *    relationship endpoints (element IDs only), then a group-nesting cycle check, then
 *    trust-boundary members and threat targets.
 *
 * `layers`, `groups`, and `relationships` are optional and default to empty, matching the reader's
 * `#[serde(default)]` vectors. No check the desktop lacks is added here.
 */
function validateReferences(model: ThreatModel): void {
	const layers = entriesOf(model.layers, "layers");
	const groups = entriesOf(model.groups, "groups");
	const relationships = entriesOf(model.relationships, "relationships");

	const elementIds = model.elements.map((entry, index) =>
		requireString(asRecord(entry, `elements[${index}]`).id, `elements[${index}].id`),
	);
	const flowIds = model.data_flows.map((entry, index) =>
		requireString(asRecord(entry, `data_flows[${index}]`).id, `data_flows[${index}].id`),
	);
	const layerIds = layers.map((entry, index) =>
		requireString(asRecord(entry, `layers[${index}]`).id, `layers[${index}].id`),
	);
	const groupIds = groups.map((entry, index) =>
		requireString(asRecord(entry, `groups[${index}]`).id, `groups[${index}].id`),
	);
	const relationshipIds = relationships.map((entry, index) =>
		requireString(asRecord(entry, `relationships[${index}]`).id, `relationships[${index}].id`),
	);
	const boundaryIds = model.trust_boundaries.map((entry, index) =>
		requireString(
			asRecord(entry, `trust_boundaries[${index}]`).id,
			`trust_boundaries[${index}].id`,
		),
	);

	// 1. Duplicate IDs within each section, in reader order.
	assertNoDuplicateIds(elementIds, "elements");
	assertNoDuplicateIds(flowIds, "data_flows");
	assertNoDuplicateIds(layerIds, "layers");
	assertNoDuplicateIds(groupIds, "groups");
	assertNoDuplicateIds(relationshipIds, "relationships");

	// 2. Namespace collisions. Groups share the node ID space with elements and trust boundaries.
	for (const id of groupIds) {
		if (elementIds.includes(id) || boundaryIds.includes(id)) {
			throw duplicateIdError(id, "groups");
		}
	}
	// Relationships share the edge ID space with data flows.
	for (const id of relationshipIds) {
		if (flowIds.includes(id)) {
			throw duplicateIdError(id, "relationships");
		}
	}

	// 3. Reference integrity — data flow endpoints resolve to elements.
	model.data_flows.forEach((entry, index) => {
		const record = asRecord(entry, `data_flows[${index}]`);
		const id = flowIds[index];
		requireStringList(record.data, `data_flows[${index}].data`);
		requireKnownId(
			requireString(record.from, `data_flows[${index}].from`),
			elementIds,
			`data_flows[${id}].from`,
		);
		requireKnownId(
			requireString(record.to, `data_flows[${index}].to`),
			elementIds,
			`data_flows[${id}].to`,
		);
	});

	// Element layer and group membership references.
	model.elements.forEach((entry, index) => {
		const record = asRecord(entry, `elements[${index}]`);
		const id = elementIds[index];
		requireStringList(record.technologies, `elements[${index}].technologies`);
		if (record.layer !== undefined && record.layer !== null) {
			requireKnownId(
				requireString(record.layer, `elements[${index}].layer`),
				layerIds,
				`elements[${id}].layer`,
			);
		}
		if (record.group !== undefined && record.group !== null) {
			requireKnownId(
				requireString(record.group, `elements[${index}].group`),
				groupIds,
				`elements[${id}].group`,
			);
		}
	});

	// Group parent references.
	groups.forEach((entry, index) => {
		const record = asRecord(entry, `groups[${index}]`);
		const id = groupIds[index];
		if (record.parent !== undefined && record.parent !== null) {
			requireKnownId(
				requireString(record.parent, `groups[${index}].parent`),
				groupIds,
				`groups[${id}].parent`,
			);
		}
	});

	// Relationship endpoints resolve to elements, matching data flows.
	relationships.forEach((entry, index) => {
		const record = asRecord(entry, `relationships[${index}]`);
		const id = relationshipIds[index];
		requireKnownId(
			requireString(record.from, `relationships[${index}].from`),
			elementIds,
			`relationships[${id}].from`,
		);
		requireKnownId(
			requireString(record.to, `relationships[${index}].to`),
			elementIds,
			`relationships[${id}].to`,
		);
	});

	// Circular group nesting (parents already validated above), iterative like the reader.
	assertNoGroupCycle(groups, groupIds);

	// Trust boundary members resolve to elements.
	model.trust_boundaries.forEach((entry, index) => {
		const record = asRecord(entry, `trust_boundaries[${index}]`);
		const id = boundaryIds[index];
		for (const contained of requireStringList(
			record.contains,
			`trust_boundaries[${index}].contains`,
		)) {
			requireKnownId(contained, elementIds, `trust_boundaries[${id}].contains`);
		}
	});

	// Threat targets resolve to elements and flows.
	model.threats.forEach((entry, index) => {
		const record = asRecord(entry, `threats[${index}]`);
		const id = requireString(record.id, `threats[${index}].id`);
		if (record.mitigation !== undefined && record.mitigation !== null) {
			const mitigation = asRecord(record.mitigation, `threats[${index}].mitigation`);
			requireString(mitigation.status, `threats[${index}].mitigation.status`);
		}
		if (record.element !== undefined && record.element !== null) {
			requireKnownId(
				requireString(record.element, `threats[${index}].element`),
				elementIds,
				`threats[${id}].element`,
			);
		}
		if (record.flow !== undefined && record.flow !== null) {
			requireKnownId(
				requireString(record.flow, `threats[${index}].flow`),
				flowIds,
				`threats[${id}].flow`,
			);
		}
	});
}

/**
 * Detect a group-nesting cycle, including self-parenting. Parents are validated to exist before
 * this runs, so each walk is bounded by the number of groups. Iterative with a visited set — no
 * recursion — mirroring the reader's traversal exactly.
 */
function assertNoGroupCycle(groups: readonly unknown[], groupIds: readonly string[]): void {
	const parentOf = new Map<string, string>();
	groups.forEach((entry, index) => {
		const parent = asRecord(entry, `groups[${index}]`).parent;
		if (typeof parent === "string") {
			parentOf.set(groupIds[index], parent);
		}
	});

	for (const startId of groupIds) {
		const visited = new Set<string>([startId]);
		let current = startId;
		for (;;) {
			const parent = parentOf.get(current);
			if (parent === undefined) break;
			if (visited.has(parent)) {
				throw new ThfValidationError(
					"circular-group-nesting",
					`Circular group nesting detected at group '${parent}'`,
				);
			}
			visited.add(parent);
			current = parent;
		}
	}
}

/** Mirror of the reader's per-section `HashSet` duplicate check. */
function assertNoDuplicateIds(ids: readonly string[], section: string): void {
	const seen = new Set<string>();
	for (const id of ids) {
		if (seen.has(id)) {
			throw duplicateIdError(id, section);
		}
		seen.add(id);
	}
}

/** The reader's `DuplicateId` message, shared by the within-section and namespace-collision checks. */
function duplicateIdError(id: string, section: string): ThfValidationError {
	return new ThfValidationError("duplicate-id", `Duplicate ID '${id}' in section '${section}'`);
}

/**
 * Narrow an optional collection section to its entries. Absent sections default to empty, matching
 * the reader's `#[serde(default)]` vectors; a present-but-non-list section fails closed.
 */
function entriesOf(value: unknown, section: string): unknown[] {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value)) {
		throw new ThfValidationError("missing-section", `${section} is not a list.`);
	}
	return value;
}

/** Membership check with the reader's message, including its `", "`-joined valid-ID list. */
function requireKnownId(reference: string, valid: readonly string[], field: string): void {
	if (!valid.includes(reference)) {
		throw new ThfValidationError(
			"invalid-reference",
			`Invalid reference in '${field}': '${reference}' not found. Valid IDs: ${formatIdList(valid)}`,
		);
	}
}

/**
 * Render a string list the way Rust's `{:?}` renders `Vec<String>`: each element double-quoted and
 * joined with `", "`, e.g. `["a", "b"]`. `JSON.stringify` on the array would drop the space after
 * the comma and drift from the desktop `Display` output.
 */
function formatIdList(ids: readonly string[]): string {
	const quoted = ids.map((id) => `"${id.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);
	return `[${quoted.join(", ")}]`;
}

/** Narrow an untrusted collection entry to a record, failing closed as a shape violation. */
function asRecord(value: unknown, label: string): Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new ThfValidationError("missing-section", `${label} is not a valid entry.`);
	}
	return value as Record<string, unknown>;
}

/** Require a string field the semantic checks read, failing closed as a shape violation. */
function requireString(value: unknown, label: string): string {
	if (typeof value !== "string") {
		throw new ThfValidationError("missing-section", `${label} is missing or is not text.`);
	}
	return value;
}

/**
 * Require a (possibly absent) list of strings. Mirrors the reader's `Vec<String>` fields, which
 * default to empty when the key is absent and reject a non-sequence at parse time.
 */
function requireStringList(value: unknown, label: string): string[] {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value)) {
		throw new ThfValidationError("missing-section", `${label} is not a list.`);
	}
	return value.map((item, index) => requireString(item, `${label}[${index}]`));
}
