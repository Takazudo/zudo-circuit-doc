import type { Material, Matrix4, Mesh, Object3D } from "three";

import type { MeshIdentity } from "../layers.ts";

export type CollectedMesh = {
  readonly mesh: Mesh;
  readonly identity: MeshIdentity;
  /** Taken while the hierarchy is whole: a mesh can be the parent of another. */
  readonly world: Matrix4;
};

/**
 * three.js turns a glTF node whose mesh has several materials into a group and
 * names the pieces after the shared mesh, so `U1` and `U2` would both hold a
 * `SOIC`. Marked pieces go by their node's name instead.
 */
const PIECE_OF_NODE = "zcdPieceOfNode";

export function markNodePieces(root: Object3D, associations: ReadonlyMap<unknown, { readonly nodes?: number; readonly primitives?: number }>): void {
  root.traverse((object) => {
    const own = associations.get(object);
    const isPiece = own?.primitives !== undefined && own.nodes === undefined && associations.get(object.parent)?.nodes !== undefined;
    if (isPiece && nameOf(object.parent!) !== "") object.userData[PIECE_OF_NODE] = true;
  });
}

function nameOf(object: Object3D): string {
  return String(object.userData.name ?? object.name);
}

function isBody(object: Object3D): boolean {
  return (object as Mesh).isMesh === true || object.children.some((child) => child.userData[PIECE_OF_NODE] === true);
}

/** `placed` is a source as loadSource returns it: source > orientation > file root. */
export function collectMeshes(placed: Object3D, source: string): readonly CollectedMesh[] {
  const found: CollectedMesh[] = [];
  placed.updateWorldMatrix(true, true);
  // Names start below the file's own root, and wrapper nodes that only hold one
  // child say nothing about structure.
  let root = placed.children[0]?.children[0] ?? placed;
  while (root.children.length === 1 && !isBody(root) && !isBody(root.children[0]!)) root = root.children[0]!;
  const visit = (object: Object3D, path: readonly string[]): void => {
    const name = object.userData[PIECE_OF_NODE] === true || (object === root && !isBody(object)) ? "" : nameOf(object);
    const here = name === "" ? path : [...path, name];
    const mesh = object as Mesh;
    if (mesh.isMesh === true) {
      const own = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material | undefined;
      found.push({ mesh, identity: { source, path: here.length > 0 ? here : [source], material: own?.name ?? "" }, world: mesh.matrixWorld.clone() });
    }
    for (const child of object.children) visit(child, here);
  };
  visit(root, []);
  return found;
}
