// @takazudo/zudo-model-stage — the parts of a stage that are plain data:
// definition, state, views and backdrops. Nothing here may import three.js, so
// generators, tests and server rendering can load it; the renderer is ./engine.
export * from "./stage/definition.ts";
export { AUTO_BACKDROP, backdropCss, resolveBackdrop, STAGE_BACKDROPS, type StageBackdrop } from "./stage/backdrops.ts";
export type { LayerNode } from "./stage/layers.ts";
export { applyScene, decodeState, encodeState, initialState, type StageLook, type StageState } from "./stage/state.ts";
export { STANDARD_VIEWS, stageViews, type CameraPose } from "./stage/views.ts";
