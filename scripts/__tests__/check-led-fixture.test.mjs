// Fast, STEP-free unit coverage for the two provenance checks
// check-led-fixture.mjs also runs as part of the full regression harness:
// the committed selection/document-verification ports against the pinned
// upstream .ts literal, and the expected-preflight single-field diff.
//
// Runs as part of `pnpm test:scripts` (and the root `pnpm test`); run just
// this file directly with
// `node --test scripts/__tests__/check-led-fixture.test.mjs`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  assertExpectedPreflightDiffIsOnlyViewModelVersion,
  assertSelectionPortsAreFaithful,
} from "../check-led-fixture.mjs";
import { walkFiles } from "../lib/fixture-goldens.mjs";
import { assertNoGoldenDrift, resolveFixture, seedGoldensAndPreviews } from "../lib/fixture-site.mjs";

test("fixtures/led/circuit/{selection,document-verification}.json are faithful ports of the pinned upstream selection.ts literal", async () => {
  await assert.doesNotReject(() => assertSelectionPortsAreFaithful());
});

test("fixtures/led/expected/doc/component-docs/preflight.json differs from upstream only in viewModelVersion", () => {
  assert.doesNotThrow(() => assertExpectedPreflightDiffIsOnlyViewModelVersion());
});

test("the LED site seeds reviewed page overrides without expanding the frozen page set", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "zcd-golden-seed-"));
  t.after(() => rmSync(root, { recursive: true }));
  const fixture = { ...resolveFixture("led"), fixtureDir: path.join(root, "fixture") };
  const site = path.join(root, "site");
  const docs = { generatedContent: "pages", preflight: "preflight.json", publicRoot: "public" };

  function write(relativePath, content) {
    const file = path.join(fixture.fixtureDir, relativePath);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }

  const directory = fixture.goldenGeneratedContent;
  write(`upstream/${directory}/index.mdx`, "frozen index");
  write(`upstream/${directory}/records/example/index.mdx`, "frozen record");
  write(`expected/${directory}/index.mdx`, "reviewed index");
  write(`expected/${directory}/unexpected.mdx`, "untracked page");
  write(`upstream/${fixture.goldenPreflight}`, "frozen preflight");
  write(`expected/${fixture.goldenPreflight}`, "reviewed preflight");
  write(`${fixture.goldenPublic}/preview.svg`, "frozen preview");

  seedGoldensAndPreviews(fixture, site, docs);

  assert.deepEqual(walkFiles(path.join(site, "pages")), ["index.mdx", "records/example/index.mdx"]);
  assert.equal(readFileSync(path.join(site, "pages/index.mdx"), "utf8"), "reviewed index");
  assert.equal(readFileSync(path.join(site, "pages/records/example/index.mdx"), "utf8"), "frozen record");
  assert.equal(readFileSync(path.join(site, docs.preflight), "utf8"), "reviewed preflight");

  execFileSync("git", ["init", "-q"], { cwd: site });
  execFileSync("git", ["add", "."], { cwd: site });
  execFileSync("git", [
    "-c", "user.name=Fixture Test", "-c", "user.email=fixture@example.invalid",
    "commit", "-qm", "Seed test fixture",
  ], { cwd: site });
  assert.doesNotThrow(() => assertNoGoldenDrift(site, ["pages", docs.preflight]));
  writeFileSync(path.join(site, "pages/index.mdx"), "unexpected change");
  assert.throws(() => assertNoGoldenDrift(site, ["pages", docs.preflight]), /drift.*\n.*pages\/index\.mdx/);
});
