# @takazudo/zudo-model-stage

An interactive 3D preview for `.glb`, `.stl` and `.wrl` models: layers, part search, explode,
sections, measuring, backgrounds and shareable views. A preview is described by data, a JSON "stage
definition", not by code.

The [3D preview page](https://zudo-circuit-doc.zudolab.dev/docs/model-viewer/) has a live
demo, every prop and the definition format.

## Entry points

| Import | Purpose | Needs `@takazudo/zfb` |
| --- | --- | --- |
| `@takazudo/zudo-model-stage` | definition, state, views and backdrops; no three.js | no |
| `@takazudo/zudo-model-stage/engine` | `createStage`: the renderer without controls | no |
| `@takazudo/zudo-model-stage/component` | `<ModelStage>` for zfb and zudo-doc pages | yes |
| `@takazudo/zudo-model-stage/islands` | registers the component's island; import it once from `pages/` | yes |
| `@takazudo/zudo-model-stage/mount` | `mountModelStage(element, props)`, for pages with their own bundler | yes |
| `@takazudo/zudo-model-stage/standalone/*` | the same function prebuilt for plain HTML, three.js included | no |
| `@takazudo/zudo-model-stage/styles.css` | the viewer's styles | no |
| `@takazudo/zudo-model-stage/tokens.css` | default colours and sizes, for pages without zudo-doc's tokens | no |

A project on `@takazudo/zudo-circuit-doc` already has `<ModelStage>` and needs none of this.

## Plain HTML

Copy the package's `standalone/` folder anywhere on your site.

```html
<link rel="stylesheet" href="./standalone/model-stage.css" />
<div id="viewer"></div>
<script type="module">
  import { mountModelStage } from "./standalone/model-stage.js";

  const viewer = mountModelStage(document.querySelector("#viewer"), {
    src: "./enclosure.glb",
    title: "Enclosure",
  });
  // viewer.dispose() releases the WebGL context and empties the element.
</script>
```

`model-stage.css` holds both stylesheets. Set `data-theme="light"` or `data-theme="dark"` on
`<html>` to choose a theme; without it the viewer follows the system.

## Your own controls

```ts
import { initialState, parseStageDefinition } from "@takazudo/zudo-model-stage";
import { createStage } from "@takazudo/zudo-model-stage/engine";

const definition = parseStageDefinition(json);
let state = initialState(definition);
const stage = await createStage(element, { definition, state });
stage.setState((state = { ...state, explode: 1 }));
```

`createStage` accepts three.js objects a host builds itself. Such a host must resolve the same
three.js version as this package, which pins it exactly (`0.187.0`): two copies of three.js do not
recognise each other's objects. In TypeScript, add the matching `@types/three` as well.

## Compare models and move a layer

These features require ModelStage 0.2.1 or later. Existing version 1 definitions continue to work.
Use `variants` in place of `src` or `definition` for two or more choices with unique IDs, labels and sources.

```js
mountModelStage(element, {
  id: "lift",
  variants: [
    { id: "a", label: "A", src: "./a.stage.json" },
    { id: "b", label: "B", src: "./b.stage.json" },
  ],
});
```

The viewer fetches only the active choice. It preserves framing across a common coordinate system,
including a close-up showing only part of the model. If a camera plane excludes the entire visible
bounding box, switching fits the new model at the same angle and projection. Links include the
active scene ID even when the scene has no travel control.
A scene can include `travel: { label: "Lift", layer: "tray", offset: [0, 32, 0] }` for independent
movement in stage millimetres (+Y up, +Z front). Use HTTPS or localhost for SHA-256 checks.

The MIT-licensed study uses original boxes only. From the repository root run
`node packages/model-stage/scripts/build-stage-study.mjs` to regenerate the GLBs and hashed JSON
under `doc/public/models/stage-study/`. A and A-Z represent the same lift in Y-up metres and Z-up
millimetres. B adds a yellow flag.

## Build output

`pnpm build` emits `lib/` and `standalone/`, not `dist/`: zfb's workspace-package staging prunes
any directory named `dist`.

## License

MIT. See [LICENSE](./LICENSE). `standalone/THIRD-PARTY-LICENSES.txt` covers the bundled code.
