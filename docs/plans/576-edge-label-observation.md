# Issue 576 — Observe edge labels after node resize delivery

## Objective

Measure labels without triggering undelivered resize notifications when a
document returns to the canvas. Preserve label placement and live updates.

## Issue contract

- **Issue:** [#576](https://github.com/Shreyasdbz/threat-forge/issues/576)
- **Parent initiative:** [#392](https://github.com/Shreyasdbz/threat-forge/issues/392)
- **Type:** Bug
- **Effort:** Medium
- **Priority:** Medium
- **Autonomy:** AUTO
- **Dependencies:** Verify alongside [#574](574-webkit-viewport.md) on `47bffaf`.
- **Non-goals:** Changing viewport logic, label placement rules, dependencies,
  snapshots or the browser event policy.

## Current behavior and evidence

Four WebKit cases passed their geometry checks but failed on undelivered
resize notifications. Data Platform also failed before #574. The trace in
#576 shows React Flow delivering node sizes at 3472 ms, labels starting
observation at 3474 ms and the browser reporting the error at 3475 ms.
Chromium also logged the error through Vite despite passing the suite.

`useLabelSize` observes immediately and defers only the state update.
`DataFlowEdge` measures a button hidden during inline editing.
`RelationshipEdge` measures a span when a line has a name. Both use the
dimensions to keep labels clear of obstacles.

## Implementation steps

### 1. Test the observation lifecycle

- **Files:** `src/components/canvas/edges/edge-label.test.ts`.
- **Behavior and implementation:** Render the real hook with a label, a
  controllable ResizeObserver and a frame queue. Verify no synchronous
  registration, one border-box observation next frame, then rounded initial
  dimensions and the latest of two subsequent sizes. Hide or unmount before
  registration and with an update pending. Verify disconnection and that
  neither pending callback runs. Restore browser globals after each test.
- **Targeted verification:** The first command below should fail on immediate
  registration before the fix. Retain the existing blank-to-named relationship test.
- **Intent validation:** Editing a label and returning to the same document
  should leave no stale label bounds.

### 2. Defer registration by one frame

- **Files:** `src/components/canvas/edges/edge-label.ts`.
- **Behavior and implementation:** In `useLabelSize`, construct the observer
  first, then schedule its existing border-box observation with
  `requestAnimationFrame`. Reuse the frame ID for subsequent size updates.
  Keep the visibility guard, size comparison, coalescing, disconnect and
  cancellation on cleanup. Leave both consumers unchanged.
- **Targeted verification:** Run the gate below and inspect Vite output
  as well as browser failures. Repeat tab switches and the first review.
- **Intent validation:** Rename a flow and change text size. Check that both
  kinds of label settle clear of components and each other.

## Cross-cutting requirements

Use one shared [canvas](../knowledge/architecture.md) path. Preserve keyboard
editing and focus. No changes to IPC, privacy, AI or `.thf` behavior.
Keep failure artifacts, event checks and snapshot expectations intact.

## Verification gate

Use the temporary Playwright WebKit config from #574 for `WEBKIT_CONFIG`.
Run the repeated switch and review checks in both engines, one at a time.

```bash
npx vitest run src/components/canvas/edges/edge-label.test.ts src/components/canvas/dfd-canvas.test.tsx
npx playwright test e2e/canvas-fit.spec.ts e2e/canvas-relationships.spec.ts --workers=1
npx playwright test -c "$WEBKIT_CONFIG" --project=webkit e2e/canvas-fit.spec.ts --workers=1 --retries=0
npx playwright test e2e/architecture-canvas.spec.ts -g 'keeps flow cards clear' --workers=1
npx playwright test e2e/canvas-fit.spec.ts e2e/onboarding-auto-start.spec.ts -g 'returning to|retires the first-review' --repeat-each=2 --workers=1
npm run ci:local
```

## Owner validation

Switch between an empty tab and each edited starter. Watch for label jumps
or overlap. Run the first Cloud Service review and check focus and readability.

## Specialist review

- [ ] PR reviewer
- [ ] Slop auditor

Security and threat-model lanes do not apply to observation timing.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | #576 traces and shared label hook at `47bffaf`. |
