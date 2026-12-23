# Issue 498 — Put the main actions in the command palette

## Objective

Reach every main action from the command palette, running the same code as its button, and place added components where the library would.

## Issue contract

- **Issue:** #498; **Related:** #394
- **Type:** Bug; **Effort:** Medium; **Priority:** Medium; **Autonomy:** AUTO
- **Non-goals:** Undo and Redo commands, search ranking, renaming existing commands, connecting components by keyboard.

## Current behavior and evidence

- "stride", "export", "present", "tours", "sequence", "interview" and "shortcuts" find nothing.
- `getViewportCenter` in `command-registry.ts` uses the window's centre and ignores the panels and existing components. Two components added in a row overlap.
- The desktop menu's Help > Tours dispatches `open-guide-picker`. Nothing listens for it.
- Present, Tours and the SVG and PNG exports are local state and functions of `TopMenuBar`, so nothing else can start them.

## Options considered

- **Click the toolbar button from the command.** Rejected: it depends on the button being rendered, and the Export items exist only while their menu is open.
- **Listen for a window event per action.** Rejected: this is the pattern that left Help > Tours unconnected with no type error.
- **Move the open state into `ui-store`.** Chosen: the store already holds the palette and shortcuts dialogs, and a missing action fails type checking.

## Implementation steps

### 1. Share diagram export and presentation

- **Behavior:** Present and image export capture the active diagram and unsaved canvas changes, whichever surface starts them. A failed export shows the existing toolbar error.
- **Files:** `src/lib/export/active-diagram.ts`, `src/stores/ui-store.ts`, `src/components/layout/top-menu-bar.tsx`

### 2. Share the Tours dialog

- **Behavior:** The toolbar, the palette and Help > Tours open the same dialog.
- **Files:** `src/stores/ui-store.ts`, `src/components/layout/top-menu-bar.tsx`, `src/hooks/use-native-menu.ts`

### 3. Share component placement

- **Behavior:** The palette uses the library's placement: the centre of the visible canvas, moved down past anything already there.
- **Files:** `src/lib/component-position.ts`, `src/components/palette/component-palette.tsx`, `src/components/command-palette.tsx`

### 4. Add the commands

- **Behavior:** Run STRIDE, Present, New sequence, Guided interview, Export SVG, Export PNG, Export HTML and Export Markdown need an open model. Tours and Keyboard shortcuts are always listed. Run STRIDE hides an open interview, keeping its draft, so the results are visible.
- **Files:** `src/lib/command-registry.ts`, `src/lib/new-sequence.ts`, `src/components/layout/diagram-view-control.tsx`

## Cross-cutting requirements

- **`.thf` and security:** Not affected.
- **Accessibility:** Closing Present or Tours returns focus to where it was before the palette opened. The Keyboard Shortcuts dialog loses focus on close however it is opened; that is separate work.

## Verification gate

Unit tests for the registry, native menu and toolbar; a browser spec that runs each new command from the keyboard and adds three components; `npm run ci:local`.

## Owner validation

Open the palette, type "stride" and press Enter. In the desktop app, choose Help > Tours.

## Change log

2026-12-22 — The shared placement helper can leave a new component outside the visible canvas. Include #501 here so the library and command palette use the same fix. Center the first component, use free rows above and below existing items, then try adjacent columns. Keep components clear of boundary edges. Restore the graph on insertion and keep interview drafts. Hide Save, Fit view, Zoom and Select all when there is no model.
