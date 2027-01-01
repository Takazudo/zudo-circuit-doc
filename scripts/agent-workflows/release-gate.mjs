#!/usr/bin/env node
// Read-only gate for the frozen-develop release flow (see .agents/skills/l-release).
//
//   node scripts/agent-workflows/release-gate.mjs integration --approved <sha>
//   node scripts/agent-workflows/release-gate.mjs sync --evidence <file.json>
//
// The evidence file: { "mainSha", "integratedSha", "approval": { "sha" },
// "ci": { "ok", "problems" }, "publications": [{ "package", "version", "missing" }] }.
// It never pushes; it prints the one command to run when every check passes.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkIntegration, planDevelopSync } from "./lib/release-gate-core.mjs";

const git = (...args) => {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};
const isAncestor = (ancestor, descendant) => {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", ancestor, descendant], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

function report(result) {
  for (const problem of result.problems) console.log(`FAIL ${problem}`);
  for (const warning of result.warnings ?? []) console.log(`WARN ${warning}`);
  for (const step of result.steps) console.log(`NEXT ${step}`);
  console.log(result.ok ? "verdict: ok" : "verdict: refused");
  return result.ok ? 0 : 1;
}

function main(argv) {
  const [command, ...rest] = argv;
  const option = (name) => {
    const index = rest.indexOf(name);
    return index >= 0 ? rest[index + 1] : undefined;
  };
  const developHead = git("rev-parse", "--verify", "--quiet", "origin/develop");
  const mainHead = git("rev-parse", "--verify", "--quiet", "origin/main");
  if (command === "integration") {
    const approvedSha = option("--approved");
    return report(checkIntegration({
      approvedSha,
      developHead,
      mainHead,
      approvedOnDevelop: Boolean(developHead && approvedSha && isAncestor(approvedSha, developHead)),
      mainInApproved: Boolean(mainHead && approvedSha && isAncestor(mainHead, approvedSha)),
    }));
  }
  if (command === "sync") {
    const file = option("--evidence");
    if (!file) throw new Error("--evidence <file> is required");
    const evidence = JSON.parse(readFileSync(file, "utf8"));
    return report(planDevelopSync({
      ...evidence,
      developHead,
      developInMain: Boolean(developHead && evidence.mainSha && isAncestor(developHead, evidence.mainSha)),
    }));
  }
  throw new Error("usage: release-gate.mjs integration --approved <sha> | sync --evidence <file>");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    console.error(`release-gate: ${error.message}`);
    process.exit(2);
  }
}
