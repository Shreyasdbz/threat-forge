# Issue 443 — Local study timing

## Objective

Let a participant deliberately time a first review, from opening an architecture starter or
creating a model to confirming they have explained a STRIDE finding. Show the elapsed time
only when they ask.

## Issue contract

- **Issue:** #443
- **Parent initiative:** #440
- **Type:** Task
- **Effort:** Medium
- **Priority:** Medium
- **Autonomy:** AUTO
- **Dependencies:** #442, shipped in #445
- **Non-goals:** analytics, persistence, exports, automated judgment of the explanation, and
  changes to the launcher or STRIDE findings.

## Current behavior and evidence

The launcher creates a document for an architecture starter; the shared New Model action
creates another. The document registry gives each its own model store. Both the guided review
and the Threats panel call that document's `analyzeThreats` action. No current event can tell
whether a participant has explained a finding. The issue body originally stopped the timer at
deterministic review and left explanation to the facilitator; the later request explicitly
times through explanation. Use participant confirmation, not inference from a click on a finding.

## Implementation steps

### 1. Track one local session

- **Behavior:** Off until explicitly armed; start the monotonic clock when the first eligible
  document is created. The first nonempty STRIDE result in that document enables confirmation.
  Confirmation stops the clock once; reset discards it from any phase.
- **Files:** `src/stores/local-study-store.ts`, `model-store-factory.ts`, `canvas.tsx`, and
  `use-file-operations.ts`.
- **Implementation:** Bind a session-scoped callback to the enrolled document's store; do not
  record document IDs or result data. An old callback cannot affect a reset or subsequent study.
  Imported, restored, and prefilled example documents do not start the clock.
- **Targeted verification:** Test no clock reads when off, correct elapsed time, isolation across
  documents and resets, and that empty/failed runs do not enable confirmation.
- **Intent validation:** Neither finishing analysis nor inspecting a finding stops the clock.

### 2. Put controls in Settings → Support

- **Behavior:** Start, confirm explanation, show result, and reset are distinct actions. Closing
  Settings hides a revealed result; reloading discards the session.
- **Files:** `local-study-controls.tsx`, `settings-dialog.tsx`, and browser tests.
- **Implementation:** Keep disclosure state in the mounted controls. Explain that only elapsed
  time is retained, in memory. No report includes the measurement.
- **Targeted verification:** Exercise the guided path in Chromium, including opt-out, explicit
  reveal and reset; verify the study makes no external requests and does not survive reload.
- **Intent validation:** A participant can complete the path with keyboard only and understands
  what will be measured before starting.

## Cross-cutting requirements

- **Security and privacy:** No storage, network, logging, account, or provider dependency.
- **`.thf` compatibility:** No file or schema changes.
- **Browser and desktop:** Shared controls, document creation, monotonic clock and STRIDE action.
- **AI safety:** AI findings do not count; no data crosses into the AI workflow.
- **Accessibility and UX:** Labeled native buttons, visible state feedback and deliberate reveal.
- **Observability and evidence:** Only the participant can request the in-memory elapsed time.

## Verification gate

Run the focused Vitest and browser study tests, then `npm run ci:local`.

## Owner validation

Check that confirmation belongs after an explanation in the study protocol, that the result is
not visible before it is requested, and that the workflow makes sense at compact widths.

## Specialist review

- [ ] PR reviewer
- [ ] Slop auditor

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-10 | Initial plan | #443, #445, and the request to time through the first explained finding |
