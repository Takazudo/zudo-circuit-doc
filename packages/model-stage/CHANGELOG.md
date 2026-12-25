# Changelog

All notable changes to `@takazudo/zudo-model-stage` are documented in this file.

The format is based on Keep a Changelog, and release notes are generated from the changelog MDX pages.

## [0.1.0]

Released: unreleased

Initial release of `@takazudo/zudo-model-stage`, an interactive 3D preview for `.glb`, `.stl` and
`.wrl` models that is described by data. The 3D preview page has a
live demo, every prop and the definition format.

## Features

- Layers, part search, explode, sections, measuring, backgrounds and shareable views, described by
  a JSON stage definition.
- `@takazudo/zudo-model-stage` exports the definition, state, views and backdrops without loading
  three.js.
- `@takazudo/zudo-model-stage/engine` exports `createStage`, the renderer without controls, for
  pages that bring their own.
- `@takazudo/zudo-model-stage/component` and `/islands` provide the `ModelStage` component for zfb
  and zudo-doc pages. They, and `/mount`, need the optional peer `@takazudo/zfb` `^10.0.1`.
- `@takazudo/zudo-model-stage/mount` exports `mountModelStage(element, props)` for pages with their
  own bundler. The returned object's `dispose()` releases the WebGL context.
- `@takazudo/zudo-model-stage/standalone/*` holds the same function prebuilt for plain HTML, with
  three.js included and no build step.
- `styles.css` holds the viewer's styles, and `tokens.css` default colours and sizes for pages
  without zudo-doc's tokens.
- three.js is pinned to exactly `0.187.0`. A host that passes its own three.js objects to
  `createStage` must resolve the same version.
