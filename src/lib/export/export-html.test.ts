import { describe, expect, it } from "vitest";
import cloudService from "@/lib/architecture-starters/cloud-service.thf?raw";
import { parseThreatModelYaml } from "@/lib/thf-yaml";
import type { ThreatModel } from "@/types/threat-model";
import { generateHtmlReport } from "./export-html";

it("renders the Cloud Service group and registry labels in the report", () => {
	const html = generateHtmlReport(parseThreatModelYaml(cloudService));
	expect(html).toMatch(
		/class="dg-group"[^>]+width:620px;height:336px;[^>]*>\s*<span[^>]*>Regional service/,
	);
	for (const label of ["Web Browser", "API Gateway", "SQL Database", "Text"]) {
		expect(html).toContain(`class="dg-el-type">${label}</div>`);
		expect(html).toContain(`<td>${label}</td>`);
	}
	expect(html).toContain("Architecture Groups (1)");
	expect(html).toContain("<td>Orders API, Orders Database</td>");
});

function makeModel(overrides: Partial<ThreatModel> = {}): ThreatModel {
	return {
		version: "1.0",
		metadata: {
			title: "Test Model",
			author: "Tester",
			created: "2026-01-01",
			modified: "2026-01-02",
			description: "A test description",
		},
		elements: [
			{
				id: "web-app",
				type: "process",
				name: "Web Application",
				trust_zone: "internal",
				description: "Frontend app",
				technologies: ["React", "TypeScript"],
				position: { x: 100, y: 200 },
			},
			{
				id: "api-gw",
				type: "process",
				name: "API Gateway",
				trust_zone: "dmz",
				description: "Gateway",
				technologies: ["nginx"],
				position: { x: 400, y: 200 },
			},
			{
				id: "ext-api",
				type: "external_entity",
				name: "External API",
				trust_zone: "external",
				description: "Third party",
				technologies: [],
				position: { x: 700, y: 200 },
			},
		],
		data_flows: [
			{
				id: "flow-1",
				flow_number: 1,
				name: "User Request",
				from: "web-app",
				to: "api-gw",
				protocol: "HTTPS",
				data: ["user_input"],
				authenticated: true,
			},
			{
				id: "flow-2",
				name: "API Call",
				from: "api-gw",
				to: "ext-api",
				protocol: "HTTPS",
				data: ["payload"],
				authenticated: false,
			},
		],
		trust_boundaries: [
			{
				id: "boundary-1",
				name: "Internal Network",
				contains: ["web-app", "api-gw"],
				position: { x: 50, y: 150 },
				size: { width: 500, height: 200 },
			},
		],
		threats: [
			{
				id: "threat-1",
				title: "SQL Injection",
				category: "Tampering",
				element: "api-gw",
				severity: "high",
				description: "SQL injection risk",
				mitigation: { status: "mitigated", description: "Parameterized queries" },
			},
			{
				id: "threat-2",
				title: "Spoofing Attack",
				category: "Spoofing",
				element: "ext-api",
				severity: "medium",
				description: "Spoofing risk",
			},
		],
		diagrams: [{ id: "main-dfd", name: "Level 0 DFD" }],
		...overrides,
	};
}

describe("generateHtmlReport", () => {
	it("positions a boundary member and its flow endpoints relative to the boundary origin", () => {
		const model = makeModel();
		model.trust_boundaries[0].position = { x: 500, y: 200 };
		model.trust_boundaries[0].contains = ["web-app"];
		model.elements[0].position = { x: 20, y: 30 };
		model.elements[1].position = { x: 800, y: 300 };
		model.elements[2].position = { x: 1000, y: 300 };

		const html = generateHtmlReport(model);
		expect(html).toMatch(/class="dg-boundary" style="left:40px;top:40px;/);
		expect(html).toMatch(
			/class="dg-element dg-el-process" style="left:60px;top:70px;">\s*<div class="dg-el-name">Web Application/,
		);
		expect(html).toContain('<line x1="140" y1="100" x2="420" y2="170"');
	});
	it("produces valid HTML with doctype", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("<!DOCTYPE html>");
		expect(html).toContain("</html>");
	});

	it("includes model title and metadata", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("Test Model");
		expect(html).toContain("Tester");
		expect(html).toContain("2026-01-01");
		expect(html).toContain("A test description");
	});

	it("includes navigation anchors", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain('href="#diagram"');
		expect(html).toContain('href="#threats"');
		expect(html).toContain('href="#elements"');
		expect(html).toContain('href="#flows"');
		expect(html).toContain('href="#boundaries"');
	});

	it("renders element inventory", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("Web Application");
		expect(html).toContain("API Gateway");
		expect(html).toContain("External API");
	});

	it("renders data flow inventory with flow numbers", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("User Request");
		expect(html).toContain("#1");
		expect(html).toContain("HTTPS");
	});

	it("renders threats sorted by severity", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("SQL Injection");
		expect(html).toContain("Spoofing Attack");
		expect(html).toContain("high");
		expect(html).toContain("medium");
	});

	it("shows each threat's description and mitigation notes, escaped", () => {
		const model = makeModel();
		model.threats[1].description = "<img src=x>";
		const html = generateHtmlReport(model);
		expect(html).toContain('SQL Injection<div class="note">SQL injection risk</div>');
		expect(html).toContain('Mitigated<div class="note">Parameterized queries</div>');
		expect(html).toContain('Spoofing Attack<div class="note">&lt;img src=x&gt;</div>');
		expect(html).toContain("<td>None</td>");
	});

	it("falls back to an unnamed component's ID, and to a dash for a threat with no target", () => {
		const model = makeModel();
		model.elements[1].name = "";
		model.threats[1].element = undefined;
		const html = generateHtmlReport(model);
		expect(html).toContain("<td>api-gw</td>\n\t\t\t<td>Mitigated");
		expect(html).toContain("<td>—</td>\n\t\t\t<td>None");
	});

	it("shows a description the file wrote as a number", () => {
		const model = makeModel();
		Object.assign(model.threats[0], { description: 123 });
		expect(generateHtmlReport(model)).toContain('SQL Injection<div class="note">123</div>');
	});

	it("names an unnamed data flow by its endpoints", () => {
		const model = makeModel();
		model.data_flows[0].name = "";
		model.threats[0] = { ...model.threats[0], element: undefined, flow: "flow-1" };
		expect(generateHtmlReport(model)).toContain("<td>Web Application → API Gateway</td>");
	});

	it("renders trust boundaries", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("Internal Network");
	});

	it("renders summary stats", () => {
		const html = generateHtmlReport(makeModel());
		// 3 elements, 2 flows, 1 boundary, 2 threats, 1 mitigated, 50% coverage
		expect(html).toContain("Elements");
		expect(html).toContain("Data Flows");
		expect(html).toContain("Boundaries");
		expect(html).toContain("Mitigated");
		expect(html).toContain("50%");
	});

	it("renders STRIDE categories", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("Tampering");
		expect(html).toContain("Spoofing");
	});

	it("renders diagram with positioned elements", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("dg-element");
		expect(html).toContain("dg-boundary");
		expect(html).toContain("dg-flow-line");
	});

	it("escapes HTML in user content", () => {
		const html = generateHtmlReport(
			makeModel({
				metadata: {
					title: '<script>alert("xss")</script>',
					author: "Test",
					created: "2026-01-01",
					modified: "2026-01-01",
					description: "",
				},
			}),
		);
		expect(html).not.toContain("<script>");
		expect(html).toContain("&lt;script&gt;");
	});

	it("renders unknown element types without inserting them into HTML attributes", () => {
		const model = makeModel();
		model.elements[0].type = 'unknown" data-untrusted="value';
		const html = generateHtmlReport(model);
		expect(html).toContain('class="dg-element dg-el-process"');
		expect(html).not.toContain("data-untrusted");
	});

	it("handles empty model gracefully", () => {
		const html = generateHtmlReport(
			makeModel({
				elements: [],
				data_flows: [],
				trust_boundaries: [],
				threats: [],
			}),
		);
		expect(html).toContain("<!DOCTYPE html>");
		expect(html).toContain("No threats identified");
		expect(html).toContain("No elements defined");
	});

	it("includes print media styles", () => {
		const html = generateHtmlReport(makeModel());
		expect(html).toContain("@media print");
	});
});
