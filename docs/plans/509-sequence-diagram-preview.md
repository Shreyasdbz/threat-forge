# Issue 509 — Show the diagram in the sequence editor

## Objective

Show the sequence diagram above its form, so an edit can be seen where it is made.

## Issue contract

- **Issue:** #509; **Related:** #394
- **Type:** Enhancement; **Effort:** Medium; **Priority:** Medium; **Autonomy:** AUTO
- **Non-goals:** Editing on the diagram. Shorter form labels. Any change to the renderer or the file format.

## Current behavior and evidence

- `SequenceEditor` is a form only. The drawing exists in `scene.rs` and is reached through `renderDiagramSvg`, which only Present calls.
- Every form edit already replaces the model on blur or selection, not on each keystroke.

## Options considered

- **Draw it in React.** Rejected: a second implementation of the Rust layout, which could disagree with exports.
- **Editable canvas for sequences.** Rejected for now: much larger, and the form already works by keyboard.
- **Reuse the export renderer.** Chosen: one call per committed edit, and the preview cannot disagree with exports.

## Implementation steps

### 1. Share the rendered image

- **Behavior:** `useDiagramImage` holds the render, object URL and failure state that Present had inline. It keeps the last drawing until the next is ready, and drops a result that a newer model has replaced.
- **Files:** `src/hooks/use-diagram-image.ts`, `src/components/layout/diagram-presentation.tsx`

### 2. Show it in the editor

- **Behavior:** The top two fifths of the editor hold the diagram at full size, scrolling in both directions and by keyboard. The height is fixed so the form does not move as the drawing loads or grows. Without lifelines it reads "Add a lifeline to start." If rendering fails, it says so and the form still works.
- **Files:** `src/components/canvas/sequence-editor.tsx`
- **Dark themes:** The renderer draws on a light sheet. The preview inverts its colors with CSS, which leaves the exported file unchanged.

## Verification gate

Browser tests for editing, undo, the empty state, keyboard scrolling and a failed renderer; the presentation specs; `npm run ci:local`.

## Owner validation

Edit a sequence with five or more lifelines at 1440 px and at 390 px, in light and dark.
