# Architecture Decisions

ADR-001 through ADR-020 for the Circuit Doc v0.1 epic, with rationale, rejected alternatives and owning issues.

If an implementing issue needs to deviate from the decision recorded here, it updates this
page in the same PR — this record follows the code, it does not trail it.

These 20 ADRs were made during planning for the
[Circuit Doc v0.1 epic](https://github.com/Takazudo/zudo-circuit-doc/issues/1) and are binding
for every sub-issue unless a later ADR on this page supersedes one. All are **Accepted**.

## ADR-001 — Monorepo layout

**Status:** Accepted

**Context:** The runtime, the initializer, the pinned LED regression corpus, two example
projects and this project's own documentation site all need to iterate together during
extraction, but only some of them should ever be published.

**Decision:** The monorepo contains `packages/circuit-doc` (`@takazudo/zudo-circuit-doc`),
`packages/create-zudo-circuit-doc`, `examples/empty` (the template source of truth),
`examples/minimal` (a real one-part portability fixture), `fixtures/led` (a pinned regression
corpus) and `doc/` (this project's own zudo-doc site). The `examples/*` and `doc/` directories
are workspace members that use `workspace:*`.

**Rejected alternative:** A zudo-sg-style out-of-workspace `file:.tarball` fixture. It makes
in-repo iteration slow; the packed consumer outside the monorepo (see the
[extraction baseline's empty-consumer test](./extraction-baseline.md#planned-empty-consumer-test))
is the portability proof instead.

**Consequences / PR-time review target:** The workspace globs and unique package names.

**Owning issue:** [#2](https://github.com/Takazudo/zudo-circuit-doc/issues/2)

## ADR-002 — Fixture-derived template

**Status:** Accepted

**Context:** `examples/empty` needs to be both a buildable workspace member (for fast
iteration) and the literal source of the generated project template.

**Decision:** zudo-doc composition uses a fixture-derived template: `examples/empty` is synced
into `templates/default`. A dev-time upstream parity check diffs the upstream-owned host files
against `createZudoDoc()` output from the pinned `create-zudo-doc@8.0.0`.

**Rejected alternative:** Calling `create-zudo-doc` at user runtime. It needs `chdir`, has no
staging, swallows install failures, and skips nested `pnpm-workspace.yaml`.

**Consequences / PR-time review target:** The drift check output.

**Owning issue:** [#24](https://github.com/Takazudo/zudo-circuit-doc/issues/24)

## ADR-003 — Version family

**Status:** Accepted

**Context:** LED (zfb 2.20.2), zudo-sg (zfb 2.20.3) and zudo-doc HEAD (zfb 2.21.0) all pin
slightly different dependency families, and the validator's declared `>=3.12` Python floor was
only ever a CI-parity pin (the measured floor is 3.9, see the
[extraction baseline](./extraction-baseline.md#toolchain)).

**Decision:** The current family is zudo-doc/history-server/create-zudo-doc 19.3.1,
with aligned zfb/runtime/md-wasm 10.2.0. ADR-021 through ADR-031 record the earlier migrations; ADR-032 records this update.
The historical 2.20.3 fallback is retired. Retain pnpm 11.5.2 and Python >=3.10; Node follows the upstream 26 LTS contract (>=26.15.0). Generated-project pnpm settings live only in
root `pnpm-workspace.yaml` — there are no `.npmrc` files, because `pnpm pack` drops them and
pnpm only reads them at the workspace root. The file sets `minimumReleaseAge: 0` (a known
trade-off, to revisit at publish time in [#34](https://github.com/Takazudo/zudo-circuit-doc/issues/34)),
`allowBuilds.esbuild`, and any required `trustPolicyExclude`. pnpm 11 ignores the package.json
`"pnpm"` field.

**Rejected alternative:** Mixed pins across LED, zudo-sg and zudo-doc HEAD.

**Consequences / PR-time review target:** The single recorded family in `ZUDO_DEPS_PINS.md`.

**Owning issue:** [#2](https://github.com/Takazudo/zudo-circuit-doc/issues/2)

## ADR-004 — Runtime package build (tsc emit)

**Status:** Accepted

**Context:** Node refuses type stripping for any `.ts` file under `node_modules`
(`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`, verified on Node 24.13.1), so the runtime
package cannot ship `.ts` sources for anything Node executes. LED's engine carries 313 relative
`.ts` import specifiers.

**Decision:** The runtime package is built with `tsc` emit using
`rewriteRelativeImportExtensions`. Sources keep LED's `.ts` specifiers, so the code stays
near-verbatim and tests run via `node --experimental-strip-types --test`. Emit is per-file, so
`"use client"` survives on island files. The output directory is `lib/`, not `dist/` — zfb
2.21.0's workspace-package staging hard-prunes any directory named `dist` from workspace
packages ([zudo-front-builder#3154](https://github.com/Takazudo/zudo-front-builder/issues/3154)).

**Rejected alternative:** `tsup bundle:false` — it does not rewrite the 313 `.ts` specifiers.

**Consequences / PR-time review target:** The shape-check output: no `.ts` imports in `lib/`,
and island files start with `"use client"`.

**Owning issues:** [#5](https://github.com/Takazudo/zudo-circuit-doc/issues/5),
[#13](https://github.com/Takazudo/zudo-circuit-doc/issues/13)

## ADR-005 — `circuit.config.ts` contract

**Status:** Accepted

**Context:** The config file must load in places where the package may not be resolvable yet
(fixtures, temp dirs, before install), and must work under native Node type stripping with no
bundler.

**Decision:** `circuit.config.ts` sits at the project root. Its canonical form is
`import type { CircuitConfig } from "@takazudo/zudo-circuit-doc/config"; export default { … } satisfies CircuitConfig;`.
The type-only import strips cleanly, so the file loads even where the package cannot be
resolved. `defineCircuitConfig()` also exists, but is optional. The CLI loads the config by
dynamic import, relying on native type stripping, and re-imports with a cache-busting query in
watch mode. A generated root `package.json` has `"type": "module"`. Every path is resolved
relative to the config file's directory, and paths that escape it are rejected. `zfb.config.ts`
stays independent.

**Rejected alternative:** A `.mjs` config (the zudo-sg precedent) or a bundler loader.

**Consequences / PR-time review target:** The loader error messages.

**Owning issue:** [#9](https://github.com/Takazudo/zudo-circuit-doc/issues/9)

## ADR-006 — Evidence storage layout

**Status:** Accepted

**Context:** LED's evidence records already live under `.claude/skills/component-*`, agent-
discoverable and validated by the Python contract. The seed forbids combining a storage
migration with the extraction itself.

**Decision:** Evidence stays in the v1 layout under a configurable `.claude/skills/`: owner
bundles `component-*`, plus `component-spec-audit` and `circuit-spec-integration`.
`circuit/WORKFLOW.md` is the canonical agent entry, and `CLAUDE.md`/`AGENTS.md` are thin
pointers. The evidence JSON is never duplicated into another tool directory.

**Rejected alternative:** A neutral `circuit/evidence/` directory.

**Owning issue:** [#8](https://github.com/Takazudo/zudo-circuit-doc/issues/8)

## ADR-007 — Python validator packaging and transport

**Status:** Accepted

**Context:** The canonical validator must run from inside an installed npm tarball, never
against a fixed project path (concurrent watch/check would race, and the LED fixture tree is
hash-locked), and must not write bytecode into the pnpm store.

**Decision:** The canonical validator is a Python stdlib package inside the npm tarball
(`packages/circuit-doc/python/`), split into generic contract, inventory providers, integration,
data-driven project policy and CLI. JS writes the resolved-config JSON to a unique temp file
(`mkdtemp` under the OS temp directory, removed afterwards) or pipes it on stdin (`--config -`).
Python runs as `python3 -B circuit_validate.py --config <json>` with
`PYTHONDONTWRITEBYTECODE=1`. The interpreter can be overridden with `CIRCUIT_DOC_PYTHON`. The
generic seeded self-test (mutation and golden fixtures) ships as package data and runs on every
validate, as upstream does. There is no weaker TS re-implementation.

**Rejected alternative:** Copying `validate.py` into every project.

**Consequences / PR-time review target:** Python resource discovery from a packed consumer.

**Owning issues:** [#6](https://github.com/Takazudo/zudo-circuit-doc/issues/6),
[#16](https://github.com/Takazudo/zudo-circuit-doc/issues/16)

## ADR-008 — NOT APPLICABLE never blocks

**Status:** Accepted

**Context:** `validate.py:563-566` (`fact_blocks_domain`) currently blocks a NOT APPLICABLE fact
that sits on an unavailable source, contradicting the frozen `contract.md:9` prose and the
schema's own comment. This is confirmed and reproduced — see the
[extraction baseline's findings table](./extraction-baseline.md#pre-existing-findings). Fixing
it is measured corpus-neutral: no LED coverage entry references a NOT APPLICABLE fact on an
unavailable source.

**Decision:** The code is aligned to the frozen `contract.md:9` and schema prose. The change is
corpus-neutral (measured), and regression tests cover both directions.

**Rejected alternative:** Amending the frozen prose to match the code.

**Owning issue:** [#6](https://github.com/Takazudo/zudo-circuit-doc/issues/6)

## ADR-009 — Resolver: manufacturer narrowing before rejection

**Status:** Accepted

**Context:** `resolve_identities` (`validate.py:317`) rejects more than one MPN match before
manufacturer narrowing runs (`:374-381`), so `Vishay SS26` and `Rectron SS26` are both
unresolvable even though they are unambiguous once the manufacturer alias is applied. A
prototype fix is measured corpus-neutral for LED.

**Decision:** Manufacturer qualification is applied before multi-candidate rejection. An
ambiguous bare MPN is still refused, and `validate_routing` is aware of duplicate MPNs. This is
corpus-neutral (measured).

**Owning issue:** [#6](https://github.com/Takazudo/zudo-circuit-doc/issues/6)

## ADR-010 — Two inventory profiles

**Status:** Accepted

**Context:** LED's inventory logic hard-codes LCSC as the identity key and silently falls back
to three hardcoded board specs (`validate.py:192-198`, the `specs or (...)` bug — see the
[extraction baseline](./extraction-baseline.md#pre-existing-findings)) even when the caller
passes no specs at all. A generic project has neither LCSC parts nor a generator spec by
default.

**Decision:** There are two inventory profiles:

- **generic-v1** (`inventoryProvider.kind: "manual"`): `lcsc` key present but `""` allowed;
  identity = unique `line_id` + unique (manufacturer, complete MPN); optional
  `suppliers: [{supplier, order_code}]`, display only; placements may be `[]` and are declared,
  not verified. The CLI prints a `SCOPE:` line.
- **led-generator-v1**: specs come explicitly from config, board names from the spec's
  `PROJECT_NAME`, and the `specs or (...)` fallback is removed.

`inventory.json` stays byte-identical for LED. Generic pin-asset rule: each pin map declares a
symbol and a footprint, both must exist in the configured `cad.symbolLibraries`/footprint dirs,
and symbol pins must equal footprint pads. When CAD is disabled, the check is SKIPPED with a
line. led-generator-v1 additionally keeps the generator symbol/footprint parity.
The TypeScript projection accepts `lcsc: ""` for any line and the catalog then omits its
Orderable ID row; the Python led-generator-v1 provider still enforces a C-number ([#25](https://github.com/Takazudo/zudo-circuit-doc/issues/25)).

**Rejected alternative:** An LCSC-only product limit.

**Consequences / PR-time review target:** The wording of the `SCOPE:` line.

**Owning issues:** [#12](https://github.com/Takazudo/zudo-circuit-doc/issues/12),
[#17](https://github.com/Takazudo/zudo-circuit-doc/issues/17)

## ADR-011 — Neutral generated-page marker

**Status:** Accepted

**Context:** `isGeneratedContents` recognizes ownership of a generated file only by exact
marker text, and that text currently embeds `doc/component-docs` and a lamp-specific pnpm
command. `VIEW_MODEL_VERSION` is pinned to the literal type `1` in the upstream code.

**Decision:** The generated-page marker becomes neutral:
`# GENERATED by @takazudo/zudo-circuit-doc — do not edit; run \`zudo-circuit-doc generate\``.
The marker is a pipeline option, and `isGeneratedContents` also accepts the legacy LED marker.
The LED fixture config sets the legacy marker, so its goldens stay byte-identical.
`VIEW_MODEL_VERSION` becomes **2** in [#18](https://github.com/Takazudo/zudo-circuit-doc/issues/18),
before any example or fixture output is committed, so no committed preflight goes stale.
[#21](https://github.com/Takazudo/zudo-circuit-doc/issues/21) proves the only LED golden
difference is `viewModelVersion`.

**Rejected alternative:** Normalizing line 2 in golden comparisons, which weakens the check.

**Consequences / PR-time review target:** `fixtures/led/EXPECTED-CHANGES.md`.

**Owning issue:** [#10](https://github.com/Takazudo/zudo-circuit-doc/issues/10)

## ADR-012 — Expected package count as a reviewed publication lock

**Status:** Accepted

**Context:** LED hard-codes "exactly 25 packages" in three places
(`references.ts:93`, `model-assets.ts:37`, the footprint check/generate gates), none of which
allow zero — a genuine empty project fails all three.

**Decision:** The expected package count lives in `selection.json` as `expect.packages`, a
reviewed publication lock, and 0 is allowed. It is a gate only and is never serialized into the
preflight report; upstream `PreflightReport` never echoes `expect`, so the LED goldens stay
byte-identical. `cad.enabled` is a capability flag. A selected PCB record while CAD is disabled
is an explicit error, never a silent skip.
Declared-zero exception ([#25](https://github.com/Takazudo/zudo-circuit-doc/issues/25)): with
CAD disabled **and** `expect.packages: 0`, a selected PCB record resolves no package and its page
visibly states that no footprint or 3D model is published; `expect.packages` undefined or above
0 keeps the error.

**Rejected alternative:** A separate CAD count field.

**Owning issue:** [#15](https://github.com/Takazudo/zudo-circuit-doc/issues/15)

## ADR-013 — `fixtures/led` layout and STEP materialization

**Status:** Accepted

**Context:** The full LED footprint/STEP corpus is 46 MB of third-party CAD data, and every LED
generate/check path needs STEP (`references.ts:187`), but committing 46 MB of third-party CAD
to public history is not reversible the way a materialization script is.

**Decision:** `fixtures/led` is organized as follows: `upstream/` holds the pinned bytes of the
verified subset (evidence, specs, symbols, 25 footprints, WRLs, previews, goldens), in the LED
repo-relative layout and hash-locked. The 25 STEP files (46 MB) are not committed —
`sync-led-fixture.mjs` materializes them from the pinned commit, locally or via codeload with a
CI cache. `NOTICE.md` states that the content is not MIT-licensed and records third-party CAD
and extract provenance. Intentional output changes are recorded in `expected/` and
`EXPECTED-CHANGES.md`. LED-corpus tests live outside the default test globs: `test-led/` runs
as `pnpm test:led` in the LED CI job, with STEP cached. The validator oracle does not need STEP.

**Rejected alternative:** Vendoring STEP.

**Consequences / PR-time review target:** Whether the STEP policy is acceptable.

**Owning issue:** [#3](https://github.com/Takazudo/zudo-circuit-doc/issues/3)

## ADR-014 — Portability part: TI TMP1075DR

**Status:** Accepted

**Context:** `examples/minimal` needs one real component onboarded end-to-end through the
generic inventory profile, deliberately not the LCSC-linked path LED always used.

**Decision:** The portability part is Texas Instruments TMP1075DR (SOIC-8), datasheet SBOS854F
rev F. It uses the KiCad 9.0.9 footprint `Package_SO:SOIC-8_3.9x4.9mm_P1.27mm` (JEDEC MS-012AA)
and the KiCad 8.0.9 matched STEP+WRL pair (KiCad 9 ships no WRL). Fidelity is family/generic —
the pads differ from TI's D0008A example land pattern. Supplier: DigiKey `296-51833-1-ND`. LCSC
`C2878381` exists but is deliberately not used, to exercise the generic profile. The viewer
stays WRL-only.

**Rejected alternative:** A STEP→WRL converter, which the seed forbids ("no general CAD
converter").

**Consequences / PR-time review target:** The fidelity receipt.

**Owning issues:** [#25](https://github.com/Takazudo/zudo-circuit-doc/issues/25),
[#29](https://github.com/Takazudo/zudo-circuit-doc/issues/29)

## ADR-015 — CSS prefix `zld-` → `zcd-`

**Status:** Accepted

**Context:** LED's component-doc CSS uses an 83-use `zld-` (zudo-led-lamp) class prefix
throughout `global.css` and the UI components. The prefix never appears in generated MDX, only
in the package's own markup and stylesheet.

**Decision:** The CSS prefix changes from `zld-` to `zcd-` everywhere at once. The package ships
an unlayered `styles.css`, imported after the zudo-doc CSS. The generated MDX never contains
class names, so the goldens are unaffected.

**Owning issue:** [#13](https://github.com/Takazudo/zudo-circuit-doc/issues/13)

## ADR-016 — Island seams

**Status:** Accepted

**Context:** LED's islands reach into host `src/` files (a cyclic import that must be extracted
together), and zudo-doc's own guide is conservative about whether a virtual-module chrome-
bindings export alone makes islands discoverable — even though `zfb` >=2.18.0's scanner
resolves plugin virtual modules before probing `node_modules` (measured and proven in a packed
consumer by the zudo-sg ADR).

**Decision:** Islands have two seams: `@takazudo/zudo-circuit-doc/islands`, a side-effect seed
module that the host's `pages/lib/_circuit-doc-islands.ts` imports from the docs route, and a
host `src/chrome-bindings.tsx` shim that spreads `circuitDocMdxExtras`. Hydration is proven in
the packed consumer and in the browser.

**Rejected alternative:** Relying on virtual-module discovery only; zudo-doc still calls it
experimental (zudo-doc issue #2718).

**Owning issues:** [#13](https://github.com/Takazudo/zudo-circuit-doc/issues/13),
[#22](https://github.com/Takazudo/zudo-circuit-doc/issues/22)

## ADR-017 — Browser smoke: dependency-free CDP over system Chrome

**Status:** Accepted

**Context:** LED's browser smoke is a hand-rolled CDP client over Node's global WebSocket,
driving system Chrome — it has no Playwright dependency anywhere in the repository.

**Decision:** The browser smoke is LED's dependency-free CDP harness driving system Chrome
(`CHROME_BIN`). It is opt-in, and a missing browser gives exit 4 ("not run").

**Rejected alternative:** Playwright, which adds 30–60 s per CI job.

**Owning issue:** [#27](https://github.com/Takazudo/zudo-circuit-doc/issues/27)

## ADR-018 — Public-scope check

**Status:** Accepted

**Context:** Raw evidence and CAD files must never land under the built site's public directory
by accident; only generator-owned previews and deliberately-selected publication assets should.

**Decision:** A public-scope check fails on raw evidence/CAD files under `doc/public/`, except
generator-owned `assets/component-previews/**` and entries in `circuit/publication/assets.json`
(the deliberate-publication allowlist). `assetViewerExclude` is not treated as "not public".

**Owning issue:** [#19](https://github.com/Takazudo/zudo-circuit-doc/issues/19)

## ADR-019 — Validator online behavior stays explicit and skips VOLATILE-HTML

**Status:** Accepted

**Context:** `--online` currently fails deterministically on this corpus because every
AVAILABLE VOLATILE-HTML source hits the HASH-LOCKED requirement (see the
[extraction baseline's findings table](./extraction-baseline.md#pre-existing-findings)).

**Decision:** `circuit.config.ts` also declares `validation.pythonMinVersion`, which defaults to
`3.10`. The validator never runs online during builds; `--online` and `--refresh-source` are
explicit agent operations. Under `--online`, VOLATILE-HTML sources are SKIPPED with an explicit
line.

**Owning issue:** [#12](https://github.com/Takazudo/zudo-circuit-doc/issues/12)

## ADR-020 — Generated pages carry a visible notice

**Status:** Accepted

**Context:** A reviewer or agent needs to tell at a glance whether a page is hand-authored or
generated from evidence records, without checking file diffs.

**Decision:** Generated pages are visually distinct from authored pages through the render
option `generatedNotice` (default on): a short plain-text notice at the top of each generated
page ("Generated from the component evidence records — edit the records, not this page"). The
LED fixture turns it off to keep its goldens byte-identical. Templates set the locale explicitly
(`defaultLocale: "en"`).

**Rejected alternative:** A new MDX component or CSS-only marker, which would churn the
allowlist or goldens.

**Owning issue:** [#14](https://github.com/Takazudo/zudo-circuit-doc/issues/14)

## ADR-021 — zudo-react migration and release boundary

**Status:** Both dependency gates verified; integration requires the complete issue #155 acceptance contract.

The runtime 0.3.0 and initializer 0.2.0 prepare a pre-1.0 breaking minor under Scheme B.
Old generated hosts retain runtime ^0.2.0 with zudo-doc 5 / ZFB 2; the new template selects
^0.3.0 with zudo-doc 6 / ZFB 4. The private root version stays unchanged.

The previous 6.0.0 / 4.3.1 attempt failed strict registration (TS2322 for required
MDX props) and the raw LED OWNED publication scan (117 description-propagation hits).
Those results remain recorded on issue #155 and PR #156.

On 2026-10-14, registry metadata and published tarball diffs verified the selected
6.2.0 / 4.5.0 family. zudo-doc's 6.0.1 fixes are present: the registry uses
`Component<never>` and both native sidebar boundaries project client payloads without
descriptions. The local packed empty consumer passes direct strict registration and
host types; the real packed LED host passes the unchanged raw OWNED/full-canary scan
with zero hits, generated/model parity and strict built links. Frozen input bytes,
required props, all six bindings and scanner policy are unchanged. Runtime peer floors
are conservatively ^6.2.0 and ^4.5.0; older combinations are not advertised.

The actual 6.2.0 scaffold removes `baseUrl` and declares relative aliases. All hosts
inherit upstream files and preserve their local integration. `ZUDO_DEPS_PINS.md`
records generator/tag provenance, the direct-write allowlist and impact assessment.

zudo-react setup scopes own signals, native events and activation cleanup. Conditional dialog
viewers dispose on close, including pending imports/loads. Static named Island targets retain
string transport and the existing island seed. Host glue follows the published reference
scaffold with only the recorded circuit additions; Wind supplies upstream feature CSS.

Local tarballs are the integration gate; the unpublished circuit runtime is not expected on npm.
After separate release authorization: publish/approve runtime, run the existing empty consumer
`--published-runtime` gate, then publish/approve initializer. No tags, staging or publication are
part of implementation. Existing automatic documentation deployment follows a later eligible merge.

## ADR-022 — published zudo-doc 7 / ZFB 4.5.2 family

**Status:** Local strict-registration, publication-scan and browser gates verified on 2026-10-15; publication remains separate.

The bounded upgrade starts at merged main a6f9413 (issue #155 / PR #156), not at
its earlier draft. Exact development/host pins become zudo-doc/history/create-zudo-doc
7.0.0 and ZFB/runtime/md-wasm 4.5.2. Runtime peers preserve caret operators at
^7.0.0 / ^4.5.2. Prepared runtime 0.3.0, initializer 0.2.0 and template ^0.3.0
remain unchanged; no unpublished upstream dependency is used.

Doc 7 requires Node 24 LTS (>=24 <25), so all live engines, generated hosts, the
CLI's supported-version gate/doctor and CI use that line. TypeScript stays 5.9,
pnpm 11.5.2 and Python >=3.10. The optional KaTeX peer floor changed upstream;
these hosts do not enable math or install KaTeX.

Published exports and the eleven-feature scaffold remain compatible. Preserve
history, circuit CSS/island imports, direct six-component registration, shell
configuration and evidence generators. The original #4530 typed-prop and #4536
sidebar-description regressions remain explicit integration gates. Doc 7 changes
stationary chrome/loading transitions and prose wrapping; ZFB 4.5.2 fixes live
public assets, startup readiness and explicit/compact MDX tables.

No test, scanner policy, canary, frozen corpus or generated evidence is weakened.
Existing automatic main documentation deployment still follows a future eligible
merge; approving that merge therefore also needs awareness of that deployment.

## ADR-023 — published zudo-doc 8 / ZFB 5.0.1 family

**Status:** Local build, typecheck, full test suites, template/scaffold parity, host builds and
the minimal packed-consumer verifier (including model-viewer browser smoke) verified on
2026-10-24; CI carries the LED scan/browser gates. Publication remains separate.

Exact development/host pins become zudo-doc/history/create-zudo-doc 8.0.0 and
ZFB/runtime/md-wasm 5.0.1; runtime peers move to ^8.0.0 / ^5.0.1 and the slugify release-age
exception follows to 5.0.1. Prepared runtime 0.3.0, initializer 0.2.0 and template ^0.3.0 are
unchanged. Node stays `>=24 <25` even though zudo-doc 8 drops its upper cap, because Node 24
LTS is the only CI-verified line.

An intermediate zudo-doc 7.1.0 / ZFB 4.7.0 attempt failed the model-viewer browser gate: under
ZFB 4.7's Rolldown bundler, lazy island chunks imported an unpublished islands entry, so the
viewer ended in its error state. ZFB 5.0.1 fixes that (zfb#4444/#4449), and zudo-doc 8.0.0
requires it.

Upstream impact: ZFB 5.0.0 raises the Node floor to 24 (already required here) and keeps
Rolldown as the page/SSR/island bundler (island hashes change; `ZFB_BUNDLER=esbuild` reverts).
zudo-doc 8.0.0 removes the short-lived `plugins/optional-peers` export (never registered by
these hosts), requires ZFB ^5.0.1 and history-server 8.x, adds an opt-in
`siteTreeNavInitiallyCollapsed` setting, and fixes tab-panel prose and heading spacing.
create-zudo-doc 8.0.0 changes only its generated pins and Node range; the eleven-feature
scaffold file output is unchanged, so host glue is unchanged.

No test, scanner policy, canary, frozen corpus or generated evidence is weakened.

## ADR-024 — published zudo-doc 9.1 / ZFB 5.1.5 family

**Status:** Local build, typecheck, full test suites, template/scaffold parity and host builds
verified on 2026-10-28; CI carries the LED scan/browser gates. Publication remains separate.

Exact development/host pins become zudo-doc/history/create-zudo-doc 9.1.0 and
ZFB/runtime/md-wasm 5.1.5; runtime peers move to ^9.1.0 / ^5.1.5 and the slugify release-age
exception follows to 5.1.5. Prepared runtime 0.3.0, initializer 0.2.0 and template ^0.3.0 are
unchanged, and Node stays `>=24 <25`.

zudo-doc 9.0.0 makes Graphite the default look: an omitted `themePack` resolves to Graphite,
and an explicit `themePacks` list without `"graphite"` and no `themePack` fails the build.
Every host here already restricts `themePacks` to `["default"]`, so each now also sets
`themePack: "default"`. That keeps the Classic look the circuit stylesheet and LED
publication scans are verified against; adopting Graphite would be a separate design change.

Upstream impact otherwise: zudo-doc 8.1–9.1 add the opt-in `headerBrand`, match
`categoryMatch` on the whole top-level segment (every match here already is one), load
KaTeX/diff through package-owned loader subpaths, add an inline head script (relevant only to
CSP hash pins, none here) and move the history-server peer to ^9.0.0. ZFB 5.1.0 fails the
build when an islands chunk imports the islands entry (the 5.0.1 failure class); 5.1.1–5.1.4
are Windows/symlink fixes and 5.1.5 rebuilds against tokio 1.54.1 (RUSTSEC-2026-0386). The
`zfb`/`zfb-runtime` tarballs change only manifests and md-wasm ships rebuilt WASM.
create-zudo-doc 9.1.0 changes generated pins and its theme-pack default; the eleven-feature
scaffold file output is unchanged, so host glue is unchanged.

No test, scanner policy, canary, frozen corpus or generated evidence is weakened.

## ADR-025 — published zudo-doc 9.1.3 / ZFB 5.2.2 family

**Status:** Local build, typecheck, full test suites, template/scaffold parity and host builds
verified on 2026-11-06; CI carries the LED scan/browser gates. Publication remains separate.

Exact development/host pins become zudo-doc/history/create-zudo-doc 9.1.3 and
ZFB/runtime/md-wasm 5.2.2; runtime peers move to ^9.1.3 / ^5.2.2 (zudo-doc 9.1.3 itself
requires the ZFB family at ^5.2.2) and the slugify release-age exception follows to 5.2.2.
Prepared runtime 0.3.0, initializer 0.2.0 and template ^0.3.0 are unchanged, and Node stays
`>=24 <25`.

Upstream impact: zudo-doc 9.1.1 lets a `categoryMatch` value own its `foo-*` sibling
directories again (a 9.1.0 regression fix); 9.1.2 and 9.1.3 only raise the ZFB peer floor.
ZFB 5.2.0–5.2.2 change only the client router (native link targets, document-base form
actions and SVG/xlink URLs, browser-equivalent form submission, cancelling stale navigation
on Back); the `zfb` tarball changes only manifests and md-wasm ships rebuilt WASM.
create-zudo-doc 9.1.3 adds generated `AUTHORING.md`/`AGENTS.md` pointers and raises its
generated zudo-doc pin; the eleven default features and the vendored scaffold files are
unchanged, so host glue is unchanged and the upstream parity check passes.

No test, scanner policy, canary, frozen corpus or generated evidence is weakened.

## ADR-026 — zudo-doc 9.1.4 and the Graphite look

**Status:** Local build, typecheck, full test suites, template/scaffold parity, example host
builds with `check:site`, and the documentation build verified on 2026-11-06; CI carries the
LED scan/browser gates.

ADR-024 kept every host on Classic (`themePack: "default"`) and left adopting zudo-doc 9's
Graphite default as a separate design change. That change is made here: the documentation
site, both examples, the generated template and the LED fixture site set
`themePack: "graphite"` with `themePacks: ["graphite"]`, so the site and new projects follow
zudo-doc's current look. The explicit allowlist keeps the other bundled packs out of the
build, as the `["default"]` list did before. The circuit stylesheet reads correctly under
Graphite in light and dark (component record pages checked in a browser).

Exact development/host pins become zudo-doc/history/create-zudo-doc 9.1.4; ZFB stays 5.2.2.
The zudo-doc and history-server 9.1.4 tarballs change only version and changelog, so runtime
peers stay ^9.1.3 / ^5.2.2. create-zudo-doc 9.1.4 changes only its generated pins and the
unvendored `setup-doc-skill.sh`; the upstream parity check passes with no host-file edits.
Projects generated by initializer 0.2.0 stay on Classic until they opt in; the template change
shipped in initializer 0.2.1.

No test, scanner policy, canary, frozen corpus or generated evidence is weakened.

## ADR-027 — zudo-doc 10.0.3 / ZFB 6.0.1 family

**Status:** Local build, typecheck, full test suites, template/scaffold parity, example host
builds, the documentation build and the packed-consumer verification (`verify:pack`) verified
on 2026-11-12; CI carries the LED corpus/scan and browser gates.

Exact development/host pins become zudo-doc/history-server/create-zudo-doc 10.0.3 and
ZFB/runtime/md-wasm 6.0.1. zudo-doc 10 requires the ZFB 6.0.1 family and history-server
`^10.0.0`, so the six move together. Runtime peers rise to `@takazudo/zudo-doc ^10.0.3` and
`@takazudo/zfb ^6.0.1`: a host on zudo-doc 9 no longer satisfies them, which makes this a
breaking runtime release (0.4.0 under 0.x).

zudo-doc 10 makes `themePack: "default"` an alias of Graphite and moves Classic to `classic`.
Every host already sets `themePack: "graphite"` with `themePacks: ["graphite"]` (ADR-026), so
nothing changes in rendering. ZFB 6 bundles with Rolldown; no host sets a bundler selector.
create-zudo-doc 10 still writes `allowBuilds: esbuild: true`, so the generated workspace keeps it.

create-zudo-doc 10 generates `typescript ^7.0.2` and `diff ^8.0.4 || ^9.0.0`, and the upstream
parity check covers both. The documentation site, both examples and the generated template
therefore follow the new generator: they pin TypeScript 7, and the comment on the patched docs route
is refreshed. The monorepo's own toolchain (root and the two packages) stays on TypeScript 5.9.
TypeScript 7 refuses command-line files next to a `tsconfig.json` (TS5112), so the strict
public-registration probe in `scripts/lib/check-host-types.mjs` passes `--ignoreConfig`. The
project-mode host typecheck that follows it is unchanged.

ZFB 6 renders transcluded files with the project's GFM, math, CJK and hard-break settings. Hosts
here do not transclude, and the frozen LED publication scan is the gate for any rendering change.

No test, scanner policy, canary, frozen corpus or generated evidence is weakened.

## ADR-028 — zudo-doc 15 document sources and ZFB 8 content view

Exact development and host pins use zudo-doc/history-server/create-zudo-doc
15.0.1 and ZFB/runtime/md-wasm 8.1.2. Runtime peers become ^15.0.1 and ^8.1.2.
Keep the static-site architecture, Rolldown, zudo-react, Graphite, the host
TypeScript 7 pin and the monorepo's TypeScript 5.9. See [published file and
source provenance](../ZUDO_DEPS_PINS.md).

The explicit host-owned documentation route loads chrome from the virtual
payload and bindings using the request's content view. Async paths enumerate
metadata, and `getDocPageStaticProps` prepares the page with its revision-bound
reference. The route still imports the explicit history boundary and circuit
island seed where applicable.

Claude resources use the `claude-code` document source and the existing source
roots. The `/docs/claude/` mount contains skills, instructions, commands and
agents. Projects that deny owner-skill publication disable this source in the
host as well as turning off generated resource links. The source watcher runs
beside ZFB in development. LED output overrides change only the reviewed
route destinations. Existing publication checks and immutable fixture provenance
continue to apply.

## ADR-029 — zudo-doc 19 / ZFB 10 family and Node 26 LTS

Exact development and host pins use zudo-doc/history-server/create-zudo-doc
19.1.1 and ZFB/runtime/md-wasm 10.0.1. Runtime peers become ^19.1.1 and ^10.0.1.
Keep the static-site architecture, Rolldown, zudo-react, Graphite, the host
TypeScript ^7.0.2 pin generated by create-zudo-doc 19.1.1, and the monorepo's
TypeScript 7.1.2. TypeScript 7 no longer auto-includes `@types/node`, so
`tsconfig.base.json` sets `"types": ["node"]`. See [published file and
source provenance](../ZUDO_DEPS_PINS.md).

zudo-doc 16 requires Node 26.13.1 and zudo-doc 17.0.2 raises that floor to
26.15.0. Live engines, generated hosts, the CLI supported-version gate, doctor,
CI and `mise.toml` use Node 26.15.1 / `>=26.15.0`. pnpm stays 11.5.2.

ZFB 10 writes static output under decoded UTF-8 paths. Rebuild after upgrading.
create-zudo-doc 19 no longer emits `.npmrc`; generated-project pnpm settings
stay in `pnpm-workspace.yaml`. This repository adopts `@takazudo/mdx-formatter`
1.3.2 for `.md`/`.mdx` formatting. Frozen LED bytes, generated component pages
and generated changelogs stay excluded.

No test, scanner policy, canary, frozen corpus or generated evidence is weakened.

## ADR-030 — ModelStage, one 3D preview base

Several projects had each grown their own three.js viewer. `ModelStage` collects
what such viewers share so that a new preview is data, not code. It is new and does not replace `PackageModelViewer`: generated records and
their publication checks are unchanged.

Three layers, each usable without the one above it:

Paths are in `packages/model-stage` since the split in ADR-031.

- `src/stage/*.ts` holds the definition, layer index, state and views. It imports
  no three.js, so the page shell, generators and tests can use it.
- `src/stage/runtime/` draws a `StageState`. It is imported on demand, renders
  only when something changes, and its host never reaches into the scene graph.
- `src/islands/model-stage*` holds the controls. The engine is told about a new
  state directly, not from a signal effect, because a camera move that follows
  has to fit what is visible now.

`ModelStage` is registered in `circuitDocMdxExtras` for hand-written pages but is
deliberately absent from `ALLOWED_COMPONENT_ATTRIBUTES`: the record generator
must not emit it. The two registry tests name it in `AUTHORED_ONLY_COMPONENTS`.

Section faces are drawn by hatching back faces instead of building cap geometry.
That is cheap enough to drag, and wrong only for open meshes.

`doc/public/models/demo-module.*` comes from
`packages/model-stage/scripts/build-stage-demo.mjs`. The model is made up, so
the site carries no project's CAD.

## ADR-031 — ModelStage in its own package

`@takazudo/zudo-model-stage` (`packages/model-stage`) holds ModelStage. It has no
circuit code, and sites without circuit docs want the preview too. Nothing had
been released, so there is no compatibility layer: `@takazudo/zudo-circuit-doc`
never published a `./stage` export and does not have one.

- **Dependency direction.** The runtime depends on model-stage with
  `workspace:^`; model-stage imports nothing from the runtime. The runtime
  re-exports the component through `./ui` and `./mdx-extras`, imports the island
  registration from its own `./islands`, and imports the stylesheet from its
  `styles.css`, so a host that installs only the runtime needs no extra setup.
- **`.` stays free of three.js**, and `./engine` holds `createStage`. A test walks
  the import graph. A generator or a page shell can read a definition without
  paying for the renderer.
- **three is an exact dependency (0.187.0).** Hosts may pass their own three.js
  objects to the engine, and two copies of three.js do not recognise each other.
- **`@takazudo/zfb` is an optional peer (`^10.2.0`).** Only `./component`,
  `./islands` and `./mount` need it. The standalone build bundles what it uses.
- **`./mount` uses zfb's client `mount()`.** That call validates a server-rendered
  handshake, so `mountModelStage` writes the same attributes on a container it
  owns and removes them once mounted. The component sets `displayName` because
  minifiers change function names and zfb compares them.
- **`./standalone/*` is prebuilt browser ESM** with code splitting. The engine
  chunk is found by relative URL, so the folder can be copied anywhere.
- **Default tokens are a separate stylesheet.** `tokens.css` defines the host
  tokens in a cascade layer. `styles.css` does not import it, so a zudo-doc site
  keeps its own theme.
- **Release order is model-stage, runtime, initializer.** The runtime gate requires
  the model-stage version at that commit to be on npm, tagged and released on
  GitHub. The first publish (0.1.0, 2026-12-26) was manual; see [publishing](./publishing.md).

A consumer of packed tarballs needs a pnpm override for
`@takazudo/zudo-model-stage`, or it gets the released version from npm instead of
the local one. `scripts/verify-pack.mjs` adds the override to every local flow,
and `--published-runtime` still installs from the registry only.

## ADR-032 — zudo-doc 19.3.1 / ZFB 10.2.0 family

Exact development and host pins use zudo-doc/history-server/create-zudo-doc
19.3.1 and ZFB/runtime/md-wasm 10.2.0. Runtime peers become ^19.3.1 and ^10.2.0.
Model-stage's optional ZFB peer becomes ^10.2.0. Keep the static-site
architecture, Graphite, the host TypeScript ^7.0.2 pin generated by
create-zudo-doc 19.3.1, and the monorepo's TypeScript 7.1.2. Hosts install
`@types/node` ^26.6.12 and admit `diff` ^8 || ^9 || ^10, matching the
19.3.1 scaffold. See [published file and source provenance](../ZUDO_DEPS_PINS.md).

ZFB 10.2.0 fails the build on previously warned page, frontmatter, island, and
MDX cases. Rebuild after upgrading. `@takazudo/mdx-formatter` 2.0.0 is adopted
in a following formatting-only commit. `mdast-util-to-markdown` stays 2.1.2 so
LED goldens keep their escaped underscores. three stays 0.187.0. The isolated
docs-deploy lock keeps `cf` 1.0.0.

No test, scanner policy, canary, frozen corpus or generated evidence is weakened.
