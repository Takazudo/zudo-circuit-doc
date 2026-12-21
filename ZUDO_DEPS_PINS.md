# First-party dependency and scaffold provenance

Recorded 2026-12-21 for the zudo-doc 19.1.1 / ZFB 10.0.1 migration (ADR-029).
The frozen LED input and historical release notes retain their original pins.

| Published family | Previous lockfile version | Selected version |
| --- | --- | --- |
| `@takazudo/zfb`, `@takazudo/zfb-runtime`, `@takazudo/zfb-md-wasm` | 8.1.2 | 10.0.1 |
| `@takazudo/zudo-doc`, `@takazudo/zudo-doc-history-server`, `create-zudo-doc` | 15.0.1 | 19.1.1 |

These are the public `latest` releases used for this batch. ZFB runtime peers on
exactly 10.0.1. The CLI requires slugify 10.0.1 and optionally installs the matching
native carrier on each platform. The root release-age exception is specifically
`@takazudo/zfb-slugify@10.0.1`. zudo-doc peers on ZFB ^10.0.1 and zod ^4.3.6.
The hosts also use its WASM, history ^19.0.0 and diff ^8 || ^9 peers. KaTeX,
the design-token panel, and MCP remain disabled. Workspace specs and the old
initializer test fixture's ^0.1.0 references keep their existing meaning.

## create-zudo-doc scaffold

- repo: `zudolab/zudo-doc`
- source: `packages/create-zudo-doc/templates/base/` and
  `packages/create-zudo-doc/src/scaffold.ts` (feature composition)
- pinned: `b0f0fb050e16a83dac27368819f80029cb735ed2` (verified npm gitHead of create-zudo-doc@19.1.1)
- package: `create-zudo-doc@19.1.1`
- integrity: `sha512-+Yc8hjAal/akL7nH0lPKRvHayBGi3GvfvxWYKGET5TOuz6z/rfOLjBlEhnl3+Z68DUflnUegYbLmN4ycg7Nh2w==`
- updated: 2026-12-21
- files: the canonical `examples/empty/doc/` host glue; generated initializer
  template; corresponding minimal, repository-doc and LED hosts
- sync: generate a scratch reference with `generateUpstreamScaffold()`, reconcile
  local additions, then run `pnpm sync:template`, `pnpm check:upstream-scaffold`
  and `pnpm check:template`
- notes: retain the eleven default features, explicit role of the host-owned
  docs route, `DocHistoryBoundary`, circuit stylesheet after feature CSS,
  the six direct circuit MDX bindings, and the islands import and seed.
  Keep Graphite, host navigation, source and history exclusions, and strict links.
  The host TypeScript ^7.0.2 pin stays as create-zudo-doc 19.1.1 generates; the monorepo toolchain uses TypeScript 7.1.2.
  create-zudo-doc 19.1.1 still generates TypeScript ^7.0.2 even though the
  zudo-doc 19.1.1 changelog names a ^7.1.2 floor.
  Preserve Node 26.15.0, pnpm 11.5.2, `allowBuilds: esbuild: true` and the generated
  `minimumReleaseAge: 0` policy in the publishing runbook.
  create-zudo-doc 19 no longer emits `.npmrc`; pnpm settings live in the generated
  `pnpm-workspace.yaml`, including `trustPolicyExclude` for `@takazudo/*`. This
  template keeps pnpm 11.5.2 with trustPolicy off, so that exclusion is omitted.

## Published upgrade impact

- ZFB 10.0.1 (tag and gitHead `c7e16103064266eb0efacfed7afc2e69b9b8ef4b`)
  writes static output under decoded UTF-8 paths. Route URLs, `route_key`, and
  generated links keep the canonical percent-encoded form. Rebuild after
  upgrading. `@takazudo/zfb-runtime@10.0.1` requires `@takazudo/zfb` 10.0.1
  exactly. The WASM artifacts retain their public entry points.
- zudo-doc 16 raises the Node floor to 26.13.1 and later 17.0.2 to 26.15.0.
  Version 17 removes public `routes-src` imports. Version 18 changes the
  automatic logo and favicon glyphs. Version 19 requires ZFB ^10.0.0 and
  history-server ^19.0.0. The published zudo-doc 19.1.1 tarball integrity is
  `sha512-Q++xcDSCkdpa0sc+Dxyit0oq6VO1mhpEwkY+tyN9x+hUZ/C2FXrQvbHxhM4L8KqW8kcLH83wfM7wDIamUl/BCA==`.
  npm did not publish a gitHead for zudo-doc or history-server 19.1.1.
- history-server 19.1.1 requires Node `>=26.15.0`. Integrity:
  `sha512-sMjDu4QmUw0Ucg29GG/CZg7w3m86A/ajx944MWM63QWxb47jLln2809JT5ALGHMSycsQoJllFzS15pTUjyTGew==`.
- create-zudo-doc 19.1.1 generates `engines.node: ">=26.15.0"`, zudo-doc
  `^19.1.1`, TypeScript `^7.0.2` and `@types/node` `^22.0.0`. This project
  exact-pins the compatible ZFB 10.0.1 family. The generated index route, link
  checker, TypeScript config, and Wind CSS import chain remain aligned with
  upstream apart from the ADR-015/ADR-016 additions.

Previous update (15.0.1 / 8.1.2, ADR-028):

- Recorded 2026-12-01. create-zudo-doc 15.0.1 gitHead
  `0dc02bad4c448444e52fc83734627150ff2b2edf`. ZFB 8.1.2 gitHead
  `51d622e060948a7c48a1adca41a28b5153f0b1ec`.
- ZFB 8.1.2 replaces the global content snapshot with a context-bound content
  view while retaining Rolldown and zudo-react.
- zudo-doc 14 replaces the Claude and Codex resource generators with
  `docSources` mounts and a source watcher. Version 15 moves route rendering to
  `createChromeLoader`, async paths and `getDocPageStaticProps`.
- Node stayed on 24 LTS for that family.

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
