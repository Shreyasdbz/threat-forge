import { readFile, writeFile } from "node:fs/promises";
import { expect, suppressFirstRunOverlays, test, waitForCanvasSettled } from "./fixtures";
import { clickElementByName, openDocument, saveDocument } from "./support/interactions";

test("keyboard Save commits the focused sequence label", async ({ page }, testInfo) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const views = page.getByRole("combobox", { name: "Diagram view" });
	await views.selectOption("checkout-sequence");
	const label = page
		.getByRole("group", { name: "Message 1" })
		.getByRole("textbox", { name: "Label" });
	await label.fill("Submit payment");
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		label.press("ControlOrMeta+s"),
	]);
	await expect(label).toBeFocused();
	await page.keyboard.type(" now");
	await expect(label).toHaveValue("Submit payment now");
	await page.keyboard.press("Enter");
	await page.keyboard.press("ControlOrMeta+z");
	await expect(label).toHaveValue("Submit payment");
	const path = testInfo.outputPath("keyboard-save.thf");
	await download.saveAs(path);
	await openDocument(page, path);
	await expect(views).toHaveValue("");
	await views.selectOption("checkout-sequence");
	await expect(label).toHaveValue("Submit payment");
});

test("Autosave leaves an unfinished label alone, and leaving the page still asks", async ({
	page,
}) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			"threatforge-settings",
			JSON.stringify({
				state: { settings: { autosaveEnabled: true, autosaveIntervalSeconds: 5 } },
			}),
		),
	);
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("checkout-sequence");
	const label = page
		.getByRole("group", { name: "Message 1" })
		.getByRole("textbox", { name: "Label" });
	const asksBeforeLeaving = () =>
		page.evaluate(() => {
			const event = new Event("beforeunload", { cancelable: true });
			window.dispatchEvent(event);
			return event.defaultPrevented;
		});

	const saved = await label.inputValue();
	await label.fill("Pay");
	expect(await asksBeforeLeaving()).toBe(true);
	await label.fill(saved);
	expect(await asksBeforeLeaving()).toBe(false);

	await label.fill("Pay");
	await label.press("Enter");
	const autosave = page.waitForEvent("download");
	await label.fill("Pay now");
	await autosave;
	await expect(label).toBeFocused();
	await expect(label).toHaveValue("Pay now");
	expect(await asksBeforeLeaving()).toBe(true);
	await label.pressSequentially("!");
	await expect(label).toHaveValue("Pay now!");
});

test("opening a sequence's linked flow replaces the graph selection", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await waitForCanvasSettled(page, 2);
	await clickElementByName(page, "Customer");
	const graph = page.locator(".react-flow");
	await expect(graph.locator(".react-flow__node.selected")).toHaveCount(1);

	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("checkout-sequence");
	await page.getByRole("button", { name: "Show flow" }).click();
	await expect(graph.locator(".react-flow__node.selected")).toHaveCount(0);
	await expect(graph.locator('.react-flow__edge[data-id="submit"]')).toHaveClass(/\bselected\b/);
	page.once("dialog", (dialog) => dialog.accept());
	await page.keyboard.press("Delete");
	await expect(page.getByRole("alert")).toContainText("Unlink or remove the sequence reference");
	await expect(graph.locator(".react-flow__node")).toHaveCount(2);
});

test("creates and edits an ordered sequence with keyboard controls, then reopens it", async ({
	page,
	browser,
	contextOptions,
}, testInfo) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const graph = page.locator(".react-flow");
	await waitForCanvasSettled(page, 2);
	const transform = await graph
		.locator(".react-flow__viewport")
		.evaluate((viewport) => getComputedStyle(viewport).transform);
	await page.getByRole("button", { name: "New sequence" }).press("Enter");
	const editor = page.getByRole("region", { name: "Sequence editor" });
	const name = editor.getByRole("textbox", { name: "Name" });
	await name.fill("Review sequence");
	await name.press("Enter");
	await editor.getByRole("combobox", { name: "Add lifeline" }).selectOption("customer");
	await editor.getByRole("combobox", { name: "Add lifeline" }).selectOption("checkout");
	await editor.getByRole("button", { name: "Add message" }).press("Space");
	await editor.getByRole("button", { name: "Add message" }).press("Space");
	const second = editor
		.getByRole("group", { name: "Message 2" })
		.getByRole("textbox", { name: "Label" });
	await second.fill("First response");
	await second.press("Enter");
	const first = editor
		.getByRole("group", { name: "Message 1" })
		.getByRole("textbox", { name: "Label" });
	await editor.getByRole("button", { name: "Move message 2 up" }).press("Enter");
	await expect(first).toHaveValue("First response");
	await page.keyboard.press("ControlOrMeta+z");
	await expect(first).toHaveValue("New message");
	await page.keyboard.press("ControlOrMeta+Shift+z");
	await expect(first).toHaveValue("First response");
	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("");
	await expect(graph).toBeVisible();
	await expect
		.poll(() =>
			graph
				.locator(".react-flow__viewport")
				.evaluate((viewport) => getComputedStyle(viewport).transform),
		)
		.toBe(transform);
	const path = testInfo.outputPath("sequence.thf");
	await (await saveDocument(page)).saveAs(path);

	const context = await browser.newContext({
		...contextOptions,
		baseURL: new URL(page.url()).origin,
	});
	try {
		const reopened = await context.newPage();
		await suppressFirstRunOverlays(reopened);
		await reopened.goto("/app");
		await openDocument(reopened, path);
		await reopened
			.getByRole("combobox", { name: "Diagram view" })
			.selectOption({ label: "Review sequence" });
		await expect(
			reopened.getByRole("group", { name: "Message 1" }).getByRole("textbox", { name: "Label" }),
		).toHaveValue("First response");
	} finally {
		await context.close();
	}
});

test("the diagram is drawn above the form and follows each edit", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await page.getByRole("button", { name: "New sequence" }).click();
	const area = page.getByRole("region", { name: "Sequence diagram" });
	await expect(area).toHaveText("Add a lifeline to start.");
	const drawing = area.getByRole("img");
	const lifeline = page.getByRole("combobox", { name: "Add lifeline" });
	await lifeline.selectOption("customer");
	await expect(drawing).toBeVisible();

	const views = page.getByRole("combobox", { name: "Diagram view" });
	await views.selectOption("checkout-sequence");
	await expect(page.getByRole("img", { name: "Diagram of Checkout sequence" })).toBeVisible();
	const text = () =>
		drawing.evaluate(async (image: HTMLImageElement) => (await fetch(image.src)).text());
	await expect.poll(text).toContain("Submit order");
	const label = page
		.getByRole("group", { name: "Message 1" })
		.getByRole("textbox", { name: "Label" });
	await label.fill("Submit payment");
	await label.press("Enter");
	await expect.poll(text).toContain("Submit payment");
	await page.keyboard.press("ControlOrMeta+z");
	await expect.poll(text).toContain("Submit order");
	expect(await text()).not.toContain("Submit payment");
});

test("a diagram wider than its area scrolls by keyboard", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("checkout-sequence");
	const area = page.getByRole("region", { name: "Sequence diagram" });
	await expect(area.getByRole("img")).toBeVisible();
	await page.getByRole("button", { name: "Guided interview" }).focus();
	await page.keyboard.press("Tab");
	await expect(area).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect.poll(() => area.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});

test("a sequence can still be edited when its diagram cannot be drawn", async ({ page }) => {
	await page.route("**/scene/renderer.js", (route) =>
		route.fulfill({ contentType: "text/javascript", body: 'throw new Error("No renderer");' }),
	);
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("checkout-sequence");
	await expect(page.getByRole("alert")).toHaveText("The diagram could not be rendered.");
	const label = page
		.getByRole("group", { name: "Message 1" })
		.getByRole("textbox", { name: "Label" });
	await label.fill("Submit payment");
	await label.press("Enter");
	await expect(label).toHaveValue("Submit payment");
});

test("a sequence with many lifelines stays large enough to read", async ({ page }) => {
	const ids = Array.from({ length: 15 }, (_, i) => `service-${i}`);
	const file = (await readFile("tests/fixtures/thf/v1.1-sequence.thf", "utf8"))
		.replace(
			"data_flows:\n",
			`${ids.map((id) => `  - id: ${id}\n    type: process\n    name: ${id}\n`).join("")}data_flows:\n`,
		)
		.replace(
			"      messages:\n",
			`${ids.map((id) => `        - id: ${id}\n          element_id: ${id}\n`).join("")}      messages:\n`,
		);
	await page.goto("/app");
	const chooser = page.waitForEvent("filechooser");
	await page.getByTestId("btn-open").click();
	await (await chooser).setFiles({
		name: "wide.thf",
		mimeType: "application/yaml",
		buffer: Buffer.from(file),
	});
	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("checkout-sequence");
	const drawing = page.getByRole("img", { name: "Diagram of Checkout sequence" });
	await expect(drawing).toBeVisible();
	expect((await drawing.boundingBox())?.width).toBeCloseTo((240 * 17 + 320) * 0.7);
});

test("the drawing shrinks to fit its area", async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 800 });
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("checkout-sequence");
	const area = page.getByRole("region", { name: "Sequence diagram" });
	const drawing = area.getByRole("img");
	await expect(drawing).toBeVisible();
	const size = await drawing.evaluate((image: HTMLImageElement) => ({
		natural: image.naturalWidth / image.naturalHeight,
		shown: image.clientWidth / image.clientHeight,
		width: image.clientWidth,
		naturalWidth: image.naturalWidth,
	}));
	expect(size.width).toBeLessThan(size.naturalWidth);
	expect(size.width).toBe(await area.evaluate((element) => element.clientWidth));
	expect(size.shown).toBeCloseTo(size.natural, 1);
	expect(await area.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});

test("moving and removing rows by keyboard keeps focus in the list", async ({ page }) => {
	await page.goto("/app");
	await page.getByTestId("template-cloud-service").click();
	await page.getByRole("button", { name: "New sequence" }).click();
	const lifeline = page.getByRole("combobox", { name: "Add lifeline" });
	await lifeline.selectOption({ label: "Orders Browser" });
	await lifeline.selectOption({ label: "Orders API" });
	const add = page.getByRole("button", { name: "Add message" });
	await add.click();
	await add.click();
	const button = (name: string) => page.getByRole("button", { name, exact: true });

	await button("Move message 2 up").press("Enter");
	await expect(button("Move message 1 down")).toBeFocused();
	await button("Remove message 1").press("Enter");
	await expect(button("Remove message 1")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(add).toBeFocused();
	await button("Remove Orders API").press("Enter");
	await expect(button("Remove Orders Browser")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(lifeline).toBeFocused();
});

test("removing a legacy note keeps focus when Add lifeline is disabled", async ({
	page,
}, testInfo) => {
	const file = (await readFile("tests/fixtures/thf/v1.1-sequence.thf", "utf8"))
		.replace("data_flows:", "  - id: note\n    type: text\n    name: Note\ndata_flows:")
		.replace(
			"      messages:",
			"        - id: legacy\n          element_id: note\n      messages:",
		);
	const path = testInfo.outputPath("legacy-note.thf");
	await writeFile(path, file);
	await page.goto("/app");
	await openDocument(page, path);
	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("checkout-sequence");
	await page.getByRole("button", { name: "Remove Note" }).press("Enter");
	await expect(page.getByRole("combobox", { name: "Add lifeline" })).toBeDisabled();
	await expect(page.getByRole("button", { name: "Move Checkout up" })).toBeFocused();
});

test("new sequences get their own names and don't offer text notes as lifelines", async ({
	page,
}) => {
	await page.goto("/app");
	await page.getByTestId("template-cloud-service").click();
	const add = page.getByRole("button", { name: "New sequence" });
	await add.click();
	await add.click();
	const views = page.getByRole("combobox", { name: "Diagram view" });
	await expect(views.getByRole("option")).toHaveText(["Diagram", "Sequence 1", "Sequence 2"]);
	await expect(page.getByRole("combobox", { name: "Add lifeline" }).getByRole("option")).toHaveText(
		["Add lifeline", "Orders Browser", "Orders API", "Orders Database"],
	);
});

test("each message's buttons line up with its fields, linked or not", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await page.getByRole("combobox", { name: "Diagram view" }).selectOption("checkout-sequence");
	await page.getByRole("button", { name: "Add message" }).click();
	const offsets = [];
	for (const n of [1, 2]) {
		const label = await page
			.getByRole("group", { name: `Message ${n}` })
			.getByRole("textbox", { name: "Label" })
			.boundingBox();
		const up = await page.getByRole("button", { name: `Move message ${n} up` }).boundingBox();
		if (!label || !up) throw new Error(`message ${n} is not laid out`);
		offsets.push(label.y + label.height / 2 - (up.y + up.height / 2));
	}
	await expect(page.getByRole("button", { name: "Show flow" })).toHaveCount(1);
	for (const offset of offsets) expect(Math.abs(offset)).toBeLessThanOrEqual(1);
});
