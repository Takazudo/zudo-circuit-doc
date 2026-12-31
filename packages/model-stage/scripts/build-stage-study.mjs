// Original MIT-licensed boxes, authored here in stage mm. No external inputs.
// Run with Node from any directory. A and B share the same origin and axes.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const out = new URL("../../../doc/public/models/stage-study/", import.meta.url);
mkdirSync(out, { recursive: true });
const paint = (name, color) => new MeshStandardMaterial({ name, color, roughness: 0.56 });
const slate = paint("slate", "#435670");
const ice = paint("ice", "#accde4");
const coral = paint("coral", "#f75a31");
const teal = paint("teal", "#08837a");
const brass = paint("brass", "#ffc14a");

for (const name of ["a", "b", "a-z"]) {
  const zUp = name === "a-z";
  const root = new Group();
  const moving = new Group();
  moving.name = "Lift";
  root.add(moving);
  const guides = new BoxGeometry(9, 144, 12);
  function box(parent, id, position, size, material) {
    const mesh = new Mesh(size instanceof BoxGeometry ? size : new BoxGeometry(...size), material);
    mesh.name = id;
    mesh.position.set(...position);
    parent.add(mesh);
  }
  box(root, "Plinth", [0, 5, 0], [119, 10, 119], slate);
  box(root, "Left", [-44, 82, -33], guides, [ice, slate, ice, slate, ice, slate]);
  box(root, "Right", [44, 82, -33], guides, [ice, slate, ice, slate, ice, slate]);
  box(root, "Bridge", [0, 158.35, -33], [108, 8.7, 18], teal);
  box(root, "Datum", [10, 30, -20], [8, 8, 8], brass);
  box(moving, "Tray", [0, 66, 9], [99, 8, 78], teal);
  box(moving, "Handle", [-22, 74, 43], [40, 8, 10], coral);
  if (name === "b") box(moving, "Flag", [33, 91, 36], [24, 42, 8], brass);
  // Export two equivalent representations of A, including the datum center
  // [10,20,30] in Z-up mm and [.01,.03,-.02] in Y-up metres.
  if (zUp) root.rotation.x = Math.PI / 2;
  else root.scale.setScalar(0.001);
  const bytes = Buffer.from(await new GLTFExporter().parseAsync(root, { binary: true }));
  writeFileSync(new URL(name + ".glb", out), bytes);
  const definition = {
    version: 1, title: "Lift study " + name.toUpperCase(),
    sources: [{ id: "study", url: name + ".glb", unit: zUp ? "mm" : "m", up: zUp ? "z" : "y",
      sha256: createHash("sha256").update(bytes).digest("hex") }],
    layers: [
      { id: "frame", label: "Frame", match: ["Left", "Right", "Bridge", "Plinth", "Datum"] },
      { id: "lift", label: "Lift", match: "Lift", explode: [0, 0, 38], layers: [
        { id: "grip", label: "Handle", match: "Handle", explode: [0, 10, 0] },
      ] },
    ],
    parts: { Datum: { facts: [["Center (mm)", "10, 30, −20"]] } },
    notes: [{ part: "Handle", label: "Moving handle" }],
    scenes: [
      { id: "slide", label: "Lift", travel: { label: "Lift height", layer: "lift", offset: [0, 32, 0] } },
      { id: "size", label: "Dimensions", dimensions: true },
    ],
  };
  writeFileSync(new URL(name + ".stage.json", out), JSON.stringify(definition, null, 2) + "\n");
}
