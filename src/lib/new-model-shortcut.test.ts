import { expect, test } from "vitest";
import { isNewModelShortcut, newModelShortcutKeys } from "./new-model-shortcut";

test.each([
	{ metaKey: true, ctrlKey: false, web: "⌘⌥N", native: "⌘N", key: "macKeys" },
	{ metaKey: false, ctrlKey: true, web: "Ctrl+Alt+N", native: "Ctrl+N", key: "winKeys" },
] as const)("New Model uses the advertised $web or $native binding", (platform) => {
	const event = { ...platform, code: "KeyN", shiftKey: false };
	expect(isNewModelShortcut({ ...event, altKey: false }, false)).toBe(false);
	expect(isNewModelShortcut({ ...event, altKey: true }, false)).toBe(true);
	expect(isNewModelShortcut({ ...event, altKey: false }, true)).toBe(true);
	expect(isNewModelShortcut({ ...event, altKey: true }, true)).toBe(false);
	expect(newModelShortcutKeys(false)[platform.key]).toBe(platform.web);
	expect(newModelShortcutKeys(true)[platform.key]).toBe(platform.native);
});
