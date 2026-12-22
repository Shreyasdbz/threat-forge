import { expect, test, waitForCanvasSettled } from "./fixtures";
import { openDocument } from "./support/interactions";

test("a flow saved without its optional fields opens in the inspector", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await waitForCanvasSettled(page, 2);
	const inspector = page.getByTestId("right-panel");
	await page.getByTestId("node-customer").click();
	await expect(inspector.getByRole("heading", { name: "Customer" })).toBeVisible();
	await page.locator('.react-flow__edge[data-id="submit"]').press("Shift+F10");
	await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
	await expect(inspector.getByText("Customer → Checkout")).toBeVisible();
	await expect(inspector.getByPlaceholder("Comma-separated data items")).toHaveValue("");
});
