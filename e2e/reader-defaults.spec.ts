import { expect, test, waitForCanvasSettled } from "./fixtures";
import { openDocument } from "./support/interactions";

test("a flow saved without its optional fields opens in the inspector", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await waitForCanvasSettled(page, 2);
	await page.locator('.react-flow__edge[data-id="submit"]').click({ force: true });
	await expect(page.getByTestId("right-panel")).toBeVisible();
	await expect(page.getByTestId("app-layout")).toBeVisible();
});
