import { afterEach, expect, it, vi } from "vitest";
import { loadThreatModelWasm } from "@/lib/threat-model-wasm";
import { BrowserFileAdapter } from "./browser-file-adapter";

vi.mock("@/lib/threat-model-wasm", () => ({ loadThreatModelWasm: vi.fn() }));

const adapter = new BrowserFileAdapter();

function selectFile(name: string, text: () => Promise<string>, size = 100) {
	vi.spyOn(HTMLInputElement.prototype, "click").mockImplementationOnce(function (
		this: HTMLInputElement,
	) {
		Object.defineProperty(this, "files", { value: [{ name, text, size }] });
		this.dispatchEvent(new Event("change"));
	});
}

afterEach(() => {
	vi.restoreAllMocks();
});

it.each([
	["openThreatModel", "diagram.thf"],
	["importThreatModel", "diagram.tm7"],
] as const)("reports a useful read error for %s without browser details", async (action, name) => {
	selectFile(name, async () => {
		throw new DOMException("Internal read failure at /private/models/diagram");
	});
	await expect(adapter[action]()).rejects.toMatchObject({
		message: "The browser could not read this file. Choose it again.",
	});
});

it("keeps the duplicate ID and section when the file can be read", async () => {
	selectFile(
		"duplicate.thf",
		async () => `version: "1.0"
metadata: { title: Example, created: 2026-01-01, modified: 2026-01-01 }
elements: [{ id: app }, { id: app }]
`,
	);
	await expect(adapter.openThreatModel()).rejects.toMatchObject({
		message: "Duplicate ID 'app' in section 'elements'",
	});
});

it.each([
	["diagram.xml", 100, "Choose a .tm7 file."],
	["large.tm7", 16 * 1024 * 1024 + 1, "Choose a .tm7 file under 16 MiB."],
] as const)("checks %s before reading it", async (name, size, message) => {
	const read = vi.fn(async () => "<ThreatModel/>");
	selectFile(name, read, size);
	await expect(adapter.importThreatModel()).rejects.toMatchObject({ message });
	expect(read).not.toHaveBeenCalled();
});

it("keeps the importer load error distinct from read errors", async () => {
	selectFile("example.tm7", async () => "<ThreatModel/>");
	vi.mocked(loadThreatModelWasm).mockRejectedValueOnce(new Error("Module failed to load"));
	await expect(adapter.importThreatModel()).rejects.toMatchObject({
		message: "The importer could not load. Try again.",
	});
});

it("reports a serialization failure without starting a download", async () => {
	const model = await adapter.createNewModel("Diagram", "");
	const invalid = { ...model, extra: Symbol("unsupported value") };
	const download = vi.spyOn(URL, "createObjectURL");
	await expect(adapter.saveThreatModel(invalid, null)).rejects.toMatchObject({
		message: "Could not create the .thf file. Keep this tab open and try again.",
	});
	expect(download).not.toHaveBeenCalled();
});

it("reports a blocked download without browser details and releases its resources", async () => {
	const model = await adapter.createNewModel("Diagram", "");
	vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:diagram");
	const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
	vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
		throw new DOMException("Internal download failure at /private/downloads");
	});
	await expect(adapter.saveThreatModel(model, null)).rejects.toMatchObject({
		message: "The download could not start. Check that your browser allows downloads.",
	});
	expect(revoke).toHaveBeenCalledWith("blob:diagram");
	expect(document.querySelector('a[download="diagram.thf"]')).toBeNull();
});
