# Changelog

All notable changes to `@takazudo/zudo-circuit-doc` are documented in this file.

The format is based on Keep a Changelog, and release notes are generated from the changelog MDX pages.

## [0.7.1] - 2026-12-27

## Fixes

- The component catalog and record pages now label manual fit as declared
  and explain that the inventory leaves placements unverified against the
  schematic and assembled board. Generator-backed pages describe planned
  placements. Regenerate your documentation to update existing pages.

## [0.7.0] - 2026-12-27

## Breaking changes

- The runtime raises its peer requirements from `@takazudo/zudo-doc` `^19.1.1`
  and `@takazudo/zfb` `^10.0.1` to `^19.3.1` and `^10.2.0`, respectively.
  Hosts pinned to the earlier versions should keep runtime `^0.6.0` until
  they can upgrade. That range excludes 0.7.0.
- Generation rejects integration rule and calculation IDs reserved by the
  documentation shell. If generation reports a collision, rename the
  conflicting ID and update its references.

## Migration

1. Set `@takazudo/zudo-doc` and `@takazudo/zudo-doc-history-server` to
   `19.3.1`. Set `@takazudo/zfb`, `@takazudo/zfb-runtime` and
   `@takazudo/zfb-md-wasm` to `10.2.0`.
2. Change `@takazudo/zudo-circuit-doc` to `^0.7.0` in the project and
   documentation manifests. Run `pnpm install` to update the lockfile.
3. Run `pnpm build` to regenerate the component pages, then run
   `pnpm check` and `pnpm check:site` to verify the project and built site.

## Added

- Authored MDX pages can use `ModelStage` for interactive 3D previews with layers,
  sections and scenes. The runtime includes `@takazudo/zudo-model-stage` `^0.2.0`
  and exposes the component through `./ui` and `./mdx-extras`.

## Fixes

- Catalog and landing pages no longer promise links to raw evidence bundles
  when agent resources are disabled or the owner is unavailable.
- Integration rule and calculation links now target unique evidence markers.
- Publication scans accept record paths with or without a trailing slash.
  URLs that mention the record only in a query or fragment no longer count.
- A delayed close event no longer dismisses a reopened preview. Closing an
  enlarged preview returns keyboard focus to its trigger.

## [0.6.0] - 2026-12-21

This release updates the host architecture in [#190](https://github.com/Takazudo/zudo-circuit-doc/pull/190).
Follow the host migration guide
when upgrading an existing project.

## Breaking changes

- Require Node `>=26.15.0`, zudo-doc `^19.1.1`, and ZFB `^10.0.1`. Upgrade the
  matching history server, ZFB runtime, and Markdown WASM package together.
- A host still on zudo-doc 15 does not satisfy the new peer floors. Keep
  runtime 0.5 with the 15.0.1 / 8.1.2 family until the host is migrated.

## Fixes

- Drive the zudo-doc 19 appearance dialog in the browser smoke check.
- Attribute Three.js 0.187 OrbitControls document listeners in the delayed
  model-load cleanup check.
- Unmount enlarged preview media when a later dialog close skips the `close`
  event after Escape ([#192](https://github.com/Takazudo/zudo-circuit-doc/pull/192)).

## [0.5.0] - 2026-12-01

This release updates the host architecture in [#183](https://github.com/Takazudo/zudo-circuit-doc/pull/183).
Follow the host migration guide
when upgrading an existing project.

## Breaking changes

- Require zudo-doc `^15.0.1` and ZFB `^8.1.2`. Upgrade the matching history
  server, ZFB runtime and Markdown WASM package together.
- Migrate the host route to the asynchronous ZFB content view and the old
  Claude resource settings to `docSources`. Generated Claude skill links
  now start with `/docs/claude/skills/`.

## Fixes

- Verify that the supported search emitter keeps adjacent public table cells
  distinct at the default and explicit 3,000-character search body limits
  ([#164](https://github.com/Takazudo/zudo-circuit-doc/issues/164)).
- Scan island props in the HTML forms emitted by the new host. Preserve
  the publication checks and strict link coverage.

## [0.4.0] - 2026-11-12

Version 0.4.0 moves the runtime onto the published zudo-doc 10.0.3 / ZFB 6.0.1 family, following
[#174](https://github.com/Takazudo/zudo-circuit-doc/pull/174). Hosts must upgrade together with the
runtime; see the 0.3 to 0.4 migration recipe.

## Breaking changes

- Require the zudo-doc 10.0.3 / ZFB 6.0.1 host family through runtime peer floors `^10.0.3` /
  `^6.0.1`. Projects that are not ready to migrate their host should stay on runtime `^0.3.0`
  with zudo-doc 9.1.x / ZFB 5.2.2.

## Other changes

- Develop and test the runtime against zudo-doc 10.0.3, history-server 10.0.3 and ZFB 6.0.1. The
  public API and the Node 24 LTS requirement are unchanged from [0.3.1](#031---2026-11-12).

## [0.3.1] - 2026-11-12

Version 0.3.1 changes how the runtime is published, not what it does. The public API, peer
floors (`^9.1.3` / `^5.2.2`) and Node 24 LTS requirement are unchanged from
[0.3.0](#030---2026-11-06).

## Other changes

- Publish from the tag-triggered GitHub Actions workflow through npm Trusted Publishing (GitHub
  OIDC). No npm token is stored, and the package carries npm provenance that links the tarball to
  its release tag and commit.
- Develop and test the runtime against zudo-doc 9.1.4, the version that
  create-zudo-circuit-doc 0.2.1 generates.

## [0.3.0] - 2026-11-06

Version 0.3.0 moves the runtime onto the published zudo-doc 9.1.3 / ZFB 5.2.2 family, following
the [#156](https://github.com/Takazudo/zudo-circuit-doc/pull/156) migration. Hosts must upgrade
together with the runtime; see the
existing-consumer migration recipe.

## Breaking changes

- Require Node 24 LTS (`>=24 <25`), matching zudo-doc 7 and later. Node 22 and 25 are unsupported.
- Require the zudo-doc 9.1.3 / ZFB 5.2.2 host family through runtime peer floors `^9.1.3` /
  `^5.2.2`. Projects that are not ready to migrate their host should stay on runtime `^0.2.0` with
  zudo-doc 5 / ZFB 2.

## Other changes

- Port the public UI and islands to zudo-react with activation-owned viewer disposal.
- Validate migrated islands and packed-host behavior under strict packed-consumer types, build,
  browser, and fixture verification.

## [0.2.0] - 2026-10-02

Version 0.2.0 widens exported reference and descriptor types for optional documents and 3D models.
Projects using those types may need to handle `null` values. The reviewed document-kind union also
adds `source-record`.

## Features

- Publish a selected record with an explicit reviewed `documentExceptions` reason when no public
  document exists. A footprint with no declared model is published as footprint-only; a declared
  but broken asset still fails validation.
- Allow custom publication matrices to deny owner-skill fields and package membership while keeping
  the default preset output unchanged.
- Add opt-in per-placement fit, board-scoped generator specs, and a finite reviewed list for deriving
  generator MPNs from values.
- Validate audited replacement candidates in owner bundles while excluding them from fitted
  placements, CAD binding, and public selection. Cross-partition references fail.
- Add explicitly declared, provenance-checked canonical footprint hash exemptions for SITE scans.
  OWNED scans retain the full canary set.

## Bug Fixes

- Keep headless Chrome foregrounded during browser smoke checks and contain long model captions on
  narrow screens.
- Exclude generated component pages from the authored-content subtraction corpus using the
  configured generated-content path.

## [0.1.0] - 2026-09-27

Initial release of `@takazudo/zudo-circuit-doc`, the runtime for evidence-first circuit-development
projects. It adds a structured component evidence model, documentation rendering and preview
components, a project CLI, and a Python validator for canonical evidence records.

## Features

- `circuit.config.ts` contract with types, a strict validator, a loader, and project path
  resolution, exported from `@takazudo/zudo-circuit-doc/config`.
- Component-docs core and render pipeline with site conventions, render options, and truthful
  zero-state copy (view-model version 2).
- Evidence provider with injected project paths, an adapter factory, and a CAD reference contract
  stored as a project-owned package lock.
- zudo-doc integration: UI components, islands, MDX extras, and `styles.css`.
- Unified `zudo-circuit-doc` CLI covering validation, config-driven footprint preview generation and
  freshness checks, post-build publication checks, and a CDP browser smoke check (`check-browser`).
- Python validator package (`circuit_evidence`, `circuit_validate`, standard library only) with a
  generic manual inventory profile, CAD pin-asset and integration checks, and placeholder-leak
  detection, discovered and version-gated by the JS runner.
- Post-build publication checks: scanner policy, public-scope enforcement, and a built-output
  reference checker.
- Explicit `docs.generatedNotice` config and an exported `DEFAULT_PREVIEW_RENDERER`.

## Bug Fixes

- Pin names and units that contain MDX delimiters are published as escaped text.
- KiCad 9 multi-line model transforms are read correctly; STEP models are optional for generation,
  while WRL stays required, and material-only DEF/USE is allowed in published WRLs.
- CAD footprint and model roots that escape the project are rejected early.
- Package-less record pages are verified truthfully by the built-output checker.
- The validator reports owner-directory set differences and same-run placeholders clearly.
