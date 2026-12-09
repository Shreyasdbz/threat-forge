# Issue 427 — PNG export preserves annotation and flow labels

## Issue contract

- **Type:** Bug
- **Effort:** Medium
- **Priority:** Medium
- **Autonomy:** AUTO
- **Non-goals:** New schema fields, report redesign, or changing unedited models.

## Current behavior and evidence

The shared renderer truncates annotation text by node width, paints node fills over edge labels and measures only offset labels.

## Implementation steps

1. Render complete annotations and paint edge labels after nodes. Measure rendered text in the shared scene for SVG and PNG; preserve relation paths and embedded font behavior.
2. Add Rust regressions, rebuild the tracked browser renderer and capture actual PNG output before/after.

## Cross-cutting requirements

No format migration or new permissions. Preserve browser/desktop parity, text escaping and existing document history.

## Verification and owner validation

Rust scene tests, browser export capture, then npm run ci:local. Inspect Cloud Service annotation and flow labels at native size.
