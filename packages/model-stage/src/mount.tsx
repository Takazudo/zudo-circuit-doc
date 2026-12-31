/** @jsxRuntime automatic */
/** @jsxImportSource @takazudo/zfb/zudo-react */

// @takazudo/zudo-model-stage/mount — the same viewer as <ModelStage>, for pages
// zfb does not build. scripts/build-standalone.mjs bundles this module too.
import { mount } from "@takazudo/zfb/zudo-react/client";

import { validateVariants } from "./stage/definition.ts";
import type { ModelStageProps } from "./component.tsx";
import { ModelStageIsland, type ModelStageIslandProps } from "./islands/model-stage-island.tsx";

export type { ModelStageProps } from "./component.tsx";

export type MountedModelStage = {
  /** Release the WebGL context and empty the element. Safe to call twice. */
  readonly dispose: () => void;
};

const IDENTITY = { component: "ModelStageViewer", build: "zudo-model-stage" } as const;

function Viewer(props: ModelStageIslandProps) {
  return <ModelStageIsland {...props} />;
}
// mount() compares this name with the container's, and minifiers rename functions.
Viewer.displayName = IDENTITY.component;

const mounted = new WeakSet<Element>();

/** Replace the element's content with a viewer. The element must be in the document. */
export function mountModelStage(element: HTMLElement, props: ModelStageProps): MountedModelStage {
  if (!element.isConnected) throw new Error("mountModelStage: the element is not in the document");
  if (mounted.has(element)) throw new Error("mountModelStage: this element already holds a viewer; dispose it first");
  validateVariants(props);
  const { id = freeId(element.ownerDocument), height = "36rem", load = "visible", ...rest } = props;

  const container = element.ownerDocument.createElement("div");
  // What zfb's server output carries, which mount() checks before it renders.
  const handshake = {
    "data-zfb-island": IDENTITY.component,
    "data-zfb-transport": "json/1",
    "data-zfb-protocol": "zudo-react/1",
    "data-zfb-build": IDENTITY.build,
  };
  for (const [name, value] of Object.entries(handshake)) container.setAttribute(name, value);
  element.replaceChildren(container);
  const root = mount(<Viewer id={id} height={height} load={load === "visible" ? "in-view" : load} {...rest} />, container, { identity: IDENTITY });
  // Left in place, they would invite a zfb page's own runtime to adopt the container.
  for (const name of Object.keys(handshake)) container.removeAttribute(name);
  if (root === null) {
    element.replaceChildren();
    throw new Error("mountModelStage: the viewer could not start; the console has the reason");
  }

  mounted.add(element);
  let isDisposed = false;
  return {
    dispose() {
      if (isDisposed) return;
      isDisposed = true;
      root.unmount();
      container.remove();
      mounted.delete(element);
    },
  };
}

/** Ids name the viewer in shared links, so they follow page order, not chance. */
function freeId(page: Document): string {
  let id = "model-stage";
  for (let count = 2; page.getElementById(id) !== null; count += 1) id = `model-stage-${count}`;
  return id;
}
