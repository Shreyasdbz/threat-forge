import { createModel, expect, test } from "./fixtures";

test.describe("Empty States", () => {
	test("canvas shows empty state before creating model", async ({ page }) => {
		await page.goto("/app");
		await expect(page.getByTestId("empty-canvas")).toBeVisible();
		await expect(page.getByRole("heading", { name: "Start a model" })).toBeVisible();
		await expect(page.getByTestId("btn-empty-new")).toBeVisible();
		await expect(page.getByTestId("btn-empty-open")).toBeVisible();
	});

	test("properties tab shows placeholder when nothing selected", async ({ page }) => {
		await page.goto("/app");
		await createModel(page);
		const rightPanel = page.getByTestId("right-panel");
		await expect(rightPanel).toContainText("Select a component or connector.");
	});

	test("threats tab shows empty state with no threats", async ({ page }) => {
		await page.goto("/app");
		await createModel(page);
		await page.getByTestId("tab-threats").click();
		const rightPanel = page.getByTestId("right-panel");
		await expect(rightPanel).toContainText("Add a component to run STRIDE.");
	});

	test("AI tab shows no API key message before configuring", async ({ page }) => {
		await page.goto("/app");
		await createModel(page);
		await page.getByTestId("tab-ai").click();
		const rightPanel = page.getByTestId("right-panel");
		await expect(rightPanel).toContainText("No API key configured");
		await expect(rightPanel).toContainText("AI is optional");
	});
});
