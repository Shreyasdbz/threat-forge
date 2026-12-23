import { readFile } from "node:fs/promises";
import { textResponse } from "./anthropic-sse";
import { expect, seedAnthropicApiKey, test } from "./fixtures";
import { openDocument, saveDocument } from "./support/interactions";
import { buildOfflineInterview } from "./support/interview";

test("answer field undo and redo do not change document history", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await page.getByRole("button", { name: "New sequence" }).click();
	const sequence = page.getByRole("region", { name: "Sequence editor" });
	await expect(sequence).toBeVisible();
	await page.getByRole("button", { name: "Guided interview" }).click();
	await expect(page.getByTestId("right-panel")).toBeHidden();
	const answer = page.getByRole("textbox", { name: "What system are you modeling?" });
	await answer.pressSequentially("Checkout");
	await answer.press("ControlOrMeta+z");
	await expect(answer).toHaveValue("");
	await answer.press("ControlOrMeta+Shift+z");
	await expect(answer).toHaveValue("Checkout");
	await page
		.getByRole("region", { name: "Guided interview" })
		.getByRole("button", { name: "Close", exact: true })
		.click();
	await expect(sequence).toBeVisible();
	await expect(page.getByTestId("right-panel")).toBeVisible();
	await page.keyboard.press("ControlOrMeta+z");
	await expect(sequence).not.toBeVisible();
});

test("history shortcuts on proposal controls do not invalidate the preview", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	await page.getByRole("button", { name: "New sequence" }).click();
	const interview = await buildOfflineInterview(page);
	const addition = interview.getByRole("checkbox", { name: "Billing worker (element)" });
	await expect(addition).toBeChecked();
	await addition.press("ControlOrMeta+z");
	await addition.press("ControlOrMeta+Shift+z");
	await addition.press("ControlOrMeta+y");
	await interview.getByRole("button", { name: "Apply", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Interview additions applied" })).toBeVisible();
});

test("can undo applied additions from the interview confirmation", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const interview = await buildOfflineInterview(page);
	await interview.getByRole("button", { name: "Apply", exact: true }).click();
	const confirmation = page.getByRole("region", { name: "Interview additions applied" });
	await expect(confirmation).toBeVisible();
	await page.keyboard.press("ControlOrMeta+z");
	await confirmation.getByRole("button", { name: "View threats" }).click();
	await expect(page.getByRole("tab", { name: "Threats" })).toHaveAttribute("aria-selected", "true");
	const worker = page.locator(".react-flow__node").filter({ hasText: "Billing worker" });
	await expect(worker).toHaveCount(0);
	await page.keyboard.press("ControlOrMeta+Shift+z");
	await expect(worker).toBeVisible();
});

test.describe("cancelled AI request", () => {
	test.use({
		allowedBrowserEvents: [
			{
				channel: "requestfailed",
				pattern: /^POST https:\/\/api\.anthropic\.com\/v1\/messages — net::ERR_ABORTED$/,
			},
		],
	});

	test("cancels interview AI after consent and can still apply the offline proposal", async ({
		page,
	}) => {
		await seedAnthropicApiKey(page);
		let releaseRequest = () => {};
		const paused = new Promise<void>((resolve) => {
			releaseRequest = resolve;
		});
		let requests = 0;
		await page.route("https://api.anthropic.com/v1/messages", async (route) => {
			requests++;
			await paused;
			await route.fulfill({
				status: 200,
				contentType: "text/event-stream",
				body: textResponse('{"questions":["Late suggestion"]}'),
			});
		});
		await page.goto("/app");
		await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
		const interview = await buildOfflineInterview(page);
		await interview.getByRole("button", { name: "Optional AI follow-up" }).click();
		await interview.getByRole("checkbox", { name: "System scope", exact: true }).check();
		const send = interview.getByRole("button", { name: "Send selected answers to Anthropic" });
		expect(requests).toBe(0);
		try {
			const [request] = await Promise.all([
				page.waitForRequest("https://api.anthropic.com/v1/messages"),
				send.click(),
			]);
			expect(JSON.stringify(request.postDataJSON())).not.toContain("Order ID");
			await interview.getByRole("button", { name: "Cancel AI request" }).click();
			await expect(interview.getByRole("status")).toContainText("Request cancelled");
		} finally {
			releaseRequest();
		}
		await expect(interview.getByText("Late suggestion")).toHaveCount(0);
		await interview.getByRole("button", { name: "Apply", exact: true }).click();
		await expect(page.getByRole("heading", { name: "Interview additions applied" })).toBeVisible();
	});
});

test("reviews offline additions, applies once, and hands off to a separate STRIDE review", async ({
	page,
}, testInfo) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const interview = await buildOfflineInterview(page);
	const element = interview.getByRole("checkbox", { name: "Billing worker (element)" });
	const flow = interview.getByRole("checkbox", { name: "Bill order (flow)" });
	await element.uncheck();
	await expect(flow).not.toBeChecked();
	await expect(interview.getByRole("button", { name: "Apply", exact: true })).toBeDisabled();
	await flow.check();
	await expect(element).toBeChecked();
	await interview.getByRole("button", { name: "Apply", exact: true }).click();
	await page.getByRole("button", { name: "View threats" }).click();
	const analyze = page.getByRole("button", { name: "Run STRIDE" });
	await expect(analyze).toBeEnabled();
	const worker = page.locator(".react-flow__node").filter({ hasText: "Billing worker" });
	await expect(worker).toBeVisible();
	await page.keyboard.press("ControlOrMeta+z");
	await expect(worker).toHaveCount(0);
	await page.keyboard.press("ControlOrMeta+Shift+z");
	await expect(worker).toBeVisible();
	const path = testInfo.outputPath("interview.thf");
	await (await saveDocument(page)).saveAs(path);
	expect(await readFile(path, "utf8")).not.toContain("Internal checkout interview");
	await openDocument(page, path);
	await expect(worker).toBeVisible();
	await expect(page.getByRole("button", { name: "Guided interview" })).toBeVisible();
	await analyze.click();
	await expect(page.getByRole("tabpanel", { name: "Threats", exact: true })).toBeVisible();
	await expect(page.getByRole("tab", { name: "Threats" })).toHaveAttribute(
		"aria-description",
		/^[1-9]\d* identified$/,
	);
});

test("Continue points out what is missing, and Skip moves on", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const toggle = page.getByRole("button", { name: "Guided interview" });
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	const interview = page.getByRole("region", { name: "Guided interview" });
	const next = interview.getByRole("button", { name: "Continue" });
	await next.click();
	await interview.getByRole("button", { name: "Add actor or service" }).click();
	const name = interview.getByRole("textbox", { name: "Name" });
	await expect(interview.getByText("Enter a name.")).toHaveCount(0);
	await next.click();
	await expect(name).toHaveAccessibleDescription("Enter a name.");
	await name.fill("  ");
	await interview.getByRole("button", { name: "Add actor or service" }).focus();
	await next.click();
	await expect(name).toBeFocused();
	await expect(name).toHaveAccessibleDescription("Enter a name.");
	// A name pasted from a document can carry a line separator.
	await name.fill("Buyer\u2028team");
	await expect(interview.getByText("Enter a name.")).toHaveCount(0);
	await name.press("Enter");
	await expect(interview.getByRole("heading", { name: "Data stores" })).toBeVisible();
	await next.click();

	await interview.getByRole("button", { name: "Add flow", exact: true }).click();
	await name.fill("Order");
	await next.click();
	await expect(interview.getByRole("combobox", { name: "Source" })).toBeFocused();
	await expect(interview.getByText("Choose an element.")).toHaveCount(2);
	await interview.getByRole("button", { name: "Skip" }).click();
	await expect(interview.getByRole("heading", { name: "Trust boundaries" })).toBeVisible();

	await toggle.click();
	await expect(interview).toBeHidden();
	await page.getByRole("button", { name: "Resume interview" }).click();
	await expect(interview.getByRole("heading", { name: "Trust boundaries" })).toBeVisible();
});

test("a missing name on one document isn't reported on another", async ({ page }) => {
	await page.goto("/app");
	const interview = page.getByRole("region", { name: "Guided interview" });
	const next = interview.getByRole("button", { name: "Continue" });
	const error = interview.getByText("Enter a name.");
	for (const _ of [1, 2]) {
		await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
		await page.getByRole("button", { name: "Guided interview" }).click();
		await next.click();
		await interview.getByRole("button", { name: "Add actor or service" }).click();
	}
	await next.click();
	await expect(error).toBeVisible();
	await page.getByRole("tablist", { name: "Open documents" }).getByRole("tab").first().click();
	await expect(interview.getByRole("textbox", { name: "Name" })).toBeVisible();
	await expect(error).toHaveCount(0);
});

test("the interview keeps keyboard focus as its steps and buttons change", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.1-sequence.thf");
	const start = page.getByRole("button", { name: /^(Guided|Resume) interview$/ });
	const interview = page.getByRole("region", { name: "Guided interview" });
	const press = (name: string) =>
		interview.getByRole("button", { name, exact: true }).press("Enter");

	await start.press("Enter");
	await press("Close");
	await expect(start).toBeFocused();

	await start.press("Enter");
	for (let step = 0; step < 4; step++) await press("Skip");
	await press("Review");
	await expect(interview.getByRole("heading", { name: "Proposal", exact: true })).toBeFocused();
	await page.keyboard.press("ControlOrMeta+k");
	await page.getByTestId("command-palette").getByRole("textbox").fill("interview");
	await page.keyboard.press("Enter");
	await expect(interview).toBeHidden();
	await expect(start).toBeFocused();

	await start.press("Enter");
	await press("Discard");
	await expect(start).toBeFocused();

	await start.press("Enter");
	const open = page.getByTestId("btn-open");
	await open.focus();
	await page.keyboard.press("ControlOrMeta+k");
	await page.getByTestId("command-palette").getByRole("textbox").fill("interview");
	await page.keyboard.press("Enter");
	await expect(interview).toBeHidden();
	await expect(open).toBeFocused();

	await start.press("Enter");
	await press("Continue");
	for (const [name, remove] of [
		["Add actor or service", "Remove actor or service 1"],
		["Add data store", "Remove store 1"],
		["Add flow", "Remove flow 1"],
		["Add boundary", "Remove boundary 1"],
	]) {
		const add = interview.getByRole("button", { name, exact: true });
		await add.press("Enter");
		await add.press("Enter");
		await press(remove);
		await expect(add).toBeFocused();
		await press(remove);
		await expect(add).toBeFocused();
		await press("Skip");
	}
	await press("Discard");

	for (const [action, target] of [
		["Done", start],
		["View threats", page.getByTestId("tab-threats")],
	] as const) {
		await buildOfflineInterview(page);
		await press("Apply");
		await expect(page.getByRole("heading", { name: "Interview additions applied" })).toBeFocused();
		await page.getByRole("button", { name: action, exact: true }).press("Enter");
		await expect(target).toBeFocused();
	}
});
