# Portfolio

A portfolio site, a browser SIP phone that calls a live Asterisk IVR, and the test and CI/CD pipeline that proves both work.

[![CI](https://github.com/ricalver/portfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/ricalver/portfolio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Status: v1.2.1, site live on AWS.** Each release deploys from `main` and is smoke tested. The voice demo is being built locally (M2) and goes live at M3. See [the roadmap](#roadmap).

- **Live site:** [rcalvert.dev](https://rcalvert.dev)
- **Run the tests yourself:** [rcalvert.dev/tests](https://rcalvert.dev/tests) starts Playwright tests on GitHub Actions and shows past runs
- **Latest CI report:** the `playwright-report` artifact on each CI run

## What this is

| Piece          | What it shows                                                             |
| -------------- | ------------------------------------------------------------------------- |
| Next.js site   | Resume, projects, contact form, and a page that runs the test suite       |
| Browser phone  | SIP over secure WebSocket, audio over WebRTC, DTMF dial pad (M2)          |
| Asterisk IVR   | A small sample menu that every SIP and browser test has a known answer to |
| Test pyramid   | Unit, API, E2E, accessibility, visual, security; WebRTC and SIPp in M2    |
| CI/CD          | Cached, parallel GitHub Actions; OIDC deploys to AWS through SSM          |
| Infrastructure | One CloudFormation stack; HTTPS only from Cloudflare, no SSH port         |

## Architecture

This is the target for M3. Today the DMZ host runs Caddy and the Next.js site, and the voice parts are built and tested locally first.

Visitors only ever reach the DMZ host. Asterisk runs on a private host with no public IP and accepts SIP and media from the DMZ host alone.

```mermaid
flowchart LR
  B[Browser] -- HTTPS / WSS --> CF[Cloudflare proxy]
  CF -- HTTPS, origin cert --> C[Caddy]
  subgraph DMZ["DMZ host (public subnet)"]
    C --> W[Next.js web]
    C --> S[SIP bridge]
    T[coturn]
  end
  B -- TURN / media --> T
  subgraph PRIV["Private host (no public IP)"]
    A[Asterisk IVR]
  end
  S -- SIP over WS --> A
  T -- RTP --> A
```

More detail in [docs/architecture.md](docs/architecture.md) and the [ADRs](docs/adr/).

## Quick start

Prerequisites:

- Docker Desktop with the WSL 2 backend on Windows, or Docker on macOS and Linux
- Node.js 24 LTS or newer, and pnpm 12 (`npm install -g pnpm@12`)
- [uv](https://docs.astral.sh/uv/) for the Python SIP tests

```sh
git clone https://github.com/ricalver/portfolio.git
cd portfolio
pnpm install
pnpm dev          # http://localhost:3000
```

Or run the dev server in Docker with `pnpm dev:docker` (see [docs/local-testing.md](docs/local-testing.md)).

The full local stack runs with `docker compose up -d --build` on <http://localhost:8080>. It has the site, the SIP bridge, coturn and Asterisk; the browser phone lands later in M2.

## Running the checks

| Command           | Runs                                                     |
| ----------------- | -------------------------------------------------------- |
| `pnpm check`      | Lint, typecheck, unit tests and build, as CI runs them   |
| `pnpm lint`       | ESLint, Prettier check, markdownlint                     |
| `pnpm typecheck`  | `tsc --noEmit` in strict mode for each package           |
| `pnpm test`       | Vitest unit tests                                        |
| `pnpm build`      | Production Next.js build                                 |
| `pnpm e2e`        | Playwright against the production build (build first)    |
| `pnpm e2e:docker` | Playwright in the CI Linux image, with visual tests      |
| `pnpm security`   | Security suite against the production build              |
| `pnpm docs:api`   | TypeDoc API docs; fails on an undocumented export        |
| `pnpm ci:full`    | Full CI suite on GitHub (`develop`, or `--ref <branch>`) |
| `pnpm py:lint`    | Ruff lint, format and docstring check for all Python     |

On macOS and Linux the `Makefile` wraps the same commands (`make check`). For a walkthrough of each test layer and the Playwright debugging tools, see [docs/local-testing.md](docs/local-testing.md).

## Running the IVR

The sample Asterisk IVR and its tests run in Docker, in the same image that gets deployed. These commands arrive with the M2 branch.

| Command             | Runs                                                                              |
| ------------------- | --------------------------------------------------------------------------------- |
| `pnpm ivr:up`       | Starts Asterisk, the Piper voice and Vosk, test settings                          |
| `pnpm ivr:logs`     | Follows the Asterisk log                                                          |
| `pnpm ivr:test`     | pytest unit tests for the IVR and SIP harness; no stack                           |
| `pnpm ivr:test:sip` | The SIPp test calls, with tcpdump only while they run (needs `pnpm ivr:up` first) |
| `pnpm call:up`      | Starts the IVR stack and the site with the browser phone on, at :8080             |
| `pnpm e2e:call`     | Real browser calls to the IVR in Chromium and Firefox (needs `pnpm call:up`)      |
| `pnpm ivr:down`     | Stops the IVR stack                                                               |

More in [tests/telephony/README.md](tests/telephony/README.md).

## For reviewers

Five files worth reading first:

1. [`.github/workflows/ci.yml`](.github/workflows/ci.yml): how every change is checked
2. [`docs/adr/`](docs/adr/): why the system looks the way it does
3. [`CLAUDE.md`](CLAUDE.md): how AI-assisted work in this repo is kept safe and consistent
4. [`docs/testing-strategy.md`](docs/testing-strategy.md): what each test layer catches
5. [`apps/web/`](apps/web/): the site

## Project structure

```text
apps/web/          Next.js site, API routes, SIP client UI
apps/sip-bridge/   WebSocket bridge to Asterisk (M2)
apps/ivr/          Sample IVR: dialplan, prompts, speech scripts, call mailer (M2)
deploy/            CloudFormation stack, per-host compose files, Caddyfile
config/            Voice settings shared by the site, the bridge and the tests
deploy/ivr/        Asterisk, Piper, Vosk, coturn and call mailer containers (M2)
tests/             e2e and security (Playwright), telephony (SIPp, pytest, Vitest), web (Vitest)
docs/              Architecture, AWS setup, testing strategy, ADRs
.claude/           Commands, skills, agents and settings for Claude Code
```

## Roadmap

| Milestone                            | Gate                                                    |
| ------------------------------------ | ------------------------------------------------------- |
| M0 Foundation                        | CI green on an empty app, domain chosen                 |
| M1a Site design and tests            | Design and test suite signed off; nothing external yet  |
| M1b Contact delivery                 | Every contact form path passes with email mocked        |
| M1c Site live on AWS                 | Live URL, smoke tests pass after each deploy            |
| **M2 Voice stack locally** (current) | A full browser call to the IVR passes in CI             |
| M3 Voice in AWS behind a DMZ         | A test proves Asterisk is unreachable from the internet |
| M4 Polish                            | Published reports, Lighthouse CI, load profiles         |

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The vendored web interface guidelines in `docs/vendor/` are Vercel's, also under MIT. The design skills in `.claude/skills/` credit [their sources](.claude/skills/web-design-guidelines/references/sources.md). The `shadcn` skill is [shadcn/ui's](https://github.com/shadcn-ui/ui), also under MIT. The browser phone's ring for a call coming in (`apps/web/public/sounds/`) is by Joseph SARDIN, from [BigSoundBank.com](https://bigsoundbank.com), [free and royalty-free](https://bigsoundbank.com/licenses.html) (CC0 1.0, WTFPL or public domain); the M4A copy is the same sound, converted for Safari.
