# Issue 482 — Cut editor text that repeats the control, the heading or the screen

## Objective

Each action has one short name everywhere, and no text repeats what the screen already shows.

## Issue contract

- **Issue:** #482; **Related:** #394, #441
- **Type:** Feature; **Effort:** Medium; **Priority:** High; **Autonomy:** AUTO
- **Non-goals:** No change to layout, AI prompts, errors from storage or providers, legal text, the landing page beyond its one editor instruction, or the What's New history.

## Rules

`docs/knowledge/product-voice.md` § Functional labels records them: one to three words, sentence case, a verb for an action, one name per action, no description that repeats its label, and every consequence kept.

## Changes

| Surface | Before | After | Reason |
|---|---|---|---|
| STRIDE button, prompt and onboarding text | Run STRIDE Analysis · Run first STRIDE review · Open STRIDE review | Run STRIDE · Run STRIDE · View threats | One name per action. "Open STRIDE review" only opened the Threats tab |
| First-review prompt | See what STRIDE flags in this example. | Find threats in this example. | Shorter, same meaning |
| Empty workspace | Open a workspace / No model is open. Start a new model, open a .thf file, or choose an example below. | Start a model | The buttons below say it |
| Empty workspace buttons | New Model · Open Existing | New model · Open file | Sentence case; "existing" said nothing |
| Template lists | Architecture starters / Start without findings. When ready, open Threats and choose Run STRIDE Analysis. · Templates with findings / Explore examples that already include findings. | Starters / Without findings. · Examples / Findings included. | The difference between the lists is the only fact |
| Context menu | Edit Properties · View Threats · Reverse Direction | Edit · View threats · Reverse | The menu is on the item |
| Connector inspector | Flip Direction | Reverse | Same action as the context menu |
| Export menu | Export as SVG · Export as PNG · Export as HTML · Export as Markdown | SVG · PNG · HTML · Markdown | The menu is called Export |
| Toolbar tooltips | Present diagram · Import Microsoft Threat Model (.tm7) · Toggle component palette · Toggle properties panel · Guided Tours | Present · Import Microsoft .tm7 · Toggle library · Toggle inspector · Tours | Match the panel names used elsewhere |
| What's new | What's New / Recent updates to Threat Forge | What's new | The title says it |
| Presentation | Presentation (caption) · Preparing diagram… | (removed) · Loading… | The dialog shows the diagram's title |
| Interview result | The model is updated. You can undo these additions together or review threats separately. | One undo removes them all. | Keeps the one fact the heading does not say |
| Threats panel | Add elements to the canvas, then run STRIDE analysis to identify threats. · STRIDE analysis couldn't finish. Try running it again. · No findings match this filter. Turn it off to see all findings. · No findings from this STRIDE run. Review the diagram for risks STRIDE may miss. · No current STRIDE results. Run STRIDE Analysis to review this diagram. | Add a component to run STRIDE. · STRIDE couldn't finish. Run it again. · No findings match this filter. Turn it off to see all. · STRIDE found nothing. It can miss risks, so review the diagram yourself. · No current STRIDE results. | Keeps the limit STRIDE has; drops instructions next to their button |
| Properties panel | Select an element or connector on the canvas to view its properties. | Select a component or connector. | "Component" is the name used in the library |
| AI tab without a key | AI is optional. Add your own key to use it, or open Threats to run STRIDE without a key. · Configure API Key | AI is optional. STRIDE works without a key. · Add key | Shorter, same facts |
| AI chat, empty | Explore your threat model / Ask about your architecture, find threats, or work through a mitigation. | Ask about the architecture, its threats, or a mitigation. | The title repeated the sentence |
| Settings descriptions | Seven descriptions that restated their label, for example "Grid snap: Snap elements to grid when moving on canvas" | Removed | Nothing to add |
| Settings descriptions | Author name / email: Your name for edit tracking in threat models · Autosave: Automatically save when changes are made · Autosave interval: Seconds to wait after last change before saving · Show keytips: Include shortcuts in toolbar tooltips · Grid size: Grid cell size in pixels | Recorded in files you save (both) · For opened or saved files · Autosave delay: Seconds after a change · Show shortcuts: In toolbar tooltips · Pixels | The autosave text was untrue: it skips a new model until its first save |
| Support links | GitHub Repository · Report a Bug · Feature Request · Contact Us, each with a description | GitHub · Report bug · Request feature · Email | The descriptions restated the labels |
| Command palette and shortcut list | Title case; Go to Properties; Lock / Unlock Canvas; Switch to: Name; Focus AI Chat, AI Tab and Open AI Tab | Sentence case; View properties; Toggle canvas lock; Switch to Name; View AI chat | One verb pattern and one name per action |
| Native desktop menu | Open Model · Export as HTML… · Toggle Component Palette · Toggle Properties Panel · Fit to View | Open File… · Export HTML… · Toggle Library · Toggle Inspector · Fit View | Same names, in macOS title case |
| Native desktop menu, second pass | Close Model · Guided Tours | Close Document · Tours | Same names as the command palette and toolbar |
| Tour titles | The palette · The right-hand panel | The library · The inspector | Same names as the toolbar |
| Import | Import Microsoft Threat Model (.tm7) · Import… | Import Microsoft .tm7 | One name; keeps what the file is |
| Tour and study timer | Run STRIDE analysis (tour step name) · Open an architecture starter or create a new model to begin. | Run STRIDE · Open a starter or create a new model to begin. | Same names as the button and the list |
| Update controls | Check Now · Install Now | Check now · Install now | Sentence case |

## Verification gate

`npx vitest run src`; the browser specs that name these controls; `npm run ci:local`; screenshots of the empty workspace, Settings and the Threats panel.

## Owner validation

Read the empty workspace, Settings and the Export menu. Check that nothing you relied on to understand a control is gone.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | Audit of every string under `src/components` |
| 2026-12-22 | Unify the names the first pass missed; keep the hint that the threats filter can be turned off | Slop audit |
| 2026-12-22 | One name for import that keeps "Microsoft" | Correctness review |
| 2026-12-22 | Use the Autosave delay description from #538 | The first unsaved edit starts the timer. Continued typing does not postpone the save. |
