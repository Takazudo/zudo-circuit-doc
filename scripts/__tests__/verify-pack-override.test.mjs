import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { overrideWithTarball } from "../lib/verify-helpers.mjs";

test("overrideWithTarball adds one override and refuses to touch an existing block", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "zcd-override-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "pnpm-workspace.yaml");
  await writeFile(file, "packages:\n  - doc\n");

  await overrideWithTarball(dir, "@takazudo/zudo-model-stage", "/tmp/stage.tgz");
  assert.equal(
    await readFile(file, "utf8"),
    'packages:\n  - doc\noverrides:\n  "@takazudo/zudo-model-stage": "file:/tmp/stage.tgz"\n',
  );
  await assert.rejects(overrideWithTarball(dir, "other", "/tmp/other.tgz"), /already has overrides/u);
});
