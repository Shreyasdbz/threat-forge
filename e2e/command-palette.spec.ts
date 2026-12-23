import type { Page } from "@playwright/test";
import {
	addPaletteItem,
	createModel,
	expect,
	test,
	waitForCanvasReady,
	waitForCanvasSettled,
} from "./fixtures";
import { openDocument } from "./support/interactions";
import { buildOfflineInterview } from "./support/interview";

async function run(page: Page, query: string, label: string) {
	await page.keyboard.press("ControlOrMeta+k");
	const palette = page.getByTestId("command-palette");
	await palette.getByRole("textbox", { name: "Search commands" }).fill(query);
	await expect(palette.getByRole("button").first()).toHaveText(new RegExp(`^${label}`));
	await page.keyboard.press("Enter");
	await expect(palette).toBeHidden();
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/app");
});

test("the command palette runs the main actions on the open model", async ({ page }) => {
	await page.getByRole("button", { name: "Try Cloud Service" }).click();
	await waitForCanvasSettled(page, 5);
	const opener = page.getByTestId("tab-properties");
	await opener.focus();

	await run(page, "stride", "Run STRIDE");
	await expect(page.getByTestId("tab-threats")).toHaveAttribute("aria-selected", "true");
	await expect(page.getByRole("heading", { name: /^Threats\s*\d+$/ })).toBeVisible();

	for (const format of ["SVG", "PNG", "HTML", "Markdown"]) {
		const download = page.waitForEvent("download");
		await run(page, `export ${format}`, `Export ${format}`);
		expect((await download).suggestedFilename()).toMatch(
			new RegExp(`\\.${format === "Markdown" ? "md" : format.toLowerCase()}$`),
		);
	}

	await run(page, "present", "Present");
	const presentation = page.getByRole("dialog", { name: "Cloud Service" });
	await expect(presentation.getByRole("img", { name: /^Diagram of/ })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(presentation).toBeHidden();
	await expect(opener).toBeFocused();

	await run(page, "tours", "Tours");
	await expect(page.getByRole("dialog", { name: "Tours" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(opener).toBeFocused();

	await run(page, "shortcuts", "Keyboard shortcuts");
	await expect(page.getByTestId("keyboard-shortcuts-dialog")).toBeVisible();
	await page.keyboard.press("Escape");

	await run(page, "sequence", "New sequence");
	await expect(page.getByRole("combobox", { name: "Diagram view" })).toHaveValue("sequence-1");

	await run(page, "interview", "Guided interview");
	const interview = page.getByRole("region", { name: "Guided interview" });
	await expect(interview).toBeVisible();
	await run(page, "sequence", "New sequence");
	await expect(interview).toBeHidden();
	await expect(page.getByRole("combobox", { name: "Diagram view" })).toHaveValue("sequence-2");

	await run(page, "interview", "Resume interview");
	await expect(interview).toBeVisible();
	await run(page, "interview", "Guided interview");
	await expect(interview).toBeHidden();
	await run(page, "interview", "Resume interview");
	await expect(interview).toBeVisible();
	await run(page, "stride", "Run STRIDE");
	await expect(interview).toBeHidden();
	await expect(page.getByRole("heading", { name: /^Threats/ })).toBeVisible();
});

test("a completed interview cannot be resumed after hiding it and undoing the additions", async ({
	page,
}) => {
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const interview = await buildOfflineInterview(page);
	await interview.getByRole("button", { name: "Apply", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Interview additions applied" })).toBeVisible();
	await run(page, "interview", "Guided interview");
	const worker = page.locator(".react-flow__node").filter({ hasText: "Billing worker" });
	await expect(worker).toBeVisible();
	await page.keyboard.press("ControlOrMeta+z");
	await expect(worker).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Resume interview" })).toHaveCount(0);
	await run(page, "interview", "Guided interview");
	await expect(
		interview.getByRole("textbox", { name: "What system are you modeling?" }),
	).toHaveValue("");
});

async function expectPlacement(page: Page, count: number) {
	await waitForCanvasSettled(page, count);
	const pane = await page.locator(".react-flow__pane").boundingBox();
	if (!pane) throw new Error("Graph is hidden");
	const boxes = await page.locator(".react-flow__node").evaluateAll((nodes) =>
		nodes.map((node) => {
			const { left, right, top, bottom } = node.getBoundingClientRect();
			return { left, right, top, bottom };
		}),
	);
	expect(boxes).toHaveLength(count);
	const first = boxes[0];
	expect((first.left + first.right) / 2).toBeCloseTo(pane.x + pane.width / 2, 0);
	expect((first.top + first.bottom) / 2).toBeCloseTo(pane.y + pane.height / 2, 0);
	for (const [index, box] of boxes.entries()) {
		expect(box.left).toBeGreaterThanOrEqual(pane.x);
		expect(box.right).toBeLessThanOrEqual(pane.x + pane.width);
		expect(box.top).toBeGreaterThanOrEqual(pane.y);
		expect(box.bottom).toBeLessThanOrEqual(pane.y + pane.height);
		for (const other of boxes.slice(index + 1)) {
			expect(
				box.bottom <= other.top ||
					other.bottom <= box.top ||
					box.right <= other.left ||
					other.right <= box.left,
			).toBe(true);
		}
	}
}

for (const { width, height, count } of [
	{ width: 1440, height: 900, count: 10 },
	{ width: 390, height: 844, count: 3 },
]) {
	test(`components added from the command palette stay visible and apart at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height });
		await page.getByTestId("btn-empty-new").click();
		await waitForCanvasReady(page);
		const inspector = page.getByRole("button", { name: "Inspector", exact: true });
		if (width === 390) await inspector.click();
		const names = ["Web Server", "SQL Database", "Cache"];
		for (let i = 0; i < count; i++) {
			const name = names[i % names.length];
			await run(page, `add ${name}`, `Add ${name}`);
			const nodes = page.locator(".react-flow__node");
			await expect(nodes).toHaveCount(i + 1);
			await expect(nodes.last()).toContainText(name);
		}
		if (width === 390) await expect(inspector).toHaveAttribute("aria-expanded", "false");
		await expectPlacement(page, count);
	});
}

test("adding a component reveals the graph and keeps the interview draft", async ({ page }) => {
	await createModel(page);
	await run(page, "sequence", "New sequence");
	const view = page.getByRole("combobox", { name: "Diagram view" });
	await expect(view).toHaveValue("sequence-1");
	await run(page, "interview", "Guided interview");
	const interview = page.getByRole("region", { name: "Guided interview" });
	await expect(interview).toBeVisible();
	await run(page, "add Web Server", "Add Web Server");
	await expect(interview).toBeHidden();
	await expect(view).toHaveValue("");
	await expect(page.getByRole("button", { name: "Resume interview" })).toBeVisible();
	await expectPlacement(page, 1);
});

test("library additions use the visible graph when a sequence is open", async ({ page }) => {
	await createModel(page);
	await run(page, "sequence", "New sequence");
	const view = page.getByRole("combobox", { name: "Diagram view" });
	await expect(view).toHaveValue("sequence-1");
	await page.getByTestId("palette-item-generic").click();
	await expect(view).toHaveValue("");
	for (let i = 1; i < 10; i++) await addPaletteItem(page, "palette-item-web-server");
	await expectPlacement(page, 10);
});

test("palette and library additions keep clear of a boundary too narrow for the insertion column", async ({
	page,
}) => {
	await createModel(page);
	await page.getByTestId("palette-item-trust-boundary").click();
	await waitForCanvasSettled(page, 1);
	await run(page, "add Web Server", "Add Web Server");
	await waitForCanvasSettled(page, 2);
	await addPaletteItem(page, "palette-item-sql-database");
	await waitForCanvasSettled(page, 3);
	const boundary = await page.locator(".react-flow__node-trustBoundary").boundingBox();
	if (!boundary) throw new Error("Boundary is hidden");
	const components = page.locator(".react-flow__node-dfdElement");
	await expect(components).toHaveCount(2);
	for (const node of await components.all()) {
		const box = await node.boundingBox();
		if (!box) throw new Error("Component is hidden");
		expect(box.y).toBeGreaterThan(boundary.y + boundary.height);
	}
});
