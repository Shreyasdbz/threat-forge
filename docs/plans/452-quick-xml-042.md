# Issue 452 — Migrate TM7 to quick-xml 0.42

- **Type:** Task · **Effort:** Medium · **Priority:** Medium · **Autonomy:** AUTO
- **Dependencies:** #451; supersedes #410 once merged.

## Objective

Update the native app and browser WASM together without changing TM7 output or
the rejection of truncated models.

## Steps

1. Update both manifests and resolve their lockfiles against crates.io. Keep
   this upgrade isolated from renderer and unrelated dependency changes.
2. Migrate the shared parser in `src-tauri/src/importers/tm7.rs` to the string
   events. Preserve namespaced local names, decoded text and entities, and the
   EOF guards. Keep the canonical fixture comparison and truncation tests;
   add coverage for non-ASCII adjacent to references if not already covered.
3. Rebuild scene WASM with the checked-in script and CI's checksum-verified
   wasm-bindgen. Run the native TM7 suite, pinned Chromium TM7 spec, and
   `npm run ci:local`.

## Scope and validation

No `.thf` schema, import UI, or scene export changes. Owner validation: import
the intact and truncated reference files in the native app. Review should
check that control flow and entity semantics are equivalent.
