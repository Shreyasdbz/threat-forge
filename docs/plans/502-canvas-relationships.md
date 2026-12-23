# Issue 502 — Show relationships on the canvas

## Objective

Draw each architecture relationship on the canvas where Present and exports draw it, without making it editable there.

## Issue contract

- **Issue:** #502; **Related:** #47, #394
- **Type:** Bug; **Effort:** Medium; **Priority:** High; **Autonomy:** AUTO
- **Non-goals:** Creating, selecting or editing relationships by hand. Relationship counts in the header. Changes to the renderer or the file format.

## Current behavior and evidence

- `scene.rs` draws `model.relationships` as dashed connectors after the data flows. All five architecture starters contain one.
- The canvas store builds edges from `data_flows` only, so the editor shows nothing for them.
- `add_relationship` lets AI add one. After approval the canvas does not change.

## Options considered

- **Stop drawing relationships in exports.** Rejected: it hides content the file holds, and still leaves AI changes invisible.
- **Add relationships to the canvas store's edges.** Rejected: that array feeds selection, copy, delete, reconnect, numbering and the write back to `data_flows`. Each would need a guard.
- **Derive them from the model when rendering.** Chosen: the store stays data flows only, and undo, redo and AI changes already replace the model.

## Implementation steps

### 1. Project relationships

- **Behavior:** Each relationship becomes a read-only edge named by `name`, or `type` when unnamed. Its lane counts the connectors already drawn between the same two elements in the same direction, as `scene.rs` does.
- **Files:** `src/lib/canvas-projection.ts`
- **Targeted verification:** Unit tests for name fallback and lanes.

### 2. Draw them

- **Behavior:** A dashed line between the two elements' edges, bent by lane, with a plain label that clears components. Pointer and keyboard events pass through it.
- **Files:** `src/components/canvas/edges/relationship-edge.tsx`, `src/components/canvas/edges/edge-label.ts`, `src/components/canvas/edges/data-flow-edge.tsx`, `src/components/canvas/dfd-canvas.tsx`
- **Implementation:** Label measuring and placement move out of `data-flow-edge.tsx` unchanged, so both edges share them. As in `scene.rs`, a label the user placed holds still, and the others move clear of the labels drawn before them on the same two elements. Labels publish their bounds to a small store keyed by edge id for this.
- **Targeted verification:** Browser tests on Cloud Service: visible, not selectable, moves with its element, removed and restored with it, and unchanged after saving. No two labels overlap in any architecture starter.

## Cross-cutting requirements

- **`.thf` and security:** The section is read, never written.
- **Accessibility:** Relationships stay out of the tab order. Their labels are text.

## Verification gate

Unit tests for the projection; the canvas, connection and starter browser specs; `npm run ci:local`. Linux screenshots of diagrams with relationships will change and need new references.

## Owner validation

Open each architecture starter and compare the canvas with Present.

## Change log

### 2026-12-22: review findings

- **Text notes:** A relationship may end at a text note, which had no handles. Notes now carry hidden handles that cannot start or take a connection, so these relationships are drawn.
- **Data-flow ids:** New data flows are numbered past relationship ids too. A relationship called `flow-2` had been reused as the next data flow's id.
- **Crowded pairs:** Past 32 others between the same elements, a label stops yielding. Each yielding label waits for the one before it, and a file with 75 relationships between two components exceeded React's limit on nested updates and blanked the editor.
- **Empty names:** A relationship named `""` draws no label, as exports do.
- **Geometry claim:** The canvas matches `scene.rs` for lines between components. Exports aim at a default box for a text note without a stored size, and keep automatic labels near their line; the canvas uses the note's real size and moves labels as far as needed.
