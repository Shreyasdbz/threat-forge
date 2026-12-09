import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { pipeline } from "node:stream/promises";

const [oldApp, manifestPath, assetsDir] = process.argv.slice(2);
if (process.platform !== "darwin" || !oldApp || !manifestPath || !assetsDir || !stdin.isTTY)
	throw new Error(
		"Usage on a test Mac: node scripts/rehearse-macos-updater.mjs <old.app> <latest.json> <assets-dir>",
	);

const architecture = { arm64: "darwin-aarch64", x64: "darwin-x86_64" }[process.arch];
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const { url, signature } = manifest.platforms[architecture];
const archiveName = decodeURIComponent(new URL(url).pathname.split("/").at(-1));
if (
	basename(archiveName) !== archiveName ||
	!/^[\w.-]+\.app\.tar\.gz$/.test(archiveName) ||
	!signature
)
	throw new Error("Invalid updater archive entry");
const archive = resolve(assetsDir, archiveName);
const { size } = await stat(archive);
const loopback = "http://127.0.0.1:48123";
const feed = JSON.stringify({
	...manifest,
	platforms: { [architecture]: { url: `${loopback}/${archiveName}`, signature } },
});
const installDir = await mkdtemp(join(homedir(), "threatforge-updater-rehearsal-"));
const app = join(installDir, "Threat Forge.app");
const executable = join(app, "Contents/MacOS/threat-forge");
const version = () =>
	execFileSync(
		"/usr/libexec/PlistBuddy",
		["-c", "Print CFBundleShortVersionString", join(app, "Contents/Info.plist")],
		{ encoding: "utf8" },
	).trim();
execFileSync("/usr/bin/ditto", [resolve(oldApp), app]);
const initial = version();
if (initial === manifest.version)
	throw new Error("The baseline and update must be different versions");
console.log(`Installed disposable baseline v${initial}: ${app}`);

let tampered = true;
let checks = 0;
let downloads = 0;
const server = createServer(async (request, response) => {
	if (request.method === "GET" && request.url === "/latest.json") {
		response.once("finish", () => {
			checks++;
		});
		response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
		response.end(feed);
	} else if (request.method === "GET" && request.url === `/${archiveName}`) {
		const altered = tampered;
		response.once("finish", () => {
			downloads++;
		});
		response.writeHead(200, {
			"content-type": "application/gzip",
			"content-length": size + Number(altered),
			"cache-control": "no-store",
		});
		try {
			await pipeline(createReadStream(archive), response, { end: !altered });
			if (altered) response.end(Buffer.from([0]));
		} catch (error) {
			response.destroy(error);
		}
	} else {
		response.writeHead(404).end();
	}
});
const terminal = createInterface({ input: stdin, output: stdout });
const interrupt = new AbortController();
process.once("SIGINT", () => interrupt.abort());
process.once("SIGTERM", () => interrupt.abort());
let child;
async function launch() {
	child = spawn(executable, [], { stdio: "inherit" });
	await once(child, "spawn");
}
async function operatorCheck(instructions, expected) {
	const answer = await terminal.question(`${instructions}\nType ${expected} only if observed: `, {
		signal: interrupt.signal,
	});
	if (answer !== expected) throw new Error("Rehearsal observation was not confirmed");
}

try {
	server.listen(48123, "127.0.0.1");
	await once(server, "listening");
	await launch();
	console.log(
		"In Settings, click Check Now, close Settings, and click Install Now. Do not click Skip.",
	);
	await operatorCheck(
		"Confirm the install banner reports an invalid signature (not a network or permission error).",
		"rejected",
	);
	if (!checks || !downloads || version() !== initial)
		throw new Error("Tampered archive rejection did not leave the baseline installed");
	tampered = false;
	const previousChecks = checks;
	const previousDownloads = downloads;
	await operatorCheck(
		"Check again and click Install Now. Wait for installation, then quit the baseline with Cmd-Q.",
		"installed",
	);
	if (checks <= previousChecks || downloads <= previousDownloads || version() !== manifest.version)
		throw new Error("Genuine update did not download and install the expected version");
	if (child.exitCode === null && child.signalCode === null)
		throw new Error("Quit the original process before relaunching");
	execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", app]);
	execFileSync("/usr/bin/xcrun", ["stapler", "validate", app]);
	await launch();
	await operatorCheck(
		`Confirm Settings shows v${manifest.version} and create/save/close/reopen a test .thf file.`,
		"relaunched",
	);
	if (child.exitCode !== null || child.signalCode !== null)
		throw new Error("Updated app exited during verification");
	console.log(
		`PASS: tampered archive rejected; genuine archive installed and v${manifest.version} relaunched`,
	);
} finally {
	terminal.close();
	if (child && child.exitCode === null && child.signalCode === null) {
		child.kill();
		await once(child, "exit");
	}
	server.closeAllConnections();
	server.close();
	console.log(`Disposable install retained for inspection: ${installDir}`);
}
