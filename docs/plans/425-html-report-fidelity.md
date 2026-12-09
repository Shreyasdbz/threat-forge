# Issue 425 — HTML report shows element types and groups

## Issue contract

- **Type:** Bug
- **Effort:** Medium
- **Priority:** Medium
- **Autonomy:** AUTO
- **Non-goals:** New schema fields, report redesign, or changing unedited models.

## Current behavior and evidence

The report uses a three-way label fallback and omits group geometry.

## Implementation steps

1. Use the registry for both diagram and inventory labels. Draw positioned architecture groups behind nodes, include them in the bounds and retain escaped display text.
2. Run the HTML report suite with a Cloud Service regression and capture the exported report before/after.

## Cross-cutting requirements

No format migration or new permissions. Preserve browser/desktop parity, text escaping and existing document history.

## Verification and owner validation

HTML report tests, then npm run ci:local. Inspect Cloud Service group and all four element labels.
