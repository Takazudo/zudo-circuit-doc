import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Texture, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { collectMeshes, markNodePieces } from "../../src/stage/runtime/collect.ts";
import { MaterialLibrary } from "../../src/stage/runtime/materials.ts";

/** The wrappers loadSource adds: source > orientation > file root. */
function placed(root: Object3D, scale = 1): Group {
  const oriented = new Group();
  oriented.scale.setScalar(scale);
  oriented.add(root);
  const source = new Group();
  source.add(oriented);
  return source;
}

function named(name: string): Mesh {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  mesh.name = name;
  return mesh;
}

/** A binary glTF whose nodes share one mesh with two materials, as CAD exporters write chips. */
function chipsGlb(nodes: readonly number[]): ArrayBuffer {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const primitive = (material: number) => ({ attributes: { POSITION: 0 }, material });
  const json = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes }],
    nodes: [{ name: "U1", mesh: 0 }, { name: "U2", mesh: 0, translation: [5, 0, 0] }],
    meshes: [{ name: "SOIC", primitives: [primitive(0), primitive(1)] }],
    materials: [{ name: "body" }, { name: "pins" }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteLength: positions.byteLength }],
    buffers: [{ byteLength: positions.byteLength }],
  });
  const text = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4));
  const glb = new Uint8Array(20 + text.length + 8 + positions.byteLength);
  const view = new DataView(glb.buffer);
  const words = [0x46546c67, 2, glb.length, text.length, 0x4e4f534a];
  words.forEach((word, i) => view.setUint32(i * 4, word, true));
  glb.set(text, 20);
  view.setUint32(20 + text.length, positions.byteLength, true);
  view.setUint32(24 + text.length, 0x004e4942, true);
  glb.set(new Uint8Array(positions.buffer), 28 + text.length);
  return glb.buffer;
}

async function chips(nodes: readonly number[]): Promise<Object3D> {
  const { scene, parser } = await new GLTFLoader().parseAsync(chipsGlb(nodes), "");
  markNodePieces(scene, parser.associations as never);
  return scene;
}

describe("collectMeshes", () => {
  it("keeps the whole transform of a mesh whose parent is a mesh too", () => {
    const parent = named("body");
    const child = named("lid");
    parent.position.set(0.01, 0, 0);
    child.position.set(0, 0.002, 0);
    parent.add(child);
    const root = new Group();
    root.add(parent, named("other"));
    const lid = collectMeshes(placed(root, 1000), "m").find((entry) => entry.mesh === child)!;
    assert.deepEqual(new Vector3().setFromMatrixPosition(lid.world).toArray().map(Math.round), [10, 2, 0]);
    assert.equal(Math.round(new Vector3().setFromMatrixScale(lid.world).x), 1000);
    assert.deepEqual(lid.identity.path, ["body", "lid"]);
  });

  it("names the pieces of a multi-material glTF node after the node", async () => {
    const found = collectMeshes(placed(await chips([0, 1])), "board").map(({ identity }) => [identity.path.join("/"), identity.material]);
    assert.deepEqual(found, [["U1", "body"], ["U1", "pins"], ["U2", "body"], ["U2", "pins"]]);
  });

  it("names a file that is one multi-material node after that node", async () => {
    assert.deepEqual(collectMeshes(placed(await chips([0])), "board").map(({ identity }) => identity.path), [["U1"], ["U1"]]);
  });
});

describe("finishes", () => {
  it("keep a decal see-through, and replace only the maps they set a value for", () => {
    const library = new MaterialLibrary({ matte: { metalness: 0 } });
    const decal = new MeshStandardMaterial({ map: new Texture(), normalMap: new Texture(), roughnessMap: new Texture(), metalnessMap: new Texture(), transparent: true, alphaTest: 0.5 });
    const plastic = library.base(decal, "plastic");
    assert.deepEqual([plastic.transparent, plastic.alphaTest, plastic.map, plastic.normalMap, plastic.roughnessMap], [true, 0.5, decal.map, decal.normalMap, null]);
    const matte = library.base(decal, "matte");
    assert.deepEqual([matte.roughnessMap, matte.metalnessMap], [decal.roughnessMap, null]);
    assert.equal(library.base(decal, "mask-green").transparent, false);
  });
});

it("disposes a late object with shared resources exactly once", async () => {
  const { loadSource } = await import("../../src/stage/runtime/load.ts");
  const abort = new AbortController();
  const material = new MeshStandardMaterial({ map: new Texture() });
  const mesh = new Mesh(new BoxGeometry(), material);
  mesh.add(new Mesh(mesh.geometry, material));
  const released: string[] = [];
  material.addEventListener("dispose", () => released.push("material"));
  material.map!.addEventListener("dispose", () => released.push("texture"));
  mesh.geometry.addEventListener("dispose", () => released.push("geometry"));
  let finish!: (mesh: Object3D) => void;
  const pending = new Promise<Object3D>((resolve) => { finish = resolve; });
  const load = loadSource({ id: "part" }, 0, abort.signal, { part: () => pending }, () => assert.fail());
  abort.abort();
  finish(mesh);
  await assert.rejects(load, { name: "AbortError" });
  assert.deepEqual(released.sort(), ["geometry", "material", "texture"]);
});

it("converts programmatic parent and child meshes once in either frame", async () => {
  const { loadSource } = await import("../../src/stage/runtime/load.ts");
  for (const up of ["y", "z"] as const) {
    const parent = named("parent");
    const child = named("child");
    parent.add(child);
    if (up === "y") {
      parent.position.set(0.01, 0.03, -0.02);
      child.position.set(0, 0.004, 0);
    } else {
      parent.position.set(10, 20, 30);
      child.position.set(0, 0, 4);
    }
    const placed = await loadSource({ id: "tree", up, unit: up === "y" ? "m" : "mm" }, 0,
      new AbortController().signal, { tree: () => parent }, () => assert.fail());
    const found = collectMeshes(placed, "tree");
    assert.deepEqual(found.map((entry) => entry.identity.path), [["parent"], ["parent", "child"]]);
    for (const [i, entry] of found.entries()) {
      assert.ok(new Vector3().setFromMatrixPosition(entry.world).distanceTo(new Vector3(10, 30 + 4 * i, -20)) < 1e-4);
    }
  }
});

it("releases shared resources once per failed attempt, including later sources", async () => {
  const { createStage } = await import("../../src/stage/runtime/create-stage.ts");
  const { initialState } = await import("../../src/stage/state.ts");
  const definition = { version: 1, title: "Shared", sources: [{ id: "first" }, { id: "late" }, { id: "broken" }] } as const;
  const geometry = new BoxGeometry();
  const texture = new Texture();
  const material = new MeshStandardMaterial({ map: texture });
  const counts = { geometry: 0, material: 0, texture: 0, extra: 0 };
  geometry.addEventListener("dispose", () => counts.geometry++);
  material.addEventListener("dispose", () => counts.material++);
  texture.addEventListener("dispose", () => counts.texture++);
  for (const attempt of [1, 2]) {
    let finish!: (object: Object3D) => void;
    const pending = new Promise<Object3D>((resolve) => { finish = resolve; });
    const late = new Mesh(geometry, material);
    const extra = new BoxGeometry();
    extra.addEventListener("dispose", () => counts.extra++);
    late.add(new Mesh(extra, material));
    // Failure occurs before any browser or WebGL setup.
    await assert.rejects(createStage({} as HTMLElement, {
      definition, state: initialState(definition), objects: {
        first: () => new Mesh(geometry, material),
        late: () => pending,
        broken: async () => { throw new Error("rejected source"); },
      },
    }), /rejected source/u);
    assert.deepEqual(counts, { geometry: attempt, material: attempt, texture: attempt, extra: attempt - 1 });
    finish(late);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(counts, { geometry: attempt, material: attempt, texture: attempt, extra: attempt });
  }
});
