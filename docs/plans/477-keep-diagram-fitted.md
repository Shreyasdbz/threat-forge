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
- **Compare viewports.** Chosen: remember the viewport the last fit produced and the canvas size it was computed for, per document and for the session only. It refits only when the size differs and the viewport still matches, so returning to a document refits it only if the window changed meanwhile.

## Accepted limit

A refit is not saved, so reloading in a narrower window restores the last view the user chose, as it did before this change. Fit View recovers it.

## Implementation steps

### 1. Refit when the canvas resizes and the view still matches the last fit

- **Files:** `src/components/canvas/dfd-canvas.tsx`, `src/stores/canvas-store-factory.ts`
- **Implementation:** The first fit, the Fit View button and the shortcut share one function that records the result. A `ResizeObserver` refits at most once per frame. Returning to a fitted document also refits it if the size changed meanwhile. Refits are passive viewport updates, so browser autosave does not record them.
- **Targeted verification:** Browser test for window resize, panel toggle, zoom, then Fit View again. Browser test for resizing after a document switch. Unit tests that a chosen viewport is not refitted and that a refit is passive.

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
| 2026-12-22 | Keep the fitted view per document and compare canvas size | Playthrough found a fitted document was cropped after switching away and back, then narrowing. Automated review found refits were saved as user moves |
| 2026-12-22 | Stop comparing canvas size | Slop audit found a fit recorded the new size after using the old one, which skipped a needed refit. Refitting at an unchanged size is harmless |
| 2026-12-22 | Compare canvas size again, read before the fit | Automated review found that returning to an edited document refitted it with no size change. Using React Flow's own pane size, not the DOM's, fixes the drift the slop audit found |
| 2026-12-22 | Wait a frame after restoring a document before comparing sizes | Slop audit: with the first-review prompt showing, React Flow still held the other document's pane height, so returning refitted the view |
