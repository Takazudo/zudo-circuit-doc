#!/usr/bin/env node
// Guard: the published shape of @takazudo/zudo-model-stage. Run after `build`:
//   1. Every literal `exports` target exists, with `types` before `default`.
//   2. `files` covers the package boundary entries.
//   3. The island root still starts with "use client" (zfb registers islands per
//      file; a lost directive means no hydration).
//   4. No lib import specifier ends in `.ts`/`.tsx` (Node refuses type stripping
//      under node_modules), and none names a circuit package.
//   5. The root entry's built import graph is closed: no three.js, no zfb.
//   6. standalone/ is self-contained: relative imports only, next to it.
//
// Usage: node scripts/check-package-shape.mjs   (exit 1 on any violation)

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LIB = join(PKG_ROOT, "lib");
const STANDALONE = join(PKG_ROOT, "standalone");
const manifest = JSON.parse(readFileSync(join(PKG_ROOT, "package.json"), "utf8"));

const REQUIRED_FILES = ["lib", "standalone", "styles.css", "tokens.css", "README.md", "LICENSE", "CHANGELOG.md"];
const REQUIRED_PATHS = ["standalone/model-stage.js", "standalone/model-stage.css", "standalone/model-stage.d.ts", "standalone/THIRD-PARTY-LICENSES.txt"];
const ISLAND_ROOT = "lib/islands/model-stage-island.js";
// Static `from "…"`, bare side-effect `import "…"`, and dynamic `import("…")`.
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"'\n]+)\1/gu;

const errors = [];
const specifiers = (path) => [...readFileSync(path, "utf8").matchAll(SPECIFIER)].map((match) => match[2]);

for (const [subpath, target] of Object.entries(manifest.exports)) {
  const keys = typeof target === "string" ? [] : Object.keys(target);
  if (keys.includes("types") && keys.indexOf("types") > keys.indexOf("default")) errors.push(`exports["${subpath}"] must list "types" before "default"`);
  for (const path of typeof target === "string" ? [target] : Object.values(target)) {
    if (!path.includes("*") && !existsSync(join(PKG_ROOT, path))) errors.push(`exports["${subpath}"] target "${path}" does not exist (run the package build first)`);
  }
}
for (const entry of REQUIRED_FILES) if (!manifest.files.includes(entry)) errors.push(`files is missing "${entry}"`);
for (const path of [...REQUIRED_PATHS, ISLAND_ROOT]) if (!existsSync(join(PKG_ROOT, path))) errors.push(`${path} does not exist (run the package build first)`);

if (errors.length === 0) {
  if (!/^["']use client["'];?\s*\n/u.test(readFileSync(join(PKG_ROOT, ISLAND_ROOT), "utf8"))) errors.push(`${ISLAND_ROOT} does not start with "use client"`);

  for (const entry of readdirSync(LIB, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
    const path = join(entry.parentPath, entry.name);
    for (const specifier of specifiers(path)) {
      if (/\.tsx?$/u.test(specifier)) errors.push(`${relative(PKG_ROOT, path)} imports "${specifier}" (a .ts/.tsx specifier survived the build)`);
      if (specifier.includes("circuit-doc")) errors.push(`${relative(PKG_ROOT, path)} imports "${specifier}"`);
    }
  }

  const seen = new Set();
  const walk = (path) => {
    if (seen.has(path)) return;
    seen.add(path);
    for (const specifier of specifiers(path)) {
      if (specifier.startsWith(".")) walk(resolve(dirname(path), specifier));
      else errors.push(`the root entry reaches "${specifier}" through ${relative(PKG_ROOT, path)}`);
    }
  };
  walk(join(LIB, "index.js"));

  for (const name of readdirSync(STANDALONE).filter((name) => name.endsWith(".js"))) {
    const { imports } = await parseImports(join(STANDALONE, name));
    for (const specifier of imports) {
      if (!/^\.\/[^/]+\.js$/u.test(specifier) || !existsSync(join(STANDALONE, specifier))) errors.push(`standalone/${name} imports "${specifier}"`);
    }
  }
}

/** Minified code holds import-like text in strings, so ask a real parser. */
async function parseImports(path) {
  const { build } = await import("esbuild");
  const { metafile } = await build({ entryPoints: [path], bundle: true, write: false, metafile: true, format: "esm", outdir: "unused", logLevel: "silent", plugins: [{ name: "external", setup: (plugin) => plugin.onResolve({ filter: /.*/ }, (args) => args.kind === "entry-point" ? undefined : { path: args.path, external: true }) }] });
  return { imports: Object.values(metafile.inputs).flatMap((input) => input.imports.map((edge) => edge.path)) };
}

if (errors.length > 0) {
  console.error("check:shape FAILED for @takazudo/zudo-model-stage:");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(`OK — @takazudo/zudo-model-stage package shape (${Object.keys(manifest.exports).length} exports resolved, root entry without three.js, self-contained standalone build).`);
