# Issue 477 — Keep a fitted diagram in view when the canvas resizes

## Objective

A diagram that was fitted stays fitted when a side panel or the window changes the canvas size. A view the user chose never moves.

## Issue contract

- **Issue:** #477; **Related:** #476, which swaps panels of different widths
- **Type:** Bug; **Effort:** Medium; **Priority:** Medium; **Autonomy:** AUTO
- **Non-goals:** No change to fit padding, zoom limits, saved viewports or when a document first fits.

## Current behavior and evidence

`DfdCanvas` fits once per document activation. In Cloud Service at 900 px, opening the inspector afterwards leaves Orders Database partly outside the canvas.

## Options considered

- **Refit on every resize.** Rejected: it would discard a view the user panned or zoomed to.
- **Track pan and zoom events.** Rejected: buttons, shortcuts and document switches move the view without a pointer event, so each would need its own flag.
- **Compare viewports.** Chosen: remember what the last fit produced. The view counts as fitted only while it still matches.

## Implementation steps

### 1. Refit when the canvas resizes and the view still matches the last fit

- **Files:** `src/components/canvas/dfd-canvas.tsx`
- **Implementation:** The first fit, the Fit View button and the shortcut share one function that records the result. A `ResizeObserver` refits at most once per frame. Refits are passive viewport updates, like the first fit.
- **Targeted verification:** Browser test for window resize, panel toggle, zoom, then Fit View again. Unit test that a restored viewport is not refitted.

## Cross-cutting requirements

- **`.thf` compatibility:** No schema change. A refit is not a document edit.
- **Reduced motion:** Refits are immediate and not animated.
- **Browser and desktop:** Shared canvas code.

## Verification gate

`npx vitest run src/components/canvas`; `npx playwright test e2e/canvas-fit.spec.ts`; `npm run ci:local`.

## Owner validation

Open Cloud Service and drag a side panel wider. The diagram should follow. Zoom in, drag again, and the view should hold still.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | Found while checking #476 at 900 px |
