# Issue 476 — Keep the diagram readable in medium windows

## Objective

Between 768 px and 1279 px, dock one side panel at a time so the diagram keeps most of the window.

## Issue contract

- **Issue:** #476; **Related:** #392, #433
- **Type:** Bug; **Effort:** Medium; **Priority:** High; **Autonomy:** AUTO
- **Non-goals:** No change below 768 px or from 1280 px up. No change to fit-to-view, minimum zoom, panel contents or saved panel widths.

## Current behavior and evidence

Both panels dock from 768 px. Measured with Cloud Service and default panel widths:

| Window | Canvas | Fit zoom |
|--------|--------|----------|
| 768 px | 224 px | 22% |
| 900 px | 356 px | 36% |
| 1100 px | 556 px | 56% |
| 1440 px | 896 px | 90% |

900 px is the desktop app's minimum window width.

## Options considered

- **Raise the drawer breakpoint to 1280 px.** Rejected: the library would no longer be visible at the minimum desktop width, and a drawer covers the diagram while someone edits it.
- **Set a minimum fit zoom.** Rejected: fit-to-view would stop showing the whole diagram, which hides the cause.
- **Close a panel when the window narrows.** Rejected: widening again would not restore the user's layout.
- **Dock one panel at a time.** Chosen: it keeps `leftPanelOpen` and `rightPanelOpen` as the wide-window preference and only decides which one is shown.

## Implementation steps

### 1. Record which panel was opened last

- **Behavior:** Opening a panel makes it the one shown in a medium window. Toggling the panel already shown closes it, and the other returns if it is still open. Toggling a panel hidden by the other shows it. Choosing an inspector tab or following a link inside the inspector counts as opening the inspector, so narrowing the window does not hide a tab in use.
- **Files:** `src/stores/ui-store.ts`, `src/components/layout/app-layout.tsx`, `src/components/panels/right-panel.tsx`
- **Targeted verification:** Store tests for each width range; browser tests at 768, 900, 1279 and 1280 px.

### 2. Keep the tab row usable

- **Behavior:** The active document tab keeps its minimum width and tab-row controls do not overlap.
- **Files:** `src/components/layout/app-layout.tsx`
- **Implementation:** In a medium window, a side panel's rendered width leaves at least 28 rem for the canvas. The saved width is kept for wide windows.
- **Targeted verification:** Bounding boxes at 768 px and 900 px, with either panel shown and dragged to its widest.

## Cross-cutting requirements

- **`.thf` and security:** Not affected.
- **Browser and desktop:** Shared layout code. Panel choice is session state and is not saved.
- **Accessibility:** Toggles stay reachable by button, shortcut and command. Hidden panels stay out of the tab order.

## Verification gate

`npx vitest run src/stores/ui-store.test.ts`; panel, onboarding, chat and accessibility browser specs; `npm run ci:local`.

## Owner validation

At 900 px, add a component, select it, open the inspector and return to the library. Confirm the switch feels predictable.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | Measurements above |
| 2026-12-22 | Move the upper limit from 1024 px to 1280 px | With a 1024 px limit, fit zoom fell from 68% at 900 px to 48% at 1024 px. At 1280 px both panels leave 736 px and 74% |
| 2026-12-22 | Reveal the panel a guided tour points at, and count inspector links as opening it | Automated review found tours with hidden targets, and links that lost the docked panel after narrowing |
| 2026-12-22 | Cap panel width in medium windows | Playthrough dragged the inspector to 500 px at 768 px, which left no room for document tabs |
| 2026-12-22 | Measure tour targets after their panel has rendered | Re-review found later steps still lost the spotlight when they switched panels |
