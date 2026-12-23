# Issue 573 — Separate Settings navigation from reset on narrow screens

## Objective

At 390 × 844 with default text, show Settings and Close on one line and all five
section buttons on the next. Give Reset to defaults its own space. Keep the controls
reachable at 320 px and with Large text.

## Issue contract

- **Issue:** [#573](https://github.com/Shreyasdbz/threat-forge/issues/573)
- **Parent initiative:** [#558](https://github.com/Shreyasdbz/threat-forge/issues/558)
- **Type:** Bug
- **Effort:** Medium
- **Priority:** Medium
- **Autonomy:** AUTO
- **Dependencies:** Follows [#571](https://github.com/Shreyasdbz/threat-forge/pull/571) in stack #475.
- **Non-goals:** Changing preference values, reset semantics, section contents, the website settings modal or desktop layout.

## Current behavior and evidence

The #558 capture shows Support beside Reset to defaults and Close alone below them.
At `8e179d6`, `SettingsDialog` puts the heading, section buttons, spacer and reset
in one wrapping flex container. Close occupies a separate row above the content.
At 390 px with default text the buttons together use about 303 of the available
340 px, so grouping them is enough to fit the row.
The dialog owns the selected section. Preferences belong to the
[workspace](../knowledge/architecture.md). `AppLayout` applies Small, Default and
Large as 14, 16 and 18 px root sizes, so both labels and rem-based spacing grow.

## Implementation steps

### 1. Reproduce the crowded header in Chromium

- **Behavior:** At 390 × 844 the title and Close align above a single row of five choices.
  Reset occupies a separate row below the choices.
- **Files:** `e2e/editor-workspace-accessibility.spec.ts`.
- **Implementation:** Open Settings with Enter on `btn-settings-dialog`. After fonts load,
  compare the heading, Close, each named section and reset by their rendered bounds.
  Check row alignment, separation and containment within the dialog. Capture General
  before the change with the same viewport and theme used for the after image.
- **Targeted verification:** Run the focused Chromium command below. Confirm the new
  Settings case fails on the original row placement.
- **Intent validation:** Compare the reproduction with the Support and reset pairing in #558.

### 2. Give the five sections their own navigation group

- **Behavior:** Keep one heading, one Close button and one Reset to defaults action.
  Only General, Appearance, AI, Updates and Support belong to Settings sections.
- **Files:** `src/components/panels/settings-dialog.tsx` and `settings-dialog.test.tsx`.
- **Implementation:** Below `sm`, reserve the heading's right edge for the existing Close
  button. Position it there with CSS while keeping General first in keyboard order.
  Let the named navigation wrap whole buttons with the existing padding and
  control height. Separate reset with a divider and its own row. Preserve
  the scrollable content area. At `sm` restore the vertical sidebar, reset at its foot
  and Close above the content. Keep the same native dialog, section state, initial
  section, active styling, `aria-current` and handlers across breakpoints.
- **Targeted verification:** Tighten the existing component navigation test to check
  all five labels in order within the named navigation and one current button before
  and after selection. Run the component suite, including AI entry and real store reset.
- **Intent validation:** Check that reset reads as a global action and the active section
  remains distinguishable from keyboard focus.

### 3. Exercise wrapping, keyboard selection and resize

- **Behavior:** Changing text size or resizing an open dialog preserves selection.
- **Files:** `e2e/editor-workspace-accessibility.spec.ts`.
- **Implementation:** Tab from General to Appearance and press Enter. Verify the visible
  section and its unique current marker. Check 320 px at Default, then choose Large
  through Appearance and check both 320 and 390 px. Allow extra rows. Require each
  control to fit in the dialog without horizontal scrolling or clipped text. Resize
  to desktop width and verify the choices form a column left of the same content.
  Press Escape and check focus returns to the opener.
- **Targeted verification:** Run the Chromium cases below and retain the matching
  390 × 844 after image plus the wrapped Large state.
- **Intent validation:** Follow focus through the wrapped controls and inspect the
  desktop sidebar after resizing.

## Cross-cutting requirements

- **Security and privacy, AI safety and `.thf` compatibility:** No changes to keys,
  providers, approvals, IPC, file handling or schema.
- **Browser and desktop:** Share one responsive layout. Leave platform adapters alone.
- **Accessibility and UX:** Keep native buttons, visible focus, the dialog name and
  the Close settings accessible label. Preserve the existing desktop keyboard check.
- **Observability and evidence:** Use empty author fields in captures. Record viewport,
  text size and revision with the evidence. No new telemetry.

## Verification gate

```bash
npx vitest run src/components/panels/settings-dialog.test.tsx
npx playwright test e2e/editor-workspace-accessibility.spec.ts -g 'Settings|operates the inspector|main editor states' --workers=1
npm run ci:local
```

## Owner validation

Open Settings at phone width and find Support without triggering reset. Try Large text,
then widen the window. Check that the content remains usable, the selected section
is obvious in both themes and the desktop sidebar looks familiar.

## Specialist review

- [ ] PR reviewer
- [ ] Slop auditor

Security and threat-model review lanes do not apply to the layout-only scope.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | #573, the #558 capture and Settings layout at `8e179d6`. |
| 2026-12-22 | Move reset to a footer below the scrollable content on narrow screens. | The first 390 px capture put reset between the section choices and their content. A divider above a separate footer keeps the global action apart from navigation and preserves the desktop sidebar. |
| 2026-12-22 | Allow the sidebar to scroll in short landscape windows and test wrapped row separation. | At 844 × 300 with Large text only 17% of Reset was visible. Test full visibility and access to Support. Use Option-Tab for buttons on macOS WebKit after confirming Tab moved directly to Author name. |
