# ZUDO_DEPS_PINS

Provenance for artifacts vendored or generated from first-party (Takazudo/zudolab) upstreams.
Updated by `/dev-bump-zudo-deps` on every sync — keep `pinned:` accurate.

## create-zudo-doc

- repo: zudolab/zudo-doc
- what: doc-site host scaffold, copied with the `doc/` host-glue lines (chrome bindings import,
  islands seed import, `@takazudo/zudo-circuit-doc/styles.css` import) layered on top — see
  `circuit/WORKFLOW.md` and this project's own `zfb.config.ts`/`chrome-bindings.tsx` for what was
  added beyond the scaffold
- files: `doc/pages/docs/[[...slug]].tsx`, `doc/pages/index.tsx`, `doc/tsconfig.json`,
  `doc/src/styles/global.css` (the Wind CSS import chain; the `:root` override slot is empty
  by design), `doc/scripts/check-links.js`
- source: `packages/create-zudo-doc/templates/base/{pages/docs/[[...slug]].tsx,pages/index.tsx,tsconfig.json,src/styles/global.css,scripts/check-links.js}`
  (the pinned `create-zudo-doc@19.3.1` output, generated from published bytes and re-derived by the zudo-circuit-doc monorepo's upstream-scaffold parity check)
- track: releases
- pinned: 6f88e7ef8561109a99a3a8340de627f79868f8ed (create-zudo-doc@19.3.1 npm gitHead)
- updated: 2026-12-26
- sync: run `create-zudo-doc@19.3.1` into a scratch dir and diff its project output against the
  files listed above; `/dev-bump-zudo-deps` performs the upstream-scaffold parity check (#24) the
  same way
- notes: `doc/scripts/check-links.js` is byte-identical to upstream — it resolves paths from
  `process.cwd()`, so this project's root `check:site` script invokes doc's own `check:links`
  script with pnpm's `--dir doc` flag (cwd becomes `doc/`) rather than pointing `node` at the
  script's path from the project root, to keep the vendored file unmodified.
  `doc/pages/docs/[[...slug]].tsx` carries one added line beyond the upstream docHistory-patched
  stub (which now uses `createChromeLoader` and context-bound content): `import "../lib/_circuit-doc-islands";` (ADR-016). `doc/src/styles/global.css` has one
  added `@import "@takazudo/zudo-circuit-doc/styles.css";` line after the upstream
  `@takazudo/zudo-doc/features.css` import (ADR-015). Re-apply both after any re-copy.

## zfb family (registry-pinned, not vendored)

- repo: Takazudo/zudo-front-builder
- what: `@takazudo/zfb`, `@takazudo/zfb-runtime`, `@takazudo/zfb-md-wasm` — exact-pinned
  `dependencies` in `doc/package.json` (ADR-003), not a file copy; `/dev-bump-zudo-deps`'s
  registry-dep resolver already tracks these. This entry exists only so a `ZUDO_DEPS_PINS.md`
  sweep surfaces the aligned engine family instead of silently skipping it.
- files: `doc/package.json`
- source: n/a (registry release, not a vendored file copy)
- track: releases
- pinned: 7987a0f144005cfa8093beb65595a8c2c8fb489c (v10.2.0)
- updated: 2026-12-26
- sync: bump `doc/package.json` (registry dep edit), not a file sync
- notes: keep the three engine packages aligned. zudo-doc/history-server/create-zudo-doc are
  each published at 19.3.1. Runtime peers are ^19.3.1 / ^10.2.0; integration requires strict packed-consumer
  registration, unchanged LED publication scans and browser checks. Node 26 LTS
  (>=26.15.0) is required by zudo-doc 19; keep pnpm 11.5.2; the doc host pins TypeScript ^7.0.2 as create-zudo-doc 19 generates.
