import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { Box3, Vector3 } from "three";
import { parseStageDefinition } from "../../src/stage/definition.ts";
import { collectMeshes } from "../../src/stage/runtime/collect.ts";
import { loadSource } from "../../src/stage/runtime/load.ts";

const dir = new URL("../../../../doc/public/models/stage-study/", import.meta.url);

async function study(id: string) {
  const definition = parseStageDefinition(JSON.parse(readFileSync(new URL(id + ".stage.json", dir), "utf8")));
  const source = definition.sources[0]!;
  const bytes = readFileSync(new URL(source.url!, dir));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), source.sha256);
  const placed = await loadSource({ ...source, url: "data:model/gltf-binary;base64," + bytes.toString("base64") }, 0, new AbortController().signal, {}, () => {});
  return collectMeshes(placed, source.id);
}

function close(actual: Vector3, expected: number[]) {
  assert.ok(actual.distanceTo(new Vector3(...expected)) < 1e-4, actual.toArray() + " vs " + expected);
}

it("preserves identity, winding and coordinates across both source frames", async () => {
  const a = await study("a");
  const z = await study("a-z");
  const b = await study("b");
  const names = a.map(({ identity }) => identity.path.at(-1));
  for (const side of ["Left", "Right"]) assert.equal(names.filter((name) => name === side).length, 6);
  assert.ok(!names.includes("Flag") && b.some(({ identity }) => identity.path.at(-1) === "Flag"));
  assert.deepEqual(a.map(({ identity }) => identity), z.map(({ identity }) => identity));
  const bounds = new Box3();
  let triangles = 0;
  for (const [index, { mesh, world, identity }] of a.entries()) {
    const other = z[index]!;
    if (identity.path.at(-1) === "Datum") {
      close(new Vector3().setFromMatrixPosition(world), [10, 30, -20]);
      close(new Vector3().setFromMatrixPosition(other.world), [10, 30, -20]);
    }
    const indices = mesh.geometry.index!;
    assert.deepEqual(indices.array, other.mesh.geometry.index!.array);
    triangles += indices.count / 3;
    const points = mesh.geometry.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      const point = new Vector3().fromBufferAttribute(points, i).applyMatrix4(world);
      bounds.expandByPoint(point);
      close(new Vector3().fromBufferAttribute(other.mesh.geometry.getAttribute("position"), i).applyMatrix4(other.world), point.toArray());
      const normal = new Vector3().fromBufferAttribute(mesh.geometry.getAttribute("normal"), i).transformDirection(world);
      close(new Vector3().fromBufferAttribute(other.mesh.geometry.getAttribute("normal"), i).transformDirection(other.world), normal.toArray());
    }
    for (let i = 0; i < indices.count; i += 3) {
      const point = (j: number) => new Vector3().fromBufferAttribute(points, indices.getX(i + j));
      const normal = new Vector3().fromBufferAttribute(mesh.geometry.getAttribute("normal"), indices.getX(i));
      assert.ok(point(1).sub(point(0)).cross(point(2).sub(point(0))).dot(normal) > 0);
    }
  }
  assert.equal(triangles, 7 * 12);
  close(bounds.min, [-59.5, 0, -59.5]);
  close(bounds.max, [59.5, 162.7, 59.5]);
});
