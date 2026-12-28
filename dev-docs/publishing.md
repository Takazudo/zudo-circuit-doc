# Publishing

Canonical release procedure for the three npm packages: policy, the publish workflows, the shared
release helper, recovery, and owner-only npm/credential steps.

Both the Claude Code skill [`/l-make-release`](../.claude/skills/l-make-release/SKILL.md) and the
Codex skill [`release`](../.agents/skills/release/SKILL.md) follow this page. They add judgement
(what to release, changelog writing). The rules and the deterministic steps live here and in
`scripts/release.mjs`, not in either skill.

## Release policy

Releases use the stable npm `latest` channel only. There are no `next` tags or prerelease versions.
Each package's own `package.json` is its version source; the private root `package.json` is never
bumped for a release.

| Package | Release tag | Publish workflow |
| --- | --- | --- |
| `@takazudo/zudo-model-stage` | `zudo-model-stage-vX.Y.Z` (`zudo-model-stage-v*.*.*`) | [publish-zudo-model-stage.yml](https://github.com/Takazudo/zudo-circuit-doc/blob/main/.github/workflows/publish-zudo-model-stage.yml) |
| `@takazudo/zudo-circuit-doc` | `vX.Y.Z` (`v*.*.*`) | [publish-zudo-circuit-doc.yml](https://github.com/Takazudo/zudo-circuit-doc/blob/main/.github/workflows/publish-zudo-circuit-doc.yml) |
| `create-zudo-circuit-doc` | `create-zudo-circuit-doc-vX.Y.Z` (`create-zudo-circuit-doc-v*.*.*`) | [publish-create-zudo-circuit-doc.yml](https://github.com/Takazudo/zudo-circuit-doc/blob/main/.github/workflows/publish-create-zudo-circuit-doc.yml) |

For pre-1.0 releases, use Scheme B: a breaking change increments the minor version; other changes
increment the patch version. Finalize the package's [changelog](/docs/changelog) page, create the
release commit, and tag that new commit. Never tag an old commit whose tree was not verified.

Release order is model-stage, then runtime, then initializer. Each one depends on the one before it.

The packed runtime depends on `@takazudo/zudo-model-stage` as `^<version in its manifest at that
commit>`. That version must be on npm, tagged, and have its GitHub Release before the runtime can be
published. The runtime's consumer gates install the *local* model-stage tarball, so they do not
notice model-stage changes that npm lacks. When package files of model-stage changed since its
latest tag, release a new model-stage version first; the runtime release then picks it up. A
model-stage patch alone does not require a runtime release, because the caret range already admits
it.

Publish the runtime before the initializer. The initializer's publish gate,
`pnpm verify:pack --fixture empty --published-runtime`, installs the runtime version selected by
the template's `^X.Y.Z` range from npm. That version must already be live. A runtime patch by itself
does not require an initializer release; a runtime minor or major release does, because the
initializer's runtime range must be updated and verified.

## How the publish workflows work

Creating the release tag is the release boundary. The [release coordinator](#release-coordinator)
creates it from GitHub Actions and then starts the publish workflow explicitly; a tag pushed by the
owner still starts it through the tag trigger. There is no stored npm credential: each workflow publishes
through [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) with a short-lived
GitHub OIDC identity, and npm attaches SLSA provenance for the tag commit. The one exception is the
very first version of a new package, which the
[owner publishes by hand](#first-publish-of-a-new-package).

Each workflow has five jobs. Each job gets only the permissions listed for it:

| Job | Permissions | What it does |
| --- | --- | --- |
| `admit` | `contents: read` | Resolves the requested tag and proves it exists as `refs/tags/<tag>` on origin. It peels the tag to its commit, checks the package version at that commit, and reads the exact npm state. For the runtime it also requires the [model-stage gate](#release-coordinator). Then it picks a mode. |
| `verify` | `contents: read` | Checks out the tag commit and runs every release gate. Then it packs the tarball and runs `pnpm publish --dry-run` on it. |
| `publish` | `contents: read`, `id-token: write` | Downloads the verified tarball and checks its integrity. It refuses to run if any stored npm credential exists. Then it runs `pnpm publish <tarball> --provenance`. No dependency install runs in this job. |
| `confirm` | `contents: read` | Requires `_npmUser.trustedPublisher` on the new version, plus provenance whose source is this tag and its commit and whose subject is the verified tarball. |
| `finalize` | `contents: write` | Creates the GitHub Release from the changelog page if it is missing. It keeps an existing release exactly as it is and never publishes. |

Release gates in `verify`: build, typecheck, `pnpm test` (TypeScript, Python and script tests),
template drift (`check:template`), the docs build plus the generated-changelog diff, and consumer
installs. Model-stage and the runtime each run their own `check:shape`, then
`verify:pack --fixture empty` and `verify:pack --fixture minimal`. The initializer runs
`verify:pack --fixture empty --published-runtime`.

`admit` chooses one mode:

| Mode | When | Jobs that run |
| --- | --- | --- |
| `publish` | The version is absent on npm, and the run's ref **is** the tag (a tag push, or a dispatch with `--ref <tag>`) | all |
| `finalize` | The version already exists on npm | `admit`, `finalize` |
| `dry-run` | `dry_run: true` | `admit`, `verify` |
| *(refused)* | Wrong namespace, missing tag, version mismatch, a branch without a tag, uncertain npm state, a runtime publish or dry run whose model-stage version is not fully released, a publish of a package that npm has never seen, or a publish whose run commit is not the tag commit | `admit` fails |

**Control vs source.** `github.sha` (the run's *control* commit) and the tag commit (the *source*)
are recorded separately. npm provenance attests the run's own commit. A dispatch from `main` for
an older tag would therefore attest old contents as `main`, so such a run may only dry-run or
finalize. To actually publish a tag, the run must use that tag as its ref.

The publishing executable is pnpm (`packageManager`, currently 11.5.2). It publishes natively and
performs the npm OIDC token exchange itself; npm CLI is not involved. pnpm only *warns* ("Skipped
OIDC") when the exchange fails. The `publish` job therefore refuses to start if any token
configuration exists, and `confirm` fails unless npm recorded a trusted-publisher upload.

Every GitHub write uses the run's own `GITHUB_TOKEN`, scoped to the one job that needs it. Nothing
relies on a `GITHUB_TOKEN`-created tag or Release to start another workflow, because GitHub never
triggers workflows from those. When orchestration needs a run, it dispatches one explicitly
(the coordinator's `dispatch` job, or `release.mjs ensure-run` / `dispatch`).

## Release coordinator

[release-coordinator.yml](https://github.com/Takazudo/zudo-circuit-doc/blob/main/.github/workflows/release-coordinator.yml)
is a manual (`workflow_dispatch`) workflow that runs on `main`. It turns a verified release commit
into a tag and a publish run without any caller pushing a tag. No caller needs `git push`, `gh`, or
a personal token for the tag.

Inputs:

| Input | Meaning |
| --- | --- |
| `package` | `model-stage`, `runtime` or `initializer` |
| `version` | The exact stable version in that package's manifest at `sha` (`X.Y.Z`) |
| `sha` | The full 40-character release commit. It is used exactly as given. |
| `dry_run` | Default **true**. Plan and report only. |
| `allow_older_sha` | Default false. Allows a *new* tag on a SHA that is no longer `main` HEAD. |

Jobs, each with only the permissions listed:

| Job | Permissions | What it does |
| --- | --- | --- |
| `plan` | `contents: read`, `actions: read` | Refuses unless the run's ref is `main`, `sha` is on `main`, the package manifest at `sha` is `version`, the changelog page is finalized, the generated `CHANGELOG.md` has the dated entry, and the tag name is the package's own. Reads push-event CI on exactly `sha`, the exact npm state, the tag, the GitHub Release and earlier publisher runs at the tag. Then picks one action (below). It writes a summary table of every fact. |
| `tag` | `contents: write` | Only for `create-tag`. Rechecks npm is absent and creates `refs/tags/<tag>` at `sha` with `GITHUB_TOKEN`. An existing tag at the same SHA resumes; another SHA is refused. |
| `dispatch` | `actions: write`, `contents: read` | Dispatches the package's publish workflow, at the tag for a publish or at `main` for finalize-only. It reads the new run back, watches it, and reports the run's jobs, npm state, `trustedPublisher`, and GitHub Release. |

| Action | When | What happens |
| --- | --- | --- |
| `create-tag` | No tag, npm absent, CI green, `sha` is `main` HEAD (or `allow_older_sha`), and the package's gate below passes | Tag, then dispatch at the tag |
| `dispatch-publish` | Tag exists **at `sha`**, npm definitely absent, no publisher run in flight, no earlier run's `Publish with OIDC` job succeeded, CI green, the package's gate passes | Dispatch at the tag. The original SHA is kept even if `main` moved. |
| `dispatch-finalize` | Tag at `sha`, npm present, GitHub Release missing | Dispatch at `main`: finalize-only, never republishes |
| `wait` | A publisher run for the tag is in flight, or an earlier run's publish job succeeded but npm does not show the version yet | Nothing. Rerun the coordinator later. |
| `complete` | Tag, npm and GitHub Release all present | Nothing |
| *(refused)* | Tag at another SHA, npm present without a tag, a Release without a tag, version or package mismatch, `sha` outside `main`, stale or red CI, `main` moved past a new candidate, uncertain npm or GitHub state, an unreleased model-stage for the runtime, an unreleased runtime for the initializer, or a package that npm has never seen | `plan` fails and nothing is written |

`dry_run` runs `plan` only. It creates no tag, dispatches nothing, and writes nothing. It cannot
prove the publish itself; that needs the real run.

**Model-stage gate.** For a runtime publish, the model-stage manifest version at `sha` must be on
npm, tagged, and have its GitHub Release, and the runtime must depend on it as `workspace:^` (packed
as `^<that version>`). The runtime's publish workflow checks the same gate in `admit`, so a runtime
tag pushed by the owner without the coordinator is refused too. Runtime commits from before
`packages/model-stage` existed (0.6.0 and earlier) have no such gate.

**Initializer gate.** For an initializer publish, the runtime manifest version at `sha` must be on
npm, tagged, and have its GitHub Release, and the initializer template must select it as
`^<that version>`. So the runtime release finishes before the initializer can start.

**Never-published package.** Trusted Publishing cannot create a package, so the coordinator refuses
to tag one that npm has never seen. This check comes last: seeing it means every other check on the
candidate passed. Continue with [First publish of a new package](#first-publish-of-a-new-package).

**A failed run is not proof of absence.** Before redispatching a publish, `plan` reads npm exactly
and checks every earlier publisher run at the tag. If any run's `Publish with OIDC` job succeeded,
npm accepted an upload (as with runtime 0.3.1, whose attestations appeared late), so the coordinator
waits rather than republishing. Rerunning it later with the same inputs finalizes once npm shows
the version. Resubmitting the same inputs is always safe: it resumes, waits, or reports `complete`.

**Diagnosing a failed tag or dispatch.** A failed write prints GitHub's status, message,
documentation URL, accepted-permissions header and request id. It also prints the job's declared
`GITHUB_TOKEN` permissions, the candidate SHA against `main` HEAD, and any workflow files that
differ between them. It does not guess a cause. In another repository, a `GITHUB_TOKEN` tag on the
latest `main` commit worked while one on an older commit was refused with 403; the reason was not
confirmed, which is why new candidates default to `main` HEAD. The coordinator never retries with
another credential, and it changes no repository setting. Owner checks for a 403: **Settings →
Actions → General → Workflow permissions**, tag rulesets or protection, and whether the candidate's
workflow files differ from `main`.

### Starting the coordinator

Use the first one that works. Each needs only the inputs above.

1. **API:** `node scripts/release.mjs request-release --package <p> --version <v> --sha <sha> [--dry-run]`.
   This needs a GitHub credential that can dispatch workflows. It prints the run URL.
2. **GitHub MCP** (for example a Cloud session without `gh`): `actions_run_trigger` with
   `method: run_workflow`, `workflow_id: release-coordinator.yml`, `ref: main`, and inputs
   `{package, version, sha, dry_run, allow_older_sha}` as strings. Read it back with
   `actions_list` (`list_workflow_runs` for `release-coordinator.yml`) and `actions_get`
   (`get_workflow_run`), and read the run's job summary.
3. **Manually:** on GitHub, **Actions → Release coordinator → Run workflow**, branch `main`. Fill in
   the inputs, untick `dry_run` for a real release, and open the run's summary.

Run it with `dry_run` first and read the plan. Then run it again with the same inputs and
`dry_run` unticked.

## Release helper

`scripts/release.mjs` is the single deterministic entry point for local, Cloud, and workflow
callers. It needs Node 26.15.0 or newer on the 26 LTS line, git, network access, and a GitHub credential (`GH_TOKEN` or
`GITHUB_TOKEN`, or an authenticated `gh`). It needs no home-directory files, global skills, or
persistent shell state.

| Command | Use |
| --- | --- |
| `node scripts/release.mjs preflight --package <p> [--sha <sha>]` | Capability and candidate report. Required: Node/pnpm versions, origin URL, npm reachability, and GitHub reads. Without `--sha` it also requires a clean `main` equal to `origin/main`, because local HEAD is the candidate; with `--sha` those are informational. Capabilities, never a `FAIL` on their own: the GitHub credential (valid, rejected, or none; reads fall back to anonymous), `git push`, and the release path to use. It binds the candidate SHA to its manifest version and tag, checks push CI and exact npm state, and shows the coordinator's plan; with `--sha`, a coordinator refusal is a `FAIL`. Exits non-zero on any failure. |
| `node scripts/release.mjs request-release --package <p> --version <v> --sha <sha> [--dry-run] [--allow-older-sha]` | Run the release coordinator on `main` through the API and print its run URL. |
| `node scripts/release.mjs status --package <p> [--version <v>] [--sha <sha>]` | Tag, npm, and GitHub Release state, plus the release operations still missing (`push-tag`, `publish`, `github-release`). |
| `node scripts/release.mjs registry-state --package <p> --version <v>` | Exact npm state: `present`, `absent`, or `uncertain` (exit 3). |
| `node scripts/release.mjs release-notes --package <p> --version <v>` | The GitHub Release body generated from the changelog page. |
| `node scripts/release.mjs ensure-run --package <p> --tag <t>` | After an owner's own tag push, waits for a publish-workflow run whose ref is the tag. If none appears, it dispatches one at the tag. A run dispatched at the tag with `dry_run` also counts, so check the run's mode. |
| `node scripts/release.mjs dispatch --package <p> --tag <t> [--ref main] [--dry-run]` | Explicit workflow dispatch. |
| `node scripts/release.mjs finalize --package <p> --version <v>` | Idempotent GitHub Release completion. It requires the exact version on npm and never publishes. |

`<p>` is `model-stage`, `runtime` or `initializer`.

**CI binding.** A candidate counts as tested only when its *push-event* runs on the exact commit
have all finished green. `pull_request` runs tested GitHub's merge tree, which is a different tree,
so `preflight` lists them as ignored rather than counting them. Push the release commit to `main`
and wait for its own runs before tagging it.

**Heavy commands.** On the owner's Mac, run builds and `verify:pack` through
`bash $HOME/.claude/scripts/heavy-guard.sh -- <command>`, as described in [CLAUDE.md](../CLAUDE.md).
That guard is a Mac-local resource queue. If `preflight` reports it as not present (for example
in Codex Cloud), run the same commands directly.

## Release procedure

`/l-make-release` (Claude Code) and the Codex `release` skill drive these steps. Package selection,
version judgement, and changelog writing are described in those skills.

1. **Preflight.** `node scripts/release.mjs preflight --package <p>`. Stop on any `FAIL`. Read the
   `info` block: it says which credential works and which release path to use.
2. **Prepare** the release commit: the manifest version and changelog page. For the runtime,
   regenerate the template (`pnpm sync:template`). Then run `pnpm doc:build` to regenerate the
   package `CHANGELOG.md`.
3. **Local gate** on the prepared tree: `pnpm build`, `pnpm typecheck`, `pnpm test`,
   `pnpm check:template`, `pnpm release:dry-run`. For model-stage and the runtime, also run that
   package's `check:shape` (`pnpm --filter <package name> check:shape`),
   `pnpm verify:pack --fixture empty` and `--fixture minimal`. For the initializer, run
   `pnpm verify:pack --fixture empty --published-runtime` once the runtime it selects is live.
4. **Land** `chore(release): <pkg> v<version>` on `main`: push it directly when `git push` is
   available, otherwise open a pull request for the owner to merge. Wait for the resulting `main`
   commit's own push-event CI, then bind it with `preflight --package <p> --sha <sha>`.
5. **Coordinator dry run.** Start the [release coordinator](#starting-the-coordinator) with
   `dry_run: true` for that package, version and SHA. Its plan must be `create-tag` (or a resume
   action for an interrupted release).
6. **Coordinator real run.** Start it again with the same inputs and `dry_run: false`. It creates
   the tag (the irreversible release boundary), dispatches the publish workflow at the tag, and
   watches it.
7. **Verify:** `status --package <p> --version <v>` must show npm `present`, a non-null
   `trustedPublisher`, a GitHub Release, and `missing: []`. The publish run's `confirm` job is the
   provenance check of record.
8. Continue with the next package in the order model-stage, runtime, initializer, when its rules
   require a release. The coordinator refuses the runtime until the model-stage release is complete,
   and the initializer until the runtime release is complete.

The owner may still tag from their own machine (`git tag <tag> <sha> && git push origin <tag>`,
then `ensure-run`). No step requires it.

## Dry runs

- **Local:** `pnpm release:dry-run` checks the tag naming for each manifest, runs
  `pnpm publish --dry-run`, and checks the tarball contents. It does **not** verify that a tag
  exists, GitHub OIDC, the npm Trusted Publisher mapping, provenance issuance, or CI.
- **Coordinator:** `dry_run: true` verifies a candidate before any tag exists (see
  [Release coordinator](#release-coordinator)). It reads state only.
- **Actions:** `node scripts/release.mjs dispatch --package <p> --tag <tag> --dry-run`.
  You can also dispatch the workflow with `dry_run: true`. The run admits the existing tag and runs
  every gate on its commit. It packs the tarball and runs `pnpm publish --dry-run` in a job that has
  no `id-token` permission and no credential. Nothing is written to npm or GitHub. It still cannot
  prove the Trusted Publisher mapping; only a real publish can.

A dry run is not evidence of an OIDC publish. Neither is a public registry read, or a run that
skipped publishing because the version already existed.

## If a release step fails

Start every recovery with
`node scripts/release.mjs status --package <p> --version <v> --sha <release-commit>`. It reads
exact state and lists only the missing operations. A timeout, authentication error, or unexpected
registry answer is reported as *uncertain*: stop and check again later. Uncertain state never
counts as absence.

| `missing` | Meaning | Action |
| --- | --- | --- |
| `[]` | Released | Nothing to do. |
| `["github-release"]` | npm accepted the version, then the run failed or was cancelled before finalizing | Rerun the coordinator with the same inputs (it plans `dispatch-finalize`), or `dispatch --package <p> --tag <tag> --ref main`. The run sees the version on npm, skips publishing and creates only the Release. You can also run `finalize` locally. Never republish. |
| `["publish", "github-release"]` | The tag exists, but npm clearly does not have the version | Read the failed run's log. For a transient cause or an OIDC configuration cause (mapping, workflow name, `repository.url`), fix it, then rerun the coordinator with the same inputs (`dispatch-publish` at the tag's original SHA), or `dispatch --package <p> --tag <tag>` (ref = the tag). The coordinator waits instead if an earlier run's publish job succeeded. |
| `["push-tag", …]` | Prepared but not tagged | Continue from step 5 of the procedure. If `status` also prints a `note` that npm has never seen the package, follow [First publish of a new package](#first-publish-of-a-new-package) instead. |
| coordinator `wait` | A run is in flight, or npm accepted an upload that is not visible yet | Rerun the coordinator later. Never republish. |
| error: npm has it but the tag is missing, right after a manual first publish | The owner has not pushed the tag yet | Push it at the exact commit that was packed: step 5 of [First publish of a new package](#first-publish-of-a-new-package). |
| error: tag points elsewhere / npm has it but the tag is missing for any other reason | Inconsistent history | Stop and reconcile by hand. Never move, delete, or recreate a pushed tag. |

A dispatch at an older tag runs *that tag's* workflow file. Tags cut before the OIDC migration
(`v0.3.0` and `create-zudo-circuit-doc-v0.2.1` and earlier) contain the retired token workflow, so
they can only be finalized, from `main`. A Release created for an older version than its
package's newest tag is created with `make_latest: false`, so a backfill never takes the
"Latest" label. If a package needs a code or workflow fix, release a new
version; never repoint the existing tag.

## First publish of a new package

Owner only. This applies once per package. npm accepts a trusted publisher only for a package that
[already exists on the registry](https://docs.npmjs.com/cli/v11/commands/npm-trust/), so no workflow
can publish the first version. Packages that depend on the new one cannot be released until these
steps are done.

**All three packages are past this.** `@takazudo/zudo-model-stage` 0.1.0 was published this way on
2026-12-26 ([GitHub Release](https://github.com/Takazudo/zudo-circuit-doc/releases/tag/zudo-model-stage-v0.1.0),
[finalize-only run](https://github.com/Takazudo/zudo-circuit-doc/actions/runs/51916122192)), and its
next release, 0.2.0, already went through its trusted publisher. The steps below keep 0.1.0 as the
example for a future package.

Checked against the npm documentation on 2026-12-25. Read the linked pages again if npm behaves
differently.

You need an npm account with
[two-factor authentication](https://docs.npmjs.com/configuring-two-factor-authentication/) and
publish rights in the `@takazudo` scope. Do not create an access token.

1. **Prepare the release commit.** Follow steps 1 to 4 of the
   [release procedure](#release-procedure) with `<p>` = `model-stage`: keep version `0.1.0`, replace
   `Released: unreleased` on the changelog page with `Released: YYYY-MM-DD`, remove the
   "Not on npm yet" notice from `packages/model-stage/README.md` (the README is part of the
   tarball), run `pnpm doc:build`, run the local gate, and land
   `chore(release): @takazudo/zudo-model-stage v0.1.0` on `main`.
2. **Check that commit.** Wait for its push CI, then run
   `node scripts/release.mjs preflight --package model-stage --sha <sha>`. Exactly one `FAIL` is
   expected: the coordinator line saying the package "has never been published". Every other line must
   pass. Do not push the tag yet, and do not start the coordinator.
3. **Pack exactly that commit** in a fresh worktree, so no stale build output or local change gets in:

   ```bash
   git fetch origin main
   git worktree add --detach ../model-stage-release <sha>
   cd ../model-stage-release
   corepack pnpm install --frozen-lockfile
   corepack pnpm build
   mkdir -p ../model-stage-tarball
   corepack pnpm --filter @takazudo/zudo-model-stage pack --pack-destination ../model-stage-tarball
   node scripts/release.mjs tarball-info --package model-stage --version 0.1.0 \
     --tarball ../model-stage-tarball/takazudo-zudo-model-stage-0.1.0.tgz
   ```

   Note the `integrity` value that the last command prints.
4. **Publish that tarball by hand.** `npm login` opens the browser and gives a
   [two-hour session](https://github.blog/changelog/2025-12-09-npm-classic-tokens-revoked-session-based-auth-and-cli-token-management-now-available/),
   and npm asks for
   [2FA when publishing](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/).
   A scoped package needs
   [`--access public`](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/).

   ```bash
   npm login
   npm publish ../model-stage-tarball/takazudo-zudo-model-stage-0.1.0.tgz --access public --tag latest
   npm logout
   npm view @takazudo/zudo-model-stage@0.1.0 dist.integrity
   ```

   The last value must equal the noted `integrity`. Then wait until
   `node scripts/release.mjs registry-state --package model-stage --version 0.1.0` says `present`.
5. **Tag the packed commit.** Until this is done, `status` and the coordinator report that npm has the
   version but the tag is missing.

   ```bash
   git tag zudo-model-stage-v0.1.0 <sha>
   git push origin zudo-model-stage-v0.1.0
   node scripts/release.mjs ensure-run --package model-stage --tag zudo-model-stage-v0.1.0
   ```

   The tag push starts `publish-zudo-model-stage.yml`. Its `admit` job finds the version on npm and
   chooses `finalize`: nothing is published, and only the GitHub Release is created. If that run fails,
   start the coordinator with `package: model-stage`, `version: 0.1.0` and the same `<sha>`; it plans
   `dispatch-finalize`.
6. **Verify.** `node scripts/release.mjs status --package model-stage --version 0.1.0 --sha <sha>` must
   show npm `present`, a GitHub Release and `missing: []`. `trustedPublisher` is `null` and there is no
   provenance: that is correct for this version only. The runtime's model-stage gate now passes. Remove
   the worktree with `git worktree remove ../model-stage-release`.
7. **Block tokens.** In the package's **Settings → Publishing access**, choose
   [Require two-factor authentication and disallow tokens](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/).
   Trusted publishers keep working.
8. **Configure the trusted publisher later**, shortly before the first workflow release (0.1.1 or
   newer), with the settings in the next section. A new configuration
   [expires unless a publish succeeds within 2 days](https://docs.npmjs.com/trusted-publishers/).
   Do not configure it on the day of the manual publish unless that next release follows at once.

If the tag was pushed before the version was on npm, its run is refused in `admit`. Do not move the
tag: publish the tarball packed from the tagged commit, then use the coordinator as in step 5.

## Owner setup: npm Trusted Publishing

On npmjs.com, add one GitHub Actions trusted publisher per package (**package → Settings →
Trusted Publisher**):

| Package | Organization or user | Repository | Workflow filename | Environment | Allowed actions |
| --- | --- | --- | --- | --- | --- |
| `@takazudo/zudo-model-stage` | `Takazudo` | `zudo-circuit-doc` | `publish-zudo-model-stage.yml` | *(leave empty)* | `npm publish` |
| `@takazudo/zudo-circuit-doc` | `Takazudo` | `zudo-circuit-doc` | `publish-zudo-circuit-doc.yml` | *(leave empty)* | `npm publish` |
| `create-zudo-circuit-doc` | `Takazudo` | `zudo-circuit-doc` | `publish-create-zudo-circuit-doc.yml` | *(leave empty)* | `npm publish` |

- The workflows use no GitHub Environment, so leave **Environment** empty.
- With npm 11.15.0 or newer, the owner can use
  [`npm trust`](https://docs.npmjs.com/cli/v11/commands/npm-trust/) instead of the website. It needs an
  interactive login with 2FA:
  `npm trust github @takazudo/zudo-model-stage --repo Takazudo/zudo-circuit-doc --file publish-zudo-model-stage.yml --allow-publish`.
- All three publishers are configured, and each has published at least one release. A new package must
  be [published once by hand](#first-publish-of-a-new-package) before its publisher can be added.
- Allow direct `npm publish`; npm always allows `npm stage publish`, which these workflows do not use. These stable-only publishers do not manage dist-tags, so do not allow
  `npm dist-tag`.
- npm does not validate the mapping when you save it. A new mapping expires if no publish succeeds
  within [two days](https://docs.npmjs.com/trusted-publishers/); then delete it and add it again. Configure each package shortly before its next real release, and never cut a
  release only to test the mapping.
- `repository.url` in each manifest must stay `git+https://github.com/Takazudo/zudo-circuit-doc.git`.

## Credential retirement

The workflows no longer read any npm secret. Retire the old token path only after OIDC is proven:

1. **Prove.** For each package, a real release run's `confirm` job is green and `status` shows a
   non-null `trustedPublisher`. Record the run URL.
2. **Inventory.** Before revoking anything, list every consumer of the npm token(s): other
   repositories' `NPM_TOKEN` secrets, organization or environment secrets, CI systems, and local
   `.npmrc` files. A token shared with another repository is retired only once that consumer has
   migrated too. Until then, record it as retained, not retired.
3. **Remove GitHub access.** `gh secret delete NPM_TOKEN --repo Takazudo/zudo-circuit-doc`. Also
   remove any organization or environment secret that exposes the token to this repository.
4. **Revoke** the obsolete npm write tokens on npmjs.com (**Access Tokens**).
5. **Restrict** each package under **Settings → Publishing access** to "Require two-factor
   authentication and disallow tokens". Trusted publishers keep working.

npm has scheduled the end of token-based direct publishing for January 2027.

## Cloud sessions (Claude Code and Codex)

The Claude Code `/l-make-release` skill and the Codex `release` skill use this same procedure and
helper. A Cloud task needs these things: the repository checkout, Node 26.15.0 or newer on the 26 LTS line with Corepack (pnpm 11.5.2
from `packageManager`), Python 3.10+, and outbound HTTPS to `registry.npmjs.org`,
`api.github.com`, and `github.com`. Behind an egress proxy, run the helper with
`NODE_USE_ENV_PROXY=1` so Node's `fetch` uses it; `preflight` says so when it is needed.

Tagging never needs a Cloud credential that can push. Run
`node scripts/release.mjs preflight --package <p>` first and follow its `releasePath` line:

- **Release commit:** push to `main` when `gitPush` is `available`. Otherwise deliver it as a pull
  request. After the owner merges it, the resulting `main` commit (with its own push-event CI) is
  the candidate; bind it with `preflight --sha`.
- **Tag and publish:** start the [release coordinator](#starting-the-coordinator) through the API,
  else through GitHub MCP `actions_run_trigger`, else ask the owner to click **Run workflow** with the
  exact inputs. Read the run back (run URL and job summary) before reporting.

If no path can start the coordinator, stop before the tag step and hand over the exact inputs. The
Mac `heavy-guard.sh` queue does not exist in Cloud, so run heavy gates directly.

## Generated template install age

Keep `minimumReleaseAge: 0` in the generated template for now. The initializer's
published-runtime gate and a fresh scaffold both need to install a just-published runtime at once.
Revisit the setting after pnpm fixes the peer-nested-lockfile limitation documented in the
template. Then restore the intended release age with a supported exception for the first-party
runtime. Change the template only after both the published-runtime gate and a fresh scaffold
install pass with that policy.
