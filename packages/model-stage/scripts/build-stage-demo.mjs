#!/usr/bin/env node
// Generates the made-up synth module the documentation site shows in
// <ModelStage>: a panel, controls, two boards and their hardware, with the
// node names a real board export would have. Run after changing it:
//   node packages/circuit-doc/scripts/build-stage-demo.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// GLTFExporter reads its own Blob through this browser-only class.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    void blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend();
    });
  }
};

const OUT = fileURLToPath(new URL("../../../doc/public/models/", import.meta.url));
const material = (name, color, roughness = 0.5, metalness = 0) => new T.MeshStandardMaterial({ name, color, roughness, metalness });
const M = {
  panel: material("panel", "#d3d2cd", 0.45, 0.3),
  ink: material("ink", "#22262b", 0.8),
  knob: material("knob", "#24262a", 0.55),
  pointer: material("pointer", "#f4f1e8", 0.6),
  accentKnob: material("accent-knob", "#e8622c", 0.5),
  steel: material("steel", "#c2c6cb", 0.3, 0.95),
  black: material("black", "#1d1f22", 0.5),
  mask: material("mask", "#12503b", 0.38),
  maskDark: material("mask-dark", "#16375f", 0.38),
  silk: material("silk", "#f2f2ec", 0.8),
  gold: material("gold", "#d9b45a", 0.28, 0.95),
  tin: material("tin", "#cdd0d3", 0.35, 0.85),
  resin: material("resin", "#25272b", 0.55),
  ceramic: material("ceramic", "#b79a72", 0.6),
  can: material("can", "#c9ccd0", 0.3, 0.9),
  sleeve: material("sleeve", "#2c3f8f", 0.45),
  red: material("led-red", "#e0483a", 0.25),
  green: material("led-green", "#58c46a", 0.25),
  brass: material("brass", "#c9a24b", 0.3, 0.95),
};

const root = new T.Group();
root.name = "module";
const groups = new Map();
function add(group, name, geometry, mat, [x, y, z], rotate = [0, 0, 0]) {
  if (!groups.has(group)) {
    const created = new T.Group();
    created.name = group;
    groups.set(group, created);
    root.add(created);
  }
  const mesh = new T.Mesh(geometry, mat);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.rotation.set(...rotate);
  groups.get(group).add(mesh);
}
/** Equal shapes share one geometry, so the file stores each once. */
const once = (make) => {
  const made = new Map();
  return (...args) => {
    const key = args.join();
    if (!made.has(key)) made.set(key, make(...args));
    return made.get(key);
  };
};
const box = once((w, h, d, r = 0) => r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d));
/** A cylinder along Z. */
const rod = once((r, length, sides = 40, top = r) => new T.CylinderGeometry(top, r, length, sides).rotateX(Math.PI / 2));
const tube = once((outer, inner, length, sides = 40) => plate((shape) => shape.absarc(0, 0, outer, 0, Math.PI * 2), [[0, 0, inner]], length, sides / 4));
/** Extruded outline with round holes, centred on z = 0. */
function plate(outline, holes, depth, curveSegments = 10) {
  const shape = new T.Shape();
  outline(shape);
  for (const [x, y, r] of holes) {
    const hole = new T.Path();
    hole.absarc(x, y, r, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments }).translate(0, 0, -depth / 2);
}
const rectangle = (w, h) => (shape) => {
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();
};

// Panel, 8 HP × 3U
const KNOBS = [[-10.5, 38, 6.4], [10.5, 38, 6.4], [-10.5, 14, 4.6], [10.5, 14, 4.6]];
const JACKS = [-13, 0, 13].flatMap((x) => [[x, -20], [x, -37]]);
const LEDS = [[0, 27, "red"], [0, 5, "green"]];
const SCREWS = [[-12.7, 61.2], [12.7, 61.2], [-12.7, -61.2], [12.7, -61.2]];
add("panel", "panel~body", plate(rectangle(40.3, 128.5), [
  ...KNOBS.map(([x, y]) => [x, y, 3.6]),
  ...JACKS.map(([x, y]) => [x, y, 3.1]),
  ...LEDS.map(([x, y]) => [x, y, 1.6]),
  ...SCREWS.map(([x, y]) => [x, y, 1.7]),
], 2), M.panel, [0, 0, 0]);
const PRINT = 1.03;
for (const [i, [x, y, r]] of KNOBS.entries()) {
  for (let step = 0; step <= 10; step += 1) {
    const angle = (225 - step * 27) * (Math.PI / 180);
    const major = step % 5 === 0;
    add("panel", `panel~print~scale${i + 1}-${step}`, box(major ? 2 : 1.2, major ? 0.45 : 0.28, 0.05), M.ink,
      [x + Math.cos(angle) * (r + 2.4), y + Math.sin(angle) * (r + 2.4), PRINT], [0, 0, angle]);
  }
}
for (const [i, [x, y]] of JACKS.entries()) {
  add("panel", `panel~print~ring${i + 1}`, tube(5.6, 5.3, 0.05, 48), M.ink, [x, y, PRINT]);
}
add("panel", "panel~print~out", box(38, 13.4, 0.04), M.ink, [0, -37, PRINT - 0.01]);
add("panel", "panel~print~title", box(16, 0.6, 0.05), M.ink, [0, 53, PRINT]);

// Controls
for (const [i, [x, y, r]] of KNOBS.entries()) {
  const id = `RV${i + 1}`;
  const turn = [-0.6, 0.9, 2.2, -1.4][i];
  add("controls", `${id}~knob`, rod(r, 10.5, 64, r * 0.88), i === 0 ? M.accentKnob : M.knob, [x, y, 9.2]);
  add("controls", `${id}~skirt`, rod(r + 0.7, 1.6, 64, r + 0.2), M.knob, [x, y, 3.2]);
  add("controls", `${id}~pointer`, box(0.8, r * 0.8, 0.3), M.pointer, [x - Math.sin(turn) * r * 0.5, y + Math.cos(turn) * r * 0.5, 14.5], [0, 0, turn]);
  add("controls", `${id}~nut`, new T.CylinderGeometry(4.6, 4.6, 1.8, 6).rotateX(Math.PI / 2), M.steel, [x, y, 1.9]);
  add("controls", `${id}~bushing`, rod(3.4, 7, 32), M.steel, [x, y, -2.5]);
  add("controls", `${id}~body`, box(9.6, 11, 6.2, 0.5), M.black, [x, y, -7.9]);
}
for (const [i, [x, y]] of JACKS.entries()) {
  const id = `J${i + 1}`;
  add("controls", `${id}~nut`, tube(4, 1.8, 1.8, 48), i % 2 === 1 ? M.brass : M.steel, [x, y, 1.9]);
  add("controls", `${id}~bushing`, tube(2.95, 1.8, 4.6), M.steel, [x, y, -1.3]);
  add("controls", `${id}~body`, box(9, 10.4, 7.6, 0.4), M.black, [x, y, -7.4]);
}
for (const [i, [x, y, color]] of LEDS.entries()) {
  add("controls", `D${i + 1}~lens`, new T.CapsuleGeometry(1.5, 3, 8, 24).rotateX(Math.PI / 2), M[color], [x, y, -0.6]);
  for (const side of [-0.6, 0.6]) add("controls", `D${i + 1}~lead${side > 0 ? "A" : "K"}`, box(0.4, 0.4, 9), M.tin, [x + side, y, -7]);
}

// Boards
const CONTROL_Z = -12.2;
const CORE_Z = -27;
const POSTS = [[-15.5, 49], [15.5, 49], [-15.5, -50], [15.5, -50]];
function board(name, z, mask, face) {
  add(name, `${name}~substrate`, plate(rectangle(38, 108), POSTS.map(([x, y]) => [x, y, 1.6]), 1.5), mask, [0, 0, z]);
  for (const [i, [x, y]] of POSTS.entries()) add(name, `${name}~pad${i + 1}`, tube(2.9, 1.6, 1.62), M.gold, [x, y, z]);
  add(name, `${name}~silkscreen~edge`, box(30, 0.3, 0.04), M.silk, [0, 45, z + face * 0.78]);
}
board("control-board", CONTROL_Z, M.maskDark, -1);
board("core-board", CORE_Z, M.mask, -1);

const BACK = CORE_Z - 0.75;
function soic(id, x, y, pins, w = 3.9, h = 8.7) {
  add("core-parts", `${id}~body`, box(w, h, 1.5, 0.15), M.resin, [x, y, BACK - 0.95]);
  add("core-parts", `${id}~dot`, rod(0.35, 0.04, 20), M.silk, [x + w / 2 - 0.8, y + h / 2 - 0.8, BACK - 1.72]);
  for (let i = 0; i < pins / 2; i += 1) for (const side of [-1, 1]) {
    add("core-parts", `${id}~pin${side < 0 ? i + 1 : pins - i}`, box(1.1, 0.42, 0.25), M.tin, [x + side * (w / 2 + 0.5), y + h / 2 - 0.75 - i * 1.27, BACK - 0.14]);
  }
  for (const [dx, dy, sw, sh] of [[0, h / 2 + 0.5, w + 0.6, 0.18], [0, -h / 2 - 0.5, w + 0.6, 0.18]]) {
    add("core-board", `core-board~silkscreen~${id}${dy > 0 ? "a" : "b"}`, box(sw, sh, 0.04), M.silk, [x + dx, y + dy, BACK - 0.02]);
  }
}
soic("U1", -8, 26, 14);
soic("U2", 8, 26, 14);
soic("U3", 0, 5, 16, 7.5, 10.3);
soic("U4", -10, -18, 8, 3.9, 4.9);
for (let i = 0; i < 14; i += 1) {
  const x = -14 + (i % 7) * 4.65;
  const y = i < 7 ? 14.5 : -8;
  const isCap = i % 3 === 0;
  const id = isCap ? `C${i / 3 + 3}` : `R${i + 1}`;
  add("core-parts", `${id}~body`, box(isCap ? 1 : 1.1, 1.4, isCap ? 0.9 : 0.45), isCap ? M.ceramic : M.resin, [x, y, BACK - (isCap ? 0.5 : 0.28)]);
  for (const end of [-1, 1]) add("core-parts", `${id}~end${end > 0 ? 1 : 2}`, box(1.12, 0.35, isCap ? 0.94 : 0.49), M.tin, [x, y + end * 0.88, BACK - (isCap ? 0.5 : 0.28)]);
}
for (const [i, x] of [4, 13].entries()) {
  add("core-parts", `C${i + 1}~can`, rod(3.1, 7, 48), M.can, [x, -18, BACK - 4.4]);
  add("core-parts", `C${i + 1}~base`, box(6.6, 6.6, 1, 0.2), M.black, [x, -18, BACK - 0.55]);
  add("core-parts", `C${i + 1}~stripe`, tube(3.13, 3.08, 4.2, 48), M.sleeve, [x, -18, BACK - 4]);
}
add("core-parts", "J7~shroud", plate(rectangle(9, 20.6), [], 1.4), M.black, [0, -36, BACK - 0.9]);
for (const [x, y, w, h] of [[-4.1, -36, 0.9, 20.6], [4.1, -36, 0.9, 20.6], [0, -25.9, 9, 0.9], [0, -46.1, 9, 0.9]]) {
  add("core-parts", `J7~wall${x}${y}`, box(w, h, 8), M.black, [x, y, BACK - 4.4]);
}
for (let i = 0; i < 10; i += 1) add("core-parts", `J7~pin${i + 1}`, box(0.64, 0.64, 7.5), M.gold, [i % 2 ? 1.27 : -1.27, -30.9 - Math.floor(i / 2) * 2.54, BACK - 4]);

// Board-to-board headers and hardware
for (const [n, x] of [[8, -16.6], [9, 16.6]]) {
  add("headers", `J${n}~socket`, box(2.5, 25.4, 8.5), M.black, [x, 18, CORE_Z + 5]);
  add("headers", `J${n}~header`, box(2.5, 25.4, 2.5), M.black, [x, 18, CORE_Z + 10.6]);
  for (let i = 0; i < 10; i += 1) add("headers", `J${n}~pin${i + 1}`, box(0.6, 0.6, 3.4), M.gold, [x, 29.4 - i * 2.54, CORE_Z + 12.6]);
}
for (const [i, [x, y]] of POSTS.entries()) {
  add("hardware", `H${i + 1}~spacer`, new T.CylinderGeometry(2.7, 2.7, 13.2, 6).rotateX(Math.PI / 2), M.brass, [x, y, (CONTROL_Z + CORE_Z) / 2]);
  add("hardware", `H${i + 1}~screw`, rod(2.7, 1.7, 32), M.steel, [x, y, CORE_Z - 1.7]);
}
for (const [i, [x, y]] of SCREWS.entries()) {
  add("hardware", `H${i + 5}~head`, rod(2.8, 1.8, 40, 2.3), M.steel, [x, y, 1.95]);
  add("hardware", `H${i + 5}~thread`, rod(1.45, 7, 20), M.steel, [x, y, -2.4]);
  add("hardware", `H${i + 5}~slot`, box(3.6, 0.6, 0.1), M.ink, [x, y, 2.86], [0, 0, 0.5 + i]);
}

// glTF is metres
root.scale.setScalar(0.001);
root.updateMatrixWorld(true);
const glb = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false });
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}demo-module.glb`, Buffer.from(glb));

const definition = {
  version: 1,
  title: "Demo synth module",
  sources: [{ id: "module", url: "demo-module.glb" }],
  partPattern: "^([^~]+)",
  layers: [
    { id: "panel", label: "Panel", match: "panel", explode: [0, 0, 34] },
    {
      id: "controls", label: "Controls", match: "controls", explode: [0, 0, 14],
      layers: [
        { id: "knobs", label: "Knobs", match: "/^RV\\d+~(knob|skirt|pointer)$/", explode: [0, 0, 44] },
        { id: "nuts", label: "Nuts", match: "/^(RV|J)\\d+~nut$/", explode: [0, 0, 31] },
      ],
    },
    { id: "control-board", label: "Control board", match: "control-board" },
    { id: "headers", label: "Headers", match: "headers", explode: [0, 0, -13] },
    {
      id: "core", label: "Core board", match: "core-board", explode: [0, 0, -28],
      layers: [{ id: "core-parts", label: "Components", match: "core-parts", explode: [0, 0, -12] }],
    },
    { id: "hardware", label: "Spacers and screws", match: "/^H[1-4]~/", explode: [0, 0, -13], uncut: true },
    { id: "panel-screws", label: "Panel screws", match: "/^H[5-8]~/", explode: [0, 0, 56], uncut: true },
  ],
  filters: [
    { id: "print", label: "Panel print", match: "panel~print~*" },
    { id: "silkscreen", label: "Silkscreen", match: "*~silkscreen~*" },
  ],
  parts: {
    RV1: { label: "Coarse tune", facts: [["Type", "9 mm potentiometer"], ["Value", "100 kΩ linear"]] },
    RV2: { label: "Fine tune", facts: [["Type", "9 mm potentiometer"], ["Value", "100 kΩ linear"]] },
    J1: { label: "1V/oct input", facts: [["Type", "3.5 mm mono jack"]] },
    U1: { label: "Quad op amp", facts: [["Package", "SOIC-14"], ["Role", "CV summing"]] },
    U3: { label: "Oscillator core", facts: [["Package", "SOIC-16W"], ["Role", "Sawtooth core"]] },
    J7: { label: "Power input", facts: [["Type", "2 × 5 shrouded header"], ["Supply", "±12 V"]] },
  },
  notes: [
    { label: "Tuning", part: "RV1" },
    { label: "Outputs", at: [0, -37, 4] },
    { label: "Oscillator core", part: "U3" },
    { label: "Power input", part: "J7" },
  ],
  scenes: [
    { id: "assembled", label: "Assembled" },
    { id: "exploded", label: "Exploded", explode: 1, view: "iso" },
    { id: "boards", label: "Boards", layers: { panel: "ghost", controls: "ghost", "panel-screws": "hide" }, view: "rear" },
    { id: "inside", label: "Cut open", section: { axis: "x", at: 0.76 }, view: "cut" },
    { id: "drawing", label: "Drawing", shading: "technical", projection: "orthographic", view: "front", dimensions: true, background: "white" },
  ],
  views: [
    { id: "rear", label: "Rear angle", direction: [-0.7, 0.35, -1] },
    { id: "cut", label: "Cut face", direction: [1, 0.3, 0.55] },
  ],
};
writeFileSync(`${OUT}demo-module.stage.json`, `${JSON.stringify(definition, null, 2)}\n`);
console.log(`demo-module.glb ${(glb.byteLength / 1024).toFixed(0)} KiB, ${[...groups.values()].reduce((n, g) => n + g.children.length, 0)} meshes`);
