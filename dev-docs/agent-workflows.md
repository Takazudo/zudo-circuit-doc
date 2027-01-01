# Agent instructions and workflow skills

How the repository keeps one copy of its agent instructions and repo-local workflows for Claude Code, Codex and Grok. Tracking: #227 (parent), #228 (implementation), #229 (environment-side settings).

## Instruction files by level

| Level | `AGENTS.md` | `CLAUDE.md` | Why |
| --- | --- | --- | --- |
| Repository root | Canonical guide for every agent | `@AGENTS.md` on its own first line, then Claude Code specifics only (slash-command names, the owner's heavy-run queue) | The root is maintained by hand; one copy removes drift. |
| `examples/empty` | Self-contained generated-project entry | Identical self-contained copy | `examples/empty` is the executable source of the initializer template (`pnpm sync:template`). |
| `examples/minimal` | Same | Same | Fixture host for CI; keeps the shape a generated project has. |
| `packages/create-zudo-circuit-doc/templates/default` | Same, generated from `examples/empty` | Same | Shipped to users. `create-zudo-circuit-doc --agent claude` deletes `AGENTS.md` and `--agent codex` deletes `CLAUDE.md`, so neither file may import the other. |
| `packages/create-zudo-circuit-doc/test/fixtures/template` | One-line pointer | One-line pointer | Minimal scaffold-test input; only its presence matters to the `--agent` matrix tests. |

The generated-project files point to `circuit/WORKFLOW.md`, which is their canonical workflow.

## Where the old root rules went

| Former `CLAUDE.md` section | Now |
| --- | --- |
| Layout, file ownership, commands, documentation structure, never edit, `_temp-resource/`, version family, Node type stripping | `AGENTS.md`, unchanged in substance |
| Releasing | `AGENTS.md` "Releasing" (agent-neutral; points to `l-release`) |
| Heavy runs: `heavy-guard.sh` wrapper and exit 75 | `CLAUDE.md` "Heavy runs" (it lives in the owner's home directory); `AGENTS.md` keeps the agent-neutral rule |
| `/l-make-release` invocation | `CLAUDE.md` "Skills" (alias of `/l-release`) |

## Skills

`scripts/agent-workflows/manifest.json` lists the canonical skills and the compatibility aliases.

| Skill | Canonical file | Purpose |
| --- | --- | --- |
| `l-release` | `.agents/skills/l-release/SKILL.md` | Judge, prepare and publish releases in the order model-stage, runtime, initializer |
| `l-release-audit` | `.agents/skills/l-release-audit/SKILL.md` | Read-only state audit |
| `l-release-recover` | `.agents/skills/l-release-recover/SKILL.md` | Run only the missing steps of a started release |
| `l-zudo-bump` | `.agents/skills/l-zudo-bump/SKILL.md` | First-party version family bumps |
| `l-deps-bump` | `.agents/skills/l-deps-bump/SKILL.md` | Compatible third-party bumps |

| Alias | Registered for | Target | Replaces |
| --- | --- | --- | --- |
| `l-make-release` | Claude Code (`.claude/skills/`) | `l-release` | The former hand-kept Claude skill |
| `release` | Codex (`.agents/skills/`) | `l-release` | The former hand-kept Codex skill |

Aliases exist only where the old name existed, so no tool gains a new duplicate name. Each generated entry carries `$ARGUMENTS` and tells the agent to pass the arguments to the target unchanged.

Codex reads `.agents/skills/` directly. Claude Code and Grok entries are thin, generated pointers. Claude Code builds that read `.agents/skills/` as well see the same name twice with the same target; the content is one file, so the procedures cannot diverge.

### Commands

```sh
node scripts/agent-workflows/generate.mjs   # regenerate entries (idempotent)
node scripts/agent-workflows/check.mjs      # contract check (pnpm check:agent-workflows)
node --test scripts/agent-workflows/contract.test.mjs   # pnpm test:agent-workflows
```

The check refuses: a missing canonical skill or alias target, alias cycles, a name registered as both skill and alias, entry directories not in the manifest, hand-edited or stale entries, broken relative links in canonical skills, home-directory paths (`$HOME`, `~/`, `/Users/…`, `/home/…`) in any skill file, and a root `CLAUDE.md` whose first line is not `@AGENTS.md`.

## Dependency resolver

`scripts/agent-workflows/deps-resolve.mjs` backs `l-zudo-bump` (`--mode zudo`) and `l-deps-bump` (`--mode deps`). It is a dry run unless `--write` is given.

- It scans every `package.json` except `node_modules`, nested checkouts, `fixtures/`, `_temp-resource/`, the generated template and test fixtures, and assigns each manifest to its nearest lockfile (the root workspace or `tools/deploy`).
- It reads each workspace's `minimumReleaseAge` (pnpm 11 default: 1440 minutes) and `minimumReleaseAgeExclude`. First-party versions covered by `@takazudo/*` are eligible at once; other versions wait out the window and are reported as held.
- Prerelease lines compare numerically (`next.10` > `next.9`); stale `next` tags and graduations are flagged. `npm:` aliases resolve through the aliased package; `workspace:`, non-registry specs, dist-tags and complex ranges are left alone.
- Each package is fetched and resolved once; every manifest moves to the same target; target peers are checked against the combined plan, and published `peerDependencies` ranges are checked, never rewritten.
- Any error row (lookup failure, divergent targets, peer conflict) makes `--write` write nothing. Writes are staged and renamed together, and restored on failure.
- It lists pin records (`AGENTS.md`, `ZUDO_DEPS_PINS.md`) that still name the old versions, one install command per changed lockfile, and whether `pnpm sync:template` is needed.
- `audit-diff <before.json> <after.json>` compares two `pnpm audit --json` runs.

## Frozen `develop` release gate

`scripts/agent-workflows/release-gate.mjs` is read-only. `integration --approved <sha>` refuses a stale approval or a `develop` that moved past the approved commit; `sync --evidence <file>` allows the fast-forward of `develop` to the released `main` only with green CI, a matching approval and complete publications. Publishing stays with the release coordinator, which accepts only `main`.

## CI

Every `ci-*` workflow runs for pull requests to and pushes on `develop` as well as `main`. The publish workflows, the release coordinator and `main-deploy.yml` are unchanged: publishing runs only for release tags or dispatch, and no workflow gates a check on labels or commit-message markers. Creating and protecting `develop` and choosing required checks are environment-side settings (#229).
