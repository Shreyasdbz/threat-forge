# Issue 457 — React Flow 13

- Priority: Medium · Effort: High · Type: Task · Autonomy: AUTO
- #458 covers canvas migration; #459 covers attribution and visual verification.
- Supersedes #409 only once merged.

## Attribution gate (#459)

Main hides the canvas attribution using `proOptions.hideAttribution`.
React Flow 13 checks for an actual visible attribution when the pane is visible
and warns in development if it is absent. #437 retained 12.11.2 to avoid that
warning without changing the canvas. Settle whether visible upstream
attribution is acceptable before implementing the migration. Do not hide
the link through CSS, patch the dependency, or filter the warning.

## Canvas migration (#458)

Keep the per-document Zustand store authoritative. React Flow 13 still accepts
controlled node and edge arrays, but now delivers change collections rather
than bare arrays. Adapt the collection at the canvas event boundary so the
existing history and model-write ordering is preserved. Use the public
collection operations for application and test drag, keyboard movement,
dimension updates, edge removal, and save/reopen. Preserve the explicit fit
and viewport settings; do not adopt changed defaults by accident.

## Verification (#459)

Require canonical npm sources and integrity, `npm run ci:local`, and focused
Chromium editor, boundary, export parity, and visual-flow specs. Review expected
and actual images before any baseline change and verify the attribution
decision without suppressing warnings. Owner validation: check document
switching, drag/resize and undo on the packaged app.

## Decision (2026-12-10)

The owner approved visible standard attribution in the bottom-right. Keep it
clear of the minimap and controls, verify contrast across themes, and keep it
out of exports.
