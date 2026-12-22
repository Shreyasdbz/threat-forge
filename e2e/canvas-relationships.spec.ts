import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { parseThreatModelYaml as parse } from "../src/lib/thf-yaml";
import { expect, test, waitForCanvasSettled } from "./fixtures";
import { saveDocument } from "./support/interactions";

const starter = "src/lib/architecture-starters/cloud-service.thf";

test.beforeEach(async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/app");
	await page.getByTestId("template-cloud-service").click();
	await waitForCanvasSettled(page, 5);
});

test("a relationship is drawn but cannot be selected or deleted", async ({ page }) => {
	const label = page.locator(".react-flow").getByText("Database schema", { exact: true });
	const edge = page.locator('.react-flow__edge[data-id="dependency"]');
	const flow = page.locator('.react-flow__edge[data-id="exchange"]');
	await expect(label).toBeVisible();
	await expect(flow).toHaveAttribute("tabindex", "0");
	await expect(edge).not.toHaveAttribute("tabindex");
	await expect(flow.locator(".react-flow__edgeupdater")).toHaveCount(2);
	await expect(edge.locator(".react-flow__edgeupdater")).toHaveCount(0);

	const box = await label.boundingBox();
	if (!box) throw new Error("Relationship label must be visible");
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	const middle = await edge.locator("path").evaluate((path: SVGPathElement) => {
		const point = path.getPointAtLength(path.getTotalLength() / 2);
		const matrix = path.getScreenCTM();
		if (!matrix) throw new Error("Relationship has no screen position");
		return new DOMPoint(point.x, point.y).matrixTransform(matrix).toJSON();
	});
	await page.mouse.click(middle.x, middle.y);
	await expect(page.getByText("Nothing selected", { exact: true })).toBeVisible();
	await expect(edge).not.toHaveClass(/\bselected\b/);

	const pane = await page.locator(".react-flow__pane").boundingBox();
	if (!pane) throw new Error("Canvas must be visible");
	await page.keyboard.down("Shift");
	await page.mouse.move(pane.x + 10, pane.y + 60);
	await page.mouse.down();
	await page.mouse.move(pane.x + pane.width - 10, pane.y + pane.height - 60, { steps: 10 });
	await page.mouse.up();
	await page.keyboard.up("Shift");
	await expect(flow).toHaveClass(/\bselected\b/);
	await expect(edge).not.toHaveClass(/\bselected\b/);
	await expect(page.getByTestId("canvas-count-badge")).toContainText(/Data flows\s*2/);
});

test("a relationship follows its component and is saved unchanged", async ({ page }) => {
	const line = page.locator('.react-flow__edge[data-id="dependency"] path');
	const before = await line.getAttribute("d");
	const node = await page.getByTestId("node-destination").boundingBox();
	if (!node) throw new Error("Component must be visible");
	await page.mouse.move(node.x + node.width / 2, node.y + node.height / 2);
	await page.mouse.down();
	await page.mouse.move(node.x + node.width / 2, node.y + node.height / 2 + 120, { steps: 8 });
	await page.mouse.up();
	await expect(line).not.toHaveAttribute("d", before ?? "");

	const saved = parse(await readFile(await (await saveDocument(page)).path(), "utf8"));
	const original = parse(await readFile(starter, "utf8"));
	expect(saved.relationships).toEqual(original.relationships);
	expect(saved.data_flows.map(({ id }) => id)).toEqual(original.data_flows.map(({ id }) => id));
});

test("deleting a component removes its relationship, and undo restores it", async ({ page }) => {
	const edge = page.locator('.react-flow__edge[data-id="dependency"]');
	page.on("dialog", (dialog) => void dialog.accept());
	await page.getByTestId("node-destination").click();
	await page.keyboard.press("Delete");
	await expect(page.getByTestId("node-destination")).toBeHidden();
	await expect(edge).toHaveCount(0);
	await page.keyboard.press("ControlOrMeta+z");
	await expect(edge).toHaveCount(1);
});

async function openStarter(
	page: Page,
	name: string,
	edit: (file: string) => string,
	path = starter,
) {
	const chooser = page.waitForEvent("filechooser");
	await page.getByTestId("btn-open").click();
	await (await chooser).setFiles({
		name: `${name}.thf`,
		mimeType: "application/yaml",
		buffer: Buffer.from(edit(await readFile(path, "utf8"))),
	});
	await expect(page.getByRole("tab", { name })).toBeVisible();
}

function addRelationships(yaml: string) {
	return (file: string) => file.replace("diagrams:\n", `${yaml}diagrams:\n`);
}

/** Where a label's centre sits in flow coordinates, read from its transform. */
async function labelCentre(page: Page, text: string) {
	const style = await page
		.locator(".react-flow__edgelabel-renderer > *")
		.getByText(text, { exact: true })
		.getAttribute("style");
	const [x, y] = [...(style ?? "").matchAll(/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/g)][0]
		.slice(1)
		.map(Number);
	return { x, y };
}

test("a relationship to a text note is drawn", async ({ page }) => {
	await openStarter(page, "note", (file) =>
		file.replace(
			"    to: destination\n    name: Database schema",
			"    to: note\n    name: Database schema",
		),
	);
	await expect(page.locator('.react-flow__edge[data-id="dependency"]')).toHaveCount(1);
	await expect(
		page.locator(".react-flow").getByText("Database schema", { exact: true }),
	).toBeVisible();
});

async function overlappingLabels(page: Page) {
	return page.locator(".react-flow__edgelabel-renderer > *").evaluateAll((elements) => {
		const boxes = elements.map((element) => element.getBoundingClientRect());
		return boxes.flatMap((a, i) =>
			boxes
				.slice(i + 1)
				.filter(
					(b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
				),
		).length;
	});
}

test("labels stay clear when relationships share ends with a data flow and each other", async ({
	page,
}) => {
	await openStarter(
		page,
		"crowded",
		addRelationships(`  - id: pool
    type: depends_on
    from: processor
    to: destination
    name: Connection pool
  - id: feed
    type: depends_on
    from: destination
    to: processor
    name: Change feed
`),
	);
	await expect(page.locator(".react-flow__edgelabel-renderer > *")).toHaveCount(5);
	await expect.poll(() => overlappingLabels(page)).toBe(0);
});

test("a file with 80 relationships between two components opens", async ({ page }) => {
	const many = Array.from(
		{ length: 80 },
		(_, i) => `  - id: link-${i}\n    type: depends_on\n    from: entrypoint\n    to: processor\n`,
	).join("");
	await openStarter(page, "many", addRelationships(many));
	await expect(page.locator('.react-flow__edge[data-id^="link-"]')).toHaveCount(80);
});

test("a relationship with an empty name has no label", async ({ page }) => {
	await openStarter(page, "unnamed", (file) => file.replace("name: Database schema", 'name: ""'));
	await expect(page.locator('.react-flow__edge[data-id="dependency"]')).toHaveCount(1);
	await expect(page.locator(".react-flow__edgelabel-renderer > *")).toHaveCount(2);
});

test("a relationship from a component to itself loops above it", async ({ page }) => {
	await openStarter(
		page,
		"loop",
		addRelationships(`  - id: retries
    type: depends_on
    from: processor
    to: processor
    name: Retries
`),
	);
	const path = await page
		.locator('.react-flow__edge[data-id="retries"] path')
		.first()
		.getAttribute("d");
	expect(path).toMatch(/^M[\d.]+ 120 C/);
	expect((await labelCentre(page, "Retries")).y).toBeLessThan(120);
});

test("a relationship label keeps the place it was moved to", async ({ page }) => {
	await openStarter(
		page,
		"placed",
		addRelationships(`  - id: placed
    type: depends_on
    from: processor
    to: note
    name: Placed label
    label_offset: { x: 200, y: 0 }
`),
	);
	const path = await page
		.locator('.react-flow__edge[data-id="placed"] path')
		.first()
		.getAttribute("d");
	const [startX, startY, , , endX, endY] = (path?.match(/-?[\d.]+/g) ?? []).map(Number);
	const label = await labelCentre(page, "Placed label");
	expect(label.x - (startX + endX) / 2).toBeCloseTo(200, 0);
	expect(label.y - (startY + endY) / 2).toBeCloseTo(0, 0);
});

for (const id of [
	"cloud-service",
	"event-pipeline",
	"data-platform",
	"desktop-app",
	"ai-application",
]) {
	test(`labels do not cover each other in the ${id} starter`, async ({ page }) => {
		await openStarter(page, id, (file) => file, `src/lib/architecture-starters/${id}.thf`);
		await waitForCanvasSettled(page, 5);
		const labels = page.locator(".react-flow__edgelabel-renderer > *");
		await expect(labels).toHaveCount(3);
		await expect.poll(() => overlappingLabels(page)).toBe(0);
	});
}
