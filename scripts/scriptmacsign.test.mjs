import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";

const run = (script, args, extra = {}) =>
	spawnSync("bash", [`scripts/${script}`, ...args], {
		encoding: "utf8",
		env: { PATH: process.env.PATH, ...extra },
	});

test("signer rejects missing credentials before creating keychains or build outputs", () => {
	const result = run("sign-macos.sh", ["aarch64-apple-darwin"]);
	assert.equal(result.status, 1);
	assert.match(result.stderr, /Required signing input missing: APPLE_CERTIFICATE/);
});

test("signer rejects unsupported targets before credential handling", () => {
	const result = run("sign-macos.sh", ["../../other"]);
	assert.equal(result.status, 1);
	assert.match(result.stderr, /Unsupported macOS target/);
});

test("verifier rejects a different legal publisher before opening artifacts", () => {
	const result = run("verify-macos-signing.sh", ["x86_64-apple-darwin", "/tmp/unused"], {
		APPLE_TEAM_ID: "Q4N97LZS6U",
		APPLE_SIGNING_IDENTITY: "Developer ID Application: Other Org",
	});
	assert.equal(result.status, 1);
	assert.match(result.stderr, /Unexpected Apple signing identity/);
});

test("verifier rejects an unapproved team before opening artifacts", () => {
	const result = run("verify-macos-signing.sh", ["aarch64-apple-darwin", "/tmp/unused"], {
		APPLE_TEAM_ID: "OTHER",
		APPLE_SIGNING_IDENTITY: "Developer ID Application: Exit Zero Labs LLC (Q4N97LZS6U)",
	});
	assert.equal(result.status, 1);
	assert.match(result.stderr, /Unexpected Apple team/);
});

test("verifier rejects a differently named archive and AppleDouble sidecars before native checks", () => {
	const root = mkdtempSync(join(tmpdir(), "threatforge-macos-verify-"));
	try {
		mkdirSync(join(root, "scripts"));
		const verifier = join(root, "scripts", "verify-macos-signing.sh");
		cpSync("scripts/verify-macos-signing.sh", verifier);
		const bundle = join(root, "src-tauri", "target", "aarch64-apple-darwin", "release", "bundle");
		mkdirSync(join(bundle, "macos", "Threat Forge.app"), { recursive: true });
		mkdirSync(join(bundle, "dmg"));
		writeFileSync(join(root, "src-tauri", "tauri.conf.json"), '{"version":"1.2.3"}');
		writeFileSync(join(bundle, "dmg", "Threat Forge_1.2.3_aarch64.dmg"), "");
		writeFileSync(join(bundle, "macos", "alternate.app.tar.gz"), "");

		const args = [verifier, "aarch64-apple-darwin", join(root, "evidence")];
		const options = {
			encoding: "utf8",
			env: {
				PATH: process.env.PATH,
				APPLE_TEAM_ID: "Q4N97LZS6U",
				APPLE_SIGNING_IDENTITY: "Developer ID Application: Exit Zero Labs LLC (Q4N97LZS6U)",
			},
		};
		const result = spawnSync("bash", args, options);
		assert.equal(result.status, 1);
		assert.match(result.stderr, /Expected app archive is missing/);

		const staging = join(bundle, "macos");
		writeFileSync(join(staging, "._Threat Forge.app"), "AppleDouble fixture");
		assert.equal(
			spawnSync(
				"tar",
				[
					"-czf",
					join(staging, "Threat.Forge_aarch64.app.tar.gz"),
					"-C",
					staging,
					"Threat Forge.app",
					"._Threat Forge.app",
				],
				// macOS tar otherwise folds `._` files into metadata and omits the entry.
				{ env: { ...process.env, COPYFILE_DISABLE: "1" } },
			).status,
			0,
		);
		const sidecar = spawnSync("bash", args, options);
		assert.equal(sidecar.status, 1);
		assert.match(sidecar.stderr, /App archive contains an unexpected entry/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
