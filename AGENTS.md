# AGENTS.md — zudo-circuit-doc monorepo

Canonical development guide for every coding agent (Claude Code, Codex, Grok) working in this repository. `CLAUDE.md` imports this file and adds only Claude Code specifics; put shared rules here. This is the **monorepo** that builds `create-zudo-circuit-doc`, `@takazudo/zudo-circuit-doc` and `@takazudo/zudo-model-stage`; it is not a generated circuit project (see `circuit/WORKFLOW.md` inside a *generated* project for that agent workflow).

## Layout

```
packages/
  circuit-doc/               @takazudo/zudo-circuit-doc — the runtime package
  model-stage/               @takazudo/zudo-model-stage — the 3D preview; must import nothing from circuit-doc (ADR-031)
  create-zudo-circuit-doc/   the initializer CLI
examples/                    fixture hosts consumed by CI (empty, minimal)
fixtures/led/                pinned zudo-led-lamp regression corpus (not a workspace member)
doc/                         this project's own zudo-doc documentation site
_temp-resource/               cross-session handoff resources for in-flight work (see below)
```

## File ownership ("Owns")

This repo is built by parallel `/x-wt-teams` sub-issues, each of which lists the files it **Owns** in the epic (https://github.com/Takazudo/zudo-circuit-doc/issues/1). Do not edit a file owned by a different sub-issue's scope without checking that issue first — shared manifests (root `package.json` scripts, the runtime package's `exports`/`bin`/`files`, workspace globs) are pre-created once and later issues only fill in their own targets, never rename entries.

## Commands

- `corepack pnpm install` — install dependencies (pnpm version comes from `packageManager`; Node and pnpm versions also live in `mise.toml`)
- `pnpm build` — build every package under `packages/*`
- `pnpm typecheck` — typecheck every package under `packages/*`
- `pnpm test` — run the TypeScript, Python, root-script and agent-workflow test suites
- `pnpm check:agent-workflows` — check the canonical skills and their generated entries
- `pnpm format:md` / `pnpm check:md` — format or check `.md`/`.mdx` with `@takazudo/mdx-formatter`
- `pnpm doc:build` — build this repo's own documentation site (`doc/`)

Later sub-issues add scripts for the LED fixture, template sync, packed-consumer verification and acceptance scenarios — see the root `package.json` `scripts` table, which is pre-created in full even before every target file exists.

## Documentation structure

Before you add a page to the documentation site, change what a page is for, or change a category, read
`doc/AUTHORING.md`. It is the single editorial policy: who the docs are for, what each category contains,
and how to place a new page. Do not copy its category rules into this file. Typo, wording and formatting
fixes skip this check.

## Agent workflow skills

Repo-local workflows live once in `.agents/skills/<name>/SKILL.md` (the canonical copy, which Codex reads directly). Claude Code (`.claude/skills/`) and Grok (`.grok/skills/`) entries and the compatibility aliases are generated from `scripts/agent-workflows/manifest.json`; never edit them by hand. After changing a canonical skill or the manifest run `node scripts/agent-workflows/generate.mjs`, then `node scripts/agent-workflows/check.mjs`. See [dev-docs/agent-workflows.md](dev-docs/agent-workflows.md).

| Skill | Use |
| --- | --- |
| `l-release` | Prepare and publish model-stage, runtime and initializer releases (aliases: `l-make-release`, `release`) |
| `l-release-audit` | Read-only release state audit |
| `l-release-recover` | Finish only the missing steps of a started release |
| `l-zudo-bump` | Bump the `@takazudo/*` version family |
| `l-deps-bump` | Compatible patch/minor bumps of third-party dependencies |

## Releasing

Follow the [publishing runbook](dev-docs/publishing.md), which is canonical, through the `l-release` skill; both drive the shared helper `node scripts/release.mjs`. Publishing uses npm Trusted Publishing (GitHub OIDC); no npm token is stored or needed. Release tags are created by the `release-coordinator.yml` workflow on GitHub Actions, which then dispatches the publish workflow, so no session has to push a tag itself. Nothing is ever published from `develop`. The documentation site deploys automatically from `main` to [zudo-circuit-doc.zudolab.dev](https://zudo-circuit-doc.zudolab.dev); see [site deployment](dev-docs/site-deploy.md).

## Heavy runs

Heavy or port-based commands (full monorepo build, packed-consumer verify, browser smoke, Docker KiCad previews) run in the foreground, one at a time, directly with the project commands; there is no mandatory wrapper. Keep their per-step timeouts and clean up the processes and ports they start.

## Never edit

- The pinned upstream clones referenced by the epic (zudo-led-lamp, zudo-sg, zudo-doc) — read them by SHA, never check out, install or build inside them.
- Bytes under `fixtures/led/upstream/**` — this is a hash-locked regression corpus. Intentional output differences go in `fixtures/led/expected/` with `EXPECTED-CHANGES.md`.

## `_temp-resource/`

Committed scratch resources handed from one session to a later one (see `_temp-resource/README.md`): one `<issue-number>-<topic>/` subdirectory per topic, deleted when that work merges. It is excluded from lint/format/test globs and is never part of the shipped product. The v0.1 epic's planning seed (`1-circuit-doc-seed/`) was removed in #34; its durable knowledge lives in `doc/` and the rest in git history.

## Version family (ADR-003)

The dependency versions below are exact-pinned across the whole repo — do not drift them individually:

| Package | Version |
| --- | --- |
| `@takazudo/zudo-doc`, `@takazudo/zudo-doc-history-server`, `create-zudo-doc` | 19.3.1 |
| `@takazudo/zfb`, `@takazudo/zfb-runtime`, `@takazudo/zfb-md-wasm` | 10.2.0 |
| `@takazudo/mdx-formatter` | 2.0.0 |
| pnpm (`packageManager`, via corepack) | 11.5.2 |
| Node | >=26.15.0 (26 LTS) |
| Python | >=3.10 (stdlib only) |

**Integration gates:** upgrades must pass strict packed MDX registration, unchanged LED publication scans and browser verification. Issue #155 / PR #156 merged the earlier 6.2.0 / 4.5.0 migration and PR #157 moved to 7.0.0 / 4.5.2 and PR #158 to 8.0.0 / 5.0.1 and PR #161 to 9.1.0 / 5.1.5; 9.1.3 / 5.2.2 shipped in runtime 0.3.0 and 9.1.4 / 5.2.2 followed; 10.0.3 / 6.0.1 shipped in runtime 0.4.0; 15.0.1 / 8.1.2 shipped in runtime 0.5.0; the current family is 19.3.1 / 10.2.0 on Node 26 LTS (doc hosts pin TypeScript 7 as create-zudo-doc 19 generates; the monorepo toolchain uses TypeScript 7.1.2), with every host on zudo-doc's default Graphite look (`themePack: "graphite"`). Publication remains separate. See ADR-021 through ADR-032 and `ZUDO_DEPS_PINS.md`.

## Node type stripping

On Node 22/24, native TypeScript type stripping prints an `ExperimentalWarning` to stderr. Tests must not assert that stderr is empty when they spawn a `node --experimental-strip-types` process.
