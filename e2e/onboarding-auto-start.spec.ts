import type { Page } from "@playwright/test";
import { createModel } from "./fixtures";
import { expect, failureAwareTest as test } from "./support/base";

async function readOnboardingState(page: Page): Promise<unknown> {
	return page.evaluate<unknown>(() => {
		const raw = localStorage.getItem("threatforge-onboarding");
		return raw === null ? null : JSON.parse(raw);
	});
}

test.describe("First-run onboarding", () => {
	test("the launcher does not start a tour; the manual welcome tour still traps focus", async ({
		page,
	}) => {
		await page.clock.install();
		await page.goto("/app");
		await expect(page.getByTestId("whats-new-overlay")).toBeHidden();
		await expect(page.getByTestId("btn-empty-new")).toBeVisible();
		await page.clock.runFor(1000);
		await expect(page.getByTestId("guide-overlay")).toBeHidden();
		expect(await page.evaluate(() => localStorage.getItem("threatforge-onboarding"))).toBeNull();

		await page.getByTestId("btn-guide-picker").press("Enter");
		await page.getByRole("button", { name: /Welcome to Threat Forge/ }).press("Enter");
		const tooltip = page.getByTestId("guide-tooltip");
		await expect(tooltip).toBeVisible();
		await expect(tooltip).toHaveAttribute("aria-label", "Start a model");
		await expect(page.getByTestId("guide-overlay")).toBeVisible();
		await expect(tooltip.getByRole("button", { name: "Skip" })).toBeFocused();
		await page.keyboard.press("Shift+Tab");
		await expect(tooltip.getByRole("button", { name: "Next" })).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(tooltip.getByRole("button", { name: "Skip" })).toBeFocused();
		await page.keyboard.press("Escape");

		await expect(tooltip).toBeHidden();
		await expect(page.getByTestId("btn-new")).toBeFocused();
		expect(await readOnboardingState(page)).toEqual(
			expect.objectContaining({
				dismissedGuideIds: expect.arrayContaining(["welcome"]),
			}),
		);
	});

	for (const width of [1280, 390]) {
		test(`runs the first Cloud Service review by keyboard at ${width}px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await page.clock.install();
			await page.goto("/app");
			const open = page.getByTestId("btn-empty-open");
			await expect(open).toBeVisible();
			await expect(page.getByTestId("btn-empty-new")).toBeEnabled();
			await expect(page.getByRole("heading", { name: "Starters" })).toBeVisible();
			await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
			await open.focus();
			await page.keyboard.press("Tab");
			await expect(page.getByRole("button", { name: "Try Cloud Service" })).toBeFocused();
			await page.keyboard.press("Enter");

			const review = page.getByTestId("btn-first-review");
			await expect(review).toHaveText("Run STRIDE");
			await expect(review).toBeFocused();
			await page.clock.runFor(1000);
			await expect(page.getByTestId("guide-overlay")).toBeHidden();
			await expect(page.getByTestId("tab-threats")).not.toHaveAttribute(
				"aria-description",
				/identified/,
			);
			if (width === 390) await expect(page.getByTestId("right-panel")).toBeHidden();

			await page.keyboard.press("Enter");
			await expect(page.getByTestId("tab-threats")).toBeFocused();
			await expect(page.getByRole("button", { name: /Spoofing of Orders API/ })).toBeVisible();
			await expect(review).toBeHidden();
		});
	}

	test("running STRIDE from Threats retires the first-review prompt without moving focus", async ({
		page,
	}) => {
		await page.goto("/app");
		await page.getByRole("button", { name: "Try Cloud Service" }).click();
		const review = page.getByTestId("btn-first-review");
		await expect(review).toHaveText("Run STRIDE");
		await expect(review).toBeFocused();
		await page.getByTestId("btn-new-document").click();
		await expect(review).toBeHidden();
		await page
			.getByRole("tablist", { name: "Open documents" })
			.getByRole("tab", { name: "Cloud Service" })
			.click();
		await expect(review).toBeVisible();

		await page.getByTestId("tab-threats").click();
		const analyze = page.getByTestId("btn-stride-analyze");
		await analyze.press("Enter");
		await expect(page.getByRole("button", { name: /Spoofing of Orders API/ })).toBeVisible();
		await expect(review).toBeHidden();
		await expect(analyze).toBeFocused();
	});

	test("dfd-basics guide auto-starts after the first model is created and can be dismissed through its UI", async ({
		page,
	}) => {
		await page.goto("/app");
		await expect(page.getByRole("button", { name: "What's new" })).toBeVisible();
		await expect(page.getByTestId("whats-new-overlay")).toBeHidden();
		await createModel(page);

		const tooltip = page.getByTestId("guide-tooltip");
		await expect(tooltip).toBeVisible();
		await expect(tooltip).toHaveAttribute("aria-label", "Add a component");
		await expect(page.getByTestId("guide-overlay")).toBeVisible();

		await tooltip.getByRole("button", { name: "Skip" }).click();

		await expect(tooltip).toBeHidden();
		await expect(page.getByTestId("guide-overlay")).toBeHidden();
		expect(await readOnboardingState(page)).toEqual(
			expect.objectContaining({
				dismissedGuideIds: expect.arrayContaining(["dfd-basics"]),
			}),
		);
	});

	test("an upgrade does not block the launcher and release notes remain available", async ({
		page,
	}) => {
		await page.addInitScript(() => localStorage.setItem("threatforge-last-seen-version", "0.1.0"));
		await page.goto("/app");
		await expect(page.getByTestId("btn-empty-new")).toBeEnabled();
		const notes = page.getByTestId("whats-new-overlay");
		await expect(notes).toBeHidden();
		const trigger = page.getByRole("button", { name: "What's new" });
		await trigger.click();
		await expect(notes).toBeVisible();
		await notes.getByRole("button", { name: "Got it" }).click();
		await expect(notes).toBeHidden();
		await expect(trigger).toBeFocused();
		await trigger.click();
		await expect(notes).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(notes).toBeHidden();
		await createModel(page);
	});
});
