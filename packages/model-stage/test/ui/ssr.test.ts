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
