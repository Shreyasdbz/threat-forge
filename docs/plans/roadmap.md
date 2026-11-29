# ThreatForge roadmap

This roadmap describes what M2 Beta must prove before ThreatForge can become someone's primary threat-modeling tool. [GitHub Issues](https://github.com/Shreyasdbz/threat-forge/issues) and [Threat Forge Project 2](https://github.com/orgs/exit-zero-labs/projects/2) hold assignments, status, and dependencies.

## What ships today

ThreatForge is a local-first browser and desktop workspace for architecture and threat modeling. The editor supports multiple documents, browser recovery, data flows, architecture groups, sequence views, offline interviews, and STRIDE. Desktop and local MCP share revision-checked document transactions; the browser and MCP use the same Rust formatter for canonical exports. Optional BYOK AI uses bounded document reads and a whole-turn proposal review. See the [architecture guide](../knowledge/architecture.md) for boundaries and guarantees.

## M2 Beta exit gates

Read the order as a recommendation, not as a second execution tracker. Reconcile what already ships before opening replacement work. Release provisioning can start alongside reconciliation.

| Order | Outcome | Why | Effort |
| --- | --- | --- | --- |
| 1 | Reconcile the backlog and use the project board ([#243](https://github.com/Shreyasdbz/threat-forge/issues/243)). | Separate verified work from acceptance and launch gaps. | Medium |
| 2 | Sign and notarize desktop distributions; rehearse end-to-end updates, including Linux staging. | A working installer is not proof of a trusted update path. | High |
| 3 | Gate native file lifecycle and recovery ([#68](https://github.com/Shreyasdbz/threat-forge/issues/68)). | Verify save/reopen, dirty quit, external edits, and recovery on desktop rather than relying on browser parity. | High |
| 4 | Reject truncated TM7 input ([#108](https://github.com/Shreyasdbz/threat-forge/issues/108)). | A successful import must not silently omit flows or findings. | High |
| 5 | Finish editor acceptance and deterministic scale coverage ([#392](https://github.com/Shreyasdbz/threat-forge/issues/392), [#396](https://github.com/Shreyasdbz/threat-forge/issues/396)). | Gate representative large-document and editing behavior without making timing a source of flaky CI. | High |
| 6 | Prove local MCP first run with Claude Code and Codex ([#380](https://github.com/Shreyasdbz/threat-forge/issues/380)). | Test registration, review, export, and reopening with real clients, not just stdio fixtures. | Medium |
| 7 | Close BYOK reliability gaps ([#231](https://github.com/Shreyasdbz/threat-forge/issues/231), [#64](https://github.com/Shreyasdbz/threat-forge/issues/64)). | Give users a way forward when storage or provider access fails; verify native boundaries before retiring compatibility. | High |
| 8 | Clear distribution compliance ([#307](https://github.com/Shreyasdbz/threat-forge/issues/307)–[#310](https://github.com/Shreyasdbz/threat-forge/issues/310)). | Verify provenance, NOTICE, and offline credits before wider distribution. | Medium–High |
| 9 | Make web delivery repeatable ([#69](https://github.com/Shreyasdbz/threat-forge/issues/69), [#285](https://github.com/Shreyasdbz/threat-forge/issues/285)). | Gate Cloudflare releases and verify freshness and rollback. | High |
| 10 | Publish a current onboarding path ([#144](https://github.com/Shreyasdbz/threat-forge/issues/144), [#160](https://github.com/Shreyasdbz/threat-forge/issues/160)–[#162](https://github.com/Shreyasdbz/threat-forge/issues/162)). | Make browser, desktop, local MCP, and file compatibility discoverable from one handbook. | Medium |

### Operational foundation

Do not infer signed releases from green PR builds. The release gate is a protected workflow which produces verifiable platform artifacts and a tested updater path that rejects tampered updates. Track signing and updater verification in [#44](https://github.com/Shreyasdbz/threat-forge/issues/44) and [#369](https://github.com/Shreyasdbz/threat-forge/issues/369); see the [release-signing runbook](../runbooks/configuring-release-signing.md).

## After Beta

M3 Release 1 is post-launch. Defer runtime migration, catalog expansion, and account-based AI sign-in until the install, edit, recover, and update paths are trustworthy.
