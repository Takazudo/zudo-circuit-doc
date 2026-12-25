// Runs the real scripts/release.mjs commands against a throwaway git origin
// and canned npm/GitHub answers (release-fetch-stub.mjs), so the fact
// gathering around the pure rules is covered too. No network, no real writes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, describe, test } from "node:test";

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(TEST_DIR, "../..");
const STUB = pathToFileURL(join(TEST_DIR, "release-fetch-stub.mjs")).href;
const MODEL_STAGE = "@takazudo/zudo-model-stage";
const RUNTIME = "@takazudo/zudo-circuit-doc";
const MODEL_STAGE_TAG = "zudo-model-stage-v0.1.0";

let sandbox;
let work;
let stateFile;
let legacySha; // runtime 0.6.0, before packages/model-stage existed
let headSha; // runtime 0.7.0 depending on model-stage 0.1.0

function git(...args) {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd: work,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

function writeRepoFile(file, text) {
  mkdirSync(dirname(join(work, file)), { recursive: true });
  writeFileSync(join(work, file), text);
}

function writePackage({ dir, changelog, name, version, dependencies }) {
  writeRepoFile(`packages/${dir}/package.json`, JSON.stringify({ name, version, dependencies }));
  writeRepoFile(`packages/${dir}/CHANGELOG.md`, `# Changelog\n\n## [${version}] - 2026-12-26\n`);
  writeRepoFile(`doc/src/content/docs/changelog/${changelog}/${version}.mdx`, `---\ntitle: ${version}\n---\n\nReleased: 2026-12-26\n\nNotes for ${name}.\n`);
}

function commit(message) {
  git("add", "-A");
  git("commit", "-q", "-m", message);
  return git("rev-parse", "HEAD");
}

const readState = () => JSON.parse(readFileSync(stateFile, "utf8"));

function setState(state) {
  writeFileSync(stateFile, JSON.stringify({ npm: {}, releases: {}, posts: [], broken: [], ...state }));
}

function release(command, args = [], env = {}) {
  const result = spawnSync(process.execPath, ["--import", STUB, join(work, "scripts/release.mjs"), command, ...args], {
    cwd: work,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      HOME: sandbox,
      GH_TOKEN: "stub",
      RELEASE_STUB_STATE: stateFile,
      ...env,
    },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function admit(packageName, tag, sha) {
  return release("admit", ["--package", packageName], { GITHUB_EVENT_NAME: "push", GITHUB_REF: `refs/tags/${tag}`, GITHUB_SHA: sha });
}

function plan(packageName, version, sha) {
  return release("coordinate-plan", [], {
    GITHUB_REF: "refs/heads/main",
    INPUT_PACKAGE: packageName,
    INPUT_VERSION: version,
    INPUT_SHA: sha,
    INPUT_DRY_RUN: "true",
    INPUT_ALLOW_OLDER_SHA: "true",
  });
}

function pushTag(tag, sha) {
  git("push", "-q", "origin", `${sha}:refs/tags/${tag}`);
}

before(() => {
  sandbox = mkdtempSync(join(tmpdir(), "release-cli-"));
  work = join(sandbox, "work");
  stateFile = join(sandbox, "state.json");
  mkdirSync(work);
  assert.equal(spawnSync("git", ["init", "-q", "--bare", join(sandbox, "origin.git")]).status, 0);
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", join(sandbox, "origin.git"));
  for (const file of ["scripts/release.mjs", "scripts/lib/release-core.mjs"]) cpSync(join(ROOT, file), join(work, file));
  writePackage({ dir: "circuit-doc", changelog: "zudo-circuit-doc", name: RUNTIME, version: "0.6.0" });
  legacySha = commit("runtime 0.6.0");
  writePackage({ dir: "model-stage", changelog: "zudo-model-stage", name: MODEL_STAGE, version: "0.1.0" });
  writePackage({
    dir: "circuit-doc",
    changelog: "zudo-circuit-doc",
    name: RUNTIME,
    version: "0.7.0",
    dependencies: { [MODEL_STAGE]: "workspace:^" },
  });
  headSha = commit("runtime 0.7.0 and model-stage 0.1.0");
  git("push", "-q", "origin", "main");
});

beforeEach(() => {
  for (const line of git("ls-remote", "--tags", "--refs", "origin").split("\n").filter(Boolean)) {
    git("push", "-q", "origin", `:${line.split("\t")[1]}`);
  }
});

after(() => rmSync(sandbox, { recursive: true, force: true }));

describe("manual first publish of model-stage", () => {
  test("before it: npm has no such package, so the coordinator refuses to tag and names the manual step", () => {
    setState({});
    const state = release("registry-state", ["--package", "model-stage", "--version", "0.1.0"]);
    assert.equal(state.status, 0, state.stderr);
    assert.equal(JSON.parse(state.stdout).state, "absent");
    assert.match(JSON.parse(release("status", ["--package", "model-stage", "--version", "0.1.0"]).stdout).note, /never been published/u);
    const refused = plan("model-stage", "0.1.0", headSha);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /has never been published.*First publish of a new package/u);
  });

  test("a tag pushed too early is refused before any gate runs", () => {
    setState({});
    pushTag(MODEL_STAGE_TAG, headSha);
    const refused = admit("model-stage", MODEL_STAGE_TAG, headSha);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /has never been published/u);
  });

  test("an unreadable package document stays uncertain", () => {
    setState({ broken: [MODEL_STAGE] });
    assert.equal(release("registry-state", ["--package", "model-stage", "--version", "0.1.0"]).status, 3);
    assert.equal(plan("model-stage", "0.1.0", headSha).status, 3);
  });

  test("published but untagged: status and coordinator stop and name the missing tag", () => {
    setState({ npm: { [MODEL_STAGE]: ["0.1.0"] } });
    for (const result of [release("status", ["--package", "model-stage", "--version", "0.1.0"]), plan("model-stage", "0.1.0", headSha)]) {
      assert.equal(result.status, 1);
      assert.match(result.stderr, /is on npm but zudo-model-stage-v0\.1\.0 is missing on origin.*push zudo-model-stage-v0\.1\.0 at the exact commit/u);
    }
  });

  test("the owner's tag push is admitted as finalize, which creates the GitHub Release and completes the version", () => {
    setState({ npm: { [MODEL_STAGE]: ["0.1.0"] } });
    pushTag(MODEL_STAGE_TAG, headSha);
    const admitted = admit("model-stage", MODEL_STAGE_TAG, headSha);
    assert.equal(admitted.status, 0, admitted.stderr);
    assert.equal(JSON.parse(admitted.stdout).mode, "finalize");
    // The coordinator is the fallback when the tag push started no run.
    assert.equal(JSON.parse(plan("model-stage", "0.1.0", headSha).stdout).plan.action, "dispatch-finalize");

    const finalized = release("finalize", ["--package", "model-stage", "--version", "0.1.0", "--source-sha", headSha]);
    assert.equal(finalized.status, 0, finalized.stderr);
    const [post] = readState().posts;
    assert.equal(post.tag_name, MODEL_STAGE_TAG);
    assert.equal(post.name, `${MODEL_STAGE} 0.1.0`);
    assert.match(post.body, /^Released: 2026-12-26/u);

    const status = JSON.parse(release("status", ["--package", "model-stage", "--version", "0.1.0", "--sha", headSha]).stdout);
    assert.deepEqual(status.missing, []);
    assert.equal(status.trustedPublisher, null);
    assert.equal(JSON.parse(plan("model-stage", "0.1.0", headSha).stdout).plan.action, "complete");
  });
});

describe("runtime release and its model-stage dependency", () => {
  const runtimeExists = { [RUNTIME]: ["0.5.0"] };

  test("coordinator and direct tag push are refused until model-stage is on npm, tagged and released", () => {
    pushTag("v0.7.0", headSha);
    setState({ npm: runtimeExists });
    for (const result of [plan("runtime", "0.7.0", headSha), admit("runtime", "v0.7.0", headSha)]) {
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Model-stage gate: model-stage 0\.1\.0 is not on npm yet.*tag zudo-model-stage-v0\.1\.0 does not exist.*no GitHub Release/u);
    }
    setState({ npm: { ...runtimeExists, [MODEL_STAGE]: ["0.1.0"] } });
    pushTag(MODEL_STAGE_TAG, headSha);
    assert.match(admit("runtime", "v0.7.0", headSha).stderr, /Model-stage gate: model-stage zudo-model-stage-v0\.1\.0 has no GitHub Release yet/u);

    setState({ npm: { ...runtimeExists, [MODEL_STAGE]: ["0.1.0"] }, releases: { [MODEL_STAGE_TAG]: { tag_name: MODEL_STAGE_TAG, html_url: "u" } } });
    assert.equal(JSON.parse(plan("runtime", "0.7.0", headSha).stdout).plan.action, "dispatch-publish");
    assert.equal(JSON.parse(admit("runtime", "v0.7.0", headSha).stdout).mode, "publish");
  });

  test("uncertain model-stage state stops with the uncertain exit code", () => {
    pushTag("v0.7.0", headSha);
    setState({ npm: runtimeExists, broken: [MODEL_STAGE] });
    assert.equal(plan("runtime", "0.7.0", headSha).status, 3);
    assert.equal(admit("runtime", "v0.7.0", headSha).status, 3);
  });

  test("a runtime commit from before the split has no such gate", () => {
    setState({ npm: runtimeExists });
    const fresh = plan("runtime", "0.6.0", legacySha);
    assert.equal(fresh.status, 0, fresh.stderr);
    assert.equal(JSON.parse(fresh.stdout).plan.action, "create-tag");
    assert.equal(JSON.parse(fresh.stdout).facts.modelStageGate, null);

    pushTag("v0.6.0", legacySha);
    assert.equal(JSON.parse(admit("runtime", "v0.6.0", legacySha).stdout).mode, "publish");
    setState({ npm: { [RUNTIME]: ["0.6.0"] } });
    assert.equal(JSON.parse(plan("runtime", "0.6.0", legacySha).stdout).plan.action, "dispatch-finalize");
    assert.equal(JSON.parse(admit("runtime", "v0.6.0", legacySha).stdout).mode, "finalize");
  });
});
