// Bundle TSX and the server/testing entries together so the component's Island
// shares the scanner context used by the synchronous renderer.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = fileURLToPath(new URL("../..", import.meta.url));

export type SsrModule = typeof import("../../src/component.tsx") & {
  readonly h: typeof import("@takazudo/zfb/zudo-react").h;
  readonly renderToString: typeof import("@takazudo/zfb/zudo-react/server").renderToString;
};

export async function bundleForSsr(): Promise<SsrModule> {
  const compiled = await build({
    stdin: {
      contents: [
        'export * from "./src/component.tsx";',
        'export { h } from "@takazudo/zfb/zudo-react";',
        'import { renderToString as render } from "@takazudo/zfb/zudo-react/server";',
        'import { withIslandTestContext } from "@takazudo/zfb/zudo-react/testing";',
        'import { ModelStageIsland } from "./src/islands/model-stage-island.tsx";',
        "export const renderToString = (node, options) => withIslandTestContext({ components: { ModelStageIsland } }, () => render(node, options));",
      ].join("\n"),
      resolveDir: PACKAGE_ROOT,
      sourcefile: "ssr-entry.ts",
      loader: "ts",
    },
    absWorkingDir: PACKAGE_ROOT,
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    logLevel: "silent",
  });
  const source = compiled.outputFiles[0]?.text;
  if (source === undefined) throw new Error("esbuild produced no output for src/component.tsx");
  return (await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`)) as SsrModule;
}
