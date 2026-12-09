# Issue 424 — Trust-boundary membership follows canvas geometry

## Issue contract

- **Type:** Bug
- **Effort:** High
- **Priority:** High
- **Autonomy:** AUTO
- **Non-goals:** New schema fields, report redesign, or changing unedited models.

## Current behavior and evidence

Canvas create adds an empty boundary; only palette drop adjusts membership. Drag persists position, and React Flow clamps children to the parent.

## Implementation steps

1. #428 — In the canvas store, reconcile moved elements and affected boundary geometry at the edit commit. Use world coordinates for hit testing and preserve legacy parent-relative serialization; write position and membership together. Cover create, palette add, drag, resize, keyboard and undo in the store suite.
2. #429 — Remove the parent extent clamp for trust-boundary members in projection and clipboard. Exercise move-out of an existing member with real pointer input and verify it does not jump.

## Cross-cutting requirements

No format migration or new permissions. Preserve browser/desktop parity, text escaping and existing document history.

## Verification and owner validation

Canvas and history tests, targeted Chromium boundary test, then npm run ci:local. Inspect membership in Properties before/after and review crossings in STRIDE.

## Replan log

- 2026-12-09 — Use the element center for containment. On an element edit (including add,
  duplicate and paste), assign the smallest containing boundary by area, or none. For a
  boundary edit, compare containment before and after: an entry changes membership only
  when the edited boundary is now the smallest fit; an exit reselects the smallest
  remaining fit, or none. Otherwise preserve recorded membership, including imports
  whose stencil sizes differ from editor nodes. For equal areas prefer the current
  parent, then model order. Paste only reconciles pasted elements. Preserve world
  positions when writing boundary-relative positions.
