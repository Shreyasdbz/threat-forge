# Issue 569 — Keep tour controls visible on narrow screens

## Objective

Show the STRIDE card beside its highlighted control at 390 × 844. Keep both aligned through resizing and keyboard navigation.

## Issue contract

- [#569](https://github.com/Shreyasdbz/threat-forge/issues/569) follows #568 and depends on #489 in the #558 audit.
- Bug · Medium effort · Medium priority · AUTO
- Include the three STRIDE cards from #570. Leave completion records and editor layout unchanged.

## Current behavior and evidence

All three STRIDE steps prefer the left side. `GuideTooltip` clamps that position inside the viewport even when the card then covers the control. Only `GuideOverlay` remeasures on resize and scroll. Existing browser tests check the highlight but allow the card to obscure it.

## Implementation steps

1. Extend the STRIDE cases in `e2e/editor-workspace-accessibility.spec.ts`. Compare the card and target rectangles at 390 × 844 for the Threats tab and Run STRIDE. Require a gap and a fully visible card. At 1440 px verify left placement. Resize mid-step to 320 px, check highlight alignment, use Back and Next by keyboard and dismiss with Escape. Confirm the narrow case fails before the fix.
2. In `src/components/onboarding/guide-tooltip.tsx`, measure the rendered card. Try the requested side first, then alternatives. Keep the existing 12 px gap and 16 px viewport inset when possible. For a panel too large to clear, choose the in-bounds candidate with least intersection. Bound the card to the available width and allow vertical scrolling on short screens.
3. Remeasure on resize and captured scroll, removing listeners on cleanup. Preserve the centered fallback for missing targets. If a breakpoint hides the target, reuse `GuideProvider` panel reveal before measuring both surfaces. Check the same step stays active and the card follows the newly visible control.

## Cross-cutting requirements

Browser and desktop share the tour dialog. Preserve focus return, replay, scrolled targets and the no-document case. No changes to data, permissions, AI, STRIDE analysis or `.thf` files.

## Verification gate

Run the focused browser cases, existing overlay checks and the local gate. Capture the narrow layout before and after.
Check that Done leaves the fixture's single finding intact. Run STRIDE and verify that new findings appear.

```bash
npx playwright test e2e/editor-workspace-accessibility.spec.ts e2e/accessibility-audit.spec.ts -g 'tour|guide' --workers=1
npx vitest run src/components/onboarding/guide-overlay.test.tsx
npm run ci:local
```

## Owner validation

Walk the tour on a phone-width window and resize while reading Run STRIDE. Check that each control is recognizable and that the last card leaves enough of the full inspector visible to orient the reader.

## Specialist review

Correctness and slop review apply. The change affects presentation only.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-22 | Initial plan | #558 reports overlap. The card measures only on step changes at `1dd70fe`. |
| 2026-12-22 | Add the three STRIDE card edits from #570 | The mobile walkthrough showed that “Run it” could read like a command to press Next. Keep this a preview and name the separate analysis action. Recheck card geometry and the findings count after Done. |
