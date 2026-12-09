import { isTauri } from "@/lib/platform";

export function newModelShortcutKeys(desktop = isTauri()) {
	return desktop ? { macKeys: "⌘N", winKeys: "Ctrl+N" } : { macKeys: "⌘⌥N", winKeys: "Ctrl+Alt+N" };
}

export function isNewModelShortcut(
	event: Pick<
		KeyboardEvent,
		"altKey" | "code" | "ctrlKey" | "getModifierState" | "key" | "metaKey" | "shiftKey"
	>,
	desktop = isTauri(),
	mac = typeof navigator !== "undefined" && /Macintosh/.test(navigator.userAgent),
): boolean {
	const key = event.key.toLowerCase();
	const optionChangedKey =
		mac &&
		event.metaKey &&
		event.altKey &&
		(key === "dead" || (key.length === 1 && !/^[a-z]$/.test(key)));
	return (
		(key === "n" || (optionChangedKey && event.code === "KeyN")) &&
		(event.metaKey || event.ctrlKey) &&
		!event.getModifierState("AltGraph") &&
		!event.shiftKey &&
		event.altKey === !desktop
	);
}
