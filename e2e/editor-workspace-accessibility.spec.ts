import type { Locator, Page } from "@playwright/test";
import { createModel, expect, test } from "./fixtures";
import { assertNoSeriousAccessibilityViolations, scanAccessibility } from "./support/accessibility";
import { openDocument } from "./support/interactions";

const fixture = "tests/fixtures/thf/architecture-canonical-full.thf";

for (const colorScheme of ["light", "dark"] as const) {
	test.describe(`${colorScheme} editor`, () => {
		test.use({ colorScheme });

		test("main editor states pass automated WCAG checks", async ({ page }) => {
			await page.goto("/app");
			await expect(page.getByTestId("empty-canvas")).toBeVisible();
			await test.step("empty workspace", async () => {
				await page.getByTestId("btn-empty-new").hover();
				await assertNoSeriousAccessibilityViolations(page);
			});
			await openDocument(page, fixture);
			await expect(page.getByTestId("local-persistence-status")).toHaveText(
				"Saved in this browser",
			);
			await page.getByTestId("node-web-app").click();
			await expect(page.getByRole("heading", { name: "Web Application" })).toBeVisible();

			for (const tab of ["Properties", "Architecture", "Threats", "AI"]) {
				await test.step(tab, async () => {
					await page.getByRole("tab", { name: tab, exact: true }).click();
					await expect(page.getByRole("tabpanel", { name: tab, exact: true })).toBeVisible();
					await assertNoSeriousAccessibilityViolations(page);
				});
			}

			await test.step("settings", async () => {
				await page.getByTestId("btn-settings-dialog").click();
				await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
				await assertNoSeriousAccessibilityViolations(page);
			});
		});
	});
}

test("operates the inspector, dialogs and a canvas selection by keyboard", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, fixture);
	const tabs = page.getByRole("tablist", { name: "Inspector" });
	const properties = tabs.getByRole("tab", { name: "Properties" });
	const architecture = tabs.getByRole("tab", { name: "Architecture" });
	await properties.focus();
	await page.keyboard.press("ArrowRight");
	await expect(architecture).toBeFocused();
	const tooltip = page.locator('[data-slot="tooltip-content"]');
	await expect(tooltip).toBeVisible();
	await expect(tooltip).toHaveText("Architecture");
	await expect(properties).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("Tab");
	await expect(page.getByRole("tabpanel", { name: "Properties", exact: true })).toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(properties).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(architecture).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(architecture).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("Tab");
	await expect(page.getByRole("tabpanel", { name: "Architecture", exact: true })).toBeFocused();

	const settings = page.getByTestId("btn-settings-dialog");
	await settings.press("Enter");
	const dialog = page.getByRole("dialog", { name: "Settings" });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole("button", { name: "General" })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(settings).toBeFocused();

	await page.keyboard.press("Control+k");
	const commands = page.getByRole("dialog", { name: "Command palette" });
	await expect(commands.getByRole("textbox", { name: "Search commands" })).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Escape");
	await expect(commands).toBeHidden();
	await expect(settings).toBeFocused();

	await page.getByRole("button", { name: "Select boundary" }).first().press("Enter");
	await expect(properties).toHaveAttribute("aria-selected", "true");
	await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(
		"Corporate Network",
	);
});

test("Settings keeps sections apart from reset and preserves selection across layouts", async ({
	page,
	browserName,
}) => {
	const resize = (width: number) => page.setViewportSize({ width, height: 844 });
	await resize(390);
	await page.goto("/app");
	const opener = page.getByTestId("btn-settings-dialog");
	await opener.press("Enter");
	const dialog = page.getByRole("dialog", { name: "Settings" });
	const button = (name: string) => dialog.getByRole("button", { name, exact: true });
	const sections = ["General", "Appearance", "AI", "Updates", "Support"].map(button);
	await expect(sections[0]).toBeFocused();
	await page.evaluate(() => document.fonts.ready);

	async function bounds(control: Locator) {
		await expect(control).toBeInViewport({ ratio: 1 });
		return control.evaluate((element) => {
			const { top, bottom, left, right } = element.getBoundingClientRect();
			return { top, bottom, left, right, overflow: element.scrollWidth - element.clientWidth };
		});
	}

	async function checkCompactLayout() {
		const frame = await bounds(dialog);
		const title = await bounds(dialog.getByRole("heading", { name: "Settings" }));
		const close = await bounds(button("Close settings"));
		const reset = await bounds(button("Reset to defaults"));
		const setting = await bounds(dialog.getByRole("switch").first());
		const choices = await Promise.all(sections.map(bounds));
		expect(frame.overflow).toBe(0);
		for (const box of [title, close, ...choices, reset]) {
			expect(box.left).toBeGreaterThanOrEqual(frame.left);
			expect(box.right).toBeLessThanOrEqual(frame.right);
			expect(box.overflow).toBe(0);
		}
		expect(title.right).toBeLessThanOrEqual(close.left);
		expect((title.top + title.bottom) / 2).toBeCloseTo((close.top + close.bottom) / 2, 0);
		expect(setting.bottom).toBeLessThan(reset.top);
		for (const [index, choice] of choices.entries()) {
			expect(choice.top).toBeGreaterThanOrEqual(Math.max(title.bottom, close.bottom));
			expect(choice.bottom).toBeLessThan(setting.top);
			const previous = choices[index - 1];
			if (!previous) continue;
			if (previous.top === choice.top) expect(choice.left).toBeGreaterThanOrEqual(previous.right);
			else expect(choice.top).toBeGreaterThanOrEqual(previous.bottom);
		}
		return choices;
	}

	const row = await checkCompactLayout();
	for (const choice of row) expect(choice.top).toBe(row[0].top);
	// On macOS WebKit, Tab alone skips buttons and goes to the first text field.
	const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
	await page.keyboard.press(tab);
	await expect(button("Appearance")).toBeFocused();
	await page.keyboard.press("Enter");
	const current = dialog
		.getByRole("navigation", { name: "Settings sections" })
		.locator('[aria-current="true"]');
	await expect(current).toHaveText(["Appearance"]);
	const large = button("Large");
	await expect(large).toBeVisible();
	await resize(320);
	await checkCompactLayout();
	await large.click();
	await expect(page.locator("html")).toHaveCSS("font-size", "18px");
	await checkCompactLayout();
	await resize(390);
	await checkCompactLayout();
	await resize(1280);
	await expect(current).toHaveText(["Appearance"]);
	const content = await bounds(dialog.getByText("Show shortcuts"));
	const column = await Promise.all(sections.map(bounds));
	for (const [index, choice] of column.entries()) {
		expect(choice.left).toBe(column[0].left);
		expect(choice.right).toBeLessThan(content.left);
		if (index > 0) expect(choice.top).toBeGreaterThanOrEqual(column[index - 1].bottom);
	}
	await page.setViewportSize({ width: 844, height: 300 });
	await expect(button("Reset to defaults")).toBeInViewport({ ratio: 1 });
	await button("Support").press("Enter");
	await expect(button("Support")).toBeInViewport({ ratio: 1 });
	await expect(current).toHaveText(["Support"]);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(opener).toBeFocused();
});

test("uses the same native select treatment and exposes switch state", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, fixture);
	const category = page.getByRole("combobox", { name: "Component category" });
	await expect(category).toHaveAttribute("data-slot", "native-select");
	if (process.platform === "darwin") {
		// macOS Chromium leaves a closed native select unchanged on End and Home.
		await category.press("d");
		await expect(category).toHaveValue("databases");
		await category.press("Tab");
		await page.keyboard.press("Shift+Tab");
		await expect(category).toBeFocused();
		await category.pressSequentially("all");
	} else {
		await category.press("End");
		await expect(category).not.toHaveValue("all");
		await category.press("Home");
	}
	await expect(category.locator("option:checked")).toHaveText("All categories");
	await page.getByTestId("node-web-app").click();
	const type = page.getByRole("combobox", { name: "Type", exact: true });
	await expect(type).toHaveAttribute("data-slot", "native-select");

	await page.getByTestId("btn-settings-dialog").click();
	const settings = page.getByRole("dialog", { name: "Settings" });
	await expect(settings.getByRole("combobox", { name: "Language" })).toHaveCount(0);
	const autosave = settings.getByRole("switch", { name: "Autosave" });
	const indicator = autosave.locator("..");
	await expect(autosave).not.toBeChecked();
	await expect(autosave).toHaveCSS("height", "20px");
	await expect(indicator).toContainText("Off");
	await autosave.press("Space");
	await expect(autosave).toBeChecked();
	await expect(indicator).toContainText("On");
});

test("reflows editor chrome at a 200% zoom-equivalent viewport", async ({ page }) => {
	await page.setViewportSize({ width: 720, height: 450 });
	await page.goto("/app");
	await openDocument(page, fixture);
	await page.getByRole("button", { name: "Inspector", exact: true }).click();
	const tabs = page.getByRole("tablist", { name: "Inspector" });
	await tabs.getByRole("tab", { name: "Architecture" }).scrollIntoViewIfNeeded();
	await expect(tabs).toBeInViewport();
	await expect(page.getByRole("main")).toBeInViewport();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(720);
});

test("scrolls the focused inspector without moving the selected canvas node", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 500 });
	await page.goto("/app");
	await openDocument(page, fixture);
	const node = page.getByTestId("node-web-app");
	await node.click();
	const nodeWrapper = page.locator(".react-flow__node.selected");
	await expect(nodeWrapper).toHaveCount(1);
	const position = await nodeWrapper.evaluate((element) => getComputedStyle(element).transform);
	const panel = page.getByTestId("right-panel").getByRole("tabpanel", { name: "Properties" });
	await panel.focus();
	await page.keyboard.press("ArrowDown");
	await expect.poll(() => panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
	await expect(nodeWrapper).toHaveCSS("transform", position);
});

test("keeps the canvas primary and panels reachable in the compact editor", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/app");
	await openDocument(page, fixture);
	const add = page.getByRole("button", { name: "Add", exact: true });
	const inspector = page.getByRole("button", { name: "Inspector", exact: true });
	await expect(add).toBeInViewport();
	await expect(inspector).toBeInViewport();
	await expect(page.getByTestId("component-palette")).toBeHidden();
	await expect(page.getByTestId("right-panel")).toBeHidden();
	await expect(page.getByRole("main")).toBeInViewport();
	await add.click();
	const results = page.getByRole("toolbar", { name: "Library components" });
	await results.hover();
	await page.mouse.wheel(0, 300);
	await expect.poll(() => results.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
	await inspector.click();
	await expect(results).toBeHidden();
	await expect(page.getByRole("tab", { name: "Properties" })).toBeInViewport();
	await inspector.click();
	await expect(page.getByTestId("right-panel")).toBeHidden();
	await page.keyboard.press("ControlOrMeta+b");
	await expect(add).toHaveAttribute("aria-expanded", "true");
	await page.keyboard.press("2");
	await expect(page.getByRole("tab", { name: "Threats" })).toHaveAttribute("aria-selected", "true");
	await expect(add).toHaveAttribute("aria-expanded", "false");
	await page.keyboard.press("ControlOrMeta+k");
	const commandPalette = page.getByTestId("command-palette");
	await commandPalette.getByRole("textbox").fill("Toggle library");
	await page.keyboard.press("Enter");
	await expect(add).toHaveAttribute("aria-expanded", "true");
	await expect(inspector).toHaveAttribute("aria-expanded", "false");
});

test("search results can be added to the canvas with Enter", async ({ page }) => {
	await page.goto("/app");
	await createModel(page);
	await page.getByRole("textbox", { name: "Search components" }).fill("browser");
	await page.keyboard.press("Tab");
	await expect(page.getByRole("button", { name: "Web Browser" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.locator(".react-flow__node")).toHaveCount(1);
	await expect(page.locator(".react-flow__node")).toContainText("Web Browser");
});

test("the browser key disclosure has readable contrast in Daylight", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	await page.goto("/app");
	await page.getByTestId("btn-settings-dialog").click();
	const settings = page.getByRole("dialog", { name: "Settings" });
	await settings.getByRole("button", { name: "AI", exact: true }).click();
	const disclosure = settings.getByText(/API keys are encrypted before/);
	await expect(disclosure).toHaveCSS("font-size", "13px");
	await disclosure.scrollIntoViewIfNeeded();
	const scan = await scanAccessibility(page, {
		include: ['[data-testid="key-storage-disclosure"]'],
	});
	expect(
		[...scan.violations, ...scan.incomplete].filter(({ id }) => id === "color-contrast"),
	).toEqual([]);
	expect(scan.passes.find(({ id }) => id === "color-contrast")?.nodes).toHaveLength(1);
});

test("reopens both dialogs after a native dismissal request", async ({ page }) => {
	await page.goto("/app");
	const settingsButton = page.getByTestId("btn-settings-dialog");
	for (const { id, open } of [
		{ id: "settings-dialog", open: () => settingsButton.click() },
		{ id: "command-palette", open: () => page.keyboard.press("Control+k") },
	]) {
		const dialog = page.getByTestId(id);
		await open();
		await expect(dialog).toBeVisible();
		await dialog.evaluate((element: HTMLDialogElement) => element.requestClose());
		await expect(dialog).toHaveCount(0);
		await open();
		await expect(dialog).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
	}
});

for (const width of [768, 900, 1279]) {
	test(`docks one side panel at a time at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 700 });
		await page.goto("/app");
		await openDocument(page, fixture);
		const library = page.getByTestId("component-palette");
		const inspector = page.getByTestId("right-panel");
		await expect(library).toBeVisible();
		await expect(inspector).toBeHidden();

		await page.getByTestId("btn-toggle-right-panel").click();
		await expect(inspector).toBeVisible();
		await expect(library).toBeHidden();
		await page.getByTestId("btn-toggle-right-panel").click();
		await expect(inspector).toBeHidden();
		await expect(library).toBeVisible();
		await page.getByTestId("btn-toggle-left-panel").click();
		await expect(library).toBeHidden();
		await expect(inspector).toBeHidden();
		await page.getByTestId("btn-toggle-left-panel").click();
		await expect(library).toBeVisible();

		await page.getByTestId("node-web-app").click({ button: "right" });
		await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
		await expect(inspector).toBeVisible();
		await expect(library).toBeHidden();

		const tabs = await page.getByRole("tablist", { name: "Open documents" }).boundingBox();
		const add = await page.getByTestId("btn-new-document").boundingBox();
		const sequence = await page.getByRole("button", { name: "New sequence" }).boundingBox();
		if (!tabs || !add || !sequence) throw new Error("Tab row controls are hidden");
		expect(tabs.width).toBeGreaterThanOrEqual(112);
		expect(tabs.x + tabs.width).toBeLessThanOrEqual(add.x);
		expect(
			add.x + add.width <= sequence.x || add.y + add.height <= sequence.y,
			"New sequence sits beside or below the new-document button",
		).toBe(true);

		await page.setViewportSize({ width: 1280, height: 700 });
		await expect(library).toBeVisible();
		await expect(inspector).toBeVisible();

		await page.getByTestId("btn-toggle-left-panel").click();
		await page.getByTestId("btn-toggle-left-panel").click();
		await page.getByTestId("tab-threats").click();
		await page.setViewportSize({ width, height: 700 });
		await expect(inspector).toBeVisible();
		await expect(library).toBeHidden();
	});
}

for (const width of [900, 390]) {
	test(`every step of the DFD tour points at its target at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 700 });
		// The shared fixture marks this tour as seen, which stops it from starting.
		await page.addInitScript(() => localStorage.removeItem("threatforge-onboarding"));
		await page.goto("/app");
		await openDocument(page, fixture);
		const tooltip = page.getByTestId("guide-tooltip");
		const spotlight = page.getByTestId("guide-highlight");
		for (const target of ["palette-item-generic", "palette-item-trust-boundary", "tab-threats"]) {
			await expect(page.getByTestId(target)).toBeInViewport();
			await expect
				.poll(async () => {
					const hole = await spotlight.boundingBox();
					const box = await page.getByTestId(target).boundingBox();
					return (
						!!hole && !!box && Math.abs(hole.x + 8 - box.x) < 1 && Math.abs(hole.y + 8 - box.y) < 1
					);
				})
				.toBe(true);
			await tooltip.getByRole("button", { name: /Next|Done/ }).click();
		}
		await expect(tooltip).toBeHidden();
	});
}

async function expectTourStep(page: Page, target: string) {
	const control = page.getByTestId(target);
	const tooltip = page.getByTestId("guide-tooltip");
	const spotlight = page.getByTestId("guide-highlight");
	await expect(control).toBeInViewport();
	await expect(tooltip).toBeInViewport({ ratio: 1 });
	await expect
		.poll(async () => {
			const box = await control.boundingBox();
			const hole = await spotlight.boundingBox();
			const card = await tooltip.boundingBox();
			if (!box || !hole || !card) return false;
			if (Math.abs(hole.x + 8 - box.x) >= 1 || Math.abs(hole.y + 8 - box.y) >= 1) return false;
			if (target === "right-panel" && page.viewportSize()?.width === 390)
				return card.x < box.x && card.y < box.y;
			if (card.x + card.width + 12 <= box.x) return true;
			if (page.viewportSize()?.width === 1440) return false;
			return (
				card.y >= box.y + box.height + 12 ||
				card.y + card.height + 12 <= box.y ||
				card.x >= box.x + box.width + 12
			);
		}, `Card clears ${target} and spotlight follows it`)
		.toBe(true);
}

for (const width of [1440, 900, 390]) {
	test(`every step of the STRIDE tour points at its target from Properties at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: width === 390 ? 844 : 700 });
		await page.goto("/app");
		await openDocument(page, fixture);
		if (width > 390)
			await expect(page.getByTestId("tab-properties")).toHaveAttribute("aria-selected", "true");
		await page.getByTestId("btn-guide-picker").click();
		await page
			.getByRole("dialog", { name: "Tours" })
			.getByRole("button", { name: /STRIDE Analysis/ })
			.click();
		const tooltip = page.getByTestId("guide-tooltip");

		for (const target of ["tab-threats", "btn-stride-analyze", "right-panel"]) {
			await expectTourStep(page, target);
			if (target === "right-panel") {
				await expect(tooltip).toContainText("Done, then Run STRIDE");
			}
			await tooltip.getByRole("button", { name: /Next|Done/ }).click();
		}
		await expect(tooltip).toBeHidden();
		const findings = page.getByRole("list", { name: "Findings" }).getByRole("listitem");
		await expect(findings).toHaveCount(1);
		await page.getByTestId("btn-stride-analyze").press("Enter");
		await expect(findings.nth(1)).toBeVisible();
	});
}

test("the STRIDE tour follows a control across breakpoints and keyboard steps", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 844 });
	await page.goto("/app");
	await openDocument(page, fixture);
	await page.getByTestId("btn-guide-picker").click();
	await page
		.getByRole("dialog", { name: "Tours" })
		.getByRole("button", { name: /STRIDE Analysis/ })
		.click();
	const tooltip = page.getByTestId("guide-tooltip");
	const next = tooltip.getByRole("button", { name: "Next" });
	await next.press("Enter");
	await expectTourStep(page, "btn-stride-analyze");
	await page.setViewportSize({ width: 320, height: 568 });
	await expectTourStep(page, "btn-stride-analyze");
	await page.keyboard.press("Shift+Tab");
	await expect(tooltip.getByRole("button", { name: "Back" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expectTourStep(page, "tab-threats");
	await next.press("Enter");
	await expectTourStep(page, "btn-stride-analyze");
	await page.keyboard.press("Escape");
	await expect(tooltip).toBeHidden();
});

test("the STRIDE tour reveals its button in a scrolled inspector", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.goto("/app");
	await openDocument(page, fixture);
	await page.getByTestId("tab-threats").click();
	const run = page.getByTestId("btn-stride-analyze");
	const findings = page.getByRole("list", { name: "Findings" }).getByRole("listitem");
	await expect(findings).toHaveCount(1);
	await run.click();
	await expect(findings.nth(1)).toBeAttached();
	await findings.last().scrollIntoViewIfNeeded();
	await expect(run).not.toBeInViewport();
	await page.getByTestId("btn-guide-picker").click();
	await page
		.getByRole("dialog", { name: "Tours" })
		.getByRole("button", { name: /STRIDE/ })
		.click();
	await page.getByTestId("guide-tooltip").getByRole("button", { name: "Next" }).click();
	await expect(run).toBeInViewport({ ratio: 1 });
	await expect
		.poll(async () => {
			const hole = await page.getByTestId("guide-highlight").boundingBox();
			const box = await run.boundingBox();
			return (
				!!hole && !!box && Math.abs(hole.x + 8 - box.x) < 1 && Math.abs(hole.y + 8 - box.y) < 1
			);
		})
		.toBe(true);
});

test("following an inspector link keeps the inspector docked after narrowing", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 700 });
	await page.goto("/app");
	await openDocument(page, fixture);
	await page.getByTestId("node-web-app").click();
	await page.getByRole("button", { name: "Browse layers and groups" }).click();
	await page.setViewportSize({ width: 900, height: 700 });
	await expect(page.getByTestId("right-panel")).toBeVisible();
	await expect(page.getByTestId("tab-architecture")).toHaveAttribute("aria-selected", "true");
});

for (const [panel, toggle, handleSide] of [
	["editor-inspector", "btn-toggle-right-panel", "left"],
	["editor-library", "btn-toggle-left-panel", "right"],
] as const) {
	test(`dragging ${panel} to its widest keeps the tab row usable at 768px`, async ({ page }) => {
		await page.setViewportSize({ width: 768, height: 700 });
		await page.goto("/app");
		await openDocument(page, fixture);
		const aside = page.locator(`#${panel}`);
		if (!(await aside.isVisible())) await page.getByTestId(toggle).click();
		const drag = async (delta: number, down = 0) => {
			const box = await aside.boundingBox();
			if (!box) throw new Error("Panel is not visible");
			const x = handleSide === "left" ? box.x + 3 : box.x + box.width - 3;
			await page.mouse.move(x, 500);
			await page.mouse.down();
			await page.mouse.move(x + delta, 500 + down, { steps: 6 });
			await page.mouse.up();
		};
		const outward = handleSide === "left" ? -250 : 250;
		await drag(outward);
		const widest = (await aside.boundingBox())?.width ?? 0;
		const tabs = await page.getByRole("tablist", { name: "Open documents" }).boundingBox();
		const add = await page.getByTestId("btn-new-document").boundingBox();
		const sequence = await page.getByRole("button", { name: "New sequence" }).boundingBox();
		if (!tabs || !add || !sequence) throw new Error("Tab row controls are hidden");
		expect(tabs.width).toBeGreaterThanOrEqual(112);
		expect(
			add.x + add.width <= sequence.x || add.y + add.height <= sequence.y,
			"New sequence sits beside or below the new-document button",
		).toBe(true);

		const savedWidth = () => page.evaluate(() => localStorage.getItem("threatforge-panel-widths"));
		const saved = await savedWidth();
		await drag(outward / 25);
		await drag(0, 20);
		expect(await savedWidth()).toBe(saved);

		await drag(-outward / 5);
		expect((await aside.boundingBox())?.width).toBeCloseTo(widest - 50, -1);
	});
}

test("a tour started with no document open leaves the panels alone", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await page.goto("/app");
	await page.getByTestId("btn-guide-picker").click();
	await page.getByRole("button", { name: /Welcome/ }).click();
	const tooltip = page.getByTestId("guide-tooltip");
	await expect(tooltip).toContainText("Step 1");
	while (await tooltip.isVisible()) {
		await tooltip.getByRole("button", { name: /Next|Done/ }).click();
	}
	await page.getByTestId("btn-empty-new").click();
	await expect(page.getByTestId("canvas-area")).toBeVisible();
	await expect(page.locator("#editor-inspector")).toBeHidden();
	await expect(page.locator("#editor-library")).toBeHidden();
});

test("a tour started with no document shows the inspector in a medium window", async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 700 });
	await page.goto("/app");
	await expect(page.locator("#editor-inspector")).toBeHidden();
	await page.getByTestId("btn-guide-picker").click();
	await page.getByRole("button", { name: /Welcome/ }).click();
	const tooltip = page.getByTestId("guide-tooltip");
	const highlight = page.getByTestId("guide-highlight");
	const inspector = page.getByTestId("right-panel");
	await tooltip.getByRole("button", { name: "Next" }).click();
	await tooltip.getByRole("button", { name: "Next" }).click();
	await expect(tooltip).toContainText("Step 3");
	await expect(inspector).toBeVisible();
	await expect
		.poll(async () => {
			const hole = await highlight.boundingBox();
			const box = await inspector.boundingBox();
			return (
				!!hole && !!box && Math.abs(hole.x + 8 - box.x) < 1 && Math.abs(hole.y + 8 - box.y) < 1
			);
		})
		.toBe(true);
	await tooltip.getByRole("button", { name: "Next" }).click();
	await tooltip.getByRole("button", { name: "Done" }).click();
});

for (const [width, fontSize, panelWidth] of [
	[390, 16, 224],
	[320, 18, 224],
	[768, 18, 224],
	[900, 16, 400],
] as const) {
	test(`documents and diagram views stay on screen and apart at ${width} px with ${fontSize} px text and a ${panelWidth} px library`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 844 });
		await page.addInitScript((left) => {
			localStorage.setItem("threatforge-panel-widths", JSON.stringify({ left, right: 320 }));
		}, panelWidth);
		await page.goto("/app");
		await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
		await page.evaluate((size) => {
			document.documentElement.style.fontSize = `${size}px`;
		}, fontSize);
		const controls = [
			page.getByRole("tab", { name: "v1.1-sequence" }),
			page.getByTestId("btn-new-document"),
			page.getByRole("combobox", { name: "Diagram view" }),
			page.getByRole("button", { name: "New sequence" }),
			page.getByRole("button", { name: "Guided interview" }),
		];
		const boxes = [];
		for (const control of controls) {
			await control.click({ trial: true });
			const box = await control.boundingBox();
			if (!box) throw new Error("Control must be visible");
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(width);
			boxes.push(box);
		}
		const [tab, add, ...views] = boxes;
		expect(views[0].width).toBeGreaterThanOrEqual(112);
		expect(tab.width).toBeGreaterThan(80);
		expect(tab.x + tab.width).toBeLessThanOrEqual(add.x);
		for (const view of views) expect(view.y).toBeGreaterThanOrEqual(add.y + add.height);
	});
}
