import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Every module an entry reaches, dynamic imports included, plus bare imports. */
async function reach(entry: string): Promise<{ readonly own: readonly string[]; readonly bare: ReadonlySet<string> }> {
  const { metafile } = await build({
    absWorkingDir: PACKAGE_ROOT,
    entryPoints: [entry],
    bundle: true,
    packages: "external",
    format: "esm",
    outdir: "unused",
    write: false,
    metafile: true,
    logLevel: "silent",
  });
  const bare = Object.values(metafile.inputs).flatMap((input) => input.imports).filter((edge) => edge.external === true).map((edge) => edge.path);
  return { own: Object.keys(metafile.inputs), bare: new Set(bare) };
}

describe("package boundaries", () => {
  it("keeps the root entry free of three.js and every other package", async () => {
    const { own, bare } = await reach("src/index.ts");
    assert.ok(own.includes("src/stage/state.ts"), "the graph was walked");
    assert.deepEqual([...bare], []);
  });

  it("lets the engine load without zfb", async () => {
    const { bare } = await reach("src/engine.ts");
    assert.ok(bare.has("three"));
    assert.deepEqual([...bare].filter((name) => !/^three(?:\/|$)/u.test(name)), []);
  });

  it("loads three.js for the island only through the engine's dynamic import", async () => {
    const { metafile } = await build({
      absWorkingDir: PACKAGE_ROOT,
      entryPoints: ["src/islands.ts"],
      bundle: true,
      splitting: true,
      packages: "external",
      format: "esm",
      outdir: "unused",
      write: false,
      metafile: true,
      logLevel: "silent",
    });
    const entry = metafile.outputs["unused/islands.js"];
    assert.ok(entry);
    const eager = new Set<string>();
    const follow = (output: typeof entry): void => {
      for (const edge of output.imports) {
        if (edge.kind === "dynamic-import" || eager.has(edge.path)) continue;
        eager.add(edge.path);
        const next = metafile.outputs[edge.path];
        if (next !== undefined) follow(next);
      }
    };
    follow(entry);
    assert.ok(eager.has("@takazudo/zfb/zudo-react"));
    assert.deepEqual([...eager].filter((path) => /^three(?:\/|$)/u.test(path)), []);
  });

  it("imports nothing from the circuit packages", () => {
    const files = ["src", "scripts"].flatMap((dir) =>
      readdirSync(join(PACKAGE_ROOT, dir), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name)));
    assert.ok(files.length > 10);
    for (const file of files) {
      assert.doesNotMatch(readFileSync(file, "utf8"), /(?:from|import)\s*\(?\s*["'][^"']*circuit-doc/u, file);
    }
  });
});
