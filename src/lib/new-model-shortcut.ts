import { isTauri } from "@/lib/platform";

export function newModelShortcutKeys(desktop = isTauri()) {
	return desktop ? { macKeys: "⌘N", winKeys: "Ctrl+N" } : { macKeys: "⌘⌥N", winKeys: "Ctrl+Alt+N" };
}

export function isNewModelShortcut(
	event: Pick<KeyboardEvent, "altKey" | "code" | "ctrlKey" | "metaKey" | "shiftKey">,
	desktop = isTauri(),
): boolean {
	return (
		event.code === "KeyN" &&
		(event.metaKey || event.ctrlKey) &&
		!event.shiftKey &&
		event.altKey === !desktop
	);
}
