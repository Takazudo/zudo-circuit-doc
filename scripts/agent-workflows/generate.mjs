#!/usr/bin/env node
// Regenerate the Claude Code, Grok and compatibility entries from the
// canonical .agents/skills. Idempotent: a second run changes nothing.
//   node scripts/agent-workflows/generate.mjs [--root <dir>]

import { mkdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildEntries } from "./lib/entries.mjs";

export function generate(root) {
  const changed = [];
  for (const [rel, content] of buildEntries(root)) {
    const full = path.join(root, rel);
    if (existsSync(full) && readFileSync(full, "utf8") === content) continue;
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
    changed.push(rel);
  }
  return changed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rootIndex = process.argv.indexOf("--root");
  const root = rootIndex > 0 ? path.resolve(process.argv[rootIndex + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  try {
    const changed = generate(root);
    console.log(changed.length ? `wrote ${changed.length} entr${changed.length === 1 ? "y" : "ies"}:\n${changed.join("\n")}` : "entries are up to date");
  } catch (error) {
    console.error(`generate: ${error.message}`);
    process.exit(1);
  }
}
