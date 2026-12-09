import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { load } from "js-yaml";
import { test } from "vitest";

const workflow = load(readFileSync(".github/workflows/release.yml", "utf8"));

test("tag validation accepts the configured release and reserved rehearsal tags, rejects unrelated versions", () => {
	const version = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).version;
	const step = workflow.jobs.validate.steps.find(
		(entry) => entry.name === "Validate release or nonpublishing rehearsal tag",
	);
	const script = step.run.match(/node - <<'NODE'\n([\s\S]*)\nNODE\n?$/)[1];
	for (const tag of [`v${version}`, `v${version}-signing.1`, `v${version}-signing.42`]) {
		assert.equal(
			spawnSync(process.execPath, ["-e", script], { env: { ...process.env, RELEASE_TAG: tag } })
				.status,
			0,
		);
	}
	for (const tag of [
		"main",
		"v999.999.999",
		`v${version}-signing.`,
		`v${version}-signing.no`,
		`v${version}-evil-signing.1`,
	]) {
		assert.notEqual(
			spawnSync(process.execPath, ["-e", script], { env: { ...process.env, RELEASE_TAG: tag } })
				.status,
			0,
		);
	}
	assert.match(workflow.jobs["publish-draft"].if, /!contains\(github.ref_name, '-signing\.'\)/);
	const gate = workflow.jobs.windows.steps.find(
		(entry) => entry.name === "Require verified rollout for release pushes",
	);
	assert.match(gate.if, /!contains\(github.ref_name, '-signing\.'\)/);
});

test("only the protected Windows job can mint Azure tokens; Apple credentials stay in the Mac signer", () => {
	assert.equal(workflow.permissions.contents, "read");
	const tokenJobs = Object.entries(workflow.jobs).filter(
		([, job]) => job.permissions?.["id-token"] === "write",
	);
	assert.deepEqual(
		tokenJobs.map(([name]) => name),
		["windows"],
	);
	assert.equal(workflow.jobs.windows.environment, "Production");
	assert.equal(workflow.jobs.macos.environment, "Production");
	assert.deepEqual(workflow.jobs["publish-draft"].environment, {
		name: "Production",
		url: `https://github.com/Shreyasdbz/threat-forge/releases/tag/\${{ github.ref_name }}`,
	});
	assert.doesNotMatch(JSON.stringify(workflow), /AZURE_CLIENT_SECRET/);
	for (const [name, job] of Object.entries(workflow.jobs)) {
		if (name !== "macos") assert.doesNotMatch(JSON.stringify(job), /secrets\.APPLE_/);
	}
	assert.equal(
		workflow.jobs.macos.steps.filter((step) => /secrets\.APPLE_/.test(JSON.stringify(step))).length,
		1,
	);
});

test("native package verification precedes asset uploads and only macOS gates the draft", () => {
	for (const platform of ["windows", "macos"]) {
		const steps = workflow.jobs[platform].steps;
		const verifier = steps.findIndex((step) =>
			step.run?.includes(platform === "windows" ? "verify-windows-signing.ps1" : "sign-macos.sh"),
		);
		assert.ok(verifier >= 0);
		for (const [index, step] of steps.entries()) {
			if (step.uses?.startsWith("actions/upload-artifact@")) assert.ok(index > verifier);
		}
	}
	const assembly = workflow.jobs["assemble-macos"];
	const draft = workflow.jobs["publish-draft"];
	assert.deepEqual(assembly.needs, ["macos"]);
	assert.deepEqual(draft.needs, ["assemble-macos"]);
	assert.equal(assembly.permissions ?? workflow.permissions.contents, "read");
	assert.equal(draft.permissions.contents, "write");
	assert.equal(assembly.environment, undefined);
	assert.ok(Object.hasOwn(workflow.on, "workflow_dispatch"));
	const evidenceDownload = assembly.steps.findIndex(
		(step) => step.with?.pattern === "signing-evidence-*-apple-darwin",
	);
	const publicationIndex = draft.steps.findIndex((step) => step.run?.includes("gh release create"));
	assert.ok(publicationIndex >= 0);
	const publicationStep = draft.steps[publicationIndex];
	assert.equal(draft.if, "github.event_name == 'push' && !contains(github.ref_name, '-signing.')");
	const publication = publicationStep.run;
	const create = publication.indexOf("gh release create");
	assert.ok(
		publication.indexOf("gh api --paginate") >= 0 &&
			publication.indexOf("gh api --paginate") < create,
	);
	const assemblyIndex = assembly.steps.findIndex((step) =>
		step.run?.includes("macos-updater.mjs manifest"),
	);
	const feedIndex = assembly.steps.findIndex((step) => step.with?.name === "macos-updater-feed");
	const stagingIndex = assembly.steps.findIndex(
		(step) => step.name === "Stage verified draft assets",
	);
	const draftUpload = assembly.steps.findIndex((step) => step.with?.name === "macos-draft-assets");
	const draftDownload = draft.steps.findIndex((step) => step.with?.name === "macos-draft-assets");
	assert.ok(evidenceDownload >= 0 && evidenceDownload < assemblyIndex);
	assert.ok(
		assemblyIndex < feedIndex && assemblyIndex < stagingIndex && stagingIndex < draftUpload,
	);
	assert.ok(draftDownload >= 0 && draftDownload < publicationIndex);
	assert.match(assembly.steps[assemblyIndex].run, /tar -czf/);
	assert.match(assembly.steps[stagingIndex].run, /cp .*signing-evidence\.tar\.gz.*latest\.json/);
	assert.match(publication, /gh release create .*--draft .*draft-assets\/\*/);
	assert.doesNotMatch(publication, /--clobber|gh release upload/);
	assert.ok(
		workflow.jobs.windows.steps.some(
			(step) => step.if?.includes("WINDOWS_SIGNING != 'true'") && step.run.startsWith("throw "),
		),
	);
});

test("macOS signs the native-verified bytes, verifies with the public key and uploads only afterward", () => {
	const steps = workflow.jobs.macos.steps;
	const native = steps.findIndex((step) => step.run?.includes("sign-macos.sh"));
	const signer = steps.findIndex((step) => step.run?.includes("signer sign --app-version"));
	const verify = steps.findIndex((step) => step.run?.includes("macos-updater.mjs verify"));
	const collect = steps.findIndex((step) => step.run?.includes("release-artifacts.mjs collect"));
	assert.ok(native >= 0 && native < signer && signer < verify && verify < collect);
	const privateKeySteps = Object.values(workflow.jobs).flatMap((job) =>
		job.steps.filter((step) => JSON.stringify(step).includes("secrets.TAURI_SIGNING_PRIVATE_KEY")),
	);
	assert.deepEqual(privateKeySteps, [steps[signer]]);
	const { endpoints, pubkey, requireSignedVersion } = JSON.parse(
		readFileSync("src-tauri/tauri.conf.json", "utf8"),
	).plugins.updater;
	assert.deepEqual(endpoints, [
		"https://github.com/Shreyasdbz/threat-forge/releases/latest/download/latest.json",
	]);
	assert.ok(pubkey);
	assert.equal(requireSignedVersion, true);
});

test("third-party release actions use immutable commit pins and signing jobs never cache target outputs", () => {
	for (const job of Object.values(workflow.jobs)) {
		for (const step of job.steps) {
			if (step.uses) assert.match(step.uses, /^[^@]+@[a-f0-9]{40}$/);
		}
	}
	for (const platform of ["windows", "macos"])
		assert.doesNotMatch(
			JSON.stringify(workflow.jobs[platform]),
			/actions\/cache@|AZURE_CLIENT_SECRET/,
		);
});

test("Windows signs Tauri's restored standalone application after bundling and before verification", () => {
	const steps = workflow.jobs.windows.steps;
	const build = steps.findIndex((step) => step.run?.includes("tauri -- build"));
	const standaloneSign = steps.findIndex((step) =>
		step.run?.includes("sign-windows.ps1 -FilePath src-tauri/target/release/threat-forge.exe"),
	);
	const verify = steps.findIndex((step) => step.run?.includes("verify-windows-signing.ps1"));
	assert.ok(build >= 0);
	assert.ok(
		standaloneSign > build,
		"Bundling restores unsigned main bytes; signing must follow it",
	);
	assert.ok(verify > standaloneSign, "Verification must inspect the restored and re-signed main");
	assert.equal(steps[standaloneSign].shell, "pwsh");
	assert.equal(steps[standaloneSign].continueOnError, undefined);
	assert.equal(steps[standaloneSign]["continue-on-error"], undefined);
});
