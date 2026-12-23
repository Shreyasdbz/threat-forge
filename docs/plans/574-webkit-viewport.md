# Issue 574 — Keep the canvas view when returning from an empty tab

## Objective

Returning to an edited Cloud Service or Data Platform at the same pane size
preserves its exact transform. After a resize, a fitted diagram matches Fit view
and a user-chosen view stays put. Verify both Chromium and WebKit.

## Issue contract

- **Issue:** [#574](https://github.com/Shreyasdbz/threat-forge/issues/574)
- **Parent initiative:** [#392](https://github.com/Shreyasdbz/threat-forge/issues/392)
- **Type:** Bug
- **Effort:** Medium
- **Priority:** Medium
- **Autonomy:** AUTO
- **Dependencies:** No open prerequisite. Preserve the [resize behavior](477-keep-diagram-fitted.md)
  and the [saved-view and first-component behavior](https://github.com/Shreyasdbz/threat-forge/pull/517)
  already present in the integrated stack.
- **Non-goals:** Changing fit padding, zoom limits, placement, document storage,
  the React Flow version or the default Playwright projects.

## Current behavior and evidence

The [document registry](../knowledge/architecture.md) flushes the outgoing view.
`DfdCanvas` restores the incoming view after projecting its nodes. An empty tab
queues a fit so the first component will be centered.

In React Flow 13.0.3, the child `StoreUpdater` passes controlled nodes to
`setNodes` in a passive effect. Already measured nodes can consume a queued fit
there, before the parent canvas clears `fitViewQueued` in its own passive effect.
The activation counter protects the completion callback, but the fit itself can
already have moved the viewport.

In the macOS Playwright WebKit trace at `7859997`, returning to edited Cloud
Service produced a move end that replaced the stored zoom of 0.737885 with 1
before the activation frame read it. After resizing
from 1280 to 1100 px, the early fit used a 595 px pane while the review prompt
left 546 px available. Half that difference accounts for the 24.5 px vertical
offset. Chromium passed the same checks.

## Implementation steps

### 1. Cover a chosen view across an empty tab

- **Behavior:** A manual zoom survives a trip through an empty tab, including
  a window resize while that tab is active.
- **Files:** `e2e/canvas-fit.spec.ts`.
- **Implementation:** Open Cloud Service, wait for all five nodes to settle,
  zoom in and verify that the view changed. Record the settled transform.
  Open an empty tab, wait for zero nodes, resize and return through the named
  document tab. Compare the settled transform exactly. Keep the existing
  edited starters, saved-file cases and comparison with explicit Fit view.
- **Targeted verification:** Run the focused browser cases below before the fix.
  Record the actual WebKit failures and the Chromium baseline.
- **Intent validation:** A deliberate zoom should survive comparing documents
  even when one has a review prompt.

### 2. Cancel the outgoing fit before React Flow receives the next nodes

- **Behavior:** An empty tab can still center its own first component. Its pending
  fit can never run on another tab's measured nodes.
- **Files:** `src/components/canvas/dfd-canvas.tsx`.
- **Implementation:** Clear the existing React Flow `fitViewQueued` flag in
  a layout effect on document change, before the child's passive node update.
  Use the existing activation identity to distinguish a switch from an edit.
  Preserve cancellation for a pending layout. Keep projection, activation
  guards, the once-per-activation fit or restore, and the measured resize
  comparison in their existing order. Avoid adding delays or filtering user
  move events. Explain why cancellation must precede the child effect.
- **Targeted verification:** Repeat the browser checks and run the component
  tests for Strict Mode, ordinary edits, passive refits and document switching.
  Confirm the first component still centers within 2 px and the saved 85%
  view survives an empty tab.
- **Intent validation:** Delete the leftmost component, switch away and back,
  and verify that the remaining components stay where the user left them.

## Cross-cutting requirements

- **Browser and desktop:** Keep one shared canvas path. Report Playwright WebKit
  separately from native Safari and Tauri.
- **Security, privacy and AI safety:** No changes to IPC, permissions, provider
  traffic, secrets or AI mutations.
- **`.thf` compatibility:** Leave the [stored viewport](../knowledge/file-format.md)
  and history unchanged. Resize refits remain passive.
- **Accessibility and UX:** Preserve keyboard Fit view, focus, tab activation
  and the empty canvas action.
- **Evidence:** Retain failure artifacts and the browser event checks. Use
  measured geometry without sleeps, relaxed tolerances or browser exceptions.

## Verification gate

Use the repository Chromium project and a temporary WebKit project with the
same fixtures and reduced motion. Point `WEBKIT_CONFIG` to that local config.

```bash
npx playwright test -c "$WEBKIT_CONFIG" --project=webkit e2e/canvas-fit.spec.ts --workers=1 --retries=0
npx playwright test --project=chromium e2e/canvas-fit.spec.ts e2e/document-tabs.spec.ts --workers=1
npx vitest run src/components/canvas/dfd-canvas.test.tsx src/stores/document-registry.test.ts
npm run ci:local
```

## Owner validation

Compare both edited starters with an empty tab at 1280 × 720. Watch for a
brief jump as well as a changed final view. Narrow the window while away,
then try Fit view and a manual zoom. Verify that only the fitted view follows
the available space.

## Specialist review

- [ ] PR reviewer
- [ ] Slop auditor

No security or threat-model boundary changes.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | #574, React Flow 13.0.3 and WebKit activation traces at `7859997`. |
| 2026-12-22 | Pair verification with [#576](576-edge-label-observation.md). | Four WebKit cases met their geometry checks but reported undelivered resize notifications. The separate label observation fix keeps browser error checks active. |
