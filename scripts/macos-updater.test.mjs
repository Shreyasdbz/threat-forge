import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { createMacUpdaterManifest, verifyUpdaterArchive } from "./macos-updater.mjs";
import { collectReleaseArtifacts } from "./release-artifacts.mjs";

function tauri(args, env) {
	const cli = "node_modules/@tauri-apps/cli/tauri.js";
	const result = spawnSync(process.execPath, [cli, "signer", ...args], { env });
	assert.equal(result.status, 0, result.stderr?.toString());
}

test("the Tauri signer produces both manifest entries and mismatched versions or bytes are rejected", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "threatforge-updater-"));
	t.onTestFinished(() => rm(root, { recursive: true, force: true }));
	const key = join(root, "test-key");
	const env = { PATH: process.env.PATH };
	tauri(["generate", "--ci", "-w", key], env);
	const pubkey = await readFile(`${key}.pub`, "utf8");
	const version = "1.2.3";
	const source = "a".repeat(40);
	const options = {
		source,
		version,
		pubkey,
		repository: "Shreyasdbz/threat-forge",
		notes: "Test release",
		pubDate: "2026-10-01T00:00:00Z",
	};
	await assert.rejects(createMacUpdaterManifest(root, { ...options, notes: "" }), /notes/);
	for (const [target, suffix] of [
		["aarch64-apple-darwin", "aarch64"],
		["x86_64-apple-darwin", "x64"],
	]) {
		const bundle = join(root, target);
		await mkdir(join(bundle, "macos"), { recursive: true });
		await mkdir(join(bundle, "dmg"));
		await writeFile(join(bundle, "dmg", `Threat Forge_${suffix}.dmg`), "DMG");
		const archive = join(bundle, "macos", `Threat.Forge_${suffix}.app.tar.gz`);
		await writeFile(archive, suffix);
		tauri(["sign", "--app-version", version, "-f", key, archive], env);
		await assert.rejects(verifyUpdaterArchive(archive, pubkey, "1.2.4"), /expected version/);
		await collectReleaseArtifacts(target, bundle, join(root, `release-${target}`), source, version);
		await appendFile(archive, "tampered");
		await assert.rejects(
			verifyUpdaterArchive(archive, pubkey, version),
			/Invalid Tauri updater archive signature/,
		);
	}
	const { manifest, assets } = await createMacUpdaterManifest(root, options);
	assert.equal(assets.length, 6);
	assert.equal(manifest.version, version);
	assert.equal(manifest.notes, options.notes);
	assert.equal(manifest.pub_date, "2026-10-01T00:00:00.000Z");
	assert.deepEqual(Object.keys(manifest.platforms), ["darwin-aarch64", "darwin-x86_64"]);
	for (const [platform, target, suffix] of [
		["darwin-aarch64", "aarch64-apple-darwin", "aarch64"],
		["darwin-x86_64", "x86_64-apple-darwin", "x64"],
	]) {
		const filename = `Threat.Forge_${suffix}.app.tar.gz`;
		assert.deepEqual(manifest.platforms[platform], {
			url: `https://github.com/Shreyasdbz/threat-forge/releases/download/v${version}/${filename}`,
			signature: (
				await readFile(join(root, `release-${target}`, `${filename}.sig`), "utf8")
			).trim(),
		});
	}
	await rm(join(root, "release-x86_64-apple-darwin"), { recursive: true });
	await assert.rejects(createMacUpdaterManifest(root, options), /ENOENT/);
});
