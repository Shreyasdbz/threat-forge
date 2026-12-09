import { createHash, createPublicKey, verify } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyReleaseArtifacts } from "./release-artifacts.mjs";

const targets = {
	"aarch64-apple-darwin": "darwin-aarch64",
	"x86_64-apple-darwin": "darwin-x86_64",
};
const ed25519SpkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
const trustedPrefix = "trusted comment: ";

function decodeBase64(value, length) {
	const bytes = Buffer.from(value ?? "", "base64");
	if (!bytes.length || bytes.toString("base64") !== value || (length && bytes.length !== length))
		throw new Error("Invalid Tauri updater key or signature encoding");
	return bytes;
}

export async function verifyUpdaterArchive(archive, pubkey, version) {
	const signature = (await readFile(`${archive}.sig`, "utf8")).trim();
	const publicLines = decodeBase64(pubkey.trim()).toString("utf8").trimEnd().split(/\r?\n/);
	const signatureLines = decodeBase64(signature).toString("utf8").trimEnd().split(/\r?\n/);
	const key = decodeBase64(publicLines[1], 42);
	const packet = decodeBase64(signatureLines[1], 74);
	const globalSignature = decodeBase64(signatureLines[3], 64);
	const trusted = signatureLines[2];
	if (
		key.subarray(0, 2).toString() !== "Ed" ||
		packet.subarray(0, 2).toString() !== "ED" ||
		!packet.subarray(2, 10).equals(key.subarray(2, 10)) ||
		!trusted?.startsWith(trustedPrefix)
	)
		throw new Error("Unexpected Tauri updater key, signature algorithm, or trusted comment");

	const comment = trusted.slice(trustedPrefix.length);
	const signatureBytes = packet.subarray(10);
	const hash = createHash("blake2b512");
	for await (const chunk of createReadStream(archive)) hash.update(chunk);
	const publicKey = createPublicKey({
		key: Buffer.concat([ed25519SpkiPrefix, key.subarray(10)]),
		type: "spki",
		format: "der",
	});
	if (
		!verify(null, hash.digest(), publicKey, signatureBytes) ||
		!verify(null, Buffer.concat([signatureBytes, Buffer.from(comment)]), publicKey, globalSignature)
	)
		throw new Error("Invalid Tauri updater archive signature");
	const versionFields = comment.split("\t").filter((field) => field.startsWith("version:"));
	if (versionFields.length !== 1 || versionFields[0] !== `version:${version}`)
		throw new Error("Updater signature does not bind the expected version");
	return signature;
}

export async function createMacUpdaterManifest(
	root,
	{ source, version, pubkey, repository, notes, pubDate },
) {
	if (
		!/^[\w.-]+\/[\w.-]+$/.test(repository) ||
		!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)
	)
		throw new Error("Expected a GitHub repository and stable release version");
	if (typeof notes !== "string" || !notes.trim())
		throw new Error("Updater release notes are required");
	const manifest = { version, notes, pub_date: new Date(pubDate).toISOString(), platforms: {} };
	const assets = [];
	for (const [target, platform] of Object.entries(targets)) {
		const files = await verifyReleaseArtifacts(
			join(root, `release-${target}`),
			target,
			source,
			version,
		);
		const archive = files.find((file) => file.endsWith(".app.tar.gz"));
		const signature = await verifyUpdaterArchive(archive, pubkey, version);
		manifest.platforms[platform] = {
			url: `https://github.com/${repository}/releases/download/v${version}/${encodeURIComponent(basename(archive))}`,
			signature,
		};
		assets.push(...files);
	}
	if (new Set(assets.map((file) => basename(file))).size !== assets.length)
		throw new Error("Duplicate release asset names across macOS targets");
	return { manifest, assets };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const { version, plugins } = JSON.parse(
		await readFile(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"),
	);
	const { pubkey } = plugins.updater;
	const [command, path, output] = process.argv.slice(2);
	if (command === "verify" && path && !output) {
		await verifyUpdaterArchive(path, pubkey, version);
	} else if (command === "manifest" && path && output) {
		const { manifest, assets } = await createMacUpdaterManifest(path, {
			source: process.env.GITHUB_SHA,
			repository: process.env.GH_REPO,
			notes: process.env.RELEASE_NOTES,
			pubDate: Date.now(),
			pubkey,
			version,
		});
		await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
		for (const asset of assets) console.log(asset);
	} else {
		throw new Error(
			"Usage: macos-updater.mjs verify <archive> | manifest <downloads> <latest.json>",
		);
	}
}
