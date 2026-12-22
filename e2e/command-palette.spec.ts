import type { Page } from "@playwright/test";
import { expect, test, waitForCanvasSettled } from "./fixtures";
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

test("components added from the command palette stay visible and apart", async ({ page }) => {
	await page.getByTestId("btn-new").click();
	await expect(page.locator(".react-flow__pane")).toBeVisible();
	for (const name of ["Web Server", "SQL Database", "Cache"]) {
		await run(page, `add ${name}`, `Add ${name}`);
		await expect(page.locator(".react-flow__node").filter({ hasText: name })).toBeVisible();
	}
	const pane = await page.locator(".react-flow__pane").boundingBox();
	const boxes = await page.locator(".react-flow__node").evaluateAll((nodes) =>
		nodes.map((node) => {
			const { left, right, top, bottom } = node.getBoundingClientRect();
			return { left, right, top, bottom };
		}),
	);
	expect(boxes).toHaveLength(3);
	for (const [index, box] of boxes.entries()) {
		expect(box.left).toBeGreaterThanOrEqual(pane?.x ?? Number.NaN);
		expect(box.right).toBeLessThanOrEqual((pane?.x ?? 0) + (pane?.width ?? 0));
		expect(box.bottom).toBeLessThanOrEqual((pane?.y ?? 0) + (pane?.height ?? 0));
		for (const other of boxes.slice(index + 1)) {
			expect(box.bottom <= other.top || other.bottom <= box.top).toBe(true);
		}
	}
});
