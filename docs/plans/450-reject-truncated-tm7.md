# Issue 450 — Reject truncated TM7 imports

## Objective

Never open a partial TM7 model when the transfer ends before the closing model tag.

## Issue contract

- **Issue:** #450
- **Parent initiative:** #448
- **Type:** Bug
- **Effort:** Medium
- **Priority:** High
- **Autonomy:** AUTO
- **Dependencies:** #108 documents the gap; the product brief specifies rejection.
- **Non-goals:** Require optional TM7 sections, change the `.thf` schema, or add a salvage mode.

## Current behavior and evidence

On main at `3455833`, the clean-boundary truncation test returns five elements but
no flows, threats, or source title. The desktop import command passes the file
directly to this parser. The browser picker already rejects malformed XML, but
the shared WASM parser must enforce the same rule on its own.

## Implementation steps

1. In `src-tauri/src/importers/tm7.rs`, distinguish EOF after a complete root
   from EOF while reading any element. Preserve extraction of complete models
   and the existing public import error.
2. Replace the prefix-success characterization with rejection tests using the
   same fixture, including cuts inside a section and immediately before the
   final root close. Keep mid-tag and complete-file tests.
3. Rebuild the committed scene WASM with `scripts/build-scene-wasm.sh`. Verify
   the raw WASM parser as well as the browser picker, which must alert and open
   no tab when a clean-boundary-truncated file is selected.

## Cross-cutting requirements

Reject before creating or modifying a document. Keep errors generic at the
desktop IPC and browser boundaries. No changes to AI, persistence, or the
portable file format.

## Verification gate

- `cargo test --manifest-path src-tauri/Cargo.toml --locked importers::tm7`
- `npx playwright test e2e/tm7-import.spec.ts` with the pinned Chromium image
- `npm run ci:local`

## Owner validation

In a native bundle, try importing a truncated copy and then the intact TM7 in
an existing workspace. The failed import must leave the open tabs untouched;
the intact import must retain the original diagram and findings.

## Specialist review

- [ ] PR reviewer
- [ ] Slop auditor
- [ ] Security auditor

## Replan log

None.
