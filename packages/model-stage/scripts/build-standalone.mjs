#!/usr/bin/env node
// Bundles ./mount with three.js and zfb's client runtime into standalone/, for
// plain HTML pages. The engine is a second file the first one imports by relative
// URL, so the folder works from any path. Part of `pnpm build`.
import { copyFileSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = join(ROOT, "standalone");

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);

const { metafile } = await build({
  absWorkingDir: ROOT,
  entryPoints: { "model-stage": "src/mount.tsx" },
  outdir: OUT,
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "none",
  chunkNames: "[name]-[hash]",
  metafile: true,
  logLevel: "warning",
});

const css = ["tokens.css", "styles.css"].map((name) => readFileSync(join(ROOT, name), "utf8"));
writeFileSync(join(OUT, "model-stage.css"), css.join("\n"));
copyFileSync(join(ROOT, "LICENSE"), join(OUT, "LICENSE"));
writeFileSync(join(OUT, "model-stage.d.ts"), 'export * from "../lib/mount.js";\n');

// Everything bundled is MIT, which asks for its notice to travel with the code.
const bundled = new Set(Object.keys(metafile.inputs).flatMap((path) => /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//u.exec(path)?.[1] ?? []));
const notices = [...bundled].map((path) => {
  const directory = realpathSync(resolve(ROOT, path));
  const { name, version, license } = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
  if (license !== "MIT") throw new Error(`${name} is ${license}; review its terms before bundling it`);
  return `${name}@${version}\n\n${readFileSync(join(directory, "LICENSE"), "utf8").trim()}\n`;
}).sort();
writeFileSync(join(OUT, "THIRD-PARTY-LICENSES.txt"), notices.join(`\n${"-".repeat(72)}\n\n`));

for (const [path, { bytes }] of Object.entries(metafile.outputs)) console.log(`${path} ${(bytes / 1024).toFixed(0)} KiB`);
