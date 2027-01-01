---
name: l-release-audit
description: >-
  Read-only audit of the release state of @takazudo/zudo-model-stage,
  @takazudo/zudo-circuit-doc and create-zudo-circuit-doc: manifest versions,
  tags, npm, Trusted Publishing evidence, GitHub Releases, CI binding and
  unreleased work. Changes nothing. Use for "release status", "is the release
  complete", "audit releases" or before deciding on a release.
argument-hint: "[model-stage|runtime|initializer] [--version X.Y.Z]"
---

# l-release-audit

Canonical read-only audit. It never commits, tags, dispatches, publishes,
edits files or changes settings; every command below only reads. To act on a
finding use [`l-release`](../l-release/SKILL.md) (new release) or
[`l-release-recover`](../l-release-recover/SKILL.md) (finish a started one).
The runbook is [`dev-docs/publishing.md`](../../../dev-docs/publishing.md).

## Arguments

Optional package (`model-stage`, `runtime`, `initializer`); without one, audit
all three in the order model-stage, runtime, initializer. `--version` audits a
specific version instead of the manifest version.

## Procedure

Behind an egress proxy prefix each helper call with `NODE_USE_ENV_PROXY=1`.

1. `node scripts/release.mjs preflight --package <p>` for each package. Report
   every `PASS`/`FAIL` line and the `info` block. A `FAIL` on a non-`main`
   checkout is reported, not fixed.
2. Manifest version `CUR` from the package manifest and the latest tag in the
   package's own namespace (`git tag -l '<namespace>-v*.*.*' --sort=-v:refname`;
   runtime uses `v*.*.*`).
3. `node scripts/release.mjs status --package <p> --version <CUR>`: npm state,
   `trustedPublisher`, GitHub Release and the `missing` list.
4. Unreleased work: `git log --oneline <latest tag>..HEAD -- <package dir>`
   and, for published files, `npm diff --diff=<selector>@<latest published>`
   in the package directory.
5. Dependency chain: the runtime's `@takazudo/zudo-model-stage` range and the
   template's `@takazudo/zudo-circuit-doc` range must each admit a version
   that is tagged, on npm and released.

Uncertain registry or GitHub state (exit 3, timeout, auth error) is reported
as uncertain, never as absent.

## Report

One verdict line per package, for example `runtime 0.5.2: complete` /
`initializer 0.4.1: missing github-release` / `model-stage: 3 unreleased
commits`. Then the evidence: status output, run URLs, and which facts were
public reads versus Trusted Publishing evidence. Recommend the next skill
(`l-release` or `l-release-recover`) without running it.
