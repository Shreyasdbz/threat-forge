import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import tauriConfigSource from "../../src-tauri/tauri.conf.json?raw";
import { PrivacyPage } from "./privacy-page";

/**
 * Read the desktop updater configuration so changes to its endpoint or signing key
 * surface in the tests for the privacy policy (#259).
 */

const tauriConfigSchema = z.object({
	plugins: z.object({
		updater: z.object({
			endpoints: z.array(z.string()).nonempty(),
			pubkey: z.string(),
		}),
	}),
});

const updater = tauriConfigSchema.parse(JSON.parse(tauriConfigSource)).plugins.updater;

function privacyText(): string {
	render(
		<MemoryRouter>
			<PrivacyPage />
		</MemoryRouter>,
	);
	// Anchor on painted content so an empty render cannot pass as clean copy.
	expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
	return document.body.textContent ?? "";
}

describe("Privacy page auto-updater section", () => {
	it("does not claim the check sends data the endpoint has no way to carry", () => {
		const carriesVersion = updater.endpoints.some((e) => e.includes("{{current_version}}"));
		// tauri-plugin-updater substitutes exactly four placeholders (updater.rs:437-440).
		// `{{bundle_type}}` names the installer format, which reveals the platform too.
		const carriesTarget = updater.endpoints.some(
			(e) => e.includes("{{target}}") || e.includes("{{arch}}") || e.includes("{{bundle_type}}"),
		);
		expect(
			carriesVersion,
			"endpoint gained a version placeholder — the privacy copy must now say the version is sent",
		).toBe(false);
		expect(
			carriesTarget,
			"endpoint gained a target placeholder — the privacy copy must now say the platform is sent",
		).toBe(false);

		const text = privacyText();
		expect(text).toContain("carries no version number and nothing about your machine");
	});

	it("says what GitHub does see, rather than claiming nothing identifying is sent", () => {
		const text = privacyText();
		expect(text).toContain("GitHub does see your IP address");
		expect(text).not.toContain("no personally identifiable information is transmitted");
	});

	it("explains signature verification and the manual download option", () => {
		expect(updater.pubkey.trim(), "privacy policy describes a built-in public key").not.toBe("");
		const text = privacyText();
		expect(text).toContain(
			"Before installing an update, the app verifies its signature against the public key built into the app.",
		);
		expect(text).toContain(
			"If no signed update is available, you can download the latest release from threatforge.dev.",
		);
	});
});
