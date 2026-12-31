import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { bundleForSsr } from "./bundle.ts";

const { h, ModelStage, renderToString } = await bundleForSsr();

describe("ModelStage SSR", () => {
  it("renders a titled shell with the model link and no viewer controls to focus", () => {
    const html = renderToString(h(ModelStage, { src: "/models/part.glb", title: "Part", id: "part" }));
    assert.match(html, /<figure id="part" class="zcd-stage"/u);
    assert.match(html, /zcd-stage__title">(?:<!--[^>]*-->)?Part</u);
    assert.match(html, /<a href="\/models\/part.glb">Open model file<\/a>/u);
    assert.match(html, /needs JavaScript and WebGL/u);
    assert.match(html, /role="toolbar"[^>]*\binert\b/u);
  });

  it("speaks Japanese when asked", () => {
    const html = renderToString(h(ModelStage, { src: "/a.stage.json", lang: "ja" }));
    assert.match(html, /JavaScriptとWebGLが必要です/u);
  });
});

it("keeps comparison choices inert until activation and rejects ambiguous inputs", () => {
  const a = { id: "a", label: "A", src: "./a.glb" };
  const b = { id: "b", label: "B", src: "./b.stage.json" };
  const render = (props: object) => renderToString(h(ModelStage, { ...props, title: "Compare" }));
  const html = render({ variants: [a, b], load: "click" });
  assert.match(html, /needs JavaScript and WebGL/u);
  assert.doesNotMatch(html, /class="zcd-stage__choices"/u);
  for (const variants of [[a], [a, a], [a, { ...b, id: "x.y" }], [a, { ...b, label: "" }], [a, { ...b, src: "java\tscript:foo" }]]) {
    assert.throws(() => render({ variants }), /variants/u);
  }
  assert.throws(() => render({ variants: [a, { ...b, label: a.label }] }), /variants\[1\]\.label/u);
  assert.throws(() => render({ variants: [a, { ...b, src: a.src }] }), /variants\[1\]\.src/u);
  assert.throws(() => render({ variants: [a, b], src: "x.glb" }), /variants/u);
});
