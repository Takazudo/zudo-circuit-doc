import {
  BufferGeometry,
  Color,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  type Material,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { VRMLLoader } from "three/addons/loaders/VRMLLoader.js";

import { formatOf, sourcePlacement, type StageSource } from "../definition.ts";
import { markNodePieces } from "./collect.ts";

/** Capture ownership before assembly detaches meshes and replaces materials. */
export function sourceResources(root: Object3D): Set<{ dispose(): void }> {
  const owned = new Set<{ dispose(): void }>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.geometry) owned.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!material) continue;
      owned.add(material);
      for (const value of Object.values(material)) {
        const texture = value as { isTexture?: boolean; dispose(): void } | null;
        if (texture?.isTexture) owned.add(texture);
      }
    }
  });
  return owned;
}

export type LoadProgress = { readonly loaded: number; readonly total: number };

/** Objects a host builds itself, keyed by source id. The stage takes ownership. */
export type StageObjects = Readonly<Record<string, () => Object3D | Promise<Object3D>>>;

const DEFAULT_COLORS = ["#9aa3ad", "#c0b8a8", "#7f8f9f", "#b5a48f", "#8c9a8c"];

/** Load one source and place it in the stage's frame: millimetres, +Y up, +Z front. */
export async function loadSource(
  source: StageSource,
  index: number,
  signal: AbortSignal,
  objects: StageObjects,
  onProgress: (progress: LoadProgress) => void,
  disposeLate: (resource: { dispose(): void }) => void = (resource) => resource.dispose(),
): Promise<Group> {
  signal.throwIfAborted();
  const provided = Object.hasOwn(objects, source.id) ? objects[source.id] : undefined;
  let object: Object3D;
  if (provided !== undefined) {
    object = await provided();
  } else {
    if (source.url === undefined) throw new Error(`Source "${source.id}" has no URL and no object`);
    const bytes = await download(source, signal, onProgress);
    signal.throwIfAborted();
    object = await parse(bytes, source, index);
  }
  if (signal.aborted) {
    for (const resource of sourceResources(object)) disposeLate(resource);
    signal.throwIfAborted();
  }

  const { millimetres, up } = sourcePlacement(provided === undefined ? source : { unit: "mm", up: "y", ...source });
  const oriented = new Group();
  oriented.add(object);
  oriented.scale.setScalar(millimetres);
  if (up === "z") oriented.rotation.x = -Math.PI / 2;
  const placed = new Group();
  placed.name = source.id;
  placed.add(oriented);
  placed.rotation.set(...(source.rotation ?? [0, 0, 0]).map(MathUtils.degToRad) as [number, number, number]);
  placed.position.set(...(source.position ?? [0, 0, 0]));
  placed.updateMatrixWorld(true);
  return placed;
}

async function download(source: StageSource, signal: AbortSignal, onProgress: (progress: LoadProgress) => void): Promise<ArrayBuffer> {
  const response = await fetch(source.url!, { signal });
  if (!response.ok) throw new Error(`${source.url} answered HTTP ${response.status}`);
  const bytes = await readAll(response, onProgress);
  if (source.sha256 !== undefined) {
    if (!crypto.subtle) throw new Error("SHA-256 verification requires HTTPS or localhost");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const actual = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (actual !== source.sha256) throw new Error(`${source.url} does not match its recorded SHA-256`);
  }
  return bytes;
}

async function readAll(response: Response, onProgress: (progress: LoadProgress) => void): Promise<ArrayBuffer> {
  // A compressed response announces its wire length, not what arrives here.
  const encoded = response.headers.get("content-encoding") !== null;
  const total = encoded ? 0 : Number(response.headers.get("content-length") ?? 0);
  if (response.body === null) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress({ loaded, total });
  }
  const bytes = new Uint8Array(loaded);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes.buffer;
}

async function parse(bytes: ArrayBuffer, source: StageSource, index: number): Promise<Object3D> {
  const format = formatOf(source);
  if (format === "glb") {
    const { scene, parser } = await new GLTFLoader().parseAsync(bytes, "");
    markNodePieces(scene, parser.associations as ReadonlyMap<unknown, { readonly nodes?: number; readonly primitives?: number }>);
    return scene;
  }
  if (format === "stl") {
    const geometry = new STLLoader().parse(bytes);
    const mesh = new Mesh<BufferGeometry, Material>(geometry, new MeshStandardMaterial({
      color: new Color(source.color ?? DEFAULT_COLORS[index % DEFAULT_COLORS.length]),
      roughness: 0.6,
      metalness: 0.05,
    }));
    mesh.name = source.label ?? source.id;
    return mesh;
  }
  const model = new VRMLLoader().parse(new TextDecoder().decode(bytes), "");
  model.name = source.label ?? source.id;
  return model;
}
