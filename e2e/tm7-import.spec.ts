import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures";

test("imports the native TM7 reference fixture into a new browser tab", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 775 });
	await page.goto("/app");
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		page.getByTestId("btn-import").click(),
	]);
	await chooser.setFiles("src-tauri/src/importers/fixtures/tmt-4.3-sample.tm7");
	await expect(
		page
			.getByRole("tablist", { name: "Open documents" })
			.getByRole("tab", { name: "Payments & Billing Platform" }),
	).toBeVisible();
	await expect(page.getByTestId("node-payments-billing-api")).toBeVisible();
	await expect(page.getByText("Browse & Checkout", { exact: true })).toBeVisible();
	const canvas = page.locator(".react-flow");
	const database = canvas.getByTestId("node-billing-database");
	await expect
		.poll(async () => {
			const [area, node] = await Promise.all([canvas.boundingBox(), database.boundingBox()]);
			return area != null && node != null && node.x + node.width <= area.x + area.width;
		})
		.toBe(true);
	await page.getByTestId("tab-threats").click();
	await expect(
		page.getByText('SQL Injection against "Billing Database"', { exact: true }),
	).toBeVisible();
});

test("rejects a non-TM7 XML file without opening a document", async ({ page }) => {
	await page.goto("/app");
	const tabs = page.getByRole("tablist", { name: "Open documents" }).getByRole("tab");
	const count = await tabs.count();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		page.getByTestId("btn-import").click(),
	]);
	await chooser.setFiles({
		name: "other.tm7",
		mimeType: "application/xml",
		buffer: Buffer.from("<OtherDocument/>"),
	});
	await expect(page.getByRole("alert")).toHaveText("Import failed: This is not a valid .tm7 file.");
	await expect(tabs).toHaveCount(count);
});

test.describe("importer unavailable", () => {
	test.use({
		// Playwright reads a bare two-item array as [value, options].
		allowedBrowserEvents: [
			[
				{
					channel: "requestfailed",
					pattern: /^GET http:\/\/[^/]+\/scene\/renderer_bg\.wasm — net::ERR_FAILED$/,
				},
				{ channel: "console.error", pattern: /^Failed to load resource: net::ERR_FAILED$/ },
			],
			{ scope: "test" },
		],
	});

	test("doesn't blame the file when the importer can't load", async ({ page }) => {
		await page.route("**/scene/renderer_bg.wasm", (route) => route.abort());
		await page.goto("/app");
		const [chooser] = await Promise.all([
			page.waitForEvent("filechooser"),
			page.getByTestId("btn-import").click(),
		]);
		await chooser.setFiles("src-tauri/src/importers/fixtures/tmt-4.3-sample.tm7");
		await expect(page.getByRole("alert")).toHaveText(
			"Import failed: The importer could not load. Try again.",
		);
	});
});

test("rejects a TM7 truncated between elements in the picker and WASM parser", async ({ page }) => {
	const fixture = await readFile("src-tauri/src/importers/fixtures/tmt-4.3-sample.tm7", "utf8");
	const offset = fixture.indexOf("<Lines ");
	expect(offset).toBeGreaterThan(0);
	const truncated = fixture.slice(0, offset);
	await page.goto("/app");

	const error = await page.evaluate(async (source) => {
		const url = "/scene/renderer.js";
		const renderer = await import(url);
		await renderer.default();
		try {
			renderer.import_tm7(source);
		} catch (error) {
			return String(error);
		}
		return null;
	}, truncated);
	expect(error).toContain("Could not import the selected .tm7 file.");

	const tabs = page.getByRole("tablist", { name: "Open documents" }).getByRole("tab");
	const count = await tabs.count();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		page.getByTestId("btn-import").click(),
	]);
	await chooser.setFiles({
		name: "truncated.tm7",
		mimeType: "application/xml",
		buffer: Buffer.from(truncated),
	});
	await expect(page.getByRole("alert")).toHaveText("Import failed: This is not a valid .tm7 file.");
	await expect(tabs).toHaveCount(count);
});
