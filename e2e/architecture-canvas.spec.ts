import { readFileSync } from "node:fs";
import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openDocument } from "./support/interactions";

test.use({ colorScheme: "light" });

test.beforeEach(async ({ page }) => {
	await page.goto("/app");
	await openDocument(page, "tests/fixtures/thf/architecture-canonical-full.thf");
});

test("inspecting a layer member moves Delete to that component", async ({ page }) => {
	await page.getByTestId("node-web-app").click();
	await page.getByTestId("tab-architecture").click();
	await page
		.getByRole("region", { name: "Layers" })
		.getByRole("button", { name: "Orders Database" })
		.click();
	await expect(page.getByTestId("right-panel").getByLabel("Name", { exact: true })).toHaveValue(
		"Orders Database",
	);
	await expect(page.locator(".react-flow__node.selected")).toHaveAttribute("data-id", "orders-db");
	page.once("dialog", (dialog) => dialog.accept());
	await page.keyboard.press("Delete");
	await expect(page.getByTestId("node-orders-db")).toHaveCount(0);
	await expect(page.getByTestId("node-web-app")).toBeVisible();
	await expect(page.getByTestId("flow-label-flow-1")).toBeVisible();
});

test("document undo and redo work with the flow authentication checkbox focused", async ({
	page,
}) => {
	await page.getByTestId("flow-label-flow-1").click();
	const authenticated = page.getByRole("checkbox", { name: "Authenticated" });
	await expect(authenticated).toBeChecked();
	await authenticated.uncheck();
	await expect(authenticated).toBeFocused();
	await authenticated.press("ControlOrMeta+z");
	await expect(authenticated).toBeChecked();
	await authenticated.press("ControlOrMeta+Shift+z");
	await expect(authenticated).not.toBeChecked();
});

test("fits equal-width, labeled inspector tabs at default width", async ({ page }) => {
	const tabs = page.getByRole("tablist", { name: "Inspector" }).getByRole("tab");
	await expect(tabs).toHaveCount(4);
	await page.evaluate(() => document.fonts.ready);
	const widths = await tabs.evaluateAll((buttons) =>
		buttons.map((button) => button.getBoundingClientRect().width),
	);
	expect(Math.min(...widths)).toBeGreaterThanOrEqual(24);
	expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
	await expect
		.poll(() =>
			tabs.evaluateAll((buttons) =>
				buttons.map((button) => {
					const label = document.createRange();
					label.selectNodeContents(button);
					return (
						!!label.toString().trim() &&
						label.getBoundingClientRect().width <= button.clientWidth &&
						button.clientHeight >= 24
					);
				}),
			),
		)
		.toEqual([true, true, true, true]);
	const properties = page.getByRole("tab", { name: "Properties", exact: true });
	await expect(properties).toHaveText("Properties");
	await properties.hover();
	const tooltip = page.locator('[data-slot="tooltip-content"]');
	await expect(tooltip).toBeVisible();
	await expect(tooltip).toHaveText("Properties");
	await page.mouse.move(0, 0);
	const threats = page.getByRole("tab", { name: "Threats", exact: true });
	await expect(threats).toHaveText("Threats");
	await expect(threats).toHaveAccessibleDescription(/^\d+ identified$/);
});

test("renders the neutral dot grid at a consistent diagram-space scale", async ({ page }) => {
	const dot = page.getByTestId("rf__background").locator("circle");
	const pattern = page.getByTestId("rf__background").locator("pattern");
	await expect(dot).toBeAttached();
	const diameter = async () => Number(await dot.getAttribute("r")) * 2;
	const before = await diameter();
	await expect(dot).toHaveCSS("fill", "rgb(174, 185, 200)");
	await page.locator(".react-flow__controls-zoomin").click();
	await expect.poll(diameter).toBeGreaterThan(before);
	expect(Number(await pattern.getAttribute("width")) / (await diameter())).toBeCloseTo(20);
	await page.emulateMedia({ colorScheme: "dark" });
	await expect(dot).toHaveCSS("fill", "rgb(100, 112, 129)");
});

test("keeps Inter canvas metrics separate from preset editor typography", async ({ page }) => {
	const caption = page.getByTestId("node-api-gateway").getByText("dmz / nginx", { exact: true });
	await expect(caption).toHaveCSS("font-family", /Inter/);
	await expect(caption).toHaveCSS("font-kerning", "normal");
	await expect(caption).toHaveCSS("font-optical-sizing", "auto");
	await expect(caption).toHaveCSS("letter-spacing", "normal");
	await expect(caption).toHaveCSS("text-rendering", /geometricprecision/i);
	await page.getByTestId("node-web-app").click();
	const samples = [
		page.getByText("Trust zone", { exact: true }),
		page.getByText("Fill color", { exact: true }),
		page.getByText("Corporate Network", { exact: true }),
		page.getByTestId("canvas-count-badge").getByText("Components", { exact: true }),
		page.getByText("Saved in this browser", { exact: true }),
	];
	for (const sample of samples) {
		await expect(sample).toHaveCSS("letter-spacing", "normal");
		await expect(sample).toHaveCSS("text-rendering", /geometricprecision/i);
	}
	await expect(samples[0]).toHaveCSS("font-family", /Figtree Variable/);
	await expect(page.getByRole("heading", { name: "Web Application" })).toHaveCSS(
		"font-family",
		/Outfit Variable/,
	);
});

test("aligns inspector rows and section headings on the same inset", async ({ page }) => {
	await page.getByTestId("node-web-app").click();
	const panel = page.getByTestId("right-panel");
	const details = panel
		.locator("section")
		.filter({ has: page.getByRole("heading", { name: "Details", exact: true }) });
	const architecture = panel
		.locator("section")
		.filter({ has: page.getByRole("heading", { name: "Architecture", exact: true }) });
	const appearance = panel
		.locator("section")
		.filter({ has: page.getByRole("heading", { name: "Appearance", exact: true }) });
	await expect(architecture.getByRole("textbox", { name: "Technologies" })).toBeVisible();
	await expect(appearance.getByLabel("Fill color", { exact: true })).toHaveAttribute(
		"type",
		"color",
	);
	await expect(
		appearance.getByRole("spinbutton", { name: "Stroke color opacity (%)" }),
	).toBeVisible();
	const x = async (locator: Locator) =>
		locator.evaluate(
			(element) =>
				element.getBoundingClientRect().left +
				Number.parseFloat(getComputedStyle(element).paddingLeft) +
				Number.parseFloat(getComputedStyle(element).borderLeftWidth),
		);
	const fieldLabel = details.getByText("Name", { exact: true });
	const name = details.getByRole("textbox", { name: "Name", exact: true });
	const id = details.locator("dd");
	const type = details.getByRole("combobox", { name: "Type" });
	expect(await x(fieldLabel)).toBe(await x(details.getByRole("heading")));
	expect(await x(architecture.getByRole("heading"))).toBe(await x(appearance.getByRole("heading")));
	expect(await x(name)).toBeGreaterThan(await x(fieldLabel));
	expect(await x(name)).toBe(await x(id));
	expect(await x(type)).toBe(await x(id));
	await expect(type).toHaveCSS("appearance", "none");
	const chevron = type.locator("..").locator("svg");
	await expect(chevron).toBeVisible();
	expect(await x(chevron)).toBeGreaterThan(await x(type));
	await expect(name).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await name.focus();
	await expect(name).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("previews configured appearance colors and keeps default opacity aligned", async ({
	page,
}) => {
	await page.getByTestId("node-api-gateway").click();
	const panel = page.getByTestId("right-panel");
	const fill = panel.getByLabel("Fill color", { exact: true });
	const stroke = panel.getByLabel("Stroke color", { exact: true });
	const swatch = (picker: Locator) => picker.locator("..").locator('[aria-hidden="true"]');
	await expect(swatch(fill)).toHaveCSS("background-color", "rgb(59, 130, 246)");
	await expect(swatch(stroke)).toHaveCSS("background-color", "rgb(30, 64, 175)");
	const fillOpacity = panel.getByRole("spinbutton", { name: "Fill color opacity (%)" });
	const strokeOpacity = panel.getByRole("spinbutton", { name: "Stroke color opacity (%)" });
	await expect(fillOpacity).toHaveValue("15");
	await expect(strokeOpacity).toHaveValue("90");
	await panel.getByRole("button", { name: "Reset fill color to default" }).click();
	await expect(fill).toHaveAttribute("aria-description", "Default color");
	await expect(swatch(fill)).toHaveCSS("background-image", /linear-gradient/);
	expect((await fillOpacity.boundingBox())?.x).toBe((await strokeOpacity.boundingBox())?.x);
	await fill.fill("#198765");
	await expect(swatch(fill)).toHaveCSS("background-color", "rgb(25, 135, 101)");
	await expect(swatch(fill)).toHaveCSS("background-image", "none");
});

test("keeps stored connector colors resettable even without a hex preview", async ({ page }) => {
	const fixture = readFileSync("tests/fixtures/thf/architecture-canonical-full.thf", "utf8");
	const malformed = fixture
		.replace("stroke_color: '#ef4444'", "stroke_color: 0")
		.replace(
			"target_handle: top\nrelationships:",
			"target_handle: top\n  stroke_color: red\nrelationships:",
		);
	const chooser = page.waitForEvent("filechooser");
	await page.getByTestId("btn-open").click();
	await (await chooser).setFiles({
		name: "invalid-connector-colors.thf",
		mimeType: "text/plain",
		buffer: Buffer.from(malformed),
	});
	await expect(page.getByRole("tab", { name: "invalid-connector-colors" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	const namedEdge = page.locator('.react-flow__edge[data-id="flow-2"] .react-flow__edge-path');
	await expect(namedEdge).toHaveCSS("stroke", "rgb(255, 0, 0)");
	for (const id of ["flow-1", "flow-2"]) {
		await page.getByTestId(`flow-label-${id}`).click();
		const panel = page.getByTestId("right-panel");
		const stroke = panel.getByLabel("Stroke color", { exact: true });
		const reset = panel.getByRole("button", { name: "Reset stroke color to default" });
		await expect(reset).toBeVisible();
		await expect(stroke).toHaveAttribute("aria-description", "Color preview unavailable");
		await reset.click();
		await expect(stroke).toHaveAttribute("aria-description", "Default color");
		await expect(reset).toHaveCount(0);
	}
	await page.getByTestId("node-web-app").click();
	await expect(namedEdge).not.toHaveCSS("stroke", "rgb(255, 0, 0)");
});

test("insets the compact horizontal canvas controls", async ({ page }) => {
	const controls = page.locator(".react-flow__controls");
	const canvas = page.locator(".react-flow");
	await expect(controls).toBeVisible();
	const controlsBox = await controls.boundingBox();
	const canvasBox = await canvas.boundingBox();
	if (!controlsBox || !canvasBox) throw new Error("Canvas controls are not visible");
	expect(controlsBox.width).toBeGreaterThan(controlsBox.height);
	expect(controlsBox.x - canvasBox.x).toBeCloseTo(16);
	expect(canvasBox.y + canvasBox.height - controlsBox.y - controlsBox.height).toBeCloseTo(16);
});

test("keeps the minimap clear of its toggle on narrow canvases", async ({ page }) => {
	await page.setViewportSize({ width: 300, height: 720 });
	const toggle = page.getByRole("button", { name: "Show minimap" });
	const minimap = page.locator(".react-flow__minimap");
	const controls = page.locator(".react-flow__controls");
	await toggle.click();
	await expect(minimap).toBeVisible();
	const mapBounds = await minimap.boundingBox();
	const controlBounds = await controls.boundingBox();
	if (!mapBounds || !controlBounds) throw new Error("Minimap or canvas controls are hidden");
	expect(mapBounds.y + mapBounds.height).toBeLessThanOrEqual(controlBounds.y);
	await toggle.click();
	await expect(minimap).toHaveCount(0);
});

test("uses bundled editor and canvas fonts and equal Tabler toolbar targets", async ({ page }) => {
	await expect(page.getByTestId("node-api-gateway").getByText("dmz / nginx")).toBeVisible();
	const session = await page.context().newCDPSession(page);
	try {
		await page.evaluate(() => document.fonts.ready);
		await session.send("DOM.enable");
		await session.send("CSS.enable");
		const { root } = await session.send("DOM.getDocument");
		for (const [selector, family] of [
			['[data-testid="component-palette"] h2', /^Outfit\b/],
			['[data-testid="node-api-gateway"] .text-editor-caption', /^Inter\b/],
		] as const) {
			const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
			const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
			expect(fonts.some((font) => family.test(font.familyName) && font.isCustomFont)).toBe(true);
		}
	} finally {
		await session.detach();
	}
	const buttons = page
		.getByRole("banner")
		.locator("button[data-testid]")
		.filter({ has: page.locator("svg.tabler-icon") });
	expect(await buttons.count()).toBe(10);
	const metrics = await buttons.evaluateAll((items) =>
		items.map((button) => {
			const { width, height } = button.getBoundingClientRect();
			const svg = button.querySelector("svg");
			const icon = svg?.getBoundingClientRect();
			return [width, height, icon?.width, icon?.height, Number(svg?.getAttribute("stroke-width"))];
		}),
	);
	expect(metrics).toEqual(Array.from({ length: 10 }, () => [32, 32, 16, 16, 1.75]));
});

test("records a focused node's arrow-key movement as a document edit", async ({ page }) => {
	await page.getByTestId("node-web-app").click();
	const node = page.locator(".react-flow__node.selected");
	const initialPosition = await node.evaluate((element) => getComputedStyle(element).transform);
	await node.focus();
	await page.keyboard.press("ArrowRight");
	await expect(node).not.toHaveCSS("transform", initialPosition);
	await expect(page.getByTestId("local-persistence-status")).toHaveAttribute(
		"title",
		/Changes have not been saved to the \.thf file/,
	);
	await page.keyboard.press("Control+z");
	await expect(page.locator('.react-flow__node[data-id="web-app"]')).toHaveCSS(
		"transform",
		initialPosition,
	);
});

test("preserves a focused off-grid node's vertical position on ArrowRight", async ({ page }) => {
	await page.getByTestId("node-web-app").click();
	const node = page.locator('.react-flow__node[data-id="web-app"]');
	const position = () =>
		node.evaluate((element) => {
			const { m41, m42 } = new DOMMatrixReadOnly(getComputedStyle(element).transform);
			return { x: m41, y: m42 };
		});
	const before = await position();
	expect(before.y % 16).not.toBe(0);
	await node.focus();
	await page.keyboard.press("ArrowRight");
	await expect.poll(async () => (await position()).x).toBeGreaterThan(before.x);
	expect((await position()).y).toBe(before.y);
});

test("undoes more than twenty repeats of a held arrow in one step", async ({ page }) => {
	await page.getByTestId("node-web-app").click();
	const node = page.locator('.react-flow__node[data-id="web-app"]');
	const initial = await node.evaluate((element) => getComputedStyle(element).transform);
	await node.focus();
	for (let i = 0; i < 25; i++) await page.keyboard.down("ArrowRight");
	await page.keyboard.up("ArrowRight");
	await expect(node).not.toHaveCSS("transform", initial);
	await page.keyboard.press("Control+z");
	await expect(node).toHaveCSS("transform", initial);
});

test("opens the canvas context menu at the pointer outside layout containment", async ({
	page,
}) => {
	await page.addStyleTag({ content: '[class~="@container/diagram"] { contain: layout; }' });
	const node = page.getByTestId("node-api-gateway");
	await node.evaluate((element) => {
		element.addEventListener(
			"contextmenu",
			(event) => {
				if (event instanceof MouseEvent) {
					element.dataset.testMenuPosition = JSON.stringify([event.clientX, event.clientY]);
				}
			},
			{ once: true },
		);
	});
	await node.click({ button: "right" });
	const pointer = await node.getAttribute("data-test-menu-position");
	const edit = page.getByRole("menuitem", { name: "Edit", exact: true });
	await expect(edit).toBeVisible();
	const position = await edit.evaluate((button) => button.parentElement?.getBoundingClientRect());
	expect(JSON.stringify([position?.x, position?.y])).toBe(pointer);
	await edit.click();
	await expect(edit).toHaveCount(0);
});

test("operates the portaled threat and canvas menus from the keyboard", async ({ page }) => {
	await page.getByTestId("tab-threats").click();
	const threat = page.getByTestId("threat-card").first();
	const trigger = threat.getByRole("button").first();
	const linkedElement = threat.getByRole("button").nth(1);
	const copy = page.getByRole("menuitem", { name: "Copy as YAML" });
	await trigger.focus();
	await page.keyboard.press("Shift+F10");
	await expect(copy).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(copy).toHaveCount(0);
	await expect(trigger).toBeFocused();
	await page.keyboard.press("Shift+F10");
	await expect(copy).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(copy).toHaveCount(0);
	await expect(linkedElement).toBeFocused();

	await page.getByTestId("node-api-gateway").click({ button: "right" });
	const edit = page.getByRole("menuitem", { name: "Edit", exact: true });
	const remove = page.getByRole("menuitem", { name: "Delete" });
	await expect(edit).toBeFocused();
	await page.keyboard.press("ArrowUp");
	await expect(remove).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(edit).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(edit).toHaveCount(0);
	await expect(page.locator('.react-flow__node[data-id="api-gateway"]')).toBeFocused();
});

test("right-clicking an inline node label keeps the draft focused and cancellable", async ({
	page,
}) => {
	const node = page.getByTestId("node-web-app");
	const label = node.getByText("Web Application", { exact: true });
	await label.dblclick();
	const draft = node.getByRole("textbox");
	await draft.fill("Uncommitted label");
	await draft.evaluate((input) => {
		window.addEventListener(
			"contextmenu",
			(event) => {
				input.dataset.nativeContextMenu = String(!event.defaultPrevented);
			},
			{ once: true },
		);
	});
	await draft.click({ button: "right" });
	await expect(draft).toBeFocused();
	await expect(draft).toHaveAttribute("data-native-context-menu", "true");
	await expect(draft).toHaveValue("Uncommitted label");
	await expect(page.getByRole("menu", { name: "Context actions" })).toHaveCount(0);
	await draft.press("Escape");
	await expect(label).toBeVisible();
});

test("moves and resizes a group outline independently of its members, with undo", async ({
	page,
}) => {
	const group = page.getByTestId("group-frontend-cluster");
	const member = page.getByTestId("node-web-app");
	await expect(group).toBeVisible();
	const initial = await group.boundingBox();
	const memberInitial = await member.boundingBox();
	if (!initial || !memberInitial) throw new Error("Expected visible group and member");

	const drag = async (x: number, y: number, dx: number, dy: number) => {
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + dx, y + dy, { steps: 8 });
		await page.mouse.up();
	};
	const title = await group.getByText("Frontend Cluster", { exact: true }).boundingBox();
	if (!title) throw new Error("Expected group title");
	await drag(title.x + title.width / 2, title.y + title.height / 2, 32, 32);
	await expect
		.poll(async () => (await group.boundingBox())?.x ?? 0)
		.toBeGreaterThan(initial.x + 10);
	expect(await member.boundingBox()).toEqual(memberInitial);

	const handle = await group.getByLabel("Resize group").boundingBox();
	if (!handle) throw new Error("Expected resize handle");
	const resizeIcon = group.getByLabel("Resize group").locator("..");
	await page.mouse.move(0, 0);
	await expect(resizeIcon).toHaveCSS("opacity", "0");
	await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
	await expect(resizeIcon).toHaveCSS("opacity", "1");
	await drag(handle.x + handle.width / 2, handle.y + handle.height / 2, 40, 32);
	await expect
		.poll(async () => (await group.boundingBox())?.width ?? 0)
		.toBeGreaterThan(initial.width + 10);

	await page.keyboard.press("Control+z");
	await expect.poll(async () => (await group.boundingBox())?.width).toBeCloseTo(initial.width);
	await page.keyboard.press("Control+z");
	await expect.poll(async () => (await group.boundingBox())?.x).toBeCloseTo(initial.x);
});

test("keeps flow cards clear of nodes and distinguishes groups from components in the minimap", async ({
	page,
}) => {
	const label = page.getByTestId("flow-label-flow-2");
	const node = page.getByTestId("node-api-gateway");
	await expect(label).toBeVisible();
	await expect(node.getByText("API Gateway", { exact: true })).toBeVisible();
	await expect
		.poll(async () => {
			const a = await label.boundingBox();
			const b = await node.boundingBox();
			return (
				!!a &&
				!!b &&
				(a.x + a.width <= b.x ||
					b.x + b.width <= a.x ||
					a.y + a.height <= b.y ||
					b.y + b.height <= a.y)
			);
		})
		.toBe(true);
	const minimap = page.locator(".react-flow__minimap");
	const toggle = page.getByRole("button", { name: "Show minimap" });
	await expect(minimap).toHaveCount(0);
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await expect(
		minimap.locator('.react-flow__minimap-node[style*="fill: transparent"]'),
	).toHaveCount(4);
	await expect(minimap.locator(".react-flow__minimap-node").first()).toHaveCSS(
		"vector-effect",
		"non-scaling-stroke",
	);
	await expect(minimap.locator('.react-flow__minimap-node[style*="fill: color-mix"]')).toHaveCount(
		3,
	);
	await toggle.click();
	await expect(minimap).toHaveCount(0);
});

for (const width of [1280, 390]) {
	test(`context menu actions reveal a hidden inspector at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		const inspector = page.getByTestId("right-panel");
		const hideInspector = async () => {
			await page
				.getByTestId("top-menu-bar")
				.getByTestId("btn-toggle-right-panel")
				.evaluate((button: HTMLButtonElement) => button.click());
			await expect(inspector).toBeHidden();
		};
		if (width === 1280) await hideInspector();
		await expect(inspector).toBeHidden();

		const node = page.getByTestId("node-api-gateway");
		await node.click();
		await expect(inspector).toBeHidden();

		await node.click({ button: "right" });
		await page.getByRole("menuitem", { name: "View threats" }).click();
		await expect(inspector).toBeVisible();
		await expect(page.getByTestId("tab-threats")).toHaveAttribute("aria-selected", "true");
		await expect(page.getByTestId("tab-threats")).toBeFocused();
		await hideInspector();

		await node.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
		await expect(inspector).toBeVisible();
		await expect(page.getByTestId("tab-properties")).toHaveAttribute("aria-selected", "true");
		await expect(page.getByTestId("tab-properties")).toBeFocused();
		await hideInspector();

		const flow = page.getByTestId("flow-label-flow-1");
		await flow.click();
		await expect(inspector).toBeHidden();
		await flow.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
		await expect(inspector).toBeVisible();
		await expect(page.getByTestId("tab-properties")).toHaveAttribute("aria-selected", "true");
		await expect(page.getByTestId("tab-properties")).toBeFocused();
	});
}
