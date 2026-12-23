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
				page.getByRole("heading", { name: "Yes, it's just a file" }),
				page.getByRole("contentinfo").getByText("Threat Forge", { exact: true }),
			].map(async (part) => {
				await expect(part).toBeVisible();
				return Math.round((await part.boundingBox())?.x ?? -1);
			}),
		);
		expect(new Set(edges).size, edges.join(", ")).toBe(1);
	});
}

for (const { width, fontSize, about } of [
	{ width: 320, fontSize: 16, about: false },
	{ width: 360, fontSize: 16, about: false },
	{ width: 384, fontSize: 16, about: true },
	{ width: 375, fontSize: 18, about: false },
	{ width: 390, fontSize: 18, about: false },
]) {
	test(`the header keeps its links apart at ${width}px with ${fontSize}px text`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 700 });
		await page.goto("/");
		await page.addStyleTag({
			content: `html { font-size: ${fontSize}px !important } nav { font-family: Verdana, "DejaVu Sans" }`,
		});
		const nav = page.getByRole("navigation", { name: "Main" });
		await expect(nav.getByRole("link", { name: "Open editor" })).toBeVisible();
		await expect(nav.getByRole("link", { name: "About" })).toBeVisible({ visible: about });
		const boxes = await nav.locator("a:visible").evaluateAll((links) =>
			links.map((link) => {
				const { left, right, top } = link.getBoundingClientRect();
				return { left, right, top };
			}),
		);
		for (const [index, { left }] of boxes.slice(1).entries()) {
			expect(left - boxes[index].right).toBeGreaterThanOrEqual(8);
		}
		const margin = fontSize * 1.5;
		expect(boxes.at(-1)?.right).toBeLessThanOrEqual(width - margin + 0.5);
		// Support links scroll below the header, so it must stay one row tall.
		expect((await nav.boundingBox())?.height).toBeLessThanOrEqual(6 * fontSize);
	});
}

test("the header is opaque", async ({ page }) => {
	await page.goto("/");
	const nav = page.getByRole("navigation", { name: "Main" });
	await expect(nav).toBeVisible();
	const { alpha, filter } = await nav.evaluate((element) => {
		const { backgroundColor, backdropFilter } = getComputedStyle(element);
		const context = document.createElement("canvas").getContext("2d");
		if (!context) throw new Error("no canvas");
		context.fillStyle = backgroundColor;
		context.fillRect(0, 0, 1, 1);
		return { alpha: context.getImageData(0, 0, 1, 1).data[3], filter: backdropFilter };
	});
	expect({ alpha, filter }).toEqual({ alpha: 255, filter: "none" });
});
