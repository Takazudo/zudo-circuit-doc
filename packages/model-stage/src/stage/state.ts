import { isBackdropId } from "./backdrops.ts";
import type { LayerMode, SectionAxis, StageDefinition, StageProjection, StageScene, StageSection, StageShading } from "./definition.ts";
import type { LayerNode } from "./layers.ts";
import type { CameraPose } from "./views.ts";

/** Everything a reader can change, except the camera, which moves continuously. */
export type StageState = {
  readonly layers: Readonly<Record<string, LayerMode>>;
  /** Everything outside this layer or part fades to a ghost. */
  readonly isolate: { readonly kind: "layer" | "part"; readonly id: string } | null;
  readonly hiddenParts: readonly string[];
  readonly filtersOff: readonly string[];
  readonly travel?: { readonly scene: string; readonly mm: number };
  readonly explode: number;
  readonly section: StageSection | null;
  readonly shading: StageShading;
  readonly projection: StageProjection;
  readonly background: string;
  readonly grid: boolean;
  readonly shadow: boolean;
  readonly dimensions: boolean;
  readonly notes: boolean;
  readonly selected: string | null;
};

export function initialState(definition: StageDefinition): StageState {
  return {
    layers: {},
    isolate: null,
    hiddenParts: [],
    filtersOff: (definition.filters ?? []).filter((filter) => filter.off === true).map((filter) => filter.id),
    explode: 0,
    section: null,
    shading: definition.shading ?? "shaded",
    projection: definition.projection ?? "perspective",
    background: definition.background ?? "auto",
    grid: false,
    shadow: true,
    dimensions: false,
    notes: false,
    selected: null,
  };
}

/** How the model is drawn, as opposed to what of it is shown. */
export type StageLook = Pick<StageState, "shading" | "projection" | "background">;

/**
 * A scene replaces what is shown. Its look lasts only as long as the scene:
 * whatever it does not name comes from `look`, never from the scene before.
 */
export function applyScene(state: StageState, definition: StageDefinition, scene: StageScene, look: StageLook = initialState(definition)): StageState {
  const base = initialState(definition);
  const { travel: previous, ...rest } = state;
  return {
    ...rest,
    ...(scene.travel && { travel: { scene: scene.id, mm: scene.travel.initialMm ?? 0 } }),
    layers: scene.layers ?? {},
    isolate: scene.isolate === undefined ? null : { kind: "layer", id: scene.isolate },
    hiddenParts: [],
    filtersOff: base.filtersOff,
    explode: scene.explode ?? 0,
    section: scene.section ?? null,
    selected: scene.selected ?? null,
    dimensions: scene.dimensions ?? false,
    notes: scene.notes ?? false,
    shading: scene.shading ?? look.shading,
    projection: scene.projection ?? look.projection,
    background: scene.background ?? look.background,
  };
}

export function layerMode(state: Pick<StageState, "layers">, layer: LayerNode): LayerMode {
  return state.layers[layer.id] ?? layer.mode;
}

const RANK: Readonly<Record<LayerMode, number>> = { show: 0, ghost: 1, hide: 2 };

export type PieceIdentity = { readonly layer: string; readonly part: string; readonly filters: readonly string[] };

/** What each piece looks like once layer nesting, filters and isolation combine. */
export function resolvePieceMode(state: StageState, layers: ReadonlyMap<string, LayerNode>): (piece: PieceIdentity) => LayerMode {
  const inherited = new Map<string, LayerMode>();
  const modeOf = (id: string): LayerMode => {
    const known = inherited.get(id);
    if (known !== undefined) return known;
    const layer = layers.get(id);
    if (layer === undefined) return "show";
    const own = layerMode(state, layer);
    const above = layer.parent === null ? "show" : modeOf(layer.parent);
    const mode = RANK[own] > RANK[above] ? own : above;
    inherited.set(id, mode);
    return mode;
  };
  /** Mode below an isolated layer, or null outside it. The layer itself always shows. */
  const modeWithin = (id: string, ancestor: string): LayerMode | null => {
    let mode: LayerMode = "show";
    for (let at: string | null = id; at !== null; at = layers.get(at)?.parent ?? null) {
      if (at === ancestor) return mode;
      const layer = layers.get(at);
      const own = layer === undefined ? "show" : layerMode(state, layer);
      if (RANK[own] > RANK[mode]) mode = own;
    }
    return null;
  };
  const { isolate } = state;
  return (piece) => {
    if (state.hiddenParts.includes(piece.part) || piece.filters.some((filter) => state.filtersOff.includes(filter))) return "hide";
    if (isolate !== null) {
      const inside = isolate.kind === "layer" ? modeWithin(piece.layer, isolate.id) : piece.part === isolate.id ? "show" : null;
      if (inside !== null) return inside;
      return modeOf(piece.layer) === "hide" ? "hide" : "ghost";
    }
    return modeOf(piece.layer);
  };
}

// ── Links to a view ─────────────────────────────────────────────────────────

const FLAGS = ["grid", "shadow", "dimensions", "notes"] as const;
const MODE_CODES: Readonly<Record<string, LayerMode>> = { s: "show", g: "ghost", h: "hide" };

/** Only differences from the definition's own start are written. */
export function encodeState(state: StageState, definition: StageDefinition, camera?: CameraPose, scene?: string | null): string {
  const start = initialState(definition);
  const out: string[] = [];
  const put = (key: string, value: string): void => void out.push(`${key}:${value}`);
  const names = (values: readonly string[]): string => values.map(encodeURIComponent).join(",");
  const layers = Object.entries(state.layers);
  if (layers.length > 0) put("layers", layers.map(([id, mode]) => `${id}.${mode[0]}`).join(","));
  if (state.isolate !== null) put("isolate", `${state.isolate.kind}.${encodeURIComponent(state.isolate.id)}`);
  if (state.hiddenParts.length > 0) put("hidden", names(state.hiddenParts));
  if (state.filtersOff.join() !== start.filtersOff.join()) put("off", names(state.filtersOff));
  if (scene && definition.scenes?.some((entry) => entry.id === scene)) put("scene", scene);
  if (state.travel) put("travel", `${state.travel.scene},${state.travel.mm}`);
  if (state.explode > 0) put("explode", round(state.explode));
  if (state.section !== null) put("section", `${state.section.axis}${state.section.flip === true ? "-" : ""}${round(state.section.at)}`);
  if (state.shading !== start.shading) put("shading", state.shading);
  if (state.projection !== start.projection) put("projection", state.projection);
  if (state.background !== start.background) put("background", encodeURIComponent(state.background));
  for (const flag of FLAGS) if (state[flag] !== start[flag]) put(flag, state[flag] ? "1" : "0");
  if (state.selected !== null) put("selected", encodeURIComponent(state.selected));
  if (camera !== undefined) put("camera", [...camera.target, camera.azimuth, camera.elevation, camera.height].join(","));
  return out.join(";");
}

/** Unknown or damaged entries are ignored: an old link must still open. */
export function decodeState(encoded: string, definition: StageDefinition): { readonly state: StageState; readonly camera?: CameraPose; readonly scene?: string } {
  const next: { -readonly [K in keyof StageState]: StageState[K] } = { ...initialState(definition) };
  let camera: CameraPose | undefined;
  let sceneId: string | undefined;
  for (const entry of encoded.split(";")) {
    const split = entry.indexOf(":");
    if (split < 1) continue;
    const key = entry.slice(0, split);
    const value = entry.slice(split + 1);
    const names = (): string[] => value.split(",").map(decode).filter((name) => name !== "");
    switch (key) {
      case "layers":
        next.layers = Object.fromEntries(value.split(",").flatMap((item) => {
          const [id = "", code = ""] = item.split(".");
          const mode = MODE_CODES[code];
          return mode === undefined ? [] : [[id, mode]];
        }));
        break;
      case "isolate": {
        const at = value.indexOf(".");
        const kind = value.slice(0, at);
        if (kind === "layer" || kind === "part") next.isolate = { kind, id: decode(value.slice(at + 1)) };
        break;
      }
      case "hidden": next.hiddenParts = names(); break;
      case "off": next.filtersOff = names(); break;
      case "scene": sceneId = value; break;
      case "travel": {
        const [scene, saved, ...extra] = value.split(",");
        const spec = definition.scenes?.find((entry) => entry.id === scene)?.travel;
        const mm = Number(saved);
        if (scene && spec && saved && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/iu.test(saved) && !extra.length &&
            Number.isFinite(mm) && mm >= 0 && mm <= Math.hypot(...spec.offset)) next.travel = { scene, mm };
        break;
      }
      case "explode": next.explode = unit(value); break;
      case "section": {
        const found = /^([xyz])(-?)([\d.]+)$/u.exec(value);
        if (found !== null) next.section = { axis: found[1] as SectionAxis, at: unit(found[3]!), ...(found[2] === "-" ? { flip: true } : {}) };
        break;
      }
      case "shading": if (["shaded", "edges", "technical", "xray"].includes(value)) next.shading = value as StageShading; break;
      case "projection": if (value === "perspective" || value === "orthographic") next.projection = value; break;
      case "background": if (isBackdropId(decode(value))) next.background = decode(value); break;
      case "grid": case "shadow": case "dimensions": case "notes": next[key] = value === "1"; break;
      case "selected": next.selected = decode(value) || null; break;
      case "camera": {
        const [x, y, z, azimuth, elevation, height, ...rest] = value.split(",").map(Number);
        const numbers = [x, y, z, azimuth, elevation, height];
        if (rest.length === 0 && numbers.every((n) => n !== undefined && Number.isFinite(n)) && height! > 0) {
          camera = { target: [x!, y!, z!], azimuth: azimuth!, elevation: elevation!, height: height! };
        }
        break;
      }
    }
  }
  // Only legacy links infer a scene from valid travel. If the range has
  // shrunk, restore just the scene's initial distance, keeping the saved view.
  const scene = definition.scenes?.find((entry) => entry.id === (sceneId ?? next.travel?.scene));
  if (!scene?.travel) delete next.travel;
  else if (next.travel?.scene !== scene.id) next.travel = { scene: scene.id, mm: scene.travel.initialMm ?? 0 };
  return { state: next, ...(camera && { camera }), ...(scene && { scene: scene.id }) };
}

/** Drop what a link names but the model no longer has, or isolating it would fade everything. */
export function dropUnknown(state: StageState, layers: readonly { readonly id: string }[], parts: readonly { readonly id: string }[]): StageState {
  const has = (list: readonly { readonly id: string }[], id: string): boolean => list.some((entry) => entry.id === id);
  const { isolate, selected } = state;
  const isolateFound = isolate === null || has(isolate.kind === "layer" ? layers : parts, isolate.id);
  const selectedFound = selected === null || has(parts, selected);
  if (isolateFound && selectedFound) return state;
  return { ...state, isolate: isolateFound ? isolate : null, selected: selectedFound ? selected : null };
}

function round(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

function unit(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1) : 0;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}
