import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import cloudflare from "../../doc/cloudflare.config.ts";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const workflow = readFileSync(`${repoRoot}/.github/workflows/main-deploy.yml`, "utf8");
const deploymentTools = JSON.parse(readFileSync(`${repoRoot}/tools/deploy/package.json`, "utf8"));
const deploymentSetup = readFileSync(`${repoRoot}/.github/actions/setup-deploy/action.yml`, "utf8");
const docsCI = readFileSync(`${repoRoot}/.github/workflows/ci-docs.yml`, "utf8");
const wrangler = readFileSync(`${repoRoot}/doc/wrangler.toml`, "utf8");
const buildJob = workflow.split("  build-doc:\n")[1]?.split("\n  deploy-doc:")[0];
const deployJob = workflow.split("  deploy-doc:\n")[1];

test("production deploy runs on main pushes and can be started manually", () => {
  assert.match(workflow, /^on:\n  push:\n    branches:\n      - main\n  workflow_dispatch:\s*$/m);
  assert.match(workflow, /group: production-deploy/);
  assert.match(workflow, /cancel-in-progress: false/);
});

test("the doc build fetches history and builds workspace packages before the site", () => {
  assert.ok(buildJob, "expected a build-doc job");
  assert.match(buildJob, /fetch-depth:\s*0/);
  assert.match(buildJob, /run: pnpm build/);
  assert.match(buildJob, /run: pnpm doc:build/);
});

test("deployment uses the pinned Cloudflare CLI, with validation before credentials", () => {
  const dryRun = "node tools/deploy/cf-doc.mjs deploy ./dist --dry-run --no-provision";
  const apply = "run: node tools/deploy/cf-doc.mjs deploy ./dist --no-provision";
  const parity = "node tools/deploy/verify-doc-assets.mjs";
  const apiToken = "CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}";
  const accountId = "CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}";
  assert.deepEqual(deploymentTools.dependencies, { cf: "1.0.0" });
  const deploymentLock = readFileSync(`${repoRoot}/tools/deploy/pnpm-lock.yaml`, "utf8");
  assert.doesNotMatch(deploymentLock, /^  wrangler@/m);
  assert.match(deploymentSetup, /pnpm --dir tools\/deploy install --frozen-lockfile/);
  assert.ok(deployJob, "expected a deploy-doc job");
  assert.match(deployJob, /uses: \.\/\.github\/actions\/setup-deploy/);
  assert.ok(deployJob.includes(dryRun) && deployJob.includes(parity) && deployJob.includes(apply));
  assert.ok(deployJob.indexOf(dryRun) < deployJob.indexOf(parity));
  assert.ok(deployJob.indexOf(parity) < deployJob.indexOf(apply));
  assert.ok(deployJob.slice(deployJob.indexOf(apply)).includes(apiToken));
  assert.ok(deployJob.slice(deployJob.indexOf(apply)).includes(accountId));
  assert.doesNotMatch(deployJob.slice(0, deployJob.indexOf(apply)), /CLOUDFLARE_(?:API_TOKEN|ACCOUNT_ID)/);
  assert.doesNotMatch(deployJob, /(?:npx|pnpm) wrangler/);
  assert.ok(docsCI.includes(dryRun) && docsCI.includes(parity));
  assert.doesNotMatch(docsCI, /CLOUDFLARE_(?:API_TOKEN|ACCOUNT_ID)/);
});

test("deployment smoke-checks the homepage, a getting started page, and a missing page", () => {
  assert.ok(deployJob.includes('smoke-url.sh "https://zudo-circuit-doc.zudolab.dev/" 200'));
  assert.ok(deployJob.includes('smoke-url.sh "https://zudo-circuit-doc.zudolab.dev/docs/getting-started/" 200'));
  assert.ok(deployJob.includes('smoke-url.sh "https://zudo-circuit-doc.zudolab.dev/this-page-does-not-exist" 404'));
});

test("Cloudflare uses the existing static origin and preserves the Wrangler rollback config", () => {
  assert.deepEqual(cloudflare.worker, {
    name: "zudo-circuit-doc",
    compatibilityDate: "2026-09-27",
    domains: ["zudo-circuit-doc.zudolab.dev"],
    workersDev: false,
    previewUrls: false,
    assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" },
  });
  assert.match(wrangler, /^name = "zudo-circuit-doc"$/m);
  assert.match(wrangler, /^directory = "\.\/dist"$/m);
  assert.match(wrangler, /^not_found_handling = "404-page"$/m);
  assert.match(wrangler, /^pattern = "zudo-circuit-doc\.zudolab\.dev"$/m);
  assert.match(wrangler, /^custom_domain = true$/m);
});
