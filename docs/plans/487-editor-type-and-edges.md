# Issue 487 — One type ramp and one left edge

## Objective

Make the editor's text sizes and left edges consistent, so the diagram stands out and the chrome recedes.

## Issue contract

- **Issue:** #487; **Parent:** #394
- **Type:** Feature; **Effort:** Medium; **Priority:** Medium; **Autonomy:** AUTO
- **Non-goals:** No change to color, corner radius, panel widths, marketing pages, exported files or saved documents. No control, starter or example is removed.

## Current behavior and evidence

Measured at 1440 × 900 px:

| Surface | Now |
|---------|-----|
| Type ramp | `src/styles.css` and the design system disagree on five of seven roles |
| Tracking | Negative on every role |
| Captions | Weight 500, heavier than the 400 body text they support |
| Shared buttons and selects | 14 px, beside 13 px text in the same row |
| Library | Section headings at 16 px, category headings at 20 px, glyphs at 20 px and 24 px |
| Empty workspace | Headings at 256 px, rows at 264 px |
| Inspector | Content at 12 px; the library uses 16 px |

## Options considered

- **Adopt the documented sizes.** Rejected: it would shrink captions to 11 px and enlarge the title to 22 px with no evidence that either reads better.
- **Keep the shipped sizes and correct the document.** Chosen, with two changes: tracking becomes normal and captions become weight 400.
- **Indent headings to match the rows.** Rejected: the heading would then miss the buttons above it. Rows extend 8 px past the column instead, so their text aligns and their hover fill keeps its padding.

## Implementation steps

1. **Type:** remove the tracking tokens, set captions to 400, and use the Body role in shared buttons, selects, inputs and toolbar menus and counts. Files: `src/styles.css`, `src/components/ui/`, `src/components/layout/top-menu-bar.tsx`, `docs/knowledge/design-system.md`.
2. **Edges:** 16 px for library and inspector content; heading-aligned rows in the empty workspace. Files: `src/components/palette/component-palette.tsx`, `src/components/panels/`, `src/components/canvas/canvas.tsx`.
3. **Guard:** a browser test compares the left edges of headings and rows, and the type size within each toolbar row.

## Cross-cutting requirements

- **`.thf` and security:** Not affected.
- **Browser and desktop:** Shared styles; no platform branch.
- **Accessibility:** Accessible names, focus outlines and text zoom are unchanged.
- **Canvas:** Diagram text uses the same roles, so its tracking changes too. The Linux reference images need a reviewed update.

## Verification gate

The new browser test, accessibility and workspace specs; before-and-after screenshots in light, dark, 390 px, 900 px and 200% zoom; `npm run ci:local`.

## Owner validation

Open the empty workspace and Cloud Service, and confirm the editor feels calmer without being harder to scan.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | Measurements above |
