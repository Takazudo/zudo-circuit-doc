# Changelog

All notable changes to `@takazudo/zudo-model-stage` are documented in this file.

The format is based on Keep a Changelog, and release notes are generated from the changelog MDX pages.

## [0.2.1] - 2026-12-31

Existing version 1 stage definitions and single-model viewers need no changes.

## Added

- Use `variants` to compare models in the same coordinate frame. Only the chosen model loads.
  Switching preserves the camera and matches named scenes when possible. If the new model
  falls entirely outside the view, the viewer fits it at the same angle.
- Add `travel` to a scene to move a layer and its children in millimetres independently of
  the exploded view. The slider supports keyboard input and announces the distance.
- Use **Zoom in** and **Zoom out** in the View menu. Both controls have English and Japanese labels.

## Fixed

- **Fit** accounts for dimension lines, measured labels and open panels. Font and panel changes
  preserve manual zoom and pan.
- Shared links restore the selected variant, scene and travel distance. If a saved distance
  exceeds a revised range, the slider uses the current scene's initial distance and keeps the
  rest of the saved view. Older links still work.
- Section controls stay within reach on narrow screens and clear the selected part inspector.
  Readers can exit the expanded view during loading or after an error and regain keyboard focus.

## [0.2.0] - 2026-12-26

This release updates `@takazudo/zudo-model-stage` for the ZFB 10.2.0 family.

## Breaking changes

- The optional peer `@takazudo/zfb` is now `^10.2.0`. Hosts still on ZFB 10.0.x
  or 10.1.x do not satisfy the new floor. Upgrade `@takazudo/zfb`,
  `@takazudo/zfb-runtime`, and `@takazudo/zfb-md-wasm` together.

## [0.1.0] - 2026-12-26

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
