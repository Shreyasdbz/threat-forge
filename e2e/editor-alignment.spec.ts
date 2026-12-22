import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const left = async (locator: Locator) => Math.round((await locator.boundingBox())?.x ?? Number.NaN);

/** The left edge of a row's text, which can sit inside padding and an icon. */
const textLeft = (locator: Locator) =>
	locator.evaluate((element) => {
		const range = document.createRange();
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			if (walker.currentNode.textContent?.trim()) {
				range.selectNodeContents(walker.currentNode);
				return Math.round(range.getBoundingClientRect().left);
			}
		}
		return Number.NaN;
	});

/** Font sizes of the visible text in a row. */
const fontSizes = (row: Locator) =>
	row.evaluate((element) => {
		const sizes = new Set<string>();
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			const parent = walker.currentNode.parentElement;
			if (walker.currentNode.textContent?.trim() && parent?.checkVisibility())
				sizes.add(getComputedStyle(parent).fontSize);
		}
		return [...sizes];
	});

async function expectEditorEdges(page: Page) {
	const empty = page.getByTestId("empty-canvas");
	const title = await left(empty.getByRole("heading", { name: "Start a model" }));
	for (const name of ["Starters", "Examples"]) {
		const section = empty.locator("section").filter({ has: page.getByRole("heading", { name }) });
		expect(await left(section.getByRole("heading", { name }))).toBe(
			await textLeft(section.getByRole("button").first()),
		);
	}
	expect(await left(empty.getByTestId("btn-empty-new"))).toBe(title);

	const library = page.getByTestId("component-palette");
	const edge = await textLeft(library.getByRole("heading", { name: "Generic" }));
	for (const heading of ["Library", "Services"])
		expect(await textLeft(library.getByRole("heading", { name: heading }))).toBe(edge);
	for (const row of [
		library.getByTestId("library-search"),
		// A row's glyph, inside the hover fill that extends past the edge.
		library.getByTestId("palette-item-generic").locator("svg"),
		library.getByTestId("palette-item-web-server").locator("svg"),
	])
		expect(await left(row)).toBe(edge);
	for (const control of [library.getByTestId("library-search"), library.getByRole("combobox")])
		await expect(control).toHaveCSS("font-size", "13px");
}

test("headings and rows share one left edge", async ({ page }) => {
	await page.goto("/app");
	await expectEditorEdges(page);

	await page.getByTestId("template-cloud-service").click();
	await page.getByTestId("btn-first-review").click();
	const panel = page.getByRole("tabpanel", { name: "Threats" });
	const heading = panel.getByRole("heading", { name: /Threats/ });
	await expect(panel.getByTestId("threat-card").first()).toBeVisible();
	const inspectorEdge = await left(heading);
	expect(inspectorEdge - (await left(panel))).toBe(16);
	expect(await left(panel.getByTestId("threat-card").first().locator("svg").first())).toBe(
		inspectorEdge,
	);

	await page.getByTestId("tab-architecture").click();
	const architecture = page.getByRole("tabpanel", { name: "Architecture" });
	const layer = architecture.getByRole("article").first();
	expect(await textLeft(layer.getByRole("button").first())).toBe(
		await textLeft(layer.getByRole("heading")),
	);

	await page.getByTestId("node-processor").click();
	await page.getByTestId("tab-properties").click();
	const properties = page.getByRole("tabpanel", { name: "Properties" });
	const fieldEdge = await textLeft(properties.getByRole("heading", { name: "Architecture" }));
	expect(await textLeft(properties.getByRole("button", { name: "Browse layers and groups" }))).toBe(
		fieldEdge,
	);
	expect(await textLeft(properties.getByRole("button", { name: /Spoofing of Orders API/ }))).toBe(
		fieldEdge,
	);
	await expect(properties.getByRole("combobox").first()).toHaveCSS("font-size", "13px");
});

test("each toolbar row uses one type size", async ({ page }) => {
	await page.goto("/app");
	await page.getByTestId("template-cloud-service").click();
	await expect(page.locator(".react-flow__node").first()).toBeVisible();
	const tabRow = page.getByRole("tablist", { name: "Open documents" }).locator("xpath=../..");
	for (const row of [page.getByRole("banner"), tabRow])
		expect(await fontSizes(row)).toEqual(["13px"]);
	await page.getByTestId("btn-export").click();
	await expect(page.getByRole("menuitem", { name: "SVG" })).toHaveCSS("font-size", "13px");
});
