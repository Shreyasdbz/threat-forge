import { load, YAML11_SCHEMA } from "js-yaml";
import { describe, expect, it } from "vitest";
import type { Threat, ThreatModel } from "@/types/threat-model";
import { readThreatModelText } from "./thf-validation";
import {
	loadThfYaml,
	parseThreatModelYaml,
	serializeThreatModelYaml,
	serializeThreatYaml,
	THF_YAML_DUMP_OPTIONS,
	THF_YAML_SCHEMA,
} from "./thf-yaml";

const TIMESTAMP_TAG = "tag:yaml.org,2002:timestamp";

/** A minimal desktop-written document: unquoted calendar dates, no optional sections. */
const DESKTOP_YAML = `version: "1.0"
metadata:
  title: Round Trip
  author: Alex Chen
  created: 2026-03-15
  modified: 2026-03-20
`;

describe("THF_YAML_SCHEMA", () => {
	it("keeps the YAML 1.1 timestamp type out of both the read and write schemas", () => {
		expect(YAML11_SCHEMA.tags.map((tag) => tag.tagName)).toContain(TIMESTAMP_TAG);
		expect(THF_YAML_SCHEMA.tags.map((tag) => tag.tagName)).not.toContain(TIMESTAMP_TAG);
		expect(THF_YAML_DUMP_OPTIONS.schema).toBe(THF_YAML_SCHEMA);
	});

	it("keeps merge keys resolving on the read path", () => {
		// The pre-upgrade schema dropped only the timestamp type; the read path still resolves the
		// YAML 1.1 merge key rather than treating `<<` as a literal mapping key.
		const merged = load("anchor: &base { a: 1 }\nchild:\n  <<: *base\n  b: 2\n", {
			schema: THF_YAML_SCHEMA,
		});

		expect(merged).toEqual({ anchor: { a: 1 }, child: { a: 1, b: 2 } });
	});

	it("reads the coordinate key `y` as a string but writes it quoted", () => {
		const model = parseThreatModelYaml(`${DESKTOP_YAML}elements:
  - id: app
    type: process
    name: App
    position:
      x: 100
      y: 200
`);

		expect(model.elements[0].position).toEqual({ x: 100, y: 200 });
		expect(serializeThreatModelYaml(model)).toContain('"y": 200');
	});
});

describe("parseThreatModelYaml", () => {
	it("reads an unquoted calendar date as a string, not a Date", () => {
		const model = parseThreatModelYaml(DESKTOP_YAML);

		expect(typeof model.metadata.created).toBe("string");
		expect(model.metadata.created).toBe("2026-03-15");
		expect(model.metadata.modified).toBe("2026-03-20");
	});

	it("materializes omitted collection sections as empty arrays", () => {
		const model = parseThreatModelYaml(DESKTOP_YAML);

		expect(model.elements).toEqual([]);
		expect(model.data_flows).toEqual([]);
		expect(model.trust_boundaries).toEqual([]);
		expect(model.threats).toEqual([]);
		expect(model.diagrams).toEqual([]);
	});

	it("defaults a missing technologies array on each element", () => {
		const model = parseThreatModelYaml(`${DESKTOP_YAML}elements:
  - id: app
    type: process
    name: App
`);

		expect(model.elements[0].technologies).toEqual([]);
	});

	it("fills in every field the desktop writes", () => {
		const model = parseThreatModelYaml(`${DESKTOP_YAML}elements:
  - { id: a, type: process, name: A }
  - { id: b, type: process, name: B }
data_flows:
  - { id: f, from: a, to: b }
trust_boundaries:
  - { id: t, name: T }
threats:
  - { id: x, title: X, category: Spoofing, severity: low, mitigation: { status: planned } }
`);

		expect(model.elements[0]).toMatchObject({ trust_zone: "", description: "", technologies: [] });
		expect(model.data_flows[0]).toMatchObject({
			name: "",
			protocol: "",
			data: [],
			authenticated: false,
		});
		expect(model.trust_boundaries[0].contains).toEqual([]);
		expect(model.threats[0].description).toBe("");
		expect(model.threats[0].mitigation?.description).toBe("");
	});

	it.each([
		["elements", "{ id: a, type: process, name: A }"],
		["data_flows", "{ id: f, from: a, to: b }"],
		["trust_boundaries", "{ id: z, name: Z }"],
		["threats", "{ id: t, title: T, mitigation: { status: mitigated } }"],
	])(
		"leaves an extension that shares an entry of %s by alias as it was written",
		(section, entry) => {
			const text = `${DESKTOP_YAML}${section}:\n  - &shared ${entry}\nx-extension: *shared\n`;
			expect(parseThreatModelYaml(text)).toHaveProperty("x-extension", loadThfYaml(entry));
		},
	);

	it.each(["elements", "data_flows", "trust_boundaries", "threats"])(
		"names a blank entry in %s",
		(section) => {
			expect(() => readThreatModelText(`${DESKTOP_YAML}${section}:\n  -\n`)).toThrow(
				"is not a valid entry",
			);
		},
	);

	it("names a list field that holds text", () => {
		const elements = (field = "") =>
			`${DESKTOP_YAML}elements:\n  - { id: a, type: process, name: A${field} }\n`;

		expect(() => readThreatModelText(elements(", technologies: hello"))).toThrow(
			"elements[0].technologies is not a list.",
		);
		expect(() =>
			readThreatModelText(`${elements()}data_flows:\n  - { id: f, from: a, to: a, data: hello }\n`),
		).toThrow("data_flows[0].data is not a list.");
		expect(
			readThreatModelText(elements(", technologies: [2024, react]")).elements[0]?.technologies,
		).toEqual([2024, "react"]);
	});

	it("names a mitigation that is only text or has no status", () => {
		const threat = (mitigation: string) =>
			`${DESKTOP_YAML}elements:\n  - { id: a, type: process, name: A }\nthreats:\n  - { id: t, title: T, category: Spoofing, element: a, severity: low, mitigation: ${mitigation} }\n`;

		expect(() => readThreatModelText(threat("done"))).toThrow(
			"threats[0].mitigation is not a valid entry.",
		);
		expect(() => readThreatModelText(threat("{ description: d }"))).toThrow(
			"threats[0].mitigation.status is missing or is not text.",
		);
		expect(readThreatModelText(threat("{ status: mitigated }")).threats[0]?.mitigation).toEqual({
			status: "mitigated",
			description: "",
		});
	});

	it("rejects a date carrying a time of day with an actionable, user-safe message", () => {
		const corrupted = DESKTOP_YAML.replace("2026-03-15", "2026-03-15T00:00:00.000Z");

		expect(() => parseThreatModelYaml(corrupted)).toThrow(
			/metadata\.created includes a time of day.*created: 2026-03-15"/,
		);
	});

	it("rejects a space-separated timestamp the same way", () => {
		const corrupted = DESKTOP_YAML.replace("2026-03-15", "2026-03-15 12:00:00");

		expect(() => parseThreatModelYaml(corrupted)).toThrow(/metadata\.created/);
	});

	it("rejects a document with no metadata section", () => {
		expect(() => parseThreatModelYaml(`version: "1.0"\n`)).toThrow(/metadata section is missing/);
	});

	it("rejects a missing date rather than defaulting it", () => {
		const noCreated = `version: "1.0"
metadata:
  title: No Created
  author: Alex Chen
  modified: 2026-03-20
`;

		expect(() => parseThreatModelYaml(noCreated)).toThrow(/metadata\.created is missing/);
	});

	it("rejects a collection section that is not a list", () => {
		const badElements = `${DESKTOP_YAML}elements: not-a-list\n`;

		expect(() => parseThreatModelYaml(badElements)).toThrow(/elements is not a list/);
	});

	it("rejects a document that is not a mapping", () => {
		expect(() => parseThreatModelYaml("just a string")).toThrow(/not a Threat Forge file/);
	});

	it("bounds an over-long corrupted scalar in its error message", () => {
		const longValue = `2026-03-${"0".repeat(80)}`;
		const corrupted = DESKTOP_YAML.replace("2026-03-15", longValue);

		let message = "";
		try {
			parseThreatModelYaml(corrupted);
		} catch (err) {
			message = err instanceof Error ? err.message : String(err);
		}
		expect(message).toContain("…");
		expect(message).not.toContain("0".repeat(80));
	});
});

describe("serializeThreatModelYaml", () => {
	it.each(["---", "--- notes", "...", "... notes"])(
		"preserves the quoted top-level extension key %j after an edit",
		(key) => {
			const model = parseThreatModelYaml(`${DESKTOP_YAML}${JSON.stringify(key)}: keep\n`);
			model.metadata.title = "Edited";

			expect(parseThreatModelYaml(serializeThreatModelYaml(model))).toEqual(model);
		},
	);

	it.each([
		"+0o10",
		"0x10",
		"-0x10",
		"00123",
		"1e3",
		".inf",
		"~",
		"null",
		"yes",
		"on",
		"true",
		"12:30",
		"",
	])("preserves text scalar %j when saving and reopening", (text) => {
		const model = parseThreatModelYaml(`${DESKTOP_YAML}elements:
  - id: app
    type: process
    name: App
`);
		model.metadata.title = text;
		model.metadata.description = text;
		model.elements[0].name = text;
		model.elements[0].description = text;

		const reopened = parseThreatModelYaml(serializeThreatModelYaml(model));
		expect(reopened.metadata).toEqual(model.metadata);
		expect(reopened.elements).toEqual(model.elements);
	});

	it("writes calendar dates unquoted and time-free", () => {
		const model = parseThreatModelYaml(DESKTOP_YAML);
		const dumped = serializeThreatModelYaml(model);

		expect(dumped).toContain("created: 2026-03-15\n");
		expect(dumped).toContain("modified: 2026-03-20\n");
		expect(dumped).not.toContain("T00:00:00");
	});

	it("survives a desktop → browser → desktop date round trip", () => {
		const dumped = serializeThreatModelYaml(parseThreatModelYaml(DESKTOP_YAML));
		const reparsed = parseThreatModelYaml(dumped);

		expect(reparsed.metadata.created).toBe("2026-03-15");
		expect(reparsed.metadata.modified).toBe("2026-03-20");
	});

	it("survives a browser → desktop → browser date round trip", () => {
		// A model authored in memory (browser create path uses string dates) must serialize to a
		// form that parses back to the same strings.
		const model: ThreatModel = {
			version: "1.0",
			metadata: {
				title: "Browser Origin",
				author: "Alex Chen",
				created: "2026-06-01",
				modified: "2026-06-02",
				description: "",
			},
			elements: [],
			data_flows: [],
			trust_boundaries: [],
			threats: [],
			diagrams: [],
		};

		const reparsed = parseThreatModelYaml(serializeThreatModelYaml(model));
		expect(reparsed.metadata.created).toBe("2026-06-01");
		expect(reparsed.metadata.modified).toBe("2026-06-02");
	});
});

describe("serializeThreatYaml", () => {
	it("renders a threat with nested mitigation as a one-item YAML sequence", () => {
		const threat: Threat = {
			id: "threat-1",
			title: "SQL Injection on payment queries",
			category: "Tampering",
			element: "api-gateway",
			severity: "high",
			description: "Unsanitized input reaches the payment query builder.",
			mitigation: {
				status: "mitigated",
				description: "Parameterized queries via ORM",
			},
		};

		const yaml = serializeThreatYaml(threat);

		// Renders as a sequence item, matching the shape a `.thf` `threats:` section uses.
		expect(yaml.startsWith("- id: threat-1\n")).toBe(true);
		expect(yaml).toContain("title: SQL Injection on payment queries\n");
		expect(yaml).toContain("category: Tampering\n");
		expect(yaml).toContain("element: api-gateway\n");
		expect(yaml).toContain("severity: high\n");
		expect(yaml).toContain("mitigation:\n");
		expect(yaml).toContain("status: mitigated\n");
		expect(yaml).toContain("description: Parameterized queries via ORM\n");

		// The dumped text parses back to a single-entry sequence equal to the source threat —
		// proving the canonical dump options are reused rather than a hand-built subset.
		const reparsed = load(yaml, { schema: THF_YAML_SCHEMA });
		expect(reparsed).toEqual([threat]);
	});

	it("escapes YAML-sensitive text the same way the full-document writer does", () => {
		const threat: Threat = {
			id: "threat-2",
			title: 'Title with "quotes", a: colon, and\na newline',
			category: "Spoofing",
			severity: "low",
			description: "desc",
		};

		const yaml = serializeThreatYaml(threat);
		const reparsed = load(yaml, { schema: THF_YAML_SCHEMA });

		expect(reparsed).toEqual([threat]);
	});

	it("omits unset optional fields rather than emitting them as null", () => {
		const threat: Threat = {
			id: "threat-3",
			title: "No element or mitigation yet",
			category: "Denial of Service",
			severity: "medium",
			description: "",
		};

		const yaml = serializeThreatYaml(threat);

		expect(yaml).not.toContain("element:");
		expect(yaml).not.toContain("flow:");
		expect(yaml).not.toContain("mitigation:");
	});
});
