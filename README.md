<p align="center">
  <img src="media/logo_long_v1.png" alt="ThreatForge" width="420" />
</p>

<p align="center">
  <strong>Threat modeling for people who hate threat modeling tools.</strong>
</p>

<p align="center">
  <a href="#getting-started">Getting Started</a> &nbsp;&bull;&nbsp;
  <a href="#features">Features</a> &nbsp;&bull;&nbsp;
  <a href="#file-format">File Format</a> &nbsp;&bull;&nbsp;
  <a href="docs/plans/roadmap.md">Roadmap</a> &nbsp;&bull;&nbsp;
  <a href="#contributing">Contributing</a> &nbsp;&bull;&nbsp;
  <a href="https://threatforge.dev">Website</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache_2.0-blue.svg" alt="License" /></a>
  <img src="https://img.shields.io/badge/platform-Web%20%7C%20macOS%20%7C%20Windows%20%7C%20Linux-brightgreen" alt="Platform" />
</p>

<br />

<p align="center">
  <img src="media/app-hero-dark.png" alt="ThreatForge — Cloud Microservices threat model" width="900" />
</p>

<br />

The familiar routine: drag boxes around, export a report, and never open it again. ThreatForge keeps the model in a readable `.thf` file you can diff in Git and reopen when the architecture changes. Use it in the [browser](https://threatforge.dev/app) or on macOS, Windows, and Linux. No account or AI key required.

## Features

Keep several documents open while you sketch data flows, trust boundaries, architecture groups, and ordered sequences. Start from a blank canvas, an architecture starter, or a Microsoft Threat Modeling Tool `.tm7` file. The browser keeps recoverable copies in this browser profile; export a `.thf` file before switching machines. Desktop opens and saves local files and detects external edits.

Run STRIDE or use the guided interview without contacting an AI provider. STRIDE can flag routine problems you were going to check by hand. It can't tell whether your authorization rules are actually correct.

If you want help from AI, bring an Anthropic or OpenAI API key. The app offers Claude Opus 4.8, Sonnet 5, and Haiku 4.5, and GPT-5.6 Sol, Terra, and Luna. Requests go directly to your provider. With document read tools, the model fetches what it needs; otherwise it receives a bounded excerpt, not the whole file. Review the turn's proposed edits together, choose what to keep, and apply them as one undoable change.

## File Format

The `.thf` format is a single YAML file — human-readable, git-diffable, and portable. No binary blobs, no sidecar files, no vendor lock-in.

```yaml
# ThreatForge Threat Model
version: "1.0"
metadata:
  title: "Payment Processing Service"
  author: "Alex Chen"
  created: 2026-03-15

elements:
  - id: api-gateway
    type: process
    name: "API Gateway"
    trust_zone: dmz
    technologies: [nginx, rate-limiting]
    position: { x: 400, y: 200 }

  - id: payment-db
    type: data_store
    name: "Payment Database"
    trust_zone: internal
    encryption: AES-256-at-rest
    position: { x: 700, y: 200 }

data_flows:
  - id: flow-1
    from: api-gateway
    to: payment-db
    protocol: PostgreSQL/TLS
    data: [transaction_records]

trust_boundaries:
  - id: boundary-1
    name: "Corporate Network"
    contains: [api-gateway, payment-db]

threats:
  - id: threat-1
    title: "SQL Injection on payment queries"
    category: Tampering
    element: api-gateway
    severity: high
    mitigation:
      status: mitigated
      description: "Parameterized queries via ORM"
```

Every element, flow, boundary, and threat is a discrete YAML block. Adding a component or resolving a threat produces a clean, reviewable diff. See the full [file format spec](docs/knowledge/file-format.md).

## Getting Started

### Open a workspace

[Open the web app](https://threatforge.dev/app) or [download the desktop app](https://threatforge.dev/downloads).

### Run from source

Use [Node.js](https://nodejs.org/) 22. The desktop build and local MCP server also require [Rust](https://www.rust-lang.org/tools/install); for desktop, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.

```bash
git clone https://github.com/Shreyasdbz/threat-forge.git
cd threat-forge
npm ci
npm run dev:web
```

Open `http://localhost:3000` for the browser workspace. For desktop, run `npm run tauri dev` instead.

### Connect Claude Code or Codex

Use the [ThreatForge MCP first-run guide](docs/knowledge/mcp-server.md#first-run)
to build the local server, connect an agent to a dedicated workspace, and preview
an edit before saving it and capturing a diagram screenshot. The desktop app
doesn't need to be running.

### Build

```bash
npm run tauri build
```

Produces a native desktop binary for your platform (a few megabytes on most platforms; the Linux AppImage bundles its runtime and is much larger).

### Test

```bash
npx vitest --run                                       # Frontend test suite
cargo test --manifest-path src-tauri/Cargo.toml        # Rust test suite
npx playwright test                                    # Browser E2E test suite
```

For a local agent (or a contributor) to launch a single deterministic browser scenario in headed
mode and inspect its evidence, see
[docs/runbooks/running-agent-e2e-scenarios.md](docs/runbooks/running-agent-e2e-scenarios.md).

### Lint

```bash
npx biome check .                                      # TypeScript (incl. e2e/)
npx tsc --noEmit -p tsconfig.e2e.json                  # E2E TypeScript types
cargo clippy --manifest-path src-tauri/Cargo.toml      # Rust
```

### Local CI

```bash
npm run ci:local          # Native lint + test + web/Worker build
npm run ci:docker         # Docker lint + test (clean environment)
npm run ci:docker:build   # Docker lint + test + Tauri build
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Desktop framework | [Tauri v2](https://v2.tauri.app/) (Rust backend, native webview) |
| Frontend | React 19, TypeScript (strict), Tailwind CSS 4, shadcn/ui |
| Diagramming | [ReactFlow / xyflow](https://reactflow.dev/) |
| State management | Zustand |
| File format | Custom YAML schema (serde_yaml) |
| Testing | Vitest + React Testing Library, cargo test, Playwright |
| Linting | Biome (TypeScript), Clippy (Rust) |
| CI/CD | GitHub Actions (matrix: macOS, Windows, Linux) |

## Architecture

Browser and desktop share the editor. Desktop and the local MCP server share the Rust document engine; the browser uses the shared scene formatter through WebAssembly. See the [architecture guide](docs/knowledge/architecture.md) for runtime boundaries and persistence.

## Security

- **API keys** use AES-256-GCM encrypted storage on desktop; browser keys are AES-GCM encrypted in IndexedDB under a non-extractable key
- **AI calls** go directly to the provider — no intermediary server
- **LLM output** is treated as untrusted; raw HTML is escaped by default
- **Strict CSP** — no inline scripts, no remote code loading
- **Auto-update signature verification** remains a [release gate](docs/plans/roadmap.md#operational-foundation) gate
- **Supply chain checks** include Dependabot, lockfile integrity, dependency review, and GitHub CodeQL default setup

To report a vulnerability, see [SECURITY.md](SECURITY.md). Do not open a public issue.

## Contributing

Contributions welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions, code style, and PR guidelines.

Planning is public in [GitHub Issues](https://github.com/Shreyasdbz/threat-forge/issues)
and the [Threat Forge project](https://github.com/orgs/exit-zero-labs/projects/2). See the
[roadmap](docs/plans/roadmap.md) for product direction.

Areas where help is especially valuable:
- STRIDE threat rule expansion
- Import/export (OWASP Threat Dragon `.json`, PDF export)
- Accessibility (WCAG compliance)
- Documentation and example threat models

## Support the Project

ThreatForge is free and open source. If it's useful to you:

- [**Sponsor on GitHub**](https://github.com/sponsors/exit-zero-labs) — recurring or one-time
- **Star the repo** — helps others find the project
- **Contribute** — code, docs, threat rules ([CONTRIBUTING.md](CONTRIBUTING.md))
- **Share** — tell your team or post about it

## License

Copyright 2026 Exit Zero Labs LLC. Licensed under the [Apache License 2.0](LICENSE).

---

<p align="center">
  Built by <a href="https://exitzerolabs.com">Exit Zero Labs</a>. Ship clean. Build forward.
</p>
