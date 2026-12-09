# Issue 442 — Guide a first Cloud Service review

## Objective

Give a first-time user a short, keyboard-operable path from the launcher to a real STRIDE finding without an account or AI.

## Issue contract

- **Issue:** #442; **Parent initiative:** #440
- **Type:** Feature; **Effort:** Medium; **Priority:** High; **Autonomy:** AUTO
- **Dependencies:** Reuse the Cloud Service starter from the #60 work; replacing the automatic welcome overlay removes the launcher timing dependency in #198 without changing manually started guides.
- **Non-goals:** #441 owns broader state copy; #443 owns opt-in local study timing. No analysis engine, storage, document format or starter data changes.

## Current behavior and evidence

The usability study found that Cloud Service already provides a useful diagram and that STRIDE can generate findings, but the launcher offered two template lists and a timed blocking welcome tour rather than one direct path to review. The product brief proposes a first useful review within eight minutes. The parent measures this in a formative study: at least five of six first-time participants start or open a model, label a cross-boundary flow, run STRIDE and explain one finding unassisted; median at most eight minutes, including a keyboard-only participant. The browser regression proves the shortcut to review, not the study outcome.

## Implementation steps

### 1. Make the starter a first-class launcher choice

- **Behavior:** Keep New Model and Open Existing and both template collections. Feature the existing Cloud Service starter once as “Try Cloud Service.”
- **Files:** `src/components/canvas/canvas.tsx`.
- **Implementation:** Keep loading via `loadTemplate` and `createDocument`; return its document ID and hold it only in editor session state. Other templates, loaded or restored files, and new blank models do not opt in.
- **Targeted verification:** Exercise the featured starter and existing launcher paths in Chromium.
- **Intent validation:** A reader can tell the starter is optional and which actions create or open their own work.

### 2. Replace the interruption with a contextual next step

- **Behavior:** No automatic welcome overlay. The Guided Tours menu still opens it; the existing DFD guide behavior remains on ordinary paths. Do not auto-start DFD basics on the explicitly guided Cloud Service document.
- **Files:** `src/components/layout/app-layout.tsx`, `src/hooks/use-onboarding-triggers.ts`, and corresponding hook and browser specs.
- **Implementation:** Share the guided document ID between the canvas and the auto-start hook. In the starter, show one clear action and move keyboard focus to it. An explicit click or keypress opens the Threats tab via `openRightPanel`, focuses the selected tab after render, and invokes the existing document's `analyzeThreats` action. Stop showing the prompt after use; do not persist enrolment or results of onboarding separately.
- **Targeted verification:** From a fresh profile, wait past the former welcome and DFD delays. Activate the featured starter and then the contextual action with keys. Assert no threats are generated beforehand, that findings appear after the action, and the compact Inspector opens. Also exercise the manual welcome tour and the unchanged normal DFD trigger.
- **Intent validation:** Ask a first-time user to explain what the action does before pressing it, then identify one finding.

## Cross-cutting requirements

- **Security, privacy and AI:** No provider calls, credentials, analytics, new dependencies or permissions. Deterministic STRIDE only. Do not imply the review certifies safety.
- **.thf compatibility:** Starter still opens in a fresh ordinary document tab and uses existing model and file behavior; no schema or migration.
- **Browser and desktop:** Use the same local document, inspector and analysis actions; verify Chromium and leave native smoke for the owner.
- **Accessibility and evidence:** Retain manual focus-trapped tours; verify keyboard handoffs and capture launcher and first-review states at 1280px and 390px.

## Verification gate

`npx vitest run src/hooks/use-onboarding-triggers.test.ts`; focused Playwright onboarding and architecture-starter specs; `npm run ci:local`.

## Owner validation

Check that the optional path does not derail a user bringing their own file, that the narrow editor remains usable, and that a keyboard user can explain one finding. Run the parent study separately.

## Specialist review

- [ ] PR reviewer and slop auditor (Devin Review on the PR).
- No STRIDE rules, threat quality, schema or security boundaries change; the action calls existing local review code.

## Replan log

| Date | Change | Evidence and reason |
|------|--------|---------------------|
| 2026-12-09 | Initial plan | #440 brief, usability study, launcher and onboarding behavior on main |
