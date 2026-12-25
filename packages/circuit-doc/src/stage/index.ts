// @takazudo/zudo-circuit-doc/stage — the 3D stage without its page chrome, for
// hosts that build their own controls or generate geometry in the browser.
export * from "./definition.ts";
export { AUTO_BACKDROP, backdropCss, resolveBackdrop, STAGE_BACKDROPS, type StageBackdrop } from "./backdrops.ts";
export type { LayerNode } from "./layers.ts";
export { applyScene, decodeState, encodeState, initialState, type StageLook, type StageState } from "./state.ts";
export { STANDARD_VIEWS, stageViews, type CameraPose } from "./views.ts";
export { createStage, type Stage, type StageMeasurement, type StageObjects, type StageOptions, type StagePart } from "./runtime/create-stage.ts";
