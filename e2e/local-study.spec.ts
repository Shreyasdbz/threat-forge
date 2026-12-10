import type { Page } from "@playwright/test";
import { createModel, expect, test } from "./fixtures";

async function openStudyControls(page: Page) {
	await page.getByTestId("btn-settings-dialog").click();
	const settings = page.getByRole("dialog", { name: "Settings" });
	await settings.getByRole("button", { name: "Support" }).click();
	return settings.getByRole("region", { name: "Local study timer" });
}

async function runGuidedReview(page: Page) {
	await page.getByRole("button", { name: "Try Cloud Service" }).click();
	await page.getByRole("button", { name: "Run first STRIDE review" }).click();
	await expect(page.getByRole("button", { name: /Spoofing of Orders API/ })).toBeVisible();
}

test("a first review does not start a study without consent", async ({ page }) => {
	await page.goto("/app");
	await runGuidedReview(page);
	const study = await openStudyControls(page);
	await expect(study.getByRole("button", { name: "Start local study" })).toBeVisible();
	await expect(study.getByRole("button", { name: "Show elapsed time" })).toHaveCount(0);
});

test("a guided study is shown only on request and never leaves the app", async ({ page }) => {
	await page.goto("/app");
	let study = await openStudyControls(page);
	const externalRequests: string[] = [];
	const origin = new URL(page.url()).origin;
	page.context().on("request", (request) => {
		if (new URL(request.url()).origin !== origin) externalRequests.push(request.url());
	});

	await study.getByRole("button", { name: "Start local study" }).click();
	await expect(study.getByRole("status")).toHaveText(/create a new model to begin/);
	await page.keyboard.press("Escape");
	await runGuidedReview(page);
	study = await openStudyControls(page);
	await expect(study.getByRole("status")).toHaveText(/Explain one STRIDE finding/);
	await study.getByRole("button", { name: "I explained a finding" }).click();
	await expect(study.getByRole("status")).toHaveText("Timing complete.");
	await study.getByRole("button", { name: "Show elapsed time" }).click();
	await expect(study.getByRole("status")).toHaveText(/^Elapsed time: \d+\.\d s$/);
	await page.keyboard.press("Escape");
	study = await openStudyControls(page);
	await expect(study.getByRole("status")).toHaveText("Timing complete.");
	expect(externalRequests).toEqual([]);

	await study.getByRole("button", { name: "Reset study" }).click();
	await expect(study.getByRole("button", { name: "Start local study" })).toBeVisible();
	await study.getByRole("button", { name: "Start local study" }).click();
	await page.reload();
	study = await openStudyControls(page);
	await expect(study.getByRole("button", { name: "Start local study" })).toBeVisible();
});

test("creating a new model starts an armed study but does not complete it", async ({ page }) => {
	await page.goto("/app");
	let study = await openStudyControls(page);
	await study.getByRole("button", { name: "Start local study" }).click();
	await page.keyboard.press("Escape");
	await createModel(page);
	study = await openStudyControls(page);
	await expect(study.getByRole("status")).toHaveText("Run STRIDE in the model you started with.");
	await expect(study.getByRole("button", { name: "I explained a finding" })).toHaveCount(0);
});
