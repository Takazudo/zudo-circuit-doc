---
name: l-release-recover
description: >-
  Finish a started release of @takazudo/zudo-model-stage,
  @takazudo/zudo-circuit-doc or create-zudo-circuit-doc by running only the
  steps its status reports as missing (publish at the tag's original commit,
  GitHub Release). Never moves a tag and never republishes. Use for "resume the
  release", "recover the release", "the publish failed" or "the GitHub Release
  is missing".
argument-hint: "<model-stage|runtime|initializer> [--version X.Y.Z] [--sha <release commit>]"
---

# l-release-recover

Canonical recovery skill. It resumes one started release; it never prepares a
new version (that is [`l-release`](../l-release/SKILL.md)). The runbook's
"If a release step fails" table in
[`dev-docs/publishing.md`](../../../dev-docs/publishing.md) is canonical.

## Arguments

A package (`model-stage`, `runtime`, `initializer`), optionally the version
(default: the manifest version) and the prepared release commit SHA.

## Rules

- Run only what `status` lists as missing. A complete release is reported as
  complete and nothing is dispatched.
- Never move, delete or recreate a pushed tag. Never republish an existing
  version, never run `npm publish` / `pnpm publish` / `gh release create`.
- Uncertain registry or GitHub state is a stop, never absence.
- A publish always resumes at the tag's original commit. A code or workflow
  fix needs a new version through `l-release`, not a recovery.
- Recover in the release order: model-stage before the runtime, the runtime
  before the initializer. A later package waits until the earlier one shows
  `missing: []`.

## Procedure

1. `node scripts/release.mjs status --package <p> --version <v> [--sha <sha>]`
   (behind a proxy: `NODE_USE_ENV_PROXY=1`). Read `missing`.
2. Act on it:
   - `[]`: complete. Report it and stop.
   - `["github-release"]`: npm has the version. Rerun the release coordinator
     with the same inputs (it plans `dispatch-finalize`), or
     `node scripts/release.mjs dispatch --package <p> --tag <tag> --ref main`.
   - `["publish", "github-release"]`: npm clearly lacks it. Read the failed
     run's log, fix only a transient or OIDC-configuration cause, then rerun
     the coordinator with the same inputs (it keeps the tag's original SHA and
     waits if an earlier publish job succeeded) or
     `node scripts/release.mjs dispatch --package <p> --tag <tag>`.
   - Coordinator `wait`: a run is in flight or npm has not shown an accepted
     upload yet. Stop and rerun later.
   - `push-tag` missing: the release never started; hand back to `l-release`.
3. Start the coordinator through the first available path, as in `l-release`
   step 5: `node scripts/release.mjs request-release ...`, a GitHub MCP tool
   that runs `release-coordinator.yml` on `main`, or the exact **Run
   workflow** inputs for the owner.
4. Verify with `status` again; it must show `missing: []`.

## Report

The package, version, tag, what was missing, the one action taken, the run
URL(s), and the final `status`. Say when nothing was needed.
