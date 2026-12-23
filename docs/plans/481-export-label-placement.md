# Issue 481 — Make exported diagrams match the canvas

## Objective

In presentation, SVG and PNG, connector labels stay clear of components and text annotations look like text.

## Issue contract

- **Issue:** #481
- **Type:** Bug; **Effort:** Medium; **Priority:** High; **Autonomy:** AUTO
- **Non-goals:** No change to connector routing, sequence diagrams, the document format or the editor canvas. Flow numbers and the authenticated lock stay canvas-only.

## Current behavior and evidence

`scene.rs` centers every label on its connector. In all five architecture starters, at least one label runs into a component. Annotations use the component renderer, so they get a box and bold text, and saved size, weight and color are ignored.

## Options considered

- **Widen the starters' spacing.** Rejected: it fixes five files, not the user's own diagrams.
- **Shorten labels to fit the gap.** Rejected: it drops information from an export.
- **Use the canvas placement rule in the renderer.** Chosen: people already see that placement while editing.

## Implementation steps

### 1. Place labels as the canvas does

- **Behavior:** A label sits on its connector if it fits. Otherwise it moves to the nearest free side of what it covers. Labels the user moved are placed first and avoid only components. Automatic labels may move up to 48 px from their connector to avoid another label. If clearing a component already requires more distance, that distance becomes the limit. Loop labels use their default position as the reference.
- **Files:** `src-tauri/src/scene.rs`
- **Implementation:** Port `clearLabelPosition` from `data-flow-edge.tsx`. Measure text from the bundled Inter Medium metrics. Give labels the canvas's light background, so lines behind them stay legible.
- **Targeted verification:** Render all five starters and the canonical fixture, then check every label against components and other labels.

### 2. Render annotations as text

- **Behavior:** Plain text with the saved size, weight and color.
- **Files:** `src-tauri/src/scene.rs`
- **Targeted verification:** Unit test for style and for the absence of a box.

### 3. Rebuild the browser renderer

- **Files:** `public/scene/renderer_bg.wasm`
- **Implementation:** Build on x86-64 Linux with the CI toolchain. A macOS build is not byte-identical, even from unchanged source.
- **Targeted verification:** CI's WASM comparison and `e2e/export-parity.spec.ts`.

### 4. Refresh the landing page diagram

- **Behavior:** The landing page shows the same render as the app.
- **Files:** `public/cloud-service-preview.svg`, `src/pages/landing-page.tsx`
- **Targeted verification:** A renderer test fails if the committed image differs from the current output.

## Cross-cutting requirements

- **`.thf` compatibility:** Read-only use of existing optional fields.
- **Security:** Colors are still validated and text is still escaped. Font size is bounded.
- **Performance:** The renderer accepts at most 1,000 items. Measured in the browser renderer, 500 components with 500 connectors take 100 ms, compared with 90 ms before.

## Verification gate

`cargo test --manifest-path src-tauri/Cargo.toml --lib scene`; `npx playwright test e2e/export-parity.spec.ts`; `npm run ci:local`.

## Owner validation

Present and export Cloud Service and one of your own crowded diagrams. Check that each label still reads as belonging to its connector.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | Baseline captures of presentation mode |
| 2026-12-22 | Place user-moved labels first | Side-by-side renders showed "Queue subscription" covering an automatic label |
| 2026-12-22 | Refresh the landing diagram and test it against the renderer | The committed image came from an older renderer and cut off three labels |
| 2026-12-22 | Keep automatic labels within 48 px of their connector | Review found that in a crowded diagram a label could move 470 px, next to the wrong connector |
| 2026-12-22 | Try farther spots that stay beside the line, and measure loops from their usual label spot | Automated review found a crowded label kept an overlap while a clear spot on its own line was available |
| 2026-12-22 | Clarify how component clearance affects the 48 px limit | The renderer and placement test use the larger of 48 px and the distance required to clear components. |
