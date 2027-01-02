---
name: l-zudo-bump
description: >-
  Bump the first-party @takazudo/* version family (plus create-zudo-doc) to the
  newest release on the channel each pin already tracks, move every manifest to
  the same target, check peers, install once per lockfile and verify. Dry-run
  unless asked to write. Use for "bump zudo deps", "update zfb/zudo-doc" or
  "bump the version family".
argument-hint: "[package...] [--dry-run]"
---

# l-zudo-bump

Canonical skill for the ADR-003 version family (the table in `AGENTS.md`). The
deterministic part runs in the repo-local resolver
`scripts/agent-workflows/deps-resolve.mjs`; never recompute version math by
hand. It needs nothing from a home directory.

## Rules

- A pin follows its own channel: a `-next.N` (or other prerelease) pin moves to
  the newest release of that line, compared numerically (`next.10` is above
  `next.9`); a stable pin moves to the newest stable. Operators (`^`, `~`,
  exact) are kept. `npm:` aliases are resolved through the aliased package.
- `workspace:`, `file:`, `link:`, git/URL specs, dist-tag strings and complex
  ranges are reported and left alone. Published `peerDependencies` ranges are
  only checked; changing one is a deliberate release decision.
- The workspace policy stays as it is: pnpm 11.5.2, the default 24-hour
  `minimumReleaseAge`, and the `@takazudo/*` exclusions in
  `minimumReleaseAgeExclude` / `trustPolicyExclude` (#225). First-party
  versions are therefore eligible at once; anything else waits out the window.
  Do not loosen that policy to make a bump pass, and do not stop only because a
  package is first-party.
- The generated template (`packages/create-zudo-circuit-doc/templates/default`)
  is never edited directly: bump `examples/empty` and run
  `pnpm sync:template`. Test fixtures and `fixtures/led/**` are not touched.
- `--dry-run` (the default) writes nothing. A write that meets any error row
  writes nothing at all.

## Procedure

1. **Plan.** `node scripts/agent-workflows/deps-resolve.mjs --mode zudo [pkg...]`
   (behind a proxy: `NODE_USE_ENV_PROXY=1`). Read every row and note: `stale
   tag`, `graduation` (ask before following a line to stable), `held by the
   release-age window`, peer errors and `pin record` lines.
2. **Assess upstream.** For each bump read the upstream changelog and
   `npm diff --diff=<pkg>@<old> --diff=<pkg>@<new>` (public surface:
   `exports`, peers, config, templates). Follow only `Takazudo/*` and
   `zudolab/*` repositories. Report a first-party bug on that package's own
   repository (project rule).
3. **Write** (only when asked): the same command with `--write`. Then update
   each reported `pin record` line (`AGENTS.md` version table,
   `ZUDO_DEPS_PINS.md` files) in the same change.
4. **Install once per lockfile**, as the resolver prints (`pnpm install` at
   the root, `pnpm --dir tools/deploy install` when that workspace changed).
   Commit every changed lockfile.
5. **Template.** If `examples/empty` changed: `pnpm sync:template` and
   `pnpm check:template`.
6. **Verify.** `pnpm typecheck`, `pnpm test`, `pnpm build`, and the family's
   integration gates from `AGENTS.md` (packed MDX registration via
   `pnpm verify:pack --fixture empty` / `--fixture minimal`, LED scans via
   `pnpm test:led`, browser checks). Heavy commands run one at a time.

## Report

Bumped packages (old → new, channel), upstream impact per package, skipped
rows and why, flags and the decision taken, pin records updated, lockfiles
changed, and verification results. A dry run says that nothing was written.
