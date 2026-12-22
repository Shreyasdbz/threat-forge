import { readFile } from "node:fs/promises";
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

test("a relationship to a text note is drawn", async ({ page }) => {
	const file = (await readFile(starter, "utf8")).replace(
		"    to: destination\n    name: Database schema",
		"    to: note\n    name: Database schema",
	);
	const chooser = page.waitForEvent("filechooser");
	await page.getByTestId("btn-open").click();
	await (await chooser).setFiles({
		name: "note.thf",
		mimeType: "application/yaml",
		buffer: Buffer.from(file),
	});
	await expect(page.getByRole("tab", { name: "note" })).toBeVisible();
	await expect(page.locator('.react-flow__edge[data-id="dependency"]')).toHaveCount(1);
	await expect(
		page.locator(".react-flow").getByText("Database schema", { exact: true }),
	).toBeVisible();
});

for (const id of [
	"cloud-service",
	"event-pipeline",
	"data-platform",
	"desktop-app",
	"ai-application",
]) {
	test(`labels do not cover each other in the ${id} starter`, async ({ page }) => {
		await page.goto("/app");
		await page.getByTestId(`template-${id}`).click();
		await waitForCanvasSettled(page, 5);
		const labels = page.locator(".react-flow__edgelabel-renderer > *");
		await expect(labels).toHaveCount(3);
		await expect
			.poll(() =>
				labels.evaluateAll((elements) => {
					const boxes = elements.map((element) => element.getBoundingClientRect());
					return boxes.flatMap((a, i) =>
						boxes
							.slice(i + 1)
							.filter(
								(b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
							),
					).length;
				}),
			)
			.toBe(0);
	});
}
