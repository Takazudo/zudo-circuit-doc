/** @jsxRuntime automatic */
/** @jsxImportSource @takazudo/zfb/zudo-react */

import { Island } from "@takazudo/zfb";
import { ModelStageIsland } from "./islands/model-stage-island.tsx";
import type { StageDefinition, StageVariant } from "./stage/definition.ts";

export type ModelStageProps = {
  /** Mutually exclusive with src and definition. Only the chosen model loads. */
  readonly variants?: readonly StageVariant[];
  /** A model file (`.glb`, `.stl`, `.wrl`) or a stage definition (`.json`). */
  readonly src?: string;
  /** A definition written in the page instead of a file. */
  readonly definition?: StageDefinition;
  readonly title?: string;
  /** Names this stage in shared links; unique within the page. */
  readonly id?: string;
  /** Any CSS length. */
  readonly height?: string;
  /** Scene to start in. Defaults to the definition's first. */
  readonly scene?: string;
  readonly background?: string;
  /** `click` waits for the reader before downloading anything. */
  readonly load?: "visible" | "click";
  readonly lang?: "en" | "ja";
};

/** Interactive 3D preview with layers, scenes, sections and measuring. */
export function ModelStage({ id = "model-stage", height = "36rem", load = "visible", ...rest }: ModelStageProps) {
  // The published scanner supports component-map entries whose fixed
  // Island boundary is nested in a Fragment (the MDX components recipe).
  return (
    <>
      <Island when="visible">
        <ModelStageIsland id={id} height={height} load={load} {...rest} />
      </Island>
    </>
  );
}
