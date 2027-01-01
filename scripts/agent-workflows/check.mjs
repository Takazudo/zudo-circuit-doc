#!/usr/bin/env node
// Validate the agent-workflow contract: canonical skills, generated entries,
// aliases (no missing targets, no cycles, no double registration), no
// home-directory dependencies, and the root AGENTS.md / CLAUDE.md split.
//   node scripts/agent-workflows/check.mjs [--root <dir>]

import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkRepository } from "./lib/entries.mjs";

const rootIndex = process.argv.indexOf("--root");
const root = rootIndex > 0 ? path.resolve(process.argv[rootIndex + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const problems = checkRepository(root);
for (const problem of problems) console.error(`FAIL ${problem}`);
if (problems.length > 0) process.exit(1);
console.log("agent workflows: ok");
