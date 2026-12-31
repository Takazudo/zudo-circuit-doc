import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { compilePattern, definitionForModel, formatOf, parseStageDefinition, sourcePlacement, StageDefinitionError } from "../../src/stage/definition.ts";

const base = { version: 1, title: "Box", sources: [{ id: "box", url: "box.glb" }] };

describe("parseStageDefinition", () => {
  it("accepts the smallest definition and the one the documentation site shows", async () => {
    assert.equal(parseStageDefinition(base).title, "Box");
    const demo = new URL("../../../../doc/public/models/demo-module.stage.json", import.meta.url);
    assert.ok((parseStageDefinition(JSON.parse(await readFile(demo, "utf8"))).layers?.length ?? 0) > 0);
  });

  const broken: readonly (readonly [string, object, RegExp])[] = [
    ["another version", { version: 2 }, /version/u],
    ["no sources", { sources: [] }, /sources/u],
    ["a script URL in a source", { sources: [{ id: "box", url: "javascript:alert(1)" }] }, /url/u],
    ["a script URL in a part link", { parts: { U1: { href: " javascript:alert(1)" } } }, /href/u],
    ["a script URL hidden by a tab", { parts: { U1: { href: "java\tscript:alert(1)" } } }, /href/u],
    ["a script URL behind a control character", { parts: { U1: { href: "\u0001javascript:alert(1)" } } }, /href/u],
    ["two layers of one id", { layers: [{ id: "a", label: "A" }, { id: "b", label: "B", layers: [{ id: "a", label: "A" }] }] }, /a/u],
    ["a scene naming an unknown layer", { layers: [{ id: "a", label: "A" }], scenes: [{ id: "s", label: "S", layers: { nope: "hide" } }] }, /nope/u],
    ["a broken part pattern", { partPattern: "(" }, /partPattern/u],
    ["a note without an anchor", { notes: [{ label: "Here" }] }, /notes\[0\]/u],
  ];
  for (const [name, patch, message] of broken) {
    it(`rejects ${name}, naming the place`, () => {
      assert.throws(() => parseStageDefinition({ ...base, ...patch }), (error) => error instanceof StageDefinitionError && message.test(error.message));
    });
  }
});

describe("patterns and sources", () => {
  it("treats everything but * and ? literally, unless it is a /regular expression/", () => {
    assert.ok(compilePattern("control.J*~body")("control.J12~body"));
    assert.ok(!compilePattern("control.J*")("controlXJ1"));
    assert.ok(compilePattern("/^U\\d$/")("U3"));
  });

  it("assumes each format's usual unit and up axis", () => {
    assert.equal(formatOf({ id: "a", url: "/x/part.STL?v=2" }), "stl");
    assert.deepEqual(sourcePlacement({ id: "a", url: "a.glb" }), { millimetres: 1000, up: "y" });
    assert.deepEqual(sourcePlacement({ id: "a", url: "a.wrl" }), { millimetres: 2.54, up: "z" });
    assert.deepEqual(sourcePlacement({ id: "a", url: "a.stl", unit: "in", up: "y", scale: 2 }), { millimetres: 50.8, up: "y" });
    assert.equal(definitionForModel("a.wrl", "A").sources.length, 1);
  });
});

it("validates the exact scene travel field", () => {
  const move = { label: "Move", layer: "tray", offset: [-32, 0, 0] };
  const read = (travel: unknown) => parseStageDefinition({ ...base, layers: [{ id: "tray", label: "Tray" }], scenes: [{ id: "go", label: "Go", travel }] });
  for (const [key, values] of Object.entries({
    layer: ["other", undefined, 0], offset: [[], [NaN, 1, 1], [0, 0, 0], [Infinity, 0, 0], [Number.MAX_VALUE, Number.MAX_VALUE, 0], undefined],
    initialMm: [-1, 33, "1", NaN, Infinity, null], label: [" ", null],
  })) {
    for (const value of values) assert.throws(() => read({ ...move, [key]: value }), (error) =>
      error instanceof StageDefinitionError && error.message.includes("scenes[0].travel." + key));
  }
  assert.throws(() => read(null), /travel must be an object/u);
  assert.equal(read({ ...move, initialMm: 32 }).scenes?.[0]?.travel?.initialMm, 32);
  assert.deepEqual(sourcePlacement({ id: "m", format: "stl" }), { millimetres: 1, up: "z" });
});
