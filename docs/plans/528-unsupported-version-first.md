# Issue 528 — Check a file's version before anything else

## Objective

A `.thf` file from an unsupported version says so, whatever else it lacks or adds, with the same message in the browser and on desktop.

## Issue contract

- **Issue:** #528; split from #526
- **Type:** Bug; **Effort:** High; **Priority:** Medium; **Autonomy:** AUTO
- **Non-goals:** Supporting a new version, migrations, any change to what is written, and versions that are missing or not text.

## Current behavior and evidence

- Browser: `parseThreatModelYaml` checks `metadata`, dates and lists before `validateThreatModel` checks the version. `version: "9.0"` with only a title asks for a date.
- Desktop: `parse_document_with_revision` deserializes the whole `ThreatModel` before `validate_model` checks the version, so a changed required field is reported as an invalid document.
- The existing `unsupported-version.thf` fixture is otherwise valid, so it can't show the problem.

## Options considered

- **Return the version error only after another check fails.** Rejected: it keeps the wrong order and has to catch every other error.
- **Check the version inside `parseThreatModelYaml`.** Rejected: it owns YAML and shape, and workspace restore applies the version rule itself.
- **Check the parsed YAML's `version` before reading the rest.** Chosen: both readers already hold the untyped document at that point.

## Implementation steps

### 1. Desktop

- **Behavior:** After YAML parses, a text `version` that isn't supported is rejected before the document is deserialized. The later check stays, because saving uses it too.
- **Files:** `src-tauri/src/file_io/transaction.rs`, `src-tauri/src/file_io/reader.rs`, `src-tauri/src/errors.rs`
- **Targeted verification:** The new shared fixture is `UnsupportedVersion`, not `YamlParse`.

### 2. Browser

- **Behavior:** The same order. YAML loading is separated from shape checks so the version can be read between them.
- **Files:** `src/lib/thf-yaml.ts`, `src/lib/thf-validation.ts`
- **Targeted verification:** The same fixture and exact message in the shared manifest test.

### 3. Message

- A newer version: `Unsupported file version 2.0. Update Threat Forge to open it.`
- Anything else: `Unsupported file version.` The value is left out because it is untrusted text of any length.

## Cross-cutting requirements

- **`.thf` compatibility:** Supported versions are unchanged, and every fixture that opens today still opens.
- **Security:** Still fails closed. The version is shown only when it is a short number.

## Verification gate

Shared fixture tests in both languages, targeted Rust and unit tests, one browser test through Open, and `npm run ci:local`.

## Owner validation

Open a file with `version: "9.0"` in the desktop app and check the message.
