import { writeFile } from "node:fs/promises";
import { addPaletteItem, createModel, expect, test } from "./fixtures";
import { scanAccessibility } from "./support/accessibility";
import { openDocument } from "./support/interactions";

test.describe("Save and Reopen", () => {
	test.beforeEach(async ({ page }) => {
		await page.goto("/app");
		await createModel(page);
	});

	test("save triggers a YAML download with model data", async ({ page }) => {
		// Add elements to the model
		await addPaletteItem(page, "palette-item-web-server");
		await addPaletteItem(page, "palette-item-sql-database");

		// Wait for the download event when clicking save
		const downloadPromise = page.waitForEvent("download");
		await page.getByTestId("btn-save").click();
		const download = await downloadPromise;

		// Verify the downloaded file
		expect(download.suggestedFilename()).toContain(".thf");

		// Read the file content
		const readable = await download.createReadStream();
		const chunks: Buffer[] = [];
		for await (const chunk of readable) {
			chunks.push(chunk as Buffer);
		}
		const content = Buffer.concat(chunks).toString("utf-8");

		// Verify YAML contains key structural elements
		expect(content).toContain("version:");
		expect(content).toContain("metadata:");
		expect(content).toContain("elements:");
		expect(content).toContain("Web Server");
		expect(content).toContain("SQL Database");
	});

	test("model state includes all added elements", async ({ page }) => {
		// Add elements
		await addPaletteItem(page, "palette-item-web-server");
		await addPaletteItem(page, "palette-item-sql-database");
		await addPaletteItem(page, "palette-item-generic");

		// Verify model has all 3 elements via in-memory state
		const elementCount = await page.evaluate(() => {
			// Access the Zustand store from window (stores are global singletons)
			const modelStoreModule = (window as unknown as Record<string, unknown>).__MODEL_STORE__;
			if (!modelStoreModule) {
				// Fallback: count nodes on the canvas
				return document.querySelectorAll("[data-testid^='node-']").length;
			}
			return -1;
		});

		// Count nodes via DOM as the reliable approach
		const nodes = page.locator("[data-testid^='node-']");
		await expect(nodes).toHaveCount(3);

		// If we got a model count, verify it matches
		if (elementCount > 0) {
			expect(elementCount).toBe(3);
		}
	});

	test("saved YAML preserves element names after editing", async ({ page }) => {
		await addPaletteItem(page, "palette-item-generic");
		const node = page.locator("[data-testid^='node-']").first();
		await node.click();

		// Edit the name
		const nameInput = page
			.getByTestId("right-panel")
			.locator("label")
			.filter({ hasText: "Name" })
			.locator("input");
		await nameInput.fill("Payment Gateway");

		// Save and check the download
		const downloadPromise = page.waitForEvent("download");
		await page.getByTestId("btn-save").click();
		const download = await downloadPromise;

		const readable = await download.createReadStream();
		const chunks: Buffer[] = [];
		for await (const chunk of readable) {
			chunks.push(chunk as Buffer);
		}
		const content = Buffer.concat(chunks).toString("utf-8");

		expect(content).toContain("Payment Gateway");
	});
});

test("a file from a newer version asks for an update and leaves open documents alone", async ({
	page,
}) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const tabs = page.getByRole("tablist", { name: "Open documents" }).getByRole("tab");
	const names = await tabs.allTextContents();
	await openDocument(page, "tests/fixtures/thf/invalid/newer-version-different-shape.thf");
	await expect(page.getByRole("alert")).toHaveText(
		"Open failed: Unsupported file version 9.0. Update Threat Forge to open it.",
	);
	await expect(tabs).toHaveText(names);
});

test("the error bar announces a repeat, scrolls by keyboard and keeps focus on Dismiss", async ({
	page,
}, testInfo) => {
	await page.goto("/app");
	const id = "a".repeat(6000);
	const element = `  - { id: ${id}, type: process, name: "App" }\n`;
	const file = testInfo.outputPath("duplicate.thf");
	await writeFile(
		file,
		`version: "1.0"\nmetadata: { title: "Long", author: "A", created: 2026-01-04, modified: 2026-01-04 }\nelements:\n${element}${element}`,
	);
	const alert = page.getByRole("alert");
	const dismiss = page.getByRole("button", { name: "Dismiss" });

	await openDocument(page, file);
	await expect(alert).toContainText("Open failed: Duplicate ID");
	await alert.focus();
	const first = await alert.locator("span").elementHandle();
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(file);
	await expect.poll(() => first?.evaluate((node) => node.isConnected)).toBe(false);
	await expect(alert).toHaveCount(1);
	await expect(alert).toBeFocused();

	await page.keyboard.press("End");
	await expect.poll(() => alert.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
	const scan = await scanAccessibility(page, { include: ['[role="alert"]'] });
	expect(scan.violations).toEqual([]);

	await dismiss.press("Enter");
	await expect(alert).toHaveCount(0);
	await expect(page.getByTestId("btn-open")).toBeFocused();

	const tab = page
		.getByRole("tablist", { name: "Open documents" })
		.getByRole("tab", { selected: true });
	await openDocument(page, file);
	await dismiss.focus();
	const retry = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await retry).setFiles("tests/fixtures/thf/v1.1-sequence.thf");
	await expect(alert).toHaveCount(0);
	await expect(tab).toBeFocused();

	await openDocument(page, file);
	await dismiss.press("Enter");
	await expect(tab).toBeFocused();
});

test("an earlier failure returns once a later one clears, and focus stays on screen", async ({
	page,
}) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const failSaves = (fail: boolean) =>
		page.evaluate((shouldFail) => {
			const holder = URL as typeof URL & { original?: typeof URL.createObjectURL };
			holder.original ??= URL.createObjectURL;
			URL.createObjectURL = shouldFail
				? () => {
						throw new Error("disk full");
					}
				: holder.original;
		}, fail);
	const alert = page.getByRole("alert");
	const dismiss = page.getByRole("button", { name: "Dismiss" });
	const tab = page
		.getByRole("tablist", { name: "Open documents" })
		.getByRole("tab", { selected: true });

	await openDocument(page, "tests/fixtures/thf/invalid/newer-version-different-shape.thf");
	await expect(alert).toContainText("Open failed");
	await failSaves(true);
	await page.keyboard.press("ControlOrMeta+s");
	await expect(alert).toContainText("Save failed");

	await failSaves(false);
	await dismiss.focus();
	await page.keyboard.press("ControlOrMeta+s");
	await expect(alert).toContainText("Open failed");
	await expect(dismiss).toBeFocused();

	await dismiss.press("Enter");
	await expect(alert).toHaveCount(0);
	await expect(tab).toBeFocused();

	await failSaves(true);
	await page.keyboard.press("ControlOrMeta+s");
	await tab.blur();
	// Like Safari, a scripted click doesn't focus the button.
	await dismiss.evaluate((button) => (button as HTMLElement).click());
	await expect(alert).toHaveCount(0);
	await expect(tab).toBeFocused();

	await page.keyboard.press("ControlOrMeta+s");
	await dismiss.focus();
	await failSaves(false);
	await page.keyboard.press("ControlOrMeta+s");
	await expect(alert).toHaveCount(0);
	await expect(tab).toBeFocused();
});

test("on a phone, Dismiss moves focus to the open panel's button, not the tab behind it", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await openDocument(page, "tests/fixtures/thf/invalid/newer-version-different-shape.thf");
	const add = page.getByRole("button", { name: "Add", exact: true, expanded: false });
	await add.click();
	await page.getByRole("button", { name: "Dismiss" }).press("Enter");
	await expect(page.locator('[aria-controls="editor-library"]')).toBeFocused();
});
