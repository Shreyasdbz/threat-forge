import { expect, test } from "./fixtures";

for (const route of ["/", "/downloads", "/about", "/privacy", "/terms", "/support"]) {
	test(`${route} uses normal letter spacing`, async ({ page }) => {
		await page.goto(route);
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		const spaced = await page.locator("body *").evaluateAll((elements) =>
			elements.flatMap((element) => {
				const spacing = getComputedStyle(element).letterSpacing;
				return spacing === "normal" || spacing === "0px" ? [] : [`${element.tagName} ${spacing}`];
			}),
		);
		expect(spaced).toEqual([]);
	});
}

for (const width of [1440, 900, 390]) {
	test(`the landing header, sections and footer share one left edge at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto("/");
		const edges = await Promise.all(
			[
				page.getByRole("navigation", { name: "Main" }).getByRole("img", { name: "Threat Forge" }),
				page.getByRole("heading", { level: 1 }),
				page.getByRole("heading", { name: "From diagram to review" }),
				page.getByRole("contentinfo").getByText("Threat Forge", { exact: true }),
			].map(async (part) => {
				await expect(part).toBeVisible();
				return Math.round((await part.boundingBox())?.x ?? -1);
			}),
		);
		expect(new Set(edges).size, edges.join(", ")).toBe(1);
	});
}

test("the header stays inside the page margins at 320px", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await page.goto("/");
	const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", {
		name: "Open editor",
	});
	await expect(link).toBeVisible();
	const box = await link.boundingBox();
	expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(296);
});
