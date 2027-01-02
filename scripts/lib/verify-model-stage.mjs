// Browser proof for the packed @takazudo/zudo-model-stage tarball: the island a
// consumer gets through zudo-circuit-doc, and the standalone files on a page
// with no build step. Uses check-browser's own CDP client, already built by the
// caller, so nothing new is installed.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { assert } from "./verify-helpers.mjs";

const DEMO_FILES = ["demo-module.glb", "demo-module.stage.json", "stage-study/a.stage.json", "stage-study/b.stage.json", "stage-study/a.glb", "stage-study/b.glb"];

/** A stage definition and its model, copied from this repository's docs site. */
export async function copyDemoModel(root, destination) {
  await mkdir(path.join(destination, "stage-study"), { recursive: true });
  for (const name of DEMO_FILES) await cp(path.join(root, "doc", "public", "models", name), path.join(destination, name));
  return DEMO_FILES;
}

async function withPage(root, chromeBin, siteDir, body) {
  const load = (name) => import(pathToFileURL(path.join(root, "packages", "circuit-doc", "lib", "browser-smoke", name)).href);
  const [{ launchChrome }, { serveStaticSite }, cdpModule] = await Promise.all([load("chrome.js"), load("static-server.js"), load("cdp.js")]);
  const site = await serveStaticSite(siteDir);
  let session;
  try {
    // Chromium sometimes opens DevTools before its first page target exists.
    // Retry only startup, never navigation or an assertion in the page.
    try {
      session = await launchChrome(chromeBin);
    } catch (error) {
      if (error.message !== "Chrome page target was not available") throw error;
      console.warn("Chrome opened without a page target, launching a fresh instance");
      session = await launchChrome(chromeBin);
    }
    const { cdp } = session;
    const page = {
      touch: (enabled) => cdp.send("Emulation.setTouchEmulationEnabled", { enabled }),
      press: async (code) => {
        const key = code === "Space" ? " " : code;
        const windowsVirtualKeyCode = { Space: 32, Enter: 13, Escape: 27 }[code];
        const event = { key, code, windowsVirtualKeyCode };
        const text = { Space: " ", Enter: "\r", Escape: "" }[code];
        await cdp.send("Input.dispatchKeyEvent", { ...event, type: "keyDown", text });
        await cdp.send("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
      },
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
    await Promise.all([session?.close(), site.close()]);
  }
}

export async function findChrome(root) {
  const { findChromeBinary } = await import(pathToFileURL(path.join(root, "packages", "circuit-doc", "lib", "browser-smoke", "chrome.js")).href);
  return findChromeBinary(undefined, process.env);
}

/** Check the real WebGL context immediately after a render, before buffer discard. */
async function checkComparison(page, selector) {
  await page.evaluate(`window.viewer = document.querySelector("${selector}"); void viewer.scrollIntoView()`);
  await page.waitFor(`viewer.dataset.stagePhase === "ready"`);
  assert(await page.evaluate(`!performance.getEntriesByType('resource').some(r => r.name.includes('/stage-study/b.'))`), "inactive B was fetched");
  await page.evaluate(`(() => {
    window.choice = id => [...viewer.querySelectorAll(".zcd-stage__choices button")].find(button => button.textContent === id).click();
    window.range = () => viewer.querySelector(".zcd-stage__travel input");
    window.move = mm => { range().value = String(mm); range().dispatchEvent(new Event("input", { bubbles: true })); };
    window.before = viewer.querySelector("canvas").getContext("webgl2");
    // Read the actual model pixels on the same frame as each change. The small
    // brass datum is common to both variants. Only B has a large brass flag.
    window.sampleLift = mm => new Promise(resolve => requestAnimationFrame(() => {
      move(mm);
      requestAnimationFrame(() => {
        const gl = viewer.querySelector("canvas").getContext("webgl2");
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const pixels = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let gold = 0;
        const tealRows = [];
        for (let i = 0; i < pixels.length; i += 4) {
          const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
          if (r > 170 && r > g + 10 && g > 110 && g > b + 50) gold++;
          if (g > r + 35 && b > r + 25) tealRows.push(Math.floor(i / (4 * w)));
        }
        // The tray occupies most teal pixels. WebGL rows increase upwards.
        resolve({ gold, teal: tealRows.length, row: tealRows[Math.floor(tealRows.length / 2)], h });
      });
    }));
  })()`);
  const a = await page.evaluate(`sampleLift(16)`);
  await page.waitFor(`range()?.getAttribute("aria-valuetext") === "16 mm"`);
  await page.evaluate(`choice("B"); choice("A"); choice("B")`);
  await page.waitFor(`viewer.dataset.stagePhase === "ready" && viewer.querySelector('.zcd-stage__choices [aria-pressed="true"]')?.textContent === "B"`);
  assert(await page.evaluate(`before.isContextLost() && viewer.querySelectorAll("canvas").length === 1 && range().value === "0"`), "stale context or travel");
  const middle = await page.evaluate(`sampleLift(16)`);
  const high = await page.evaluate(`sampleLift(32)`);
  const low = await page.evaluate(`sampleLift(0)`);
  const stats = JSON.stringify({ a, low, middle, high });
  console.log("ModelStage comparison pixels", stats);
  assert([a, low, middle, high].every(({ teal }) => teal > 50), "no teal pixels from the lift");
  assert(middle.gold > Math.max(3 * a.gold, 20), "B-only brass flag missing " + stats);
  assert(high.row > middle.row + high.h * 0.02 && middle.row > low.row + high.h * 0.02,
    "the teal tray did not rise twice " + stats);
  // Without transient user activation Chromium rejects native fullscreen and
  // the viewer opens its fixed fallback. Losing WebGL must not trap the reader.
  await page.evaluate(`viewer.querySelector("[data-stage-fullscreen]").click()`);
  await page.waitFor(`viewer.hasAttribute("data-stage-expanded") && !document.fullscreenElement`);
  await page.evaluate(`viewer.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()`);
  await page.waitFor(`viewer.dataset.stagePhase === "error" && !viewer.querySelector("canvas")`);
  assert(await page.evaluate(`!!viewer.querySelector("[data-stage-fullscreen]")`), "lost fullscreen exit on context loss");
  await page.press("Escape");
  await page.waitFor(`!viewer.hasAttribute("data-stage-expanded") &&
    document.activeElement === viewer.querySelector('.zcd-stage__choices [aria-pressed="true"]')`);
  await page.evaluate(`viewer.querySelector(".zcd-stage__start").click()`);
  await page.waitFor(`viewer.dataset.stagePhase === "ready"`);
  assert(await page.evaluate(`__problems.length === 0`), "unexpected comparison console errors");
}

/** Exercise the actual Close buttons, including the second viewer on a page. */
async function checkCloseFocus(page, layers, closeLayers, section, close) {
  for (const [name, panel, label, key] of [[layers, "panel", closeLayers, "Enter"], [section, "section-bar", close, "Space"]]) {
    const toggle = `viewer.querySelector('button[aria-label="${name}"]')`;
    const region = `viewer.querySelector(".zcd-stage__${panel}")`;
    await page.evaluate(`${toggle}.focus()`);
    if (!await page.evaluate(`!!${region}`)) await page.press(key);
    await page.waitFor(`!!${region}`);
    await page.evaluate(`${region}.querySelector('button[aria-label="${label}"]').focus()`);
    await page.press(key);
    assert(await page.evaluate(`!${region} && document.activeElement === ${toggle} &&
      ${toggle}.matches(":focus-visible") && getComputedStyle(${toggle}).outlineWidth === "2px"`),
      `closing ${name} with ${key} lost visible focus`);
  }
}

/** The RV1 inspector and layer list must both leave Section usable. */
async function checkSection(page) {
  await page.waitFor(`document.querySelector("#probe .zcd-stage__inspector")?.textContent.includes("RV1")`);
  await page.evaluate(`(() => {
    const root = document.querySelector("#probe");
    if (!root.querySelector(".zcd-stage__panel")) root.querySelector(".zcd-stage__header button").click();
    window.originalStyle = root.style.cssText;
    root.style.boxSizing = "content-box";
    root.style.maxWidth = "none";
  })()`);
  for (const width of [545, 691, 736, 255, 275]) {
    if (width === 255) await page.touch(true);
    const result = await page.evaluate(`(async () => {
      const root = document.querySelector("#probe");
      root.style.width = "${width}px";
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const box = name => root.querySelector(".zcd-stage__" + name).getBoundingClientRect();
      const bar = box("section-bar");
      const controls = [...root.querySelectorAll(".zcd-stage__section-bar :is(button, input)")];
      const coarse = matchMedia("(pointer: coarse)").matches;
      return {
        width: root.clientWidth, coarse,
        gap: bar.top - Math.max(box("inspector").bottom, box("panel").bottom),
        usable: controls.length === 6 && controls.every(control => {
          const r = control.getBoundingClientRect();
          return r.left >= bar.left && r.right <= bar.right && r.top >= bar.top && r.bottom <= bar.bottom &&
            Math.min(r.width, r.height) >= (coarse ? 44 : 1);
        }),
      };
    })()`);
    assert(result.width === width && result.gap >= 0 && result.usable && (width > 275 || result.coarse),
      "unreachable section controls " + JSON.stringify(result));
  }
  await page.touch(false);
  await page.evaluate(`void (document.querySelector("#probe").style.cssText = originalStyle)`);
}

/** The built page's island hydrates and draws the model. */
export async function checkHydratedStage({ root, chromeBin, distDir, pathname }) {
  await withPage(root, chromeBin, distDir, async (page) => {
    await page.open(pathname + "?stage-probe=selected:RV1;section:x0.5");
    await page.evaluate(`document.querySelector(".zcd-stage").scrollIntoView()`);
    await page.waitFor(`["ready", "error", "unavailable"].includes(document.querySelector(".zcd-stage").dataset.stagePhase)`);
    await checkSection(page);
    await checkComparison(page, "#compare");
    await checkCloseFocus(page, "Layers", "Close layers", "Section", "Close");
    const found = await page.evaluate(`({
      phase: document.querySelector(".zcd-stage").dataset.stagePhase,
      canvases: document.querySelectorAll("#probe canvas").length,
      layout: getComputedStyle(document.querySelector(".zcd-stage")).display,
      problems: window.__problems,
    })`);
    assert(JSON.stringify(found) === JSON.stringify({ phase: "ready", canvases: 1, layout: "flex", problems: [] }), `unexpected viewer state: ${JSON.stringify(found)}`);
  });
}

/** Navigate through the real link on a fresh page, including a stationary scene.
 * Only the disposable standalone site has a third, deliberately distant variant. */
async function checkSharedScene(page) {
  const mount = async () => {
    await page.waitFor("window.mountModelStage");
    await page.evaluate(`(() => {
      window.study = mountModelStage(document.querySelector("#first"), {
        id: "study", lang: "en", variants: ["a", "b", "distant"].map(id => ({
          id, label: id.toUpperCase(), src: "models/stage-study/" + id + ".stage.json"
        }))
      });
      window.find = selector => document.querySelector("#study " + selector);
      window.key = (key, shiftKey = false) => find(".zcd-stage__viewport").dispatchEvent(
        new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }));
      window.choose = name => [...document.querySelectorAll("#study button")].find(b => b.textContent === name).click();
      // Capture the viewer's clipboard output without overwriting the user's clipboard.
      navigator.clipboard.writeText = async value => { window.copied = value; };
      window.link = () => { find('button[title="Copy link to this view"]').click(); return copied; };
      window.settled = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
    })()`);
    await page.waitFor(`document.querySelector("#study")?.dataset.stagePhase === "ready"`);
  };
  const switchTo = async (name) => {
    await page.evaluate(`choose("${name}")`);
    await page.waitFor(`document.querySelector("#study").dataset.stagePhase === "ready" &&
      find('.zcd-stage__choices [aria-pressed="true"]')?.textContent === "${name}"`);
  };
  const pose = async () => {
    const url = new URL(await page.evaluate("link()"));
    return url.searchParams.get("stage-study").match(/camera:([^;]+)/)[1].split(",").map(Number);
  };
  const same = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-6);
  const dimensions = () => page.evaluate(`find('.zcd-stage__scenes [aria-pressed="true"]')?.textContent === "Dimensions" &&
    !find(".zcd-stage__travel") && find('[data-kind=dimension]') !== null`);

  await mount();
  await page.evaluate(`choose("Dimensions"); settled()`);
  const fitted = await pose();
  await page.evaluate(`key("+"); key("ArrowRight", true)`);
  const manual = await pose();
  assert(Math.abs(manual[5] - fitted[5] * 0.8) < 1e-6 && manual[0] !== fitted[0], "zoom or pan failed");
  await page.evaluate(`document.fonts.dispatchEvent(new Event("loadingdone")); settled()`);
  assert(same(manual, await pose()), "font completion reset the camera");
  await page.evaluate(`find(".zcd-stage__header button").click(); settled()`);
  assert(same(manual, await pose()), "panel inset reset the camera");
  await switchTo("B");
  assert(same(manual, await pose()), "compatible B lost manual framing");
  const shared = await page.evaluate("link()");
  assert(await dimensions(), "B lost Dimensions before sharing");
  assert(await page.evaluate("__problems.length === 0"), "unexpected errors before reload");
  await page.open(shared);
  await mount();
  assert(await page.evaluate(`find('.zcd-stage__choices [aria-pressed="true"]')?.textContent === "B"`), "reload lost B");
  assert(await dimensions() && same(manual, await pose()), "reload lost the scene or pose");
  await switchTo("A");
  assert(await dimensions() && same(manual, await pose()), "A lost the shared scene or pose");
  await page.evaluate('key("f")');
  const refit = await pose();
  assert(Math.abs(refit[0]) < 1e-6 && !same(manual, refit), "explicit Fit ignored");
  await switchTo("DISTANT");
  const distant = await pose();
  assert(Math.abs(distant[0] - 10000) < 1e-6 && same(refit.slice(3, 5), distant.slice(3, 5)),
    "out-of-frame variant did not fit at the same angle: " + JSON.stringify(distant));
  console.log("ModelStage camera checks", JSON.stringify({ fitted, manual, refit, distant }));
  assert(await page.evaluate("__problems.length === 0"), "unexpected errors on restored page");
  await page.evaluate("study.dispose()");
}

/** Plain HTML beside a copy of the packed `standalone/` folder, and nothing else. */
export async function checkStandalone({ root, chromeBin, standaloneDir, siteDir }) {
  // Deliberately nested: the engine chunk must load relative to the module.
  await cp(standaloneDir, path.join(siteDir, "vendor", "viewer"), { recursive: true });
  await copyDemoModel(root, path.join(siteDir, "models"));
  const study = path.join(siteDir, "models", "stage-study");
  const distant = JSON.parse(await readFile(path.join(study, "b.stage.json"), "utf8"));
  distant.sources[0].position = [10000, 0, 0];
  await writeFile(path.join(study, "distant.stage.json"), JSON.stringify(distant));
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
      window.second = mountModelStage(document.querySelector("#second"), { lang: "ja", height: "20rem", variants: [
        { id: "a", label: "A", src: "models/stage-study/a.stage.json" },
        { id: "b", label: "B", src: "models/stage-study/b.stage.json" },
      ] });
    })()`);
    await page.waitFor(`document.querySelectorAll('[data-stage-phase="ready"]').length === 2`);
    await checkComparison(page, "#second .zcd-stage");
    await checkCloseFocus(page, "レイヤー", "レイヤーを閉じる", "断面", "閉じる");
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
    await checkSharedScene(page);
  });
}
