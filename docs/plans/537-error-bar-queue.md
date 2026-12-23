# #537: Keep every failure until it is resolved, and never drop focus

## Problem

The editor's error bar holds one failure. Any later failure replaces it, and resolving the later
one clears the bar, so an earlier failure that still matters disappears:

1. Save fails for A, then for B. Saving B clears the bar while A is still unsaved.
2. With focus in the bar, a save that now works removes the bar and focus falls to the page.
3. On phones with the Add panel open, Dismiss focuses the document's tab under the panel.

## Decision

`actionError` becomes `actionErrors`, newest first, with at most one entry per action and
document. The bar shows the newest. Resolving removes only the matching entry; Dismiss removes
only the shown one, so the next one shows and is announced.

Rejected:

- **Show every failure at once:** more than two rows pushes the canvas down, and most failures are
  single.
- **Show a count ("1 of 3"):** adds controls and copy for a rare case. Dismiss already reaches each
  one in turn.
- **Keep only save failures:** an open or export failure replaced by a save failure would still be
  lost before it was read.

## Behavior

- Report: drop any entry with the same action and document, then put the new one first. The
  Autosave rule from #535 stays: the same Autosave failure, already listed, changes
  nothing.
- Resolve (action, document): remove that entry wherever it is. Others stay.
- Dismiss: remove the shown entry.
- Leaving the editor clears all of them, as now.
- Closing or deleting a document resolves its save failure, as now.

## Focus

One rule for every way the bar changes: if focus was inside the bar and the element that had it
is gone, focus moves to the active document's tab, or Open when there is none. On phones with a
panel open, the tab sits under the panel, so focus moves to that panel's toggle instead.

## Acceptance criteria

- [ ] Fail to save A, fail to save B, save B: A's failure shows
- [ ] Two failures, Dismiss: the earlier one shows and is announced
- [ ] Focus on Dismiss, then a save that works: focus is on the document's tab
- [ ] At 390 px with the Add panel open, Dismiss leaves focus on something visible
- [ ] Unit tests for report, resolve and dismiss order; browser tests for the rest

## Non-goals

- How Autosave schedules saves (#536).
- New copy for the failures themselves.

## Verification

- Unit tests in `use-file-operations.test.ts` for ordering.
- Browser tests in `save-reopen.spec.ts` for focus and the phone case.
- `npm run ci:local`.
