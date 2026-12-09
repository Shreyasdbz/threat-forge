import { expect, test } from "vitest";
import { isNewModelShortcut, newModelShortcutKeys } from "./new-model-shortcut";

test.each([
	{ metaKey: true, ctrlKey: false, web: "⌘⌥N", native: "⌘N", key: "macKeys" },
	{ metaKey: false, ctrlKey: true, web: "Ctrl+Alt+N", native: "Ctrl+N", key: "winKeys" },
] as const)("New Model uses the advertised $web or $native binding", (platform) => {
	const event = new KeyboardEvent("keydown", {
		...platform,
		key: "n",
		code: "KeyN",
		shiftKey: false,
	});
	const withAlt = new KeyboardEvent("keydown", {
		...platform,
		key: "n",
		code: "KeyN",
		altKey: true,
	});
	expect(isNewModelShortcut(event, false)).toBe(false);
	expect(isNewModelShortcut(withAlt, false)).toBe(true);
	expect(isNewModelShortcut(event, true)).toBe(true);
	expect(isNewModelShortcut(withAlt, true)).toBe(false);
	expect(newModelShortcutKeys(false)[platform.key]).toBe(platform.web);
	expect(newModelShortcutKeys(true)[platform.key]).toBe(platform.native);
});

test("AltGr does not run New Model even when reported with Ctrl and Alt", () => {
	const event = new KeyboardEvent("keydown", {
		key: "n",
		code: "KeyN",
		ctrlKey: true,
		altKey: true,
		modifierAltGraph: true,
	});
	expect(event.getModifierState("AltGraph")).toBe(true);
	expect(isNewModelShortcut(event, false)).toBe(false);
});

test.each([false, true])("matches the typed letter on Dvorak (Mac: %s)", (mac) => {
	const modifiers = { metaKey: mac, ctrlKey: !mac, altKey: true };
	const keyB = new KeyboardEvent("keydown", { ...modifiers, key: "b", code: "KeyN" });
	const keyN = new KeyboardEvent("keydown", { ...modifiers, key: "n", code: "KeyL" });
	expect(isNewModelShortcut(keyB, false, mac)).toBe(false);
	expect(isNewModelShortcut(keyN, false, mac)).toBe(true);
});

test("falls back to KeyN for a macOS Option dead key only on Mac", () => {
	const event = new KeyboardEvent("keydown", {
		key: "Dead",
		code: "KeyN",
		metaKey: true,
		altKey: true,
	});
	expect(isNewModelShortcut(event, false, true)).toBe(true);
	expect(isNewModelShortcut(event, false, false)).toBe(false);
});
