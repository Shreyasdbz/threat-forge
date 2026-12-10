# Issue 441 — Clarify empty, local-save, analysis and AI states

## Objective

Tell users what is true now and what they can do next. This is the copy and state child of #440; keep #442's guided launcher and #443's local study out of this branch.

## Issue contract

- **Type:** Task; **Effort:** Medium; **Priority:** Medium; **Autonomy:** AUTO
- Follow `docs/knowledge/product-voice.md`. Do not conflate browser workspace recovery with a portable .thf file, or zero STRIDE findings with a safe architecture.
- Preserve recovery, direct-to-provider disclosure, key-storage fault remedies, and explicit proposal application.

## Implementation steps

1. In `canvas.tsx` and `status-bar.tsx`, make the no-model and browser-storage states explicit. Preserve desktop and recovery paths. In browser sessions without a storage indicator, do not label an untitled model as saved. Verify in the existing status-bar and browser workflow tests.
2. In `model-store-factory.ts`, track only a session-local successful STRIDE run's input and result count. In `threats-tab.tsx`, distinguish a current zero result from unrun/stale, failed runs, and an active filter with no matches. Reuse the existing runner and never attribute a result to a changed model. Verify edit, failure, and filter transitions in a panel test. Update existing browser expectations rather than deleting them.
3. In `ai-chat-tab.tsx` and the proposal review panel, show that an unconfigured provider is optional, preserve the distinct storage-fault branch, and say that reviewed proposals are not applied yet. Extend existing AI panel tests; leave transport and settings disclosure unchanged.

## Constraints and verification

No .thf fields, telemetry, provider, key, proposal execution, persistence or IPC changes. Run the affected Vitest and Playwright suites plus `npm run ci:local`. Capture browser evidence at 1280 and 390 px. Devin Review covers PR reviewer and slop lanes per the owner.

## Owner validation

Confirm a first-time user can explain where their work is saved, why an empty results view is empty, and when a proposal changes the document.

## Replan log

| Date | Change | Reason |
|---|---|---|
| 2026-12-09 | Initial plan | #441 and #440; reviewed launcher, browser persistence, STRIDE and AI surfaces on main |
