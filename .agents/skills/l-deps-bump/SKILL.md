---
name: l-deps-bump
description: >-
  Compatible patch/minor bumps of third-party dependencies across every
  workspace and lockfile, honouring the 24-hour release-age policy, peers and
  pins, with a before/after audit comparison. Dry-run unless asked to write.
  Use for "update dependencies", "bump deps", "patch updates" or "fix audit
  findings by upgrading".
argument-hint: "[package...] [--level minor|patch] [--dry-run]"
---

# l-deps-bump

Canonical skill for non-first-party dependencies. First-party `@takazudo/*`
packages belong to [`l-zudo-bump`](../l-zudo-bump/SKILL.md). The resolver is
`scripts/agent-workflows/deps-resolve.mjs --mode deps`.

## Rules

- Compatible only: `--level minor` (default) stays within the current major,
  and within the current minor below `1.0.0`; `--level patch` stays within the
  current minor. A major upgrade is a separate, deliberate change.
- Stable versions only. Prerelease pins, `workspace:`, non-registry specs,
  dist-tags and complex ranges are reported and left alone.
- Versions younger than the workspace's `minimumReleaseAge` (pnpm 11 default:
  24 hours) are held, not installed; the resolver names them. Never add a new
  exclusion or lower the age to get a version sooner. Existing narrow
  exceptions (for example a pinned `name@version` entry) stay as they are.
- Every manifest that declares a package moves to the same target, and the
  whole plan is resolved once before anything is written. Peer ranges of the
  targets must be satisfied by the combined plan; a conflict writes nothing.
- The generated template and test fixtures are not edited directly (see
  `l-zudo-bump`).

## Procedure

1. **Baseline audit** per lockfile: `pnpm audit --json > /tmp/audit-before-root.json`
   and `pnpm --dir tools/deploy audit --json > /tmp/audit-before-deploy.json`.
2. **Plan.** `node scripts/agent-workflows/deps-resolve.mjs --mode deps [--level patch] [pkg...]`.
3. **Write** (only when asked) with `--write`; update reported `pin record` lines.
4. **Install once per lockfile** as printed; commit every changed lockfile.
5. **After audit** with the same commands into `audit-after-*.json`, then
   `node scripts/agent-workflows/deps-resolve.mjs audit-diff <before> <after>`
   per lockfile. It exits 1 when an advisory was introduced.
6. **Template and verify** as in `l-zudo-bump` steps 5 and 6.

## Report

Bumped packages (old → new), held versions with their age, skipped rows, peer
problems, the audit diff (introduced / resolved / unchanged), lockfiles
changed and verification results.
