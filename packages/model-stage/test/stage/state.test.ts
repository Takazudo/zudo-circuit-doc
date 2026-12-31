import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StageDefinition } from "../../src/stage/definition.ts";
import { indexStage } from "../../src/stage/layers.ts";
import { applyScene, decodeState, dropUnknown, encodeState, initialState, resolvePieceMode, type StageState } from "../../src/stage/state.ts";

const definition: StageDefinition = {
  version: 1,
  title: "T",
  sources: [{ id: "m", url: "m.glb" }],
  layers: [{ id: "case", label: "Case" }, { id: "board", label: "Board", layers: [{ id: "chips", label: "Chips" }] }],
  filters: [{ id: "silk", label: "Silk", match: "silk", off: true }],
};
const layers = new Map(indexStage(definition, []).layers.map((layer) => [layer.id, layer]));
const start = initialState(definition);
const mode = (patch: Partial<StageState>, layer: string, part = "U1", filters: readonly string[] = []) =>
  resolvePieceMode({ ...start, ...patch }, layers)({ layer, part, filters });

describe("resolvePieceMode", () => {
  it("passes a parent's mode down, strongest first", () => {
    assert.equal(mode({ layers: { board: "hide" } }, "chips"), "hide");
    assert.equal(mode({ layers: { board: "ghost", chips: "hide" } }, "chips"), "hide");
    assert.equal(mode({ layers: { board: "ghost" } }, "chips"), "ghost");
  });

  it("ghosts everything outside an isolated layer, and keeps hidden things hidden", () => {
    const isolate = { kind: "layer", id: "board" } as const;
    assert.equal(mode({ isolate }, "chips"), "show");
    assert.equal(mode({ isolate, layers: { chips: "hide" } }, "chips"), "hide");
    assert.equal(mode({ isolate }, "case"), "ghost");
    assert.equal(mode({ isolate, layers: { case: "hide" } }, "case"), "hide");
  });

  it("isolates a part, and drops hidden parts and filters that are off", () => {
    assert.equal(mode({ isolate: { kind: "part", id: "U2" } }, "chips"), "ghost");
    assert.equal(mode({ hiddenParts: ["U1"] }, "chips"), "hide");
    assert.equal(mode({}, "chips", "U1", ["silk"]), "hide");
  });
});

describe("scenes and links", () => {
  it("ends a scene's own look with the scene", () => {
    const drawing = applyScene(start, definition, { id: "d", label: "D", shading: "technical", projection: "orthographic", background: "white" });
    assert.deepEqual([drawing.shading, drawing.projection, drawing.background], ["technical", "orthographic", "white"]);
    assert.deepEqual(applyScene(drawing, definition, { id: "s", label: "S" }), start);
  });

  it("replaces the arrangement but keeps the reader's look", () => {
    const before = { ...start, explode: 0.4, hiddenParts: ["U1"] };
    const after = applyScene(before, definition, { id: "s", label: "S", layers: { case: "hide" } }, { ...start, background: "black" });
    assert.deepEqual([after.explode, after.hiddenParts, after.background, after.layers], [0, [], "black", { case: "hide" }]);
  });

  it("forgets an isolated layer or a selection that the model no longer has", () => {
    const known = [...layers.values()];
    const parts = [{ id: "U1" }];
    const gone: StageState = { ...start, isolate: { kind: "layer", id: "renamed" }, selected: "U9", explode: 1 };
    assert.deepEqual(dropUnknown(gone, known, parts), { ...start, explode: 1 });
    const kept: StageState = { ...start, isolate: { kind: "part", id: "U1" }, selected: "U1" };
    assert.equal(dropUnknown(kept, known, parts), kept);
  });

  it("round-trips a full state and camera, names with separators included", () => {
    const state: StageState = {
      ...start,
      layers: { case: "ghost" },
      isolate: { kind: "part", id: "J1.a;b" },
      hiddenParts: ["R1,2", "C%3"],
      filtersOff: [],
      explode: 0.5,
      section: { axis: "z", at: 0.25, flip: true },
      shading: "technical",
      projection: "orthographic",
      background: "#a1b2c3",
      dimensions: true,
      selected: "部品:1",
    };
    const camera = { target: [1, -2, 3], azimuth: 0.5, elevation: -0.25, height: 80 } as const;
    // The link goes through one more URL encoding on its way.
    const url = new URL("https://example.com/");
    url.searchParams.set("s", encodeState(state, definition, camera));
    assert.deepEqual(decodeState(new URL(url.href).searchParams.get("s")!, definition), { state, camera });
  });

  it("writes nothing for an untouched stage and survives a damaged link", () => {
    assert.equal(encodeState(start, definition), "");
    assert.deepEqual(decodeState("layers:case.x;section:q9;explode:NaN;camera:1,2;shading:neon;background:javascript;%%%", definition), { state: { ...start, layers: {} } });
  });
});

it("resets travel on scene changes and drops only malformed travel in shared views", () => {
  const scene = { id: "slide", label: "Slide", travel: { label: "Move", layer: "case", offset: [0, -32, 0], initialMm: 16 } } as const;
  const withTravel = { ...definition, scenes: [scene] };
  const first = applyScene(start, withTravel, scene);
  assert.deepEqual(first.travel, { scene: "slide", mm: 16 });
  const moved = { ...first, selected: "U1", explode: 0.5, travel: { scene: "slide", mm: 17.123456789 } };
  assert.deepEqual(decodeState(encodeState(moved, withTravel), withTravel).state, moved);
  assert.deepEqual(applyScene(moved, withTravel, scene), first);
  assert.deepEqual(applyScene(moved, withTravel, { id: "still", label: "Still" }), start);
  for (const bad of ["slide,33", "slide,-1", "slide,", "slide,NaN", "slide,1,", "other,12", "slide,0x1", "slide,Infinity"]) {
    assert.deepEqual(decodeState("explode:0.5;travel:" + bad + ";selected:U1", withTravel).state, { ...start, explode: 0.5, selected: "U1" });
  }
});

it("shares a stationary scene separately from travel and ignores removed scenes", () => {
  const slide = { id: "slide", label: "Slide", travel: { label: "Move", layer: "case", offset: [0, 32, 0] } } as const;
  const size = { id: "size", label: "Dimensions", dimensions: true };
  const study = { ...definition, scenes: [slide, size] };
  const state = applyScene(start, study, size);
  const link = encodeState(state, study, undefined, size.id);
  assert.deepEqual(decodeState(link, study), { state, scene: size.id });
  assert.deepEqual(decodeState(link + ";travel:slide,16", study), { state, scene: size.id });
  assert.deepEqual(decodeState(link, { ...study, scenes: [slide] }), { state });
  assert.deepEqual(decodeState("dimensions:1", study), { state });
  assert.equal(decodeState("travel:slide,16", study).scene, "slide");
});

it("restores only the travel default when a linked scene's range shrinks", () => {
  const study = (max: number, initialMm?: number): StageDefinition => ({
    ...definition,
    scenes: [{ id: "slide", label: "Lift", travel: {
      label: "Height", layer: "case", offset: [0, max, 0], ...(initialMm !== undefined && { initialMm }),
    } }],
  });
  const old = study(64);
  const camera = { target: [1, 2, 3], azimuth: 0.5, elevation: 0.25, height: 180 } as const;
  const saved = { ...start, selected: "U1", explode: 0.5, grid: true, notes: true };
  const withDistance = (mm: number) => ({ ...saved, travel: { scene: "slide", mm } });
  const link = encodeState(withDistance(40), old, camera, "slide");
  assert.deepEqual(decodeState(link, old), { scene: "slide", state: withDistance(40), camera });
  for (const initial of [16, undefined]) {
    const current = study(32, initial);
    const expected = { scene: "slide", state: withDistance(initial ?? 0), camera };
    assert.deepEqual(decodeState(link, current), expected);
    assert.deepEqual(decodeState(link.replace("slide,40", "slide,NaN"), current), expected);
    assert.deepEqual(decodeState(link.replace("slide,40", "slide,0"), current).state, withDistance(0));
    assert.deepEqual(decodeState(link.replace("scene:slide", "scene:gone"), current), { state: saved, camera });
    assert.deepEqual(decodeState("scene:gone;travel:slide,16", current), { state: start });
    assert.deepEqual(decodeState("travel:slide,32", current).state.travel, { scene: "slide", mm: 32 });
  }
});
