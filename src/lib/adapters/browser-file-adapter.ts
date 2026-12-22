import { readThreatModelText } from "@/lib/thf-validation";
import { serializeThreatModelYaml } from "@/lib/thf-yaml";
import { loadThreatModelWasm } from "@/lib/threat-model-wasm";
import type { ThreatModel } from "@/types/threat-model";
import type { FileAdapter, OpenedDocument } from "./file-adapter";

function todayString(): string {
	return new Date().toISOString().split("T")[0];
}

/**
 * Browser file adapter using File API + js-yaml.
 *
 * Open: `<input type="file">` element.
 * Save: serialize to YAML string → Blob → download link.
 * Layout: no persistence — positions reset on page reload.
 */
export class BrowserFileAdapter implements FileAdapter {
	async createNewModel(title: string, author: string): Promise<ThreatModel> {
		const today = todayString();
		return {
			version: "1.0",
			metadata: {
				title,
				author,
				created: today,
				modified: today,
				description: "",
			},
			elements: [],
			data_flows: [],
			trust_boundaries: [],
			threats: [],
			diagrams: [
				{
					id: "main-dfd",
					name: "Level 0 DFD",
				},
			],
		};
	}

	async openThreatModel(): Promise<OpenedDocument | null> {
		const file = await pickFile(".thf,.yaml,.yml");
		if (!file) return null;

		const text = await readFileText(file);
		// Apply the same version, duplicate-ID, and reference checks as the desktop reader
		// (`read_threat_model`). A malformed document throws a user-safe `ThfValidationError`,
		// which `openModel` surfaces (`src/hooks/use-file-operations.ts`).
		return { model: readThreatModelText(text), path: file.name, sourceYaml: text };
	}

	async importThreatModel(): Promise<{ model: ThreatModel } | null> {
		const file = await pickFile(".tm7");
		if (!file) return null;
		if (!file.name.toLowerCase().endsWith(".tm7")) throw new Error("Choose a .tm7 file.");
		if (file.size > 16 * 1024 * 1024) throw new Error("Choose a .tm7 file under 16 MiB.");
		const text = await readFileText(file);
		const wasm = await loadThreatModelWasm().catch(() => {
			throw new Error("The importer could not load. Try again.");
		});
		try {
			if (text.includes("<!DOCTYPE")) throw new Error();
			const xml = new DOMParser().parseFromString(text, "application/xml");
			if (xml.documentElement.localName !== "ThreatModel" || xml.querySelector("parsererror")) {
				throw new Error();
			}
			return { model: readThreatModelText(wasm.import_tm7(text)) };
		} catch {
			throw new Error("This is not a valid .tm7 file.");
		}
	}

	async saveThreatModel(model: ThreatModel, _path: string | null): Promise<string | null> {
		let blob: Blob;
		let filename: string;
		try {
			blob = new Blob([serializeThreatModelYaml(model)], { type: "application/x-yaml" });
			filename = sanitizeFilename(model.metadata.title) || "model";
		} catch {
			throw new Error("Could not create the .thf file. Keep this tab open and try again.");
		}
		try {
			downloadBlob(blob, `${filename}.thf`);
			return filename;
		} catch {
			throw new Error("The download could not start. Check that your browser allows downloads.");
		}
	}

	async exportAsHtml(htmlContent: string, defaultName: string): Promise<string | null> {
		const blob = new Blob([htmlContent], { type: "text/html" });
		downloadBlob(blob, `${defaultName}.html`);
		return defaultName;
	}

	async exportAsMarkdown(model: ThreatModel, defaultName: string): Promise<string | null> {
		const wasm = await loadThreatModelWasm();
		const markdown = wasm.render_markdown(JSON.stringify(model));
		downloadBlob(
			new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
			`${defaultName}.md`,
		);
		return defaultName;
	}

	async confirmDiscard(documentTitle?: string): Promise<boolean> {
		const message = documentTitle
			? `You have unsaved changes in "${documentTitle}". Discard them?`
			: "You have unsaved changes. Discard them?";
		return window.confirm(message);
	}
}

async function readFileText(file: File): Promise<string> {
	try {
		return await file.text();
	} catch {
		throw new Error("The browser could not read this file. Choose it again.");
	}
}

function pickFile(accept: string): Promise<File | null> {
	return new Promise((resolve) => {
		const input = document.createElement("input");
		input.type = "file";
		input.accept = accept;
		input.onchange = () => {
			resolve(input.files?.[0] ?? null);
		};
		// Handle cancel — resolve null if no change event fires
		input.addEventListener("cancel", () => resolve(null));
		input.click();
	});
}

export function downloadBlob(blob: Blob, filename: string): void {
	const a = document.createElement("a");
	const url = URL.createObjectURL(blob);
	try {
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
	} finally {
		a.remove();
		URL.revokeObjectURL(url);
	}
}

function sanitizeFilename(name: string): string {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}
