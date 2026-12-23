import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test, waitForCanvasSettled } from "./fixtures";
import { createDocument, openDocument } from "./support/interactions";

test("Fit View contains every element of a 360-node diagram", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/app");
	await openDocument(page, "e2e/fixtures/fit-360-model.thf");
	const pane = page.locator(".react-flow__pane");
	const nodes = page.locator(".react-flow__node-dfdElement");
	await expect(nodes).toHaveCount(360);
	await waitForCanvasSettled(page, 360);

	await page.getByRole("button", { name: "Zoom in" }).click();
	await page.getByRole("button", { name: "Fit view" }).click();

	await expect
		.poll(() =>
			pane.evaluate((element) => {
				const area = element.getBoundingClientRect();
				const nodes =
					element.closest(".react-flow")?.querySelectorAll(".react-flow__node-dfdElement") ?? [];
				const outside = Array.from(nodes).flatMap((node) => {
					const box = node.getBoundingClientRect();
					return box.width > 0 &&
						box.height > 0 &&
						box.left >= area.left &&
						box.top >= area.top &&
						box.right <= area.right &&
						box.bottom <= area.bottom
						? []
						: [node.getAttribute("data-id")];
				});
				return {
					count: nodes.length,
					outsideCount: outside.length,
					firstOutside: outside.slice(0, 5),
				};
			}),
		)
		.toEqual({ count: 360, outsideCount: 0, firstOutside: [] });
});

test("a fitted diagram stays fitted when the canvas resizes until the user moves it", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto("/app");
	await page.getByRole("button", { name: "Try Cloud Service" }).click();
	const nodes = page.locator(".react-flow__node-dfdElement");
	await expect(nodes).toHaveCount(3);
	const viewport = page.locator(".react-flow__viewport");
	const transform = () => viewport.evaluate((element) => element.style.transform);
	const allInside = () =>
		page.locator(".react-flow__pane").evaluate((pane) => {
			const area = pane.getBoundingClientRect();
			const nodes = pane.querySelectorAll(".react-flow__node-dfdElement");
			return (
				nodes.length === 3 &&
				Array.from(nodes).every((node) => {
					const box = node.getBoundingClientRect();
					return (
						box.left >= area.left &&
						box.right <= area.right &&
						box.top >= area.top &&
						box.bottom <= area.bottom
					);
				})
			);
		});
	await expect.poll(allInside).toBe(true);

	const wide = await transform();
	await page.setViewportSize({ width: 900, height: 720 });
	await expect.poll(transform).not.toBe(wide);
	await expect.poll(allInside).toBe(true);
	const inspector = page.getByTestId("right-panel");
	const toggleInspector = page.getByTestId("btn-toggle-right-panel");
	if (await inspector.isVisible()) {
		await toggleInspector.click();
		await expect(inspector).toBeHidden();
		await waitForCanvasSettled(page, 5);
	}
	await toggleInspector.click();
	await expect(inspector).toBeVisible();
	await expect.poll(allInside).toBe(true);

	await page.getByRole("button", { name: "Zoom in" }).click();
	await waitForCanvasSettled(page, 5);
	const chosen = await transform();
	await page.setViewportSize({ width: 1100, height: 720 });
	await page.getByTestId("btn-toggle-left-panel").click();
	await waitForCanvasSettled(page, 5);
	expect(await transform()).toBe(chosen);

	await page.getByRole("button", { name: "Fit view" }).click();
	await expect.poll(transform).not.toBe(chosen);
	await waitForCanvasSettled(page, 5);
	await page.setViewportSize({ width: 800, height: 720 });
	await expect.poll(allInside).toBe(true);

	const documents = page.getByRole("tablist", { name: "Open documents" });
	await page.setViewportSize({ width: 1280, height: 720 });
	// The review prompt changes the canvas height, which would refit the diagram by itself.
	const review = page.getByTestId("canvas-area").getByRole("button", { name: /STRIDE/ });
	await review.click();
	await expect(review).toBeHidden();
	await waitForCanvasSettled(page, 5);
	const fitted = await transform();
	await page.getByTestId("btn-new-document").click();
	await expect(nodes).toHaveCount(0);
	await documents.getByRole("tab", { name: "Cloud Service" }).click();
	await waitForCanvasSettled(page, 5);
	expect(await transform()).toBe(fitted);
	await documents.getByRole("tab").last().click();
	await expect(nodes).toHaveCount(0);
	await page.setViewportSize({ width: 800, height: 720 });
	await documents.getByRole("tab", { name: "Cloud Service" }).click();
	await expect.poll(allInside).toBe(true);
});

test("returning to a fitted document after a resize matches Fit View", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto("/app");
	await page.getByRole("button", { name: "Try Cloud Service" }).click();
	await waitForCanvasSettled(page, 5);
	await page.getByTestId("btn-new-document").click();
	await expect(page.locator(".react-flow__node-dfdElement")).toHaveCount(0);
	await page.setViewportSize({ width: 1100, height: 720 });
	await page
		.getByRole("tablist", { name: "Open documents" })
		.getByRole("tab", { name: "Cloud Service" })
		.click();
	await waitForCanvasSettled(page, 5);
	const viewport = page.locator(".react-flow__viewport");
	const transform = () => viewport.evaluate((element) => element.style.transform);
	const returned = await transform();
	await page.getByRole("button", { name: "Fit view" }).click();
	await waitForCanvasSettled(page, 5);
	expect(await transform()).toBe(returned);
});

for (const { starter, name, promptShown } of [
	{ starter: "data-platform", name: /Data Platform/, promptShown: false },
	{ starter: "cloud-service", name: /Cloud Service/, promptShown: true },
]) {
	test(`returning to an edited fitted ${starter} keeps its view`, async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.goto("/app");
		await page.getByTestId(`template-${starter}`).click();
		// The prompt makes this document's canvas shorter than the one it returns from.
		await expect(page.getByTestId("btn-first-review")).toHaveCount(promptShown ? 1 : 0);
		await waitForCanvasSettled(page, 5);
		// Removing the leftmost component changes the diagram's bounds without moving the view.
		page.once("dialog", (dialog) => void dialog.accept());
		await page.getByTestId("node-entrypoint").click();
		await page.keyboard.press("Delete");
		await waitForCanvasSettled(page, 4);
		const viewport = page.locator(".react-flow__viewport");
		const transform = () => viewport.evaluate((element) => element.style.transform);
		const edited = await transform();
		const documents = page.getByRole("tablist", { name: "Open documents" });
		await page.getByTestId("btn-new-document").click();
		await expect(page.locator(".react-flow__node-dfdElement")).toHaveCount(0);
		await documents.getByRole("tab", { name }).click();
		await waitForCanvasSettled(page, 4);
		expect(await transform()).toBe(edited);
	});
}

for (const { example, width } of [
	{ example: "ecommerce-platform", width: 1440 },
	{ example: "ecommerce-platform", width: 390 },
	{ example: "cloud-microservices", width: 1440 },
	{ example: "mobile-banking", width: 1440 },
	{ example: "saas-platform", width: 1440 },
	{ example: "iot-smart-building", width: 1440 },
	{ example: "healthcare-system", width: 1440 },
]) {
	test(`${example} opens with its whole diagram in view at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto("/app");
		await page.getByTestId(`template-${example}`).click();
		await expect(page.locator(".react-flow__node").first()).toBeVisible();
		await expect
			.poll(() =>
				page.locator(".react-flow__pane").evaluate((element) => {
					const area = element.getBoundingClientRect();
					const nodes = element.closest(".react-flow")?.querySelectorAll(".react-flow__node") ?? [];
					return Array.from(nodes).filter((node) => {
						const box = node.getBoundingClientRect();
						return (
							box.left < area.left - 1 ||
							box.top < area.top - 1 ||
							box.right > area.right + 1 ||
							box.bottom > area.bottom + 1
						);
					}).length;
				}),
			)
			.toBe(0);
	});
}

test("a file with a saved view opens at that view", async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/v1.0-canonical-full.thf");
	await expect(page.locator(".react-flow__node").first()).toBeVisible();
	await waitForCanvasSettled(page, await page.locator(".react-flow__node").count());
	const { a, e, f } = await page.locator(".react-flow__viewport").evaluate((element) => {
		const { a, e, f } = new DOMMatrixReadOnly(getComputedStyle(element).transform);
		return { a, e, f };
	});
	expect({ x: e, y: f, zoom: a }).toEqual({ x: -40, y: 25, zoom: 0.85 });
});

test("a lone component opens at its real size", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/app");
	await page.getByTestId("btn-new").click();
	await page.getByTestId("palette-item-web-server").click();
	await expect(page.getByRole("button", { name: "Zoom in" })).toBeEnabled();
	await expect
		.poll(() =>
			page
				.locator(".react-flow__viewport")
				.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).a),
		)
		.toBe(1);
});

const shownView = (page: Page) =>
	page.locator(".react-flow__viewport").evaluate((element) => {
		const { a, e, f } = new DOMMatrixReadOnly(getComputedStyle(element).transform);
		return { x: e, y: f, zoom: a };
	});

test("returning to a manually zoomed document after resizing an empty tab keeps its view", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto("/app");
	await page.getByRole("button", { name: "Try Cloud Service" }).click();
	await waitForCanvasSettled(page, 5);
	const fitted = await shownView(page);
	await page.getByRole("button", { name: "Zoom in" }).click();
	await waitForCanvasSettled(page, 5);
	const chosen = await shownView(page);
	expect(chosen.zoom).toBeGreaterThan(fitted.zoom);

	await createDocument(page);
	await waitForCanvasSettled(page, 0);
	await page.setViewportSize({ width: 1100, height: 720 });
	await page
		.getByRole("tablist", { name: "Open documents" })
		.getByRole("tab", { name: "Cloud Service" })
		.click();
	await waitForCanvasSettled(page, 5);
	expect(await shownView(page)).toEqual(chosen);
});

test("a file with a saved view opens at that view after an empty document", async ({ page }) => {
	await page.goto("/app");
	await page.getByTestId("btn-new").click();
	await expect(page.getByRole("button", { name: "Add component" })).toBeVisible();
	await openDocument(page, "tests/fixtures/thf/v1.0-canonical-full.thf");
	await expect(page.locator(".react-flow__node").first()).toBeVisible();
	await waitForCanvasSettled(page, await page.locator(".react-flow__node").count());
	expect(await shownView(page)).toEqual({ x: -40, y: 25, zoom: 0.85 });
});

test("the first component in an empty document is centered", async ({ page }) => {
	await page.goto("/app");
	await page.getByTestId("btn-new").click();
	await page.getByRole("button", { name: "Add component" }).click();
	const node = page.locator(".react-flow__node");
	await waitForCanvasSettled(page, 1);
	const canvas = await page.locator(".react-flow").boundingBox();
	const box = await node.boundingBox();
	if (!canvas || !box) throw new Error("Expected a component on the canvas");
	expect(Math.abs(box.x + box.width / 2 - canvas.x - canvas.width / 2)).toBeLessThan(2);
	expect(Math.abs(box.y + box.height / 2 - canvas.y - canvas.height / 2)).toBeLessThan(2);
});

test("a view saved at 0,0 and 100% is kept after switching documents", async ({ page }) => {
	const saved = await readFile("tests/fixtures/thf/v1.0-canonical-full.thf", "utf8");
	await page.goto("/app");
	const chooser = page.waitForEvent("filechooser");
	await page.getByTestId("btn-open").click();
	await (await chooser).setFiles({
		name: "origin.thf",
		mimeType: "application/yaml",
		buffer: Buffer.from(
			saved.replace("x: -40.0\n    y: 25.0\n    zoom: 0.85", "x: 0.0\n    y: 0.0\n    zoom: 1.0"),
		),
	});
	const nodes = page.locator(".react-flow__node");
	await expect(nodes.first()).toBeVisible();
	await waitForCanvasSettled(page, await nodes.count());
	expect(await shownView(page)).toEqual({ x: 0, y: 0, zoom: 1 });

	const keepsViewAfterSwitching = async () => {
		await page.getByTestId("btn-new-document").click();
		await expect(nodes).toHaveCount(0);
		await page.getByRole("tablist", { name: "Open documents" }).getByRole("tab").first().click();
		await expect(nodes.first()).toBeVisible();
		await waitForCanvasSettled(page, await nodes.count());
		expect(await shownView(page)).toEqual({ x: 0, y: 0, zoom: 1 });
	};
	await keepsViewAfterSwitching();

	const component = page.locator(".react-flow__node-dfdElement").first();
	const position = () => component.evaluate((element) => element.style.transform);
	const start = await position();
	await component.click();
	await page.keyboard.press("ArrowRight");
	await expect.poll(position).not.toBe(start);
	const moved = await position();
	await page.keyboard.press("ControlOrMeta+z");
	await expect.poll(position).toBe(start);
	await keepsViewAfterSwitching();
	await page.keyboard.press("ControlOrMeta+Shift+z");
	await expect.poll(position).toBe(moved);
	await keepsViewAfterSwitching();
});

test("Fit View never enlarges a lone component past 100%", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/app");
	await page.getByTestId("btn-new").click();
	await page.getByTestId("palette-item-web-server").click();
	const zoomIn = page.getByRole("button", { name: "Zoom in" });
	await zoomIn.click();
	await zoomIn.click();
	await expect.poll(async () => (await shownView(page)).zoom).toBeGreaterThan(1);
	await page.getByRole("button", { name: "Fit view" }).click();
	await expect.poll(async () => (await shownView(page)).zoom).toBe(1);
});
