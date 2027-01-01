// Contract tests for scripts/agent-workflows: generated entries, the local
// dependency resolver, the frozen-develop release gate and the workflow
// triggers. Run: node --test scripts/agent-workflows/contract.test.mjs

import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { checkRepository, buildEntries, readManifest } from "./lib/entries.mjs";
import { generate } from "./generate.mjs";
import { classifySpec, diffAudits, parseWorkspacePolicy, planBumps } from "./lib/deps-core.mjs";
import { compareVersions, satisfies } from "./lib/semver.mjs";
import { resolve } from "./deps-resolve.mjs";
import { checkIntegration, planDevelopSync } from "./lib/release-gate-core.mjs";
import { evaluateCiRuns, parseCoordinatorInputs, planCoordinator, planResume } from "../lib/release-core.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const temps = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (prefix) => {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

/** A copy of just the files the entry contract reads. */
function entrySandbox() {
  const dir = tempDir("agent-entries-");
  for (const rel of [".agents", ".claude", ".grok", "scripts/agent-workflows/manifest.json", "AGENTS.md", "CLAUDE.md", "dev-docs/publishing.md"]) {
    if (existsSync(path.join(ROOT, rel))) cpSync(path.join(ROOT, rel), path.join(dir, rel), { recursive: true });
  }
  return dir;
}
const writeManifest = (dir, mutate) => {
  const file = path.join(dir, "scripts/agent-workflows/manifest.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  mutate(manifest);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
};
const snapshot = (dir) => {
  const files = {};
  for (const top of [".agents", ".claude", ".grok"]) {
    const base = path.join(dir, top);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) {
        const full = path.join(entry.parentPath ?? entry.path, entry.name);
        files[path.relative(dir, full)] = readFileSync(full, "utf8");
      }
    }
  }
  return files;
};

describe("agent entries", () => {
  test("the repository passes the contract check", () => {
    assert.deepEqual(checkRepository(ROOT), []);
  });

  test("regenerating twice changes nothing", () => {
    const dir = entrySandbox();
    rmSync(path.join(dir, ".claude"), { recursive: true });
    rmSync(path.join(dir, ".grok"), { recursive: true });
    rmSync(path.join(dir, ".agents/skills/release"), { recursive: true });
    assert.ok(generate(dir).length > 0);
    const first = snapshot(dir);
    assert.deepEqual(generate(dir), []);
    assert.deepEqual(snapshot(dir), first);
    assert.deepEqual(first, snapshot(ROOT), "committed entries equal a fresh generation");
    assert.deepEqual(checkRepository(dir), []);
  });

  test("compatibility entries keep their arguments and point at l-release", () => {
    const entries = buildEntries(ROOT);
    for (const rel of [".claude/skills/l-make-release/SKILL.md", ".agents/skills/release/SKILL.md"]) {
      const text = entries.get(rel);
      assert.ok(text, rel);
      assert.match(text, /\$ARGUMENTS/u);
      assert.match(text, /same arguments/u);
      assert.match(text, /\.agents\/skills\/l-release\/SKILL\.md/u);
      assert.match(text, /argument-hint: "\[major\|minor\|patch\]/u);
    }
    for (const [rel, text] of entries) {
      assert.match(text, /\$ARGUMENTS/u, rel);
      const link = /\]\(([^)]+)\)/u.exec(text)[1];
      assert.ok(existsSync(path.join(ROOT, path.dirname(rel), link)), `${rel} -> ${link}`);
    }
    assert.equal(entries.has(".grok/skills/l-make-release/SKILL.md"), false, "aliases are registered only where they existed");
  });

  test("a missing alias target is refused", () => {
    const dir = entrySandbox();
    writeManifest(dir, (m) => {
      m.aliases.broken = { target: "l-nowhere", tools: ["claude"] };
    });
    assert.ok(checkRepository(dir).some((p) => p.includes("l-nowhere")));
  });

  test("an alias cycle is refused", () => {
    const dir = entrySandbox();
    writeManifest(dir, (m) => {
      m.aliases.a = { target: "b", tools: ["claude"] };
      m.aliases.b = { target: "a", tools: ["claude"] };
    });
    assert.ok(checkRepository(dir).some((p) => p.startsWith("alias cycle")));
  });

  test("a missing canonical skill is refused", () => {
    const dir = entrySandbox();
    rmSync(path.join(dir, ".agents/skills/l-deps-bump"), { recursive: true });
    assert.ok(checkRepository(dir).some((p) => p.includes("l-deps-bump/SKILL.md is missing")));
  });

  test("double registration and stray entries are refused", () => {
    const dir = entrySandbox();
    writeManifest(dir, (m) => {
      m.aliases["l-release-audit"] = { target: "l-release", tools: ["claude"] };
    });
    assert.ok(checkRepository(dir).some((p) => p.includes("both as a skill and as an alias")));
    const stray = entrySandbox();
    mkdirSync(path.join(stray, ".claude/skills/make-release"), { recursive: true });
    writeFileSync(path.join(stray, ".claude/skills/make-release/SKILL.md"), "---\nname: make-release\n---\n");
    assert.ok(checkRepository(stray).some((p) => p.includes(".claude/skills/make-release")));
  });

  test("hand edits to a generated entry are detected", () => {
    const dir = entrySandbox();
    const file = path.join(dir, ".claude/skills/l-release/SKILL.md");
    writeFileSync(file, `${readFileSync(file, "utf8")}extra\n`);
    assert.ok(checkRepository(dir).some((p) => p.includes("out of date")));
  });

  test("home-directory dependencies are refused", () => {
    const dir = entrySandbox();
    const file = path.join(dir, ".agents/skills/l-zudo-bump/SKILL.md");
    writeFileSync(file, `${readFileSync(file, "utf8")}\nRun node "$HOME/.claude/skills/x/run.mjs".\n`);
    assert.ok(checkRepository(dir).some((p) => p.includes("home directory")));
  });

  test("root CLAUDE.md must import AGENTS.md on its first line", () => {
    const dir = entrySandbox();
    writeFileSync(path.join(dir, "CLAUDE.md"), "# Guide\n");
    assert.ok(checkRepository(dir).some((p) => p.includes("@AGENTS.md")));
  });

  test("generated-project entry files stay self-contained", () => {
    // create-zudo-circuit-doc --agent claude deletes AGENTS.md, so the
    // template's CLAUDE.md can never import it.
    for (const dir of ["examples/empty", "examples/minimal", "packages/create-zudo-circuit-doc/templates/default"]) {
      const claude = readFileSync(path.join(ROOT, dir, "CLAUDE.md"), "utf8");
      assert.doesNotMatch(claude, /^@AGENTS\.md/mu, dir);
      assert.equal(claude, readFileSync(path.join(ROOT, dir, "AGENTS.md"), "utf8"), dir);
    }
  });

  test("the manifest names all five canonical workflows", () => {
    assert.deepEqual(readManifest(ROOT).skills, ["l-release", "l-release-audit", "l-release-recover", "l-zudo-bump", "l-deps-bump"]);
  });
});

// ---------------------------------------------------------------- resolver

const NOW = new Date("2027-01-02T12:00:00Z");
const hoursAgo = (hours) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();

function packument(name, versions, { tags = {}, peers = {} } = {}) {
  const doc = { name, "dist-tags": tags, versions: {}, time: {} };
  for (const [version, age] of Object.entries(versions)) {
    doc.versions[version] = { version, ...(peers[version] ? { peerDependencies: peers[version] } : {}) };
    doc.time[version] = hoursAgo(age);
  }
  return doc;
}

function repoSandbox(files) {
  const dir = tempDir("deps-resolve-");
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
  }
  return dir;
}

const WORKSPACE_POLICY = 'packages:\n  - "packages/*"\nminimumReleaseAgeExclude:\n  - "@takazudo/*"\ntrustPolicyExclude:\n  - "@takazudo/*"\n';

function fakeRegistry(docs) {
  const calls = [];
  return {
    calls,
    fetcher: async (name) => {
      calls.push(name);
      return docs[name] ?? { error: "404 not found" };
    },
  };
}

describe("semver", () => {
  test("numeric prerelease identifiers compare numerically", () => {
    assert.equal(compareVersions("1.0.0-next.10", "1.0.0-next.9"), 1);
    assert.equal(compareVersions("1.0.0", "1.0.0-next.99"), 1);
    assert.equal(satisfies("19.4.0", "^19.3.1"), true);
    assert.equal(satisfies("20.0.0", "^19.3.1"), false);
    assert.equal(satisfies("0.29.0", "^0.28.0"), false);
    assert.equal(satisfies("1.0.0-next.10", "^1.0.0-next.9"), true);
    assert.equal(satisfies("1.1.0-next.1", "^1.0.0"), false);
    assert.equal(satisfies("19.5.0", "<=19"), true);
    assert.equal(satisfies("19.5.0", ">=18 <=19"), true);
    assert.equal(satisfies("20.0.0", "<=19"), false);
    assert.equal(satisfies("1.2.5", ">1.2"), false);
    assert.equal(satisfies("1.3.0", ">1.2"), true);
    assert.equal(satisfies("1.2.0", "<1.2"), false);
    assert.equal(satisfies("2.3.5", "1.0 - 2.3"), true);
    assert.equal(satisfies("2.4.0", "1.0 - 2.3"), false);
    assert.equal(satisfies("2.3.4", "1.0.0 - 2.3.4"), true);
  });

  test("spec classification", () => {
    assert.equal(classifySpec("workspace:^").kind, "workspace");
    assert.equal(classifySpec("npm:real-pkg@^1.2.0").kind, "alias");
    assert.equal(classifySpec("npm:real-pkg@^1.2.0").inner.operator, "^");
    assert.deepEqual([classifySpec("npm:@takazudo/zfb@10.2.0").kind, classifySpec("npm:@takazudo/zfb@10.2.0").target], ["alias", "@takazudo/zfb"]);
    assert.equal(classifySpec("npm:@scope/x").target, "@scope/x");
    assert.equal(classifySpec("next").kind, "tag");
    assert.equal(classifySpec("github:o/r").kind, "non-registry");
    assert.equal(classifySpec("^8 || ^9").kind, "range");
    assert.equal(classifySpec("0.1.0-next.58").line, "next");
  });

  test("workspace policy parsing keeps quoted scopes and version entries", () => {
    const policy = parseWorkspacePolicy(readFileSync(path.join(ROOT, "pnpm-workspace.yaml"), "utf8"));
    assert.ok(policy.minimumReleaseAgeExclude.includes("@takazudo/*"));
    assert.ok(policy.minimumReleaseAgeExclude.includes("@takazudo/zfb-slugify@10.2.0"));
    assert.deepEqual(policy.trustPolicyExclude, ["@takazudo/*"]);
    assert.equal(policy.minimumReleaseAge, null, "the pnpm 11 default (24 h) applies");
  });
});

describe("dependency resolver", () => {
  const baseRepo = () => repoSandbox({
    "pnpm-workspace.yaml": WORKSPACE_POLICY,
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    "package.json": { name: "root", private: true, devDependencies: { "@takazudo/zfb": "10.2.0", "left-pad": "1.1.0" } },
    "packages/a/package.json": {
      name: "a",
      dependencies: { "@takazudo/zfb": "10.2.0", "@takazudo/edge": "0.1.0-next.9", aliased: "npm:left-pad@^1.1.0", "zfb-alias": "npm:@takazudo/zfb@10.2.0", sibling: "workspace:*" },
      peerDependencies: { "@takazudo/zfb": "^10.2.0" },
    },
    "tools/deploy/pnpm-workspace.yaml": 'packages:\n  - "."\nminimumReleaseAgeExclude:\n  - "@takazudo/*"\n',
    "tools/deploy/pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    "tools/deploy/package.json": { name: "deploy", private: true, dependencies: { "left-pad": "1.1.0" } },
  });
  const docs = () => ({
    "@takazudo/zfb": packument("@takazudo/zfb", { "10.2.0": 900, "10.2.1": 1 }),
    "@takazudo/edge": packument("@takazudo/edge", { "0.1.0-next.9": 50, "0.1.0-next.10": 1, "0.1.0-next.2": 800 }, { tags: { next: "0.1.0-next.9" } }),
    "left-pad": packument("left-pad", { "1.1.0": 900, "1.1.3": 100, "1.2.0": 1, "2.0.0": 500 }),
  });

  test("a first-party release one hour old is eligible; a third-party one waits out 24 h", async () => {
    const dir = baseRepo();
    const zudo = await resolve({ root: dir, mode: "zudo", fetcher: fakeRegistry(docs()).fetcher, now: NOW });
    assert.ok(zudo.bumps.some((row) => row.name === "@takazudo/zfb" && row.target === "10.2.1"));
    assert.equal(zudo.bumps.find((row) => row.name === "zfb-alias").newSpec, "npm:@takazudo/zfb@10.2.1", "scoped aliases resolve through the aliased package");
    const deps = await resolve({ root: dir, mode: "deps", fetcher: fakeRegistry(docs()).fetcher, now: NOW });
    const leftPad = deps.rows.find((row) => row.name === "left-pad" && row.manifest === "package.json");
    assert.equal(leftPad.target, "1.1.3", "1.2.0 is an hour old and held; 2.0.0 is a major");
    assert.ok(leftPad.notes.some((note) => note.includes("1440-minute") && note.includes("1.2.0")));
  });

  test("next.10 outranks next.9 and a stale next tag is flagged", async () => {
    const result = await resolve({ root: baseRepo(), mode: "zudo", fetcher: fakeRegistry(docs()).fetcher, now: NOW });
    const edge = result.rows.find((row) => row.name === "@takazudo/edge");
    assert.equal(edge.newSpec, "0.1.0-next.10");
    assert.ok(edge.notes.some((note) => note.startsWith("stale tag")));
  });

  test("dry run writes nothing; the composite write resolves each package once", async () => {
    const dir = baseRepo();
    const before = readFileSync(path.join(dir, "packages/a/package.json"), "utf8");
    const registry = fakeRegistry(docs());
    const dry = await resolve({ root: dir, mode: "deps", fetcher: registry.fetcher, now: NOW });
    assert.deepEqual(dry.written, []);
    assert.equal(readFileSync(path.join(dir, "packages/a/package.json"), "utf8"), before);

    const write = fakeRegistry(docs());
    const result = await resolve({ root: dir, mode: "deps", write: true, fetcher: write.fetcher, now: NOW });
    assert.deepEqual(Object.values(result.fetches), [1], "left-pad resolved once for three manifests");
    assert.deepEqual(result.lockDirs, [".", "tools/deploy"], "one install per lockfile");
    const a = JSON.parse(readFileSync(path.join(dir, "packages/a/package.json"), "utf8"));
    assert.equal(a.dependencies.aliased, "npm:left-pad@^1.1.3");
    assert.equal(a.dependencies.sibling, "workspace:*");
    assert.equal(JSON.parse(readFileSync(path.join(dir, "tools/deploy/package.json"), "utf8")).dependencies["left-pad"], "1.1.3");
  });

  test("a peer conflict writes nothing", async () => {
    const dir = baseRepo();
    const registryDocs = docs();
    registryDocs["@takazudo/zfb"] = packument("@takazudo/zfb", { "10.2.0": 900, "11.0.0": 1 });
    const files = ["package.json", "packages/a/package.json"].map((rel) => readFileSync(path.join(dir, rel), "utf8"));
    const result = await resolve({ root: dir, mode: "zudo", write: true, fetcher: fakeRegistry(registryDocs).fetcher, now: NOW });
    assert.match(result.refused, /nothing was written/u);
    assert.ok(result.errors.some((row) => /peer @takazudo\/zfb@"\^10\.2\.0"/u.test(row.reason)));
    assert.deepEqual(["package.json", "packages/a/package.json"].map((rel) => readFileSync(path.join(dir, rel), "utf8")), files);
  });

  test("a failure before writing leaves every file unchanged", async () => {
    const dir = baseRepo();
    const files = ["package.json", "packages/a/package.json", "tools/deploy/package.json"].map((rel) => readFileSync(path.join(dir, rel), "utf8"));
    await assert.rejects(resolve({ root: dir, mode: "deps", write: true, fetcher: fakeRegistry(docs()).fetcher, now: NOW, failAfterStage: true }));
    assert.deepEqual(["package.json", "packages/a/package.json", "tools/deploy/package.json"].map((rel) => readFileSync(path.join(dir, rel), "utf8")), files);
  });

  test("a registry failure is an error row, never an absence", async () => {
    const result = await resolve({ root: baseRepo(), mode: "zudo", write: true, fetcher: fakeRegistry({}).fetcher, now: NOW });
    assert.ok(result.errors.length > 0);
    assert.deepEqual(result.written, []);
  });

  test("compatible levels: 0.x stays in its minor, patch stays in its minor", () => {
    const manifests = [{ path: "package.json", lockDir: ".", json: { dependencies: { zero: "^0.28.0", one: "1.2.0" } } }];
    const packuments = new Map([
      ["zero", packument("zero", { "0.28.0": 900, "0.28.2": 900, "0.29.0": 900 })],
      ["one", packument("one", { "1.2.0": 900, "1.2.5": 900, "1.4.0": 900, "2.0.0": 900 })],
    ]);
    const policies = new Map([[".", parseWorkspacePolicy("")]]);
    const minor = planBumps({ manifests, packuments, policies, mode: "deps", level: "minor", now: NOW });
    assert.deepEqual(minor.bumps.map((row) => `${row.name}@${row.newSpec}`).sort(), ["one@1.4.0", "zero@^0.28.2"]);
    const patch = planBumps({ manifests, packuments, policies, mode: "deps", level: "patch", now: NOW });
    assert.deepEqual(patch.bumps.map((row) => `${row.name}@${row.newSpec}`).sort(), ["one@1.2.5", "zero@^0.28.2"]);
  });

  test("the generated template and test fixtures are never scanned", async () => {
    const dir = baseRepo();
    mkdirSync(path.join(dir, "packages/create-zudo-circuit-doc/templates/default"), { recursive: true });
    writeFileSync(path.join(dir, "packages/create-zudo-circuit-doc/templates/default/package.json"), JSON.stringify({ dependencies: { "left-pad": "1.1.0" } }));
    const result = await resolve({ root: dir, mode: "deps", fetcher: fakeRegistry(docs()).fetcher, now: NOW });
    assert.ok(result.rows.every((row) => !row.manifest.includes("templates/")));
  });

  test("audit comparison separates introduced, resolved and unchanged advisories", () => {
    const advisory = (id, module) => ({ id, module_name: module, severity: "high", title: `${module} issue` });
    const diff = diffAudits({ advisories: { 1: advisory(1, "a"), 2: advisory(2, "b") } }, { advisories: { 2: advisory(2, "b"), 3: advisory(3, "c") } });
    assert.deepEqual(diff.introduced.map((x) => x.module), ["c"]);
    assert.deepEqual(diff.resolved.map((x) => x.module), ["a"]);
    assert.deepEqual(diff.unchanged.map((x) => x.module), ["b"]);
  });

  test("pin records naming an old version are reported", async () => {
    const dir = baseRepo();
    writeFileSync(path.join(dir, "ZUDO_DEPS_PINS.md"), "- `@takazudo/zfb` pinned: 10.2.0\n- unrelated 10.2.0\n");
    const result = await resolve({ root: dir, mode: "zudo", fetcher: fakeRegistry(docs()).fetcher, now: NOW });
    assert.deepEqual(result.pins.map((pin) => `${pin.path}:${pin.line}`), ["ZUDO_DEPS_PINS.md:1"]);
  });
});

// ------------------------------------------------------------ release gate

const sha = (c) => c.repeat(40);

describe("release gate", () => {
  test("partial publication resumes only the missing steps", () => {
    const base = { packageName: "runtime", version: "0.6.0", preparedSha: sha("a"), remoteTag: { commit: sha("a") } };
    assert.deepEqual(planResume({ ...base, registry: { state: "absent" }, githubRelease: { state: "absent" } }).steps, ["publish", "github-release"]);
    assert.deepEqual(planResume({ ...base, registry: { state: "present" }, githubRelease: { state: "absent" } }).steps, ["github-release"]);
    assert.equal(planResume({ ...base, registry: { state: "present" }, githubRelease: { state: "present" } }).done, true);
    assert.throws(() => planResume({ ...base, remoteTag: { commit: sha("b") }, registry: { state: "absent" }, githubRelease: { state: "absent" } }), /never move a pushed tag/u);
    assert.throws(() => planResume({ ...base, registry: { state: "uncertain", reason: "timeout" }, githubRelease: { state: "absent" } }), /uncertain/u);
  });

  test("an earlier successful publish job is never republished", () => {
    const plan = planCoordinator({
      packageName: "runtime", version: "0.6.0", sha: sha("a"), tag: "v0.6.0", mainHead: sha("b"), inMain: true,
      manifestVersion: "0.6.0", changelog: { ok: true }, generatedChangelogHasEntry: true, ci: { ok: true, problems: [] },
      remoteTag: { commit: sha("a") }, registry: { state: "absent", packageExists: true }, githubRelease: { state: "absent" },
      publisherRuns: [{ status: "completed", conclusion: "failure", url: "https://example.invalid/run/1", publishJob: { conclusion: "success" } }],
    });
    assert.equal(plan.action, "wait");
  });

  test("nothing is published from develop", () => {
    assert.throws(() => parseCoordinatorInputs({ packageName: "runtime", version: "0.6.0", sha: sha("a"), ref: "refs/heads/develop" }), /only from main/u);
    assert.throws(() => planCoordinator({
      packageName: "runtime", version: "0.6.0", sha: sha("d"), tag: "v0.6.0", mainHead: sha("b"), inMain: false,
      manifestVersion: "0.6.0", changelog: { ok: true }, generatedChangelogHasEntry: true, ci: { ok: true, problems: [] },
      remoteTag: null, registry: { state: "absent", packageExists: true }, githubRelease: { state: "absent" },
    }), /not on main/u);
    assert.equal(evaluateCiRuns({ runs: [], sha: sha("a") }).ok, false, "a commit whose push CI was skipped cannot be released");
  });

  test("a stale approval or a later develop commit is refused at integration", () => {
    const facts = { approvedSha: sha("a"), developHead: sha("a"), mainHead: sha("f"), approvedOnDevelop: true, mainInApproved: true };
    assert.equal(checkIntegration(facts).ok, true);
    const later = checkIntegration({ ...facts, developHead: sha("c") });
    assert.equal(later.ok, false);
    assert.match(later.problems[0], /moved past the approved/u);
    const stale = checkIntegration({ ...facts, developHead: sha("c"), approvedOnDevelop: false });
    assert.match(stale.problems[0], /stale/u);
    assert.equal(checkIntegration({ ...facts, approvedSha: "abc" }).ok, false);
    assert.equal(checkIntegration({ ...facts, mainInApproved: false }).warnings.length, 1);
  });

  test("develop is synced only after green CI, a matching approval and complete publications", () => {
    const evidence = {
      mainSha: sha("f"), integratedSha: sha("a"), approval: { sha: sha("a") }, ci: { ok: true, problems: [] },
      publications: [{ package: "runtime", version: "0.6.0", missing: [] }], developHead: sha("a"), developInMain: true,
    };
    assert.deepEqual(planDevelopSync(evidence).problems, []);
    assert.match(planDevelopSync(evidence).steps[0], /fast-forward only/u);
    assert.equal(planDevelopSync({ ...evidence, ci: { ok: false, problems: ["ci-core failed"] } }).ok, false);
    assert.equal(planDevelopSync({ ...evidence, approval: { sha: sha("0") } }).ok, false);
    assert.equal(planDevelopSync({ ...evidence, publications: [{ package: "runtime", version: "0.6.0", missing: ["github-release"] }] }).ok, false);
    assert.equal(planDevelopSync({ ...evidence, publications: [{ package: "runtime", version: "0.6.0" }] }).ok, false);
    assert.equal(planDevelopSync({ ...evidence, developHead: sha("e") }).ok, false);
  });
});

// -------------------------------------------------------------- workflows

const WORKFLOWS = path.join(ROOT, ".github/workflows");
const onBlock = (file) => {
  const text = readFileSync(path.join(WORKFLOWS, file), "utf8");
  return text.slice(text.indexOf("\non:"), text.search(/\n(concurrency|permissions|jobs|env):/u));
};

describe("workflow triggers", () => {
  const ci = readdirSync(WORKFLOWS).filter((file) => file.startsWith("ci-"));

  test("every ci-* workflow validates develop pushes and pull requests", () => {
    assert.deepEqual(ci.sort(), ["ci-browser.yml", "ci-core.yml", "ci-docs.yml", "ci-examples.yml", "ci-led-corpus.yml", "ci-led-fixture.yml", "ci-python.yml", "ci-scenarios.yml", "ci-template.yml", "ci-verify-pack.yml"]);
    for (const file of ci) {
      const block = onBlock(file);
      assert.match(block, /pull_request:\n\s+branches:\n(\s+- .+\n)*\s+- develop\n/u, file);
      assert.match(block, /push:\n\s+branches:\n(\s+- .+\n)*\s+- develop\n?/u, file);
      assert.doesNotMatch(block, /paths(-ignore)?:/u, `${file} has no path filter that could skip a check`);
    }
  });

  test("publish, coordinator and deploy workflows never run for develop", () => {
    for (const file of ["publish-zudo-model-stage.yml", "publish-zudo-circuit-doc.yml", "publish-create-zudo-circuit-doc.yml", "release-coordinator.yml", "main-deploy.yml"]) {
      const block = onBlock(file);
      assert.doesNotMatch(block, /develop/u, file);
      assert.doesNotMatch(block, /pull_request/u, file);
    }
    for (const file of ["publish-zudo-model-stage.yml", "publish-zudo-circuit-doc.yml", "publish-create-zudo-circuit-doc.yml"]) {
      assert.doesNotMatch(onBlock(file), /branches:/u, `${file} publishes only for tags or dispatch`);
    }
  });

  test("no workflow gates a check on labels or commit-message markers", () => {
    for (const file of readdirSync(WORKFLOWS)) {
      const text = readFileSync(path.join(WORKFLOWS, file), "utf8");
      assert.doesNotMatch(text, /labels|head_commit\.message|\[skip/u, file);
    }
  });
});
