# Issue 559 — Keep Delete aligned with the canvas selection

## Objective

After creating, copying or deselecting items, the inspector shows a highlighted item.
Delete removes only the selection and its dependent flows.

## Issue contract

- **Issue:** [#559](https://github.com/Shreyasdbz/threat-forge/issues/559)
- **Parent initiative:** N/A
- **Type:** Bug
- **Effort:** Medium
- **Priority:** High
- **Autonomy:** AUTO
- **Dependencies:** Fix on [#548](https://github.com/Shreyasdbz/threat-forge/pull/548) before merge.
- **Non-goals:** Changes to deletion policy, confirmation copy, boundary membership or file format.

## Current behavior and evidence

At `9d543b3`, `followModelSelection` can replace a pasted selection with the previous
inspector target on the next projection. A Shift-click can leave that target pointing
at the item just deselected. Adding a boundary or flow clears the inspector through
`setModel` but leaves the previous node highlighted. `selectedGraphItems` reads those
highlights first. Issue #559 records four reproductions on `v1.0-canonical-full.thf`.

## Implementation steps

### 1. Select what the action created

- **Behavior:** Add, Duplicate, boundary creation and connection select only the new item.
- **Files:** `src/stores/canvas-store-factory.ts`, `src/components/canvas/dfd-canvas.tsx`,
  `src/stores/canvas-store.test.ts`.
- **Implementation:** Remove inspector-driven reselection from `syncFromModel`. Set node and
  edge highlights and the matching inspector ID at creation. Reuse unchanged objects.
  Respect `select: false` until the Alt+drag drop handler selects the clone.
- **Targeted verification:** `npm test -- src/stores/canvas-store.test.ts`. Sync after each
  action and assert the exact Delete targets. Preserve multi-selection on ordinary edits.
- **Intent validation:** Connect by drag and keyboard. Check that the source is safe to keep.

### 2. Preserve the entire pasted selection

- **Behavior:** Highlight all pasted nodes and show one of the copies in the inspector.
- **Files:** `src/stores/clipboard-store.ts` and its tests.
- **Implementation:** Clear old edge selection alongside old node selection. Use a new
  element ID or a pasted boundary ID for the inspector. Keep paste a single undo step.
- **Targeted verification:** `npm test -- clipboard-store`. Paste multiple components,
  sync, delete and assert original IDs and flows survive.
- **Intent validation:** Paste twice and check that only the latest copies are highlighted.

### 3. Follow the selection after Shift-click and exercise Delete

- **Behavior:** Deselecting the inspected item shows a remaining selection or clears the inspector.
- **Files:** `src/components/canvas/dfd-canvas.tsx` and `e2e/canvas-elements.spec.ts`.
- **Implementation:** Read the resulting React Flow selection on toggle. Cover paste, adding
  a boundary, dragging a flow and Shift-clicking payment-db twice then editing. Assert
  highlights and inspector before pressing Delete without reselecting. Confirm and check
  exact surviving IDs, including unrelated flows.
- **Targeted verification:** `npx playwright test e2e/canvas-elements.spec.ts --project=chromium`.
  Each case must detect deletion of the wrong item even when counts match.
- **Intent validation:** Confirm Web Application stays selected after toggling payment-db off.

## Cross-cutting requirements

Keep selection in the [per-document stores](../knowledge/architecture.md) shared by browser
and desktop. Preserve keyboard actions, cancellation, undo and sequence-reference checks.
Selection is transient. No schema, IPC, AI, permissions or logging changes are needed.
Use test assertions on fixture IDs as evidence.

## Verification gate

Run the targeted checks above, then `npm run ci:local`.

## Owner validation

Try the four workflows and Alt+drag in a working diagram. Check that the visible selection
predicts what Delete will remove, then undo and inspect the restored connections.

## Specialist review

- [ ] PR reviewer
- [ ] Slop auditor

Security and threat-model lanes are outside this selection-only change.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | #559 reproductions and #548 selection paths at `9d543b3` |
| 2026-12-22 | Include unlocked connector label drags | Dropping the second flow label over Payment Database left Web Application highlighted for Delete. Select the flow on pointer down using the same action as a locked label. |
