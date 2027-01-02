#!/usr/bin/env node
// Resolve (and with --write apply) dependency bumps for l-zudo-bump and
// l-deps-bump. Dry-run by default; a run that finds any error writes nothing.
//
//   node scripts/agent-workflows/deps-resolve.mjs --mode zudo [--write] [--json] [pkg...]
//   node scripts/agent-workflows/deps-resolve.mjs --mode deps [--level minor|patch] [--write] [--json] [pkg...]
//   node scripts/agent-workflows/deps-resolve.mjs audit-diff <before.json> <after.json>
//
// --registry-fixture <dir> reads packuments from <dir>/<name with / as __>.json
// instead of the registry; --now <ISO time> fixes the release-age clock.

import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyEditsToText, diffAudits, findPinMentions, parseWorkspacePolicy, planBumps } from "./lib/deps-core.mjs";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// Generated or frozen trees: the template is rewritten by `pnpm sync:template`
// from examples/empty, test fixtures keep their own purpose, and the LED
// corpus is hash-locked.
const SKIPPED_DIRS = new Set(["node_modules", "dist", ".zfb", ".zfb-build", ".zudo-doc", "_temp-resource"]);
const SKIPPED_PATHS = ["fixtures", "packages/create-zudo-circuit-doc/templates", "packages/create-zudo-circuit-doc/test/fixtures"];
const PIN_FILES = ["AGENTS.md", "ZUDO_DEPS_PINS.md", "examples/empty/ZUDO_DEPS_PINS.md", "examples/minimal/ZUDO_DEPS_PINS.md"];

export function discoverManifests(root) {
  const found = [];
  const walk = (dir) => {
    const rel = path.relative(root, dir).split(path.sep).join("/");
    if (rel && (SKIPPED_PATHS.some((skip) => rel === skip || rel.startsWith(`${skip}/`)) || existsSync(path.join(dir, ".git")))) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory() && !SKIPPED_DIRS.has(entry.name) && entry.name !== ".git") walk(path.join(dir, entry.name));
      if (entry.isFile() && entry.name === "package.json") found.push(path.join(dir, entry.name));
    }
  };
  walk(root);
  return found.sort().map((file) => {
    let lockDir = path.dirname(file);
    while (!existsSync(path.join(lockDir, "pnpm-lock.yaml")) && lockDir !== root && lockDir.startsWith(root)) lockDir = path.dirname(lockDir);
    return {
      path: path.relative(root, file).split(path.sep).join("/"),
      lockDir: path.relative(root, lockDir).split(path.sep).join("/") || ".",
      json: JSON.parse(readFileSync(file, "utf8")),
    };
  });
}

export function readPolicies(root, lockDirs) {
  const policies = new Map();
  for (const lockDir of lockDirs) {
    const file = path.join(root, lockDir, "pnpm-workspace.yaml");
    policies.set(lockDir, parseWorkspacePolicy(existsSync(file) ? readFileSync(file, "utf8") : ""));
  }
  return policies;
}

export function fixtureRegistry(dir) {
  return async (name) => {
    const file = path.join(dir, `${name.replace("/", "__")}.json`);
    if (!existsSync(file)) return { error: "404 not found" };
    return JSON.parse(readFileSync(file, "utf8"));
  };
}

export function httpRegistry(base = process.env.npm_config_registry || "https://registry.npmjs.org") {
  return async (name) => {
    try {
      const response = await fetch(`${base.replace(/\/$/u, "")}/${name.replace("/", "%2f")}`, { headers: { accept: "application/json" } });
      if (!response.ok) return { error: `HTTP ${response.status}` };
      return await response.json();
    } catch (error) {
      return { error: error.message };
    }
  };
}

async function fetchAll(names, fetcher, counts) {
  const packuments = new Map();
  const queue = [...names];
  const worker = async () => {
    while (queue.length > 0) {
      const name = queue.shift();
      counts.set(name, (counts.get(name) ?? 0) + 1);
      packuments.set(name, await fetcher(name));
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, names.length) }, worker));
  return packuments;
}

/** Write every file or none: stage temp files, then rename; restore on failure. */
export function writeAllOrNothing(root, contents) {
  const staged = [];
  try {
    for (const [rel, text] of contents) {
      const temp = path.join(root, `${rel}.deps-resolve-${process.pid}.tmp`);
      writeFileSync(temp, text);
      staged.push([temp, path.join(root, rel)]);
    }
  } catch (error) {
    for (const [temp] of staged) if (existsSync(temp)) unlinkSync(temp);
    throw error;
  }
  const originals = new Map();
  const done = [];
  try {
    for (const [temp, target] of staged) {
      originals.set(target, readFileSync(target, "utf8"));
      renameSync(temp, target);
      done.push(target);
    }
  } catch (error) {
    for (const target of done) writeFileSync(target, originals.get(target));
    for (const [temp] of staged) if (existsSync(temp)) unlinkSync(temp);
    throw error;
  }
}

export async function resolve({ root = DEFAULT_ROOT, mode, level = "minor", only = [], write = false, fetcher, now = new Date(), failAfterStage = false }) {
  const manifests = discoverManifests(root);
  const lockDirs = [...new Set(manifests.map((manifest) => manifest.lockDir))];
  const policies = readPolicies(root, lockDirs);
  const probe = planBumps({ manifests, packuments: new Map(), policies, mode, level, only, now });
  const counts = new Map();
  const packuments = await fetchAll(probe.resolvedPackages, fetcher, counts);
  const plan = planBumps({ manifests, packuments, policies, mode, level, only, now });
  const pinFiles = PIN_FILES.filter((rel) => existsSync(path.join(root, rel))).map((rel) => ({ path: rel, text: readFileSync(path.join(root, rel), "utf8") }));
  const pins = findPinMentions(pinFiles, plan.bumps);
  const templateSync = plan.bumps.some((row) => row.manifest.startsWith("examples/empty/"));
  const result = { mode, level, scanned: manifests.length, ...plan, pins, templateSync, fetches: Object.fromEntries(counts), written: [] };
  if (!write) return result;
  if (plan.errors.length > 0) {
    result.refused = `${plan.errors.length} error row(s); nothing was written`;
    return result;
  }
  const byManifest = new Map();
  for (const row of plan.bumps) {
    if (!byManifest.has(row.manifest)) byManifest.set(row.manifest, []);
    byManifest.get(row.manifest).push(row);
  }
  const contents = new Map();
  for (const [rel, edits] of byManifest) {
    contents.set(rel, applyEditsToText(readFileSync(path.join(root, rel), "utf8"), edits));
  }
  if (failAfterStage) throw new Error("simulated failure before writing");
  writeAllOrNothing(root, contents);
  result.written = [...contents.keys()];
  return result;
}

function printTable(result) {
  console.log(`Scanned ${result.scanned} package.json (${result.mode} mode${result.mode === "deps" ? `, ${result.level}` : ""})`);
  for (const row of result.rows) {
    const arrow = row.action === "bump" ? `${row.spec} -> ${row.newSpec}` : row.spec;
    console.log(`${row.action.padEnd(10)} ${row.name.padEnd(40)} ${arrow.padEnd(28)} ${row.manifest} [${row.field}]${row.reason ? ` — ${row.reason}` : ""}`);
    for (const note of row.notes ?? []) console.log(`           note: ${note}`);
  }
  for (const problem of result.peerProblems) console.log(`peer ${problem.severity}: ${problem.message}`);
  for (const pin of result.pins) console.log(`pin record: ${pin.path}:${pin.line} names ${pin.name} ${pin.from} (target ${pin.to})`);
  if (result.templateSync) console.log("examples/empty changed: run `pnpm sync:template` and `pnpm check:template`.");
  for (const lockDir of result.lockDirs) console.log(`install once: ${lockDir === "." ? "pnpm install" : `pnpm --dir ${lockDir} install`}`);
  if (result.refused) console.log(`refused: ${result.refused}`);
  else if (result.written.length > 0) console.log(`wrote: ${result.written.join(", ")}`);
  else console.log("dry run: nothing written");
}

async function main(argv) {
  if (argv[0] === "audit-diff") {
    const [before, after] = argv.slice(1).map((file) => JSON.parse(readFileSync(file, "utf8")));
    const diff = diffAudits(before, after);
    console.log(JSON.stringify(diff, null, 2));
    return diff.introduced.length > 0 ? 1 : 0;
  }
  const options = { mode: null, level: "minor", only: [], write: false, json: false, fixture: null, now: new Date(), root: DEFAULT_ROOT };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--mode") options.mode = argv[++index];
    else if (arg === "--level") options.level = argv[++index];
    else if (arg === "--write") options.write = true;
    else if (arg === "--dry-run") options.write = false;
    else if (arg === "--json") options.json = true;
    else if (arg === "--registry-fixture") options.fixture = argv[++index];
    else if (arg === "--now") options.now = new Date(argv[++index]);
    else if (arg === "--root") options.root = path.resolve(argv[++index]);
    else if (arg.startsWith("-")) throw new Error(`Unknown option ${arg}`);
    else options.only.push(arg);
  }
  if (!["zudo", "deps"].includes(options.mode)) throw new Error("--mode zudo|deps is required");
  if (!["minor", "patch"].includes(options.level)) throw new Error("--level must be minor or patch");
  if (Number.isNaN(options.now.getTime())) throw new Error("--now is not a valid time");
  const fetcher = options.fixture ? fixtureRegistry(path.resolve(options.fixture)) : httpRegistry();
  const result = await resolve({ ...options, fetcher });
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else printTable(result);
  if (result.errors.length > 0 && result.rows.every((row) => row.action === "error")) console.error("Every lookup failed: check registry access before concluding packages are missing.");
  return result.errors.length > 0 ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
    console.error(`deps-resolve: ${error.message}`);
    process.exit(2);
  });
}
