import { readFile } from "node:fs/promises";
import { expect, test, waitForCanvasSettled } from "./fixtures";
import { openDocument, saveDocument } from "./support/interactions";

const starters = [
	["cloud-service", "Orders API", "Database schema"],
	["event-pipeline", "Order Queue", "Queue subscription"],
	["data-platform", "Ingest Job", "Warehouse schema"],
	["desktop-app", "Workspace Service", "Local storage format"],
	["ai-application", "Inference Gateway", "Inference API"],
] as const;

test("an existing boundary member can be dragged out and back in", async ({ page }) => {
	await page.goto("/app");
	const source = await readFile("src/lib/architecture-starters/cloud-service.thf", "utf8");
	const chooser = page.waitForEvent("filechooser");
	await page.getByTestId("btn-open").click();
	await (await chooser).setFiles({
		name: "boundary.thf",
		mimeType: "application/yaml",
		buffer:
			Buffer.from(`${source.replace("position: { x: 360, y: 120 }", "position: { x: 40, y: 180 }")}
trust_boundaries:
  - id: network
    name: Network
    contains: [processor]
    position: { x: 320, y: 0 }
    size: { width: 320, height: 270 }
`),
	});
	const node = page.getByTestId("node-processor");
	const boundary = page.locator('.react-flow__node[data-id="network"]');
	await expect(node).toBeVisible();
	await waitForCanvasSettled(page, 6);
	const area = await boundary.boundingBox();
	const original = await node.boundingBox();
	if (!area || !original) throw new Error("Boundary and member must be visible");
	const outsideX = area.x - original.width / 2 - 16;
	const y = original.y + original.height / 2;
	const startX = original.x + original.width / 2;
	const drag = async (from: number, to: number) => {
		await page.mouse.move(from, y);
		await page.mouse.down();
		await page.mouse.move(to, y, { steps: 10 });
		await page.mouse.up();
	};
	const showMembership = async (name: string) => {
		await boundary.getByRole("button", { name: "Network" }).press("Enter");
		await expect(page.locator("dl").filter({ hasText: "Contains" }).locator("dd")).toHaveText(name);
	};

	await drag(startX, outsideX);
	await showMembership("No elements");
	await drag(outsideX, startX);
	await showMembership("Orders API");
});

for (const [id, component, relationship] of starters) {
	test(`opens and exports the ${id} architecture starter`, async ({ page }) => {
		await page.goto("/app");
		await page.getByTestId(`template-${id}`).click();
		await expect(page.getByTestId("node-processor")).toContainText(component);
		await expect(
			page.locator(".react-flow").getByText(relationship, { exact: true }),
		).toBeVisible();
		await page.getByTestId("tab-architecture").click();
		await expect(
			page.getByRole("region", { name: "Groups" }).getByRole("button", { name: component }),
		).toBeVisible();
		await expect(
			page.getByRole("region", { name: "Layers" }).getByRole("button", { name: component }),
		).toBeVisible();
		await page.getByTestId("tab-threats").click();
		await expect(page.getByText(/No current STRIDE results/)).toBeVisible();

		await page.getByTestId("btn-present").click();
		const dialog = page.getByRole("dialog");
		const downloading = page.waitForEvent("download");
		await dialog.getByRole("button", { name: "Export SVG" }).click();
		const svg = await readFile(await (await downloading).path(), "utf8");
		expect(svg).toContain(component);
		expect(svg).toContain(relationship);

		if (id === "event-pipeline") {
			const deliveryY = svg.match(
				/<text x="[^"]+" y="([^"]+)"[^>]*>Consume fulfillment jobs<\/text>/,
			)?.[1];
			const subscriptionY = svg.match(
				/<text x="[^"]+" y="([^"]+)"[^>]*>Queue subscription<\/text>/,
			)?.[1];
			expect(Number(deliveryY) - Number(subscriptionY)).toBeGreaterThan(24);
		}

		if (id === "cloud-service") {
			await page.keyboard.press("Escape");
			const saved = await saveDocument(page);
			await openDocument(page, await saved.path());
			await expect(page.getByTestId("node-processor")).toContainText(component);
			await page.getByTestId("tab-threats").click();
			await expect(page.getByText(/No current STRIDE results/)).toBeVisible();
			await page.getByTestId("btn-stride-analyze").click();
			await expect(page.getByRole("button", { name: /Spoofing of Orders API/ })).toBeVisible();
			await expect(page.getByTestId("node-processor")).toContainText(component);
		}
	});
}
