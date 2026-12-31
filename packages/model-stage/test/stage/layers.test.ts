import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StageDefinition } from "../../src/stage/definition.ts";
import { indexStage, travelOffsets, type MeshIdentity } from "../../src/stage/layers.ts";

const mesh = (path: string, material = "", source = "m"): MeshIdentity => ({ source, path: path.split("/"), material });
const define = (rest: Partial<StageDefinition>): StageDefinition => ({ version: 1, title: "T", sources: [{ id: "m", url: "m.glb" }], ...rest });

describe("indexStage", () => {
  it("tries nested layers before their parent and lets a group rule cover its children", () => {
    const index = indexStage(define({ layers: [{ id: "board", label: "Board", match: "board", layers: [{ id: "chips", label: "Chips", match: "U*" }] }] }), []);
    assert.equal(index.layerOf(mesh("board/U1")), "chips");
    assert.equal(index.layerOf(mesh("board/pcb")), "board");
  });

  it("collects unclaimed meshes instead of dropping them", () => {
    const meshes = [mesh("stray")];
    const index = indexStage(define({ layers: [{ id: "board", label: "Board", match: "board" }] }), meshes);
    assert.equal(index.layerOf(meshes[0]!), "other");
    assert.ok(index.layers.some((layer) => layer.id === "other" && layer.mode === "show"));
  });

  it("makes a layer of each top-level node, or of each source, when none are configured", () => {
    const nodes = [mesh("lid/a"), mesh("lid/b"), mesh("base")];
    assert.deepEqual(indexStage(define({}), nodes).layers.map((layer) => layer.label), ["lid", "base"]);
    const files = [mesh("x", "", "a"), mesh("x", "", "b")];
    const several = define({ sources: [{ id: "a", url: "a.stl", label: "Lid" }, { id: "b", url: "b.stl" }] });
    assert.deepEqual(indexStage(several, files).layers.map((layer) => layer.label), ["Lid", "b"]);
  });

  it("matches on material and on the full path", () => {
    const index = indexStage(define({ layers: [{ id: "metal", label: "Metal", match: { material: "steel*" } }, { id: "left", label: "Left", match: "m/left/*" }] }), []);
    assert.equal(index.layerOf(mesh("a", "steel-2")), "metal");
    assert.equal(index.layerOf(mesh("left/a")), "left");
  });

  it("adds a parent's travel to its child's, and derives it when nobody wrote one", () => {
    const layers = [{ id: "a", label: "A", explode: [0, 0, 10], layers: [{ id: "b", label: "B", explode: [0, 5, 1] }] }] as const;
    assert.deepEqual(indexStage(define({ layers }), []).layers.at(-1)?.explode, [0, 5, 11]);
    assert.equal(indexStage(define({ layers: [{ id: "a", label: "A" }] }), []).layers[0]?.explode, null);
  });

  it("groups nodes into parts with the part pattern", () => {
    const index = indexStage(define({ partPattern: "^([^~]+)", filters: [{ id: "pins", label: "Pins", match: "*~pin*" }] }), []);
    assert.equal(index.partOf(mesh("U1~body")), "U1");
    assert.deepEqual(index.filtersOf(mesh("U1~pin3")), ["pins"]);
  });
});

it("moves the parent and descendants once without accumulating or disturbing explode", () => {
  const definition = define({
    layers: [{ id: "tray", label: "Tray", explode: [2, 0, 0], layers: [
      { id: "grip", label: "Grip", explode: [0, 0, 4] },
    ] }, { id: "fixed", label: "Fixed" }],
    scenes: [{ id: "go", label: "Go", travel: { label: "Travel", layer: "tray", offset: [0, -32, 0] } }],
  });
  const { layers } = indexStage(definition, []);
  for (let cycle = 0; cycle < 100; cycle++) for (const mm of [0, 16, 32, 0]) {
    const delta = travelOffsets(definition, layers, { scene: "go", mm });
    assert.deepEqual(delta.get("tray"), [0, -mm, 0]);
    assert.deepEqual(delta.get("grip"), delta.get("tray"));
    assert.ok(!delta.has("fixed"));
    assert.deepEqual(layers[1]?.explode, [2, 0, 4]);
  }
});
