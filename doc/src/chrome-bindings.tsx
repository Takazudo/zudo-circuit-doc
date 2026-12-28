// Registers the package's MDX components with zudo-doc's chrome, so pages can
// use <ModelStage> with no import. Named by `chromeBindingsModule`.
import { circuitDocMdxExtras } from "@takazudo/zudo-circuit-doc/mdx-extras";
import { defineChromeBindings } from "@takazudo/zudo-doc/chrome-bindings";

import sidebars from "./sidebars";

export const chromeBindings = defineChromeBindings({
  mdxExtras: { ...circuitDocMdxExtras },
  sidebarsConfig: sidebars,
});
