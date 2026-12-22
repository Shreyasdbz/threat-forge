import { readFile } from "node:fs/promises";
import { createModel, expect, test } from "./fixtures";

test.describe("App Launch", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/app");
	});

	test("shows empty canvas state on launch", async ({ page }) => {
		await expect(page.getByTestId("empty-canvas")).toBeVisible();
		await expect(page.getByTestId("btn-empty-new")).toBeVisible();
		await expect(page.getByTestId("btn-empty-open")).toBeVisible();
	});

	test("has top menu bar with controls", async ({ page }) => {
		await expect(page.getByTestId("top-menu-bar")).toBeVisible();
		await expect(page.getByTestId("btn-new")).toBeVisible();
		await expect(page.getByTestId("btn-save")).toBeVisible();
	});

	test("has status bar at bottom", async ({ page }) => {
		await expect(page.getByTestId("status-bar")).toBeVisible();
	});

	test("keeps top-menu controls visible with a long document title at minimum width", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 900, height: 700 });
		await createModel(page);

		await page.getByTitle("Untitled Threat Model - Double-click to rename").dblclick();
		const titleInput = page.getByTestId("top-menu-bar").locator("input");
		const title = "Customer Identity Access Model Customer Identity Access Model";
		await titleInput.fill(title);
		const download = page.waitForEvent("download");
		await titleInput.press("Enter");
		const saved = await download;
		expect(saved.suggestedFilename()).toBe(
			"customer-identity-access-model-customer-identity-access-model.thf",
		);
		expect(await readFile(await saved.path(), "utf8")).toContain(`title: ${title}`);

		await expect(page.getByTestId("canvas-count-badge")).toBeHidden();
		await expect(page.getByTestId("btn-settings-dialog")).toBeInViewport({ ratio: 1 });

		await page.setViewportSize({ width: 1280, height: 700 });
		await expect(
			page.getByRole("region", {
				name: "Canvas summary: 0 components, 0 data flows, 0 identified threats, 0 mitigated threats",
			}),
		).toBeVisible();
		await expect(page.getByTestId("btn-settings-dialog")).toBeInViewport({ ratio: 1 });
	});

	test("keeps the header on one row with threat counts and a long title", async ({ page }) => {
		await page.getByTestId("template-ecommerce-platform").click();
		await page.getByTestId("tab-threats").click();
		await page.getByTestId("btn-stride-analyze").click();
		const counts = page.getByTestId("canvas-count-badge");
		const header = page.getByTestId("top-menu-bar");
		await header.getByTitle(/Double-click to rename$/).dblclick();
		const title = header.getByRole("textbox");
		await title.fill("Payments platform threat model for the 2027 regional rollout");
		await Promise.all([page.waitForEvent("download"), title.press("Enter")]);
		for (const [width, shown] of [
			[1024, ["Threats", "Mitigated"]],
			[1280, ["Components", "Data flows", "Threats", "Mitigated"]],
		] as const) {
			await page.setViewportSize({ width, height: 800 });
			for (const label of ["Components", "Data flows", "Threats", "Mitigated"]) {
				const term = counts.getByText(label, { exact: true });
				if (shown.some((name) => name === label)) await expect(term).toBeVisible();
				else await expect(term).toBeHidden();
			}
			const middles = await header.evaluate((bar) =>
				[...bar.querySelectorAll("button")]
					.filter((button) => button.offsetParent)
					.map((button) => {
						const { top, bottom } = button.getBoundingClientRect();
						return (top + bottom) / 2;
					}),
			);
			await expect(page.getByTestId("btn-settings-dialog")).toBeInViewport({ ratio: 1 });
			expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(4);
		}
	});
});
