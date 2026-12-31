// The stage definition: what is in a 3D preview and how it is organised. Plain
// JSON, no three.js — generators, tests and the server-rendered shell import it.

export type Vec3 = readonly [number, number, number];

export type StageVariant = { readonly id: string; readonly label: string; readonly src: string };

export type StageFormat = "glb" | "stl" | "wrl";
/** `kicad` is the 0.1 inch unit KiCad's WRL package models are drawn in. */
export type StageUnit = "mm" | "cm" | "m" | "in" | "kicad";

export type StageSource = {
  readonly id: string;
  /** Absent only for a source whose object the host passes to `createStage`. */
  readonly url?: string;
  readonly label?: string;
  readonly format?: StageFormat;
  readonly unit?: StageUnit;
  readonly up?: "y" | "z";
  /** Millimetres, applied after scale and rotation. */
  readonly position?: Vec3;
  /** Degrees, XYZ order. */
  readonly rotation?: Vec3;
  readonly scale?: number;
  /** Puts everything in this source on one layer, without name matching. */
  readonly layer?: string;
  /** Base colour for formats that carry none (STL). */
  readonly color?: string;
  /** Refuse to draw a download whose SHA-256 differs. */
  readonly sha256?: string;
};

/**
 * Selects meshes. A string matches the node name; with a `/` it matches the
 * whole `source/parent/node` path. `*` and `?` are wildcards, and `/…/` is a
 * regular expression.
 */
export type StageMatch = string | { readonly material: string };

export type LayerMode = "show" | "ghost" | "hide";

export type StageLayer = {
  readonly id: string;
  readonly label: string;
  readonly match?: StageMatch | readonly StageMatch[];
  readonly layers?: readonly StageLayer[];
  readonly mode?: LayerMode;
  /** Millimetres this layer travels at full explode; nested layers add theirs. */
  readonly explode?: Vec3;
  readonly finish?: string;
  /** Leave whole when the section plane cuts the rest. */
  readonly uncut?: boolean;
};

/** A cross-cutting category, such as "silkscreen on every board". */
export type StageFilter = {
  readonly id: string;
  readonly label: string;
  readonly match: StageMatch | readonly StageMatch[];
  readonly off?: boolean;
};

export type StageFinish = {
  readonly color?: string;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly clearcoat?: number;
  readonly opacity?: number;
  /** Glass-like transmission, 0–1. */
  readonly transmission?: number;
};

export type StagePartInfo = {
  readonly label?: string;
  readonly facts?: readonly (readonly [name: string, value: string])[];
  readonly href?: string;
  readonly linkLabel?: string;
};

export type StageNote = {
  readonly label: string;
  /** Anchor to a part, or to a point in millimetres. */
  readonly part?: string;
  readonly at?: Vec3;
};

export type StageView = {
  readonly id: string;
  readonly label: string;
  /** From the model toward the camera. +Z is the front, +Y is up. */
  readonly direction: Vec3;
};

export type SectionAxis = "x" | "y" | "z";
export type StageSection = {
  readonly axis: SectionAxis;
  /** Position between the model's bounds, 0–1. */
  readonly at: number;
  readonly flip?: boolean;
};

export type StageShading = "shaded" | "edges" | "technical" | "xray";
export type StageProjection = "perspective" | "orthographic";

/** A named arrangement of the model: "Assembled", "Exploded", "Boards only". */
export type StageScene = {
  readonly id: string;
  readonly label: string;
  readonly view?: string;
  /** Independent displacement in stage millimetres, inherited by child layers. */
  readonly travel?: { readonly label: string; readonly layer: string; readonly offset: Vec3; readonly initialMm?: number };
  readonly explode?: number;
  readonly section?: StageSection;
  readonly isolate?: string;
  readonly layers?: Readonly<Record<string, LayerMode>>;
  readonly shading?: StageShading;
  readonly background?: string;
  readonly projection?: StageProjection;
  readonly dimensions?: boolean;
  readonly notes?: boolean;
  readonly selected?: string;
};

export type StageDefinition = {
  readonly version: 1;
  readonly title: string;
  readonly sources: readonly StageSource[];
  /** Without layers, every top-level node becomes one. */
  readonly layers?: readonly StageLayer[];
  readonly filters?: readonly StageFilter[];
  readonly finishes?: Readonly<Record<string, StageFinish>>;
  /**
   * Regular expression over a node name; its first group is the part the node
   * belongs to, so `U1~body` and `U1~pins` select together as `U1`.
   */
  readonly partPattern?: string;
  readonly parts?: Readonly<Record<string, StagePartInfo>>;
  readonly notes?: readonly StageNote[];
  readonly views?: readonly StageView[];
  readonly scenes?: readonly StageScene[];
  readonly view?: string;
  readonly background?: string;
  readonly shading?: StageShading;
  readonly projection?: StageProjection;
};

export class StageDefinitionError extends Error {
  constructor(path: string, problem: string) {
    super(`Stage definition: ${path} ${problem}`);
    this.name = "StageDefinitionError";
  }
}

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/u;
// Definitions can come from a URL; only same-document schemes may reach fetch or href.
const UNSAFE_SCHEME = /^\s*(?!https?:|data:|blob:)[a-z][a-z0-9+.-]*:/iu;

type Json = Record<string, unknown>;

function record(value: unknown, path: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new StageDefinitionError(path, "must be an object");
  return value as Json;
}

function list(value: unknown, path: string): readonly unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new StageDefinitionError(path, "must be an array");
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new StageDefinitionError(path, "must be a non-empty string");
  return value;
}

function identifier(value: unknown, path: string, taken: Set<string>): string {
  const id = text(value, path);
  if (!ID.test(id)) throw new StageDefinitionError(path, `"${id}" may only contain letters, digits, "-" and "_"`);
  if (taken.has(id)) throw new StageDefinitionError(path, `"${id}" is used twice`);
  taken.add(id);
  return id;
}

function oneOf(value: unknown, allowed: readonly string[], path: string): void {
  if (value !== undefined && !allowed.includes(value as string)) {
    throw new StageDefinitionError(path, `must be one of ${allowed.join(", ")}`);
  }
}

function vector(value: unknown, path: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length !== 3 || !value.every((n) => typeof n === "number" && Number.isFinite(n))) {
    throw new StageDefinitionError(path, "must be three finite numbers");
  }
}

function safeUrl(value: unknown, path: string): void {
  if (value === undefined) return;
  // Browsers drop these before they read the scheme, so "java\tscript:" still runs.
  const seen = text(value, path).replace(/^[\u0000-\u0020]+|[\t\n\r]/gu, "");
  if (UNSAFE_SCHEME.test(seen)) throw new StageDefinitionError(path, "uses a scheme that is not allowed");
}

export function validateVariants({ variants, src, definition }: {
  readonly variants?: readonly StageVariant[]; readonly src?: string; readonly definition?: StageDefinition;
}): void {
  if (variants === undefined) return;
  if (src !== undefined || definition !== undefined) throw new StageDefinitionError("variants", "cannot be combined with src or definition");
  if (list(variants, "variants").length < 2) throw new StageDefinitionError("variants", "needs at least two choices");
  const taken = new Set<string>();
  const labels = new Set<string>();
  const sources = new Set<string>();
  for (const [index, entry] of variants.entries()) {
    const path = `variants[${index}]`;
    const item = record(entry, path);
    identifier(item.id, path + ".id", taken);
    const label = text(item.label, path + ".label").trim();
    if (labels.has(label)) throw new StageDefinitionError(path + ".label", "is used twice");
    labels.add(label);
    const url = text(item.src, path + ".src").trim();
    if (sources.has(url)) throw new StageDefinitionError(path + ".src", "is used twice");
    sources.add(url);
    safeUrl(url, path + ".src");
    if (!URL.canParse(url, "https://example.org/")) throw new StageDefinitionError(path + ".src", "is not a URL");
  }
}

function matches(value: unknown, path: string): void {
  if (value === undefined) return;
  (Array.isArray(value) ? value : [value]).forEach((entry: unknown, index) => {
    const at = Array.isArray(value) ? `${path}[${index}]` : path;
    const pattern = typeof entry === "string" ? text(entry, at) : text(record(entry, at).material, `${at}.material`);
    try {
      compilePattern(pattern);
    } catch {
      throw new StageDefinitionError(at, "is not a valid regular expression");
    }
  });
}

const FORMATS = ["glb", "stl", "wrl"] as const;
const MODES = ["show", "ghost", "hide"] as const;
const SHADINGS = ["shaded", "edges", "technical", "xray"] as const;
const PROJECTIONS = ["perspective", "orthographic"] as const;

/** Reject a malformed definition with the path of the problem. */
export function parseStageDefinition(value: unknown): StageDefinition {
  const root = record(value, "root");
  if (root.version !== 1) throw new StageDefinitionError("version", "must be 1");
  text(root.title, "title");

  const sources = list(root.sources, "sources");
  if (sources.length === 0) throw new StageDefinitionError("sources", "must name at least one model");
  const sourceIds = new Set<string>();
  sources.forEach((entry, index) => {
    const path = `sources[${index}]`;
    const source = record(entry, path);
    identifier(source.id, `${path}.id`, sourceIds);
    safeUrl(source.url, `${path}.url`);
    oneOf(source.format, FORMATS, `${path}.format`);
    oneOf(source.unit, ["mm", "cm", "m", "in", "kicad"], `${path}.unit`);
    oneOf(source.up, ["y", "z"], `${path}.up`);
    vector(source.position, `${path}.position`);
    vector(source.rotation, `${path}.rotation`);
    if (source.scale !== undefined && !(typeof source.scale === "number" && Number.isFinite(source.scale) && source.scale > 0)) {
      throw new StageDefinitionError(`${path}.scale`, "must be a positive number");
    }
    if (source.sha256 !== undefined && !/^[0-9a-f]{64}$/u.test(String(source.sha256))) {
      throw new StageDefinitionError(`${path}.sha256`, "must be 64 lowercase hex digits");
    }
  });

  const layerIds = new Set<string>();
  const visit = (entries: readonly unknown[], path: string): void => entries.forEach((entry, index) => {
    const at = `${path}[${index}]`;
    const layer = record(entry, at);
    identifier(layer.id, `${at}.id`, layerIds);
    text(layer.label, `${at}.label`);
    matches(layer.match, `${at}.match`);
    oneOf(layer.mode, MODES, `${at}.mode`);
    vector(layer.explode, `${at}.explode`);
    visit(list(layer.layers, `${at}.layers`), `${at}.layers`);
  });
  visit(list(root.layers, "layers"), "layers");
  const knownLayer = (id: unknown, path: string): void => {
    if (id !== undefined && layerIds.size > 0 && !layerIds.has(String(id))) {
      throw new StageDefinitionError(path, `names "${String(id)}", which is not a layer`);
    }
  };
  sources.forEach((entry, index) => knownLayer((entry as Json).layer, `sources[${index}].layer`));

  const filterIds = new Set<string>();
  list(root.filters, "filters").forEach((entry, index) => {
    const path = `filters[${index}]`;
    const filter = record(entry, path);
    identifier(filter.id, `${path}.id`, filterIds);
    text(filter.label, `${path}.label`);
    if (filter.match === undefined) throw new StageDefinitionError(`${path}.match`, "is required");
    matches(filter.match, `${path}.match`);
  });

  if (root.partPattern !== undefined) {
    try {
      new RegExp(text(root.partPattern, "partPattern"), "u");
    } catch {
      throw new StageDefinitionError("partPattern", "is not a valid regular expression");
    }
  }
  if (root.parts !== undefined) {
    for (const [id, entry] of Object.entries(record(root.parts, "parts"))) {
      const part = record(entry, `parts.${id}`);
      safeUrl(part.href, `parts.${id}.href`);
    }
  }
  list(root.notes, "notes").forEach((entry, index) => {
    const note = record(entry, `notes[${index}]`);
    text(note.label, `notes[${index}].label`);
    vector(note.at, `notes[${index}].at`);
    if ((note.at === undefined) === (note.part === undefined)) {
      throw new StageDefinitionError(`notes[${index}]`, 'needs either "part" or "at"');
    }
  });

  const viewIds = new Set<string>();
  list(root.views, "views").forEach((entry, index) => {
    const view = record(entry, `views[${index}]`);
    identifier(view.id, `views[${index}].id`, viewIds);
    text(view.label, `views[${index}].label`);
    if (view.direction === undefined) throw new StageDefinitionError(`views[${index}].direction`, "is required");
    vector(view.direction, `views[${index}].direction`);
  });

  const sceneIds = new Set<string>();
  list(root.scenes, "scenes").forEach((entry, index) => {
    const path = `scenes[${index}]`;
    const scene = record(entry, path);
    identifier(scene.id, `${path}.id`, sceneIds);
    text(scene.label, `${path}.label`);
    oneOf(scene.shading, SHADINGS, `${path}.shading`);
    oneOf(scene.projection, PROJECTIONS, `${path}.projection`);
    if (scene.travel !== undefined) {
      const at = path + ".travel";
      const travel = record(scene.travel, at);
      text(travel.label, at + ".label");
      if (!layerIds.has(text(travel.layer, at + ".layer"))) throw new StageDefinitionError(at + ".layer", "must name a declared layer");
      if (travel.offset === undefined) throw new StageDefinitionError(at + ".offset", "is required");
      vector(travel.offset, at + ".offset");
      const length = Math.hypot(...travel.offset as Vec3);
      if (!Number.isFinite(length) || length === 0) throw new StageDefinitionError(at + ".offset", "must have finite positive length");
      const mm = travel.initialMm;
      if (mm !== undefined && !(typeof mm === "number" && Number.isFinite(mm) && mm >= 0 && mm <= length)) {
        throw new StageDefinitionError(at + ".initialMm", `must be between 0 and ${length}`);
      }
    }
    knownLayer(scene.isolate, `${path}.isolate`);
    if (scene.layers !== undefined) {
      for (const [id, mode] of Object.entries(record(scene.layers, `${path}.layers`))) {
        knownLayer(id, `${path}.layers`);
        oneOf(mode, MODES, `${path}.layers.${id}`);
      }
    }
    if (scene.section !== undefined) oneOf(record(scene.section, `${path}.section`).axis ?? "", ["x", "y", "z"], `${path}.section.axis`);
  });
  oneOf(root.shading, SHADINGS, "shading");
  oneOf(root.projection, PROJECTIONS, "projection");
  return value as StageDefinition;
}

/** `*` and `?` wildcards, or `/…/` for a regular expression. */
export function compilePattern(pattern: string): (name: string) => boolean {
  const expression = pattern.length > 2 && pattern.startsWith("/") && pattern.endsWith("/")
    ? new RegExp(pattern.slice(1, -1), "u")
    : new RegExp(`^${pattern.replace(/[\\^$.+()|[\]{}]/gu, "\\$&").replaceAll("*", ".*").replaceAll("?", ".")}$`, "u");
  return (name) => expression.test(name);
}

export function formatOf(source: StageSource): StageFormat {
  if (source.format !== undefined) return source.format;
  const extension = /\.([a-z0-9]+)(?:[?#]|$)/iu.exec(source.url ?? "")?.[1]?.toLowerCase();
  if (extension === "stl" || extension === "wrl") return extension;
  return "glb";
}

const UNIT_MM: Readonly<Record<StageUnit, number>> = { mm: 1, cm: 10, m: 1000, in: 25.4, kicad: 2.54 };
// What each format's usual exporter writes: glTF is metres and Y-up by
// specification; CAD kernels and KiCad write Z-up STL and WRL.
const FORMAT_DEFAULTS: Readonly<Record<StageFormat, { unit: StageUnit; up: "y" | "z" }>> = {
  glb: { unit: "m", up: "y" },
  stl: { unit: "mm", up: "z" },
  wrl: { unit: "kicad", up: "z" },
};

export function sourcePlacement(source: StageSource): { readonly millimetres: number; readonly up: "y" | "z" } {
  const defaults = FORMAT_DEFAULTS[formatOf(source)];
  return { millimetres: UNIT_MM[source.unit ?? defaults.unit] * (source.scale ?? 1), up: source.up ?? defaults.up };
}

/** The zero-configuration definition for one bare model file. */
export function definitionForModel(url: string, title: string): StageDefinition {
  return { version: 1, title, sources: [{ id: "model", url }] };
}
