---
name: l-release
description: >-
  Release @takazudo/zudo-model-stage, @takazudo/zudo-circuit-doc and
  create-zudo-circuit-doc end to end through the release coordinator and npm
  Trusted Publishing. By default, judge all three packages and publish each
  that has something to ship, in the order model-stage, runtime, initializer.
  An explicit model-stage, runtime or initializer request selects one package.
  Use for "bump version", "cut a release", "release zudo-circuit-doc",
  "release zudo-model-stage", "release create-zudo-circuit-doc", "release the
  initializer" and "make a release".
argument-hint: "[major|minor|patch] [model-stage|runtime|initializer|create-zudo-circuit-doc] [--confirm] [cancel]"
---

# l-release

Canonical release skill for every agent. Claude Code reaches it as
`/l-release` (or the compatibility alias `/l-make-release`), Codex as
`l-release` (or the alias `release`), Grok through `.grok/skills/`. Those
entries are generated; edit only this file.

[`dev-docs/publishing.md`](../../../dev-docs/publishing.md) is the canonical
procedure: release policy, workflow jobs and modes, the
`scripts/release.mjs` helper, dry runs, and failure recovery. Read it before
preparing or recovering a release; when this skill and the runbook differ,
the runbook wins. This skill adds the judgement (what to release, which
version, the changelog) and drives the runbook's steps. It is
self-contained: it needs no home-directory files, personal skills, or shell
state carried between commands (re-derive SHAs and versions in each command).
Read-only state checks are [`l-release-audit`](../l-release-audit/SKILL.md);
finishing a started release is [`l-release-recover`](../l-release-recover/SKILL.md).

## Arguments

All optional, in any order:

- `major`, `minor` or `patch` forces that bump level; without one, judge
  commits under Scheme B. In a combined run a level applies to the runtime and
  the other packages are commit-judged.
- `model-stage` (or `@takazudo/zudo-model-stage`), `runtime` (or
  `@takazudo/zudo-circuit-doc`), `initializer` (or `create-zudo-circuit-doc`)
  select one package.
- `--confirm` waits at the proposal; `cancel` goes to [Cancelling](#cancelling).

| Package | Helper `--package` | Manifest | Tag | Workflow |
| --- | --- | --- | --- | --- |
| `@takazudo/zudo-model-stage` | `model-stage` | `packages/model-stage/package.json` | `zudo-model-stage-vX.Y.Z` | `publish-zudo-model-stage.yml` |
| `@takazudo/zudo-circuit-doc` | `runtime` | `packages/circuit-doc/package.json` | `vX.Y.Z` | `publish-zudo-circuit-doc.yml` |
| `create-zudo-circuit-doc` | `initializer` | `packages/create-zudo-circuit-doc/package.json` | `create-zudo-circuit-doc-vX.Y.Z` | `publish-create-zudo-circuit-doc.yml` |

Each package's own manifest is its version source; never bump the private root
`package.json`. Stable npm `latest` only: no prerelease suffixes, no `next`.
Publishing happens only in the package's publish workflow via npm Trusted
Publishing (GitHub OIDC). The release tag is created by the **release
coordinator** workflow (`release-coordinator.yml`) on GitHub Actions, which
then dispatches the publish workflow; this skill never pushes a tag, never
moves one, and never republishes a version. No npm token exists or is needed.
The skill never runs `npm publish` / `pnpm publish` and never creates the
GitHub Release itself; the workflow's `finalize` job does.

**A package's very first version is the owner's step.** npm Trusted Publishing
cannot create a package, so the owner publishes it by hand (publishing.md,
"First publish of a new package"). When `preflight` or the coordinator says a
package "has never been published", prepare and land its release commit, then
stop and hand the owner that section with the exact SHA and version. Do not
start the coordinator for it and do not push its tag. Everything after it in the
release order waits until its `status` shows `missing: []`.

**Heavy commands** (`pnpm build`, `pnpm doc:build`, `pnpm verify:pack ...`) run
in the foreground, one at a time. When the agent's own instructions name a
machine-wide heavy-run queue (Claude Code on the owner's machine: see
`CLAUDE.md`; `preflight` reports it as `heavyGuard`), run them through it and
obey its exit rules. Otherwise run them directly.

**Authorization.** A release tag publishes to npm and cannot be undone. Run
the coordinator with `dry_run: false` only when the request explicitly
authorizes publishing the selected package(s); an invocation of this skill by
the owner is that authorization. A request that only asks for state or a
proposal gets the read-only work and stops.

## Selection and authorization

- With no package selected, judge all three and release every package with work
  to ship. A request naming only `model-stage` or `@takazudo/zudo-model-stage`
  selects model-stage; `runtime` or `@takazudo/zudo-circuit-doc` selects the
  runtime; `create-zudo-circuit-doc` or `initializer` selects only the
  initializer. The order is always model-stage, runtime, initializer: complete
  one package's verification (`status` shows `missing: []`) before beginning
  the next one's mutation or release gate. Use separate commits, tags,
  changelogs, workflows, and GitHub Releases.
- Model-stage work means no model-stage tag exists yet, or commits since its
  latest `zudo-model-stage-v*.*.*` tag touch `packages/model-stage/**`. A
  model-stage patch alone does not force a runtime release, because the
  runtime's caret range already admits it. The reverse is strict: if the
  runtime is selected and package files of model-stage changed since its latest
  tag, model-stage must be released first, even when only the runtime was
  requested. Say so in the proposal, and stop if the request excludes it.
- Runtime work means runtime-relevant commits since its latest `v*.*.*` tag.
  A model-stage minor or major release is runtime work too, because the
  runtime's dependency range must move.
  Initializer work means no initializer tag exists yet; or commits since the
  latest `create-zudo-circuit-doc-v*.*.*` tag touch
  `packages/create-zudo-circuit-doc/**`, `scripts/sync-create-template.mjs`, or
  `.github/workflows/publish-create-zudo-circuit-doc.yml`; or this run bumps
  the runtime minor or major version. Exclude a previous runtime release's
  generated template range rewrite when judging initializer-only work. A
  runtime patch alone does not force an initializer release because its caret
  dependency range already admits that patch. If no package has work, report it
  and stop.
- An authorized invocation covers the selected release through npm publication and
  GitHub Release creation. Print the entire proposal before mutation and
  continue by default. With `--confirm`, perform the read-only proposal work,
  then wait for explicit confirmation before mutation. Once confirmed,
  continue through every selected package without another prompt. `cancel`
  goes directly to [Cancelling](#cancelling).

## 0. Frozen `develop` integration (formal release requests)

When a `develop` branch exists and the formal release request names a frozen
`develop` commit, integrate it before judging:

1. `node scripts/agent-workflows/release-gate.mjs integration --approved <sha>`
   fetches `main` and `develop` from origin itself (a failed fetch is a
   refusal, never a judgement from stale refs) and then refuses when `develop` moved
   past the approved commit (a later commit would ride along) or when the
   approval names a commit that is not the `develop` head (stale approval). A
   refusal is a stop: ask for a fresh approval of the current head. It warns
   when `main` has commits `develop` lacks; the merge commit is then a new
   tree that needs its own push CI.
2. Integrate with a regular merge that keeps history (`git merge --no-ff`
   through a pull request to `main`; never squash or rebase). The merge
   commit on `main` is the tree that is then judged, gated and released.
3. After every selected package is released, sync `develop` back:
   `node scripts/agent-workflows/release-gate.mjs sync --evidence <file>`
   where the JSON file records the `main` SHA, its CI result from
   `preflight --sha`, the approval, and each package's `status` `missing`
   list. It prints the fast-forward only when CI is green, the approval
   matches, and every publication is complete.

Nothing is ever published from `develop`: the coordinator accepts only
`refs/heads/main` and a SHA on `main`, and the publish workflows run only for
release tags. Do not create, protect or change the default of `develop`
here; those are repository settings owned by the environment side.

## 1. Preflight and release mode

For each selected package run
`node scripts/release.mjs preflight --package <p>` (in a Cloud session behind
a proxy, prefix `NODE_USE_ENV_PROXY=1`). It checks Node/pnpm, a clean `main`
equal to `origin/main`, origin, npm reachability and GitHub reads, and binds
HEAD to its manifest version, tag, push-event CI and exact npm state. Stop on
any `FAIL` and report the failing lines. Then record the capabilities from its
`info` block; they are not failures on their own:

- `gitPush`: `available` → push the release commit to `main`; otherwise
  deliver it as a pull request and continue after the owner merges it.
- `githubCredential` / `releasePath`: how to start the release coordinator.
  In order: `request-release` through the API; else a GitHub MCP / connector
  tool that runs a workflow, when this session has it (an unauthenticated
  `gh` does not matter); else hand the owner the exact **Run workflow** inputs.

Bring a behind `main` current first; stop on divergence rather than guessing
which tree to release. Pending or failed CI at HEAD is a stop.

Read the manifest version (`CUR`) and the latest tag in **the package's own
namespace** (`git tag -l 'zudo-model-stage-v*.*.*' --sort=-v:refname` for model-stage,
`git tag -l 'v*.*.*' --sort=-v:refname` for runtime,
`git tag -l 'create-zudo-circuit-doc-v*.*.*' --sort=-v:refname` for
initializer). Validate exact stable `X.Y.Z` tags before using them as bases.
Exact npm state always comes from
`node scripts/release.mjs registry-state --package <p> --version <v>`:
`present`, `absent`, or `uncertain` (exit 3). Uncertain is a stop, never an
absence.

- **first:** no tag exists in that namespace. Analyze the package's history,
  including the commit that introduced its manifest. A seeded `0.1.0` is
  unpublished preparation, not evidence of a release; `registry-state` must
  say `absent`. If it says `present`, the owner published by hand and the tag is
  still missing: point them to step 5 of publishing.md "First publish of a new
  package".
- **bump:** the tag for `CUR` exists. Run
  `node scripts/release.mjs status --package <p> --version <CUR>`; if anything
  is `missing`, recover that version first (see
  [Failure recovery](#failure-recovery)). Otherwise analyze commits since the
  latest tag.
- **resume-candidate:** at least one prior tag exists but the tag for `CUR` is
  absent. Locate the commit that introduced `CUR` in the selected manifest
  (`git log -1 -S'"version": "<CUR>"' -- <manifest>`). Resume only when it is
  a complete preparation commit with subject `chore(release): <pkg> v<CUR>`,
  a matching manifest, a dated changelog page with no `unreleased` text, and
  the generated package `CHANGELOG.md` entry; check it with
  `status --package <p> --version <CUR> --sha <commit>`. Print a resume
  proposal with that commit. In `--confirm` mode wait unless this exact resume
  was already authorized in the session. Re-run the local gate on the **same
  tree** and tag that verified commit only. If later commits follow it,
  surface them and obtain a choice between validating the original tree and
  preparing a fresh release including them; never test `HEAD` and tag an
  earlier untested commit.

Each package is judged independently. Its first-release history begins at
the commit adding its manifest (`git log --diff-filter=A --format=%H --follow
-- <manifest> | tail -1`); include that commit explicitly because `base..HEAD`
excludes it. Otherwise inspect the full commit subjects, bodies, and paths
since its latest namespace tag. Before mutation, the **exact proposed
version** must be `absent` per `registry-state`; on `present` or `uncertain`,
stop and use [Failure recovery](#failure-recovery).

## 2. Version and proposal

Compare with the previous distribution before proposing: in the package
directory, `npm diff --diff=<selector>@<previous version>` shows what changed
in the published files since the last release, and
`git diff --stat <latest tag>..HEAD -- <package dir>` shows the source side.
A change that only touches files outside the packed `files` list is not a
reason to release that package.

Categorize relevant commits by subject and body. `feat!:` / `fix(scope)!:` or
a `BREAKING CHANGE` footer is breaking; `feat:` is a feature; `fix:` is a bug
fix; everything else is another change. Read paths too: unrelated docs or
deployment commits do not create a runtime release. Surface a breaking change
outside the package path when it actually changes that package's contract.

For automatic pre-1.0 Scheme B judgement, a breaking change bumps **minor**
(`0.Y.Z` to `0.(Y+1).0`); all other releasable work bumps **patch**. A feature
alone does not bump minor. An explicit `major`, `minor`, or `patch` overrides
the level for the selected package; `major` is the intentional escape hatch
for `1.0.0`. In a combined run, that argument applies to the runtime, while
model-stage and the initializer remain commit-judged. Explain any patch proposal containing
only non-feature/non-fix commits.

A first release normally retains the seeded `0.1.0` and finalizes its
changelog; do not manufacture `0.1.1` because the manifest already reads
`0.1.0`. If evidence requires another first version or an explicit bump is
requested, explain the choice and never silently lower a prepared version. New
versions must exceed the current manifest version except when retaining an
unpublished first version. Never propose a lower version.

Present one proposal listing every selected package, their current and new
versions, reason, tag, relevant commits with hashes, and changelog categories.
State which packages are omitted. State the fixed model-stage → runtime →
initializer order. A confirmed `--confirm` proposal authorizes the whole selected flow.

## 3. Prepare one package

Prepare and finish each package separately in the selected order.

1. Set `version` in that package's manifest to the proposed version. For a
   runtime release, run `pnpm sync:template && pnpm check:template` and
   inspect the generated diff. Keep generated template files in the **same
   runtime release commit**. The generated template runtime dependency must be
   `^<runtime version>`, a caret range, never an exact pin. Leave generated
   `minimumReleaseAge: 0`; publishing.md states when it can be reconsidered.
2. Write English release notes in
   `doc/src/content/docs/changelog/zudo-model-stage/<version>.mdx` for
   model-stage,
   `doc/src/content/docs/changelog/zudo-circuit-doc/<version>.mdx` for runtime,
   or `doc/src/content/docs/changelog/create-zudo-circuit-doc/<version>.mdx`
   for initializer. On a first `0.1.0`, finalize the existing seed in place:
   replace `Released: unreleased` (and a `Finalized by` sentence, if any) with the
   actual release date and content. If the first version changes, move the
   seed to the chosen version; do not leave a fictional 0.1.0 page. Use the
   existing frontmatter shape: `title`, `description`, `sidebar_position`,
   `pagination_next: null`. Keep `sidebar_position: 1` for the first entry;
   later pages use one greater than the highest existing position in **that
   package's** changelog directory. Add only categories with real entries.
   This page is also the GitHub Release body (`release-notes` renders it).
3. Run `pnpm doc:build` (heavy). Its changelog generator in
   `doc/zfb.config.ts` writes `packages/model-stage/CHANGELOG.md`,
   `packages/circuit-doc/CHANGELOG.md` and
   `packages/create-zudo-circuit-doc/CHANGELOG.md`. Verify the selected
   package's generated file includes the new dated entry. Inspect any other
   generated diff before staging.

## 4. Local gate and commit

Run the runbook's local gate on the prepared tree: `pnpm build` (heavy),
`pnpm typecheck`, `pnpm test`, `pnpm check:template`, `pnpm release:dry-run`;
for model-stage and the runtime also that package's `check:shape`,
`pnpm verify:pack --fixture empty` and
`pnpm verify:pack --fixture minimal` (heavy). For the initializer run
`pnpm verify:pack --fixture empty --published-runtime` (heavy): it installs the
template's runtime range from npm, so it runs only after the required runtime
is live. Do not swap in the local tarball gate. Fix failures and repeat
affected checks before commit; if the gate cannot pass, stop without a tag.

Stage only this package's manifest, changelog MDX, generated CHANGELOG, and
expected generated template changes for a runtime bump. Review the staged
diff, then:

```bash
git commit -m "chore(release): <pkg> v<version>"
git push origin main   # or open a PR when preflight's gitPush is unavailable
```

`BUMP_SHA` is the release commit **as it exists on `main`**: the pushed
commit, or the merge result after the owner merges the PR. Wait for that
commit's own push-event CI, then confirm the binding with
`node scripts/release.mjs preflight --package <p> --sha "$BUMP_SHA"`. Only
push-event runs on exactly `BUMP_SHA` count; `pull_request` runs tested a merge
tree and are listed as ignored. If CI fails, fix, commit, push, re-run the
checks that cover the fix, and replace `BUMP_SHA` with the newly verified
commit. Never tag a SHA whose CI did not pass.

## 5. Tag, publish, verify (release coordinator)

The tag is created by `.github/workflows/release-coordinator.yml` on `main`,
never by this skill. Inputs: `package`
(`model-stage`/`runtime`/`initializer`), `version`,
`sha` = `BUMP_SHA` (full 40 characters), `dry_run`, `allow_older_sha`
(leave false). publishing.md ("Release coordinator") lists every check and
action.

1. **Dry run.** Start the coordinator with `dry_run: true`:
   - API: `node scripts/release.mjs request-release --package <p> --version <v> --sha "$BUMP_SHA" --dry-run`
   - else a GitHub MCP tool such as `actions_run_trigger` with `method: run_workflow`,
     `owner: Takazudo`, `repo: zudo-circuit-doc`,
     `workflow_id: release-coordinator.yml`, `ref: main`,
     `inputs: {"package": "<p>", "version": "<v>", "sha": "<BUMP_SHA>", "dry_run": "true", "allow_older_sha": "false"}`.
     Find the run with `actions_list` (`list_workflow_runs`,
     `resource_id: release-coordinator.yml`, event `workflow_dispatch`) and
     follow it with `actions_get` (`get_workflow_run`).
   - else stop and give the owner the exact inputs for **Actions → Release
     coordinator → Run workflow**.

   The `plan` job's summary must show action `create-tag` (or a resume
   action). A refusal is a stop: report its reason. Never change `sha` to a
   newer `main` commit on your own; if `main` moved, bind the new HEAD with
   `preflight --sha` after its CI, and ask before using it.
2. **Real run.** Start it again with the same inputs and `dry_run: false`.
   This is the irreversible release boundary. The coordinator creates the
   tag with its `GITHUB_TOKEN`, dispatches the publish workflow at the tag,
   watches it, and reports npm, `trustedPublisher` and the GitHub Release.
   Read back the coordinator run and the publisher run URL. A red run is not
   evidence of absence: go to [Failure recovery](#failure-recovery).
3. Verify with `node scripts/release.mjs status --package <p> --version <v>`.
   It must show `npm: "present"`, a non-null `trustedPublisher` (null only for
   a first version the owner published by hand), a GitHub
   Release URL, and `missing: []`. Report the npm URL, the coordinator and
   publish run URLs, and the GitHub Release URL. In a combined run, start the
   next package only after this; the coordinator refuses a runtime whose
   model-stage release is incomplete and an initializer whose runtime release is
   incomplete. If a package does not reach npm, stop and report why; the later
   ones can be released afterwards with `l-release runtime` or
   `l-release initializer`.

A tag the coordinator could not create (403 or another error) is reported in
its summary with GitHub's message, the token permissions and the candidate
SHA; report those lines and the owner checks from publishing.md. Do not retry
with another credential and do not change repository settings. The owner may
tag from their own machine instead (`git tag` + `git push origin <tag>` +
`ensure-run`), as their decision.

After a package's first release is live, make a **separate docs commit** on
`main` updating the unpublished-status notice in
`doc/src/content/docs/getting-started/create-a-project.mdx` and any other
content that says a package is not published. Keep the status accurate while
another package remains unpublished. Once the initializer is live, replace
its unpublished notice with the working `pnpm create zudo-circuit-doc`
instructions. Run the relevant docs check and push the docs commit. Do this
only after publication, never in a release commit.

## Cancelling

For `l-release cancel`, identify the selected package, exact tag, and
whether it was pushed. Before a tag push, delete a mistakenly created **local
only** tag if needed (`git tag -d <tag>`). If the bump commit is still `HEAD`,
revert it as one commit (`git revert --no-edit <BUMP_SHA>`) and push `main`;
if later commits bury it, leave it and explain that a later release must
supersede the prepared version. Do not rewrite shared history.

After the coordinator (or anyone) created the tag, treat the version as potentially live. Never delete, move,
or recreate a pushed release tag. Run `status` and follow recovery. Retraction
of an already published package is an owner decision outside this skill.

## Failure recovery

After the tag exists, start every recovery with
`node scripts/release.mjs status --package <p> --version <v> --sha <BUMP_SHA>`
and act on its `missing` list using the table in publishing.md
("If a release step fails"). In short:

- `missing: ["github-release"]`: npm has it. Rerun the coordinator with the
  same inputs (it plans `dispatch-finalize`), or
  `node scripts/release.mjs dispatch --package <p> --tag <tag> --ref main`
  (finalize-only run). Never republish.
- `missing: ["publish", "github-release"]`: npm clearly lacks it. Read the
  failed run's log (`gh run view <run-id> --log-failed`), fix a transient or
  OIDC-configuration cause, then retry by rerunning the coordinator with the
  same inputs (it keeps the tag's original SHA and waits instead if an earlier
  run's publish job succeeded), or `dispatch --package <p> --tag <tag>`
  (ref = the tag). A code or workflow fix
  needs a new version. Pre-OIDC tags can only be finalized.
- Coordinator `wait`: a run is in flight or npm has not shown an accepted
  upload yet. Rerun later; never republish.
- Uncertain state (exit 3, timeout, auth error) or an inconsistent-history
  error: stop. Never dispatch on a failed query; never move, delete, or
  recreate a pushed tag.

Before a tag push, a local gate failure means fix and rerun without committing
an invalid release; a CI failure means fix, push a new commit, and verify its
SHA. If the proposed version was wrong after a bump commit but before tagging,
use [Cancelling](#cancelling) and prepare a corrected proposal.

## Report

State the outcome precisely; these are not the same thing:

- **OIDC publish:** a run whose `confirm` job passed and `status` shows a
  non-null `trustedPublisher`. Only this proves Trusted Publishing.
- **Finalize/skip:** the version already existed; the run only created or kept
  the Release.
- **Dry run** (`pnpm release:dry-run`, `dispatch --dry-run`, or a coordinator
  `dry_run: true` plan): checks only; nothing tagged or published.
- **Public read:** `registry-state`/`status` saw the version; says nothing
  about how it was published.
- **Not needed:** a package with no releasable work, with the reason.

Include the run URL(s), npm URL (`https://www.npmjs.com/package/<pkg>/v/<v>`),
GitHub Release URL, and any step skipped or blocked.
