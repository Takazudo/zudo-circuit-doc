# First-party dependency and scaffold provenance

Recorded 2026-12-01 for the zudo-doc 15.0.1 / ZFB 8.1.2 migration (ADR-028).
The frozen LED input and historical release notes retain their original pins.

| Published family | Previous lockfile version | Selected version |
| --- | --- | --- |
| `@takazudo/zfb`, `@takazudo/zfb-runtime`, `@takazudo/zfb-md-wasm` | 6.0.1 | 8.1.2 |
| `@takazudo/zudo-doc`, `@takazudo/zudo-doc-history-server`, `create-zudo-doc` | 10.0.3 | 15.0.1 |

These are the public `latest` releases used for this batch. ZFB runtime peers on
exactly 8.1.2. The CLI requires slugify 8.1.2 and optionally installs the matching
native carrier on each platform. The root release-age exception is specifically
`@takazudo/zfb-slugify@8.1.2`. zudo-doc peers on ZFB ^8.1.0 and zod ^4.3.6.
The hosts also use its WASM, history ^15.0.0 and diff ^8 || ^9 peers. KaTeX,
the design-token panel, and MCP remain disabled. Workspace specs and the old
initializer test fixture's ^0.1.0 references keep their existing meaning.

## create-zudo-doc scaffold

- repo: `zudolab/zudo-doc`
- source: `packages/create-zudo-doc/templates/base/` and
  `packages/create-zudo-doc/src/scaffold.ts` (feature composition)
- pinned: `0dc02bad4c448444e52fc83734627150ff2b2edf` (verified npm gitHead and peeled v15.0.1)
- package: `create-zudo-doc@15.0.1`
- integrity: `sha512-AqKwnVmxSd4C9RVUZ5hmjhDKX85pt8O0gr9acvqtIlXJGI3+SYya8j1VOv5ElI+T9q915QZwRtejT+S9Z9FPgw==`
- updated: 2026-12-01
- files: the canonical `examples/empty/doc/` host glue; generated initializer
  template; corresponding minimal, repository-doc and LED hosts
- sync: generate a scratch reference with `generateUpstreamScaffold()`, reconcile
  local additions, then run `pnpm sync:template`, `pnpm check:upstream-scaffold`
  and `pnpm check:template`
- notes: retain the eleven default features, explicit role of the host-owned
  docs route, `DocHistoryBoundary`, circuit stylesheet after feature CSS,
  the six direct circuit MDX bindings, and the islands import and seed.
  Keep Graphite, host navigation, source and history exclusions, and strict links.
  The host TypeScript ^7.0.2 pin stays separate from the monorepo's TypeScript 5.9.
  Preserve Node 24, pnpm 11.5.2, `allowBuilds: esbuild: true` and the generated
  `minimumReleaseAge: 0` policy in the publishing runbook.

## Published upgrade impact

- ZFB 8.1.2 (tag and gitHead `51d622e060948a7c48a1adca41a28b5153f0b1ec`)
  replaces the global content snapshot with a context-bound content view while
  retaining Rolldown and zudo-react. The runtime uses the matching CLI's content
  protocol and carries the client router and island hydration. The WASM
  artifacts were rebuilt and retain their public entry points.
- zudo-doc 14 replaces the Claude and Codex resource generators with
  `docSources` mounts and a source watcher. Version 15 moves route rendering to
  `createChromeLoader`, async paths and `getDocPageStaticProps`. The route reads
  metadata and prepares content through ZFB's request context. The published
  zudo-doc and history-server 15.0.1 tags peel to the scaffold source revision.
- The 15.0.1 history-server tarball diff changes its changelog and manifest,
  including a Node 24 floor, and this project already runs Node 24.
- create-zudo-doc 15.0.1 changes the generated route and source scaffolding.
  This project exact-pins the compatible ZFB 8.1.2 instead of the generator's
  8.1.0 default. The generated index route, link checker, TypeScript config, and
  Wind CSS import chain remain aligned with upstream.

Previous update (9.1.3 -> 9.1.4, Graphite adoption):

- zudo-doc 9.1.3 -> 9.1.4 and history-server 9.1.3 -> 9.1.4 change only their version and
  changelog (published tarball diff).
- create-zudo-doc 9.1.3 -> 9.1.4 hardens the generated `setup-doc-skill.sh` for linked and
  bare-main worktrees and raises its generated pins to ^9.1.4. That script is not vendored
  here; the upstream parity check passes with no host-file edits.
- Theme: every host and the generated template move from Classic (`themePack: "default"`) to
  Graphite, zudo-doc 9's default look (ADR-026).

Previous update (9.1.0 -> 9.1.3, ZFB 5.1.5 -> 5.2.2):

- zudo-doc 9.1.0 -> 9.1.3: 9.1.1 fixes a 9.1.0 regression so a `categoryMatch` value owns
  `foo`, `foo/...` and `foo-*` again (still not `foo2`); 9.1.2 and 9.1.3 only raise the ZFB
  peer floors to ^5.2.0 and ^5.2.2. The tarball diff touches only nav-scope/sidebar matching,
  config assertions, README, changelog and manifest.
- history-server 9.1.0 -> 9.1.3 changes only its version and changelog.
- create-zudo-doc 9.1.0 -> 9.1.3 adds `AUTHORING.md`/`AGENTS.md`/README pointers to the
  generated CLAUDE.md, appends the MCP deployment section to the base README instead of
  replacing it, updates `scripts/setup-doc-skill.sh` and the writing skill, and raises its
  generated zudo-doc pin to ^9.1.3. None of the vendored scaffold files change; the upstream
  parity check passes with no host-file edits.
- ZFB 5.1.5 -> 5.2.2 (5.2.0, 5.2.2): the `zfb` tarball changes only manifests (platform
  binaries carry the engine); `zfb-runtime` changes only `dist/client-router/{router,prefetch}.js`
  (native link targets incl. document base targets, form actions and SVG/xlink URLs resolved
  against the document base, browser-equivalent form submission, cancelling obsolete
  navigation on Back); md-wasm ships rebuilt WASM with unchanged exports. The ZFB GitHub
  changelog was not reachable from the updating session; these notes come from the published
  tarball diff and zudo-doc's changelog.
- Published tarball diffs are the primary consumer evidence; no upstream checkout was
  installed or built.

Local implementation and verification do not authorize publication. After separate
release approval: runtime publication/approval, the existing `--published-runtime`
gate, then initializer publication/approval. A future push to main automatically
builds/deploys the documentation site; no workflow is dispatched by this update.
