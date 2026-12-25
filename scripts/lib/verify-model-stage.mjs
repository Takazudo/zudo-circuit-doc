// Browser proof for the packed @takazudo/zudo-model-stage tarball: the island a
// consumer gets through zudo-circuit-doc, and the standalone files on a page
// with no build step. Uses check-browser's own CDP client, already built by the
// caller, so nothing new is installed.
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { assert } from "./verify-helpers.mjs";

const DEMO_FILES = ["demo-module.glb", "demo-module.stage.json"];

/** A stage definition and its model, copied from this repository's docs site. */
export async function copyDemoModel(root, destination) {
  await mkdir(destination, { recursive: true });
  for (const name of DEMO_FILES) await cp(path.join(root, "doc", "public", "models", name), path.join(destination, name));
}

async function withPage(root, chromeBin, siteDir, body) {
  const load = (name) => import(pathToFileURL(path.join(root, "packages", "circuit-doc", "lib", "browser-smoke", name)).href);
  const [{ launchChrome }, { serveStaticSite }, cdpModule] = await Promise.all([load("chrome.js"), load("static-server.js"), load("cdp.js")]);
  const site = await serveStaticSite(siteDir);
  const session = await launchChrome(chromeBin);
  try {
    const { cdp } = session;
    const page = {
      open: (pathname) => cdpModule.navigate(cdp, site.origin, pathname),
      evaluate: (expression) => cdpModule.evaluate(cdp, expression),
      waitFor: (expression) => cdpModule.waitFor(cdp, expression, 60_000),
    };
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__problems = [];
        addEventListener("error", (event) => __problems.push(String(event.message)));
        addEventListener("unhandledrejection", (event) => __problems.push(String(event.reason)));
        const { error } = console; console.error = (...args) => { __problems.push(args.map(String).join(" ")); error(...args); };`,
    });
    return await body(page);
  } finally {
    await session.close();
    await site.close();
  }
}

export async function findChrome(root) {
  const { findChromeBinary } = await import(pathToFileURL(path.join(root, "packages", "circuit-doc", "lib", "browser-smoke", "chrome.js")).href);
  return findChromeBinary(undefined, process.env);
}

/** The built page's island hydrates and draws the model. */
export async function checkHydratedStage({ root, chromeBin, distDir, pathname }) {
  await withPage(root, chromeBin, distDir, async (page) => {
    await page.open(pathname);
    await page.evaluate(`document.querySelector(".zcd-stage").scrollIntoView()`);
    await page.waitFor(`["ready", "error", "unavailable"].includes(document.querySelector(".zcd-stage").dataset.stagePhase)`);
    const found = await page.evaluate(`({
      phase: document.querySelector(".zcd-stage").dataset.stagePhase,
      canvases: document.querySelectorAll(".zcd-stage canvas").length,
      layout: getComputedStyle(document.querySelector(".zcd-stage")).display,
      problems: window.__problems,
    })`);
    assert(JSON.stringify(found) === JSON.stringify({ phase: "ready", canvases: 1, layout: "flex", problems: [] }), `unexpected viewer state: ${JSON.stringify(found)}`);
  });
}

/** Plain HTML beside a copy of the packed `standalone/` folder, and nothing else. */
export async function checkStandalone({ root, chromeBin, standaloneDir, siteDir }) {
  // Deliberately nested: the engine chunk must load relative to the module.
  await cp(standaloneDir, path.join(siteDir, "vendor", "viewer"), { recursive: true });
  await copyDemoModel(root, path.join(siteDir, "models"));
  await writeFile(
    path.join(siteDir, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Viewer</title><link rel="icon" href="data:,">
<link rel="stylesheet" href="vendor/viewer/model-stage.css"></head>
<body><div id="first">fallback</div><div id="second"></div>
<script type="module">
  import { mountModelStage } from "./vendor/viewer/model-stage.js";
  window.mountModelStage = mountModelStage;
</script></body></html>
`,
  );
  await withPage(root, chromeBin, siteDir, async (page) => {
    await page.open("/");
    await page.waitFor(`window.mountModelStage`);
    await page.evaluate(`(() => {
      const props = { src: "models/demo-module.stage.json", height: "20rem" };
      window.first = mountModelStage(document.querySelector("#first"), props);
      window.second = mountModelStage(document.querySelector("#second"), props);
    })()`);
    await page.waitFor(`document.querySelectorAll('[data-stage-phase="ready"]').length === 2`);
    const ids = await page.evaluate(`[...document.querySelectorAll(".zcd-stage")].map((stage) => stage.id)`);
    assert(new Set(ids).size === 2, `two viewers share an id: ${JSON.stringify(ids)}`);
    assert(await page.evaluate(`(() => { try { mountModelStage(document.querySelector("#first"), { src: "x.glb" }); return false; } catch { return true; } })()`), "a second mount on a live element was accepted");

    const afterDispose = await page.evaluate(`(() => {
      const canvas = document.querySelector("#first canvas");
      const context = canvas.getContext("webgl2");
      first.dispose();
      first.dispose();
      return { empty: document.querySelector("#first").childNodes.length, lost: context.isContextLost(), others: document.querySelectorAll("canvas").length };
    })()`);
    assert(JSON.stringify(afterDispose) === JSON.stringify({ empty: 0, lost: true, others: 1 }), `dispose() left something behind: ${JSON.stringify(afterDispose)}`);

    await page.evaluate(`void (window.first = mountModelStage(document.querySelector("#first"), { src: "models/demo-module.glb", id: "again", height: "20rem" }))`);
    await page.waitFor(`document.querySelector("#again")?.dataset.stagePhase === "ready"`);
    // Disposed while loading, a viewer must not come back.
    await page.evaluate(`(async () => {
      first.dispose();
      mountModelStage(document.querySelector("#first"), { src: "models/demo-module.glb" }).dispose();
      second.dispose();
      await new Promise((resolve) => setTimeout(resolve, 1500));
    })()`);
    const end = await page.evaluate(`({ canvases: document.querySelectorAll("canvas").length, stages: document.querySelectorAll(".zcd-stage").length, problems: window.__problems })`);
    assert(JSON.stringify(end) === JSON.stringify({ canvases: 0, stages: 0, problems: [] }), `unexpected state after disposing everything: ${JSON.stringify(end)}`);
  });
}
