import { compilePattern, type LayerMode, type StageDefinition, type StageFilter, type StageLayer, type StageMatch, type Vec3 } from "./definition.ts";

/** A mesh as the rules see it, before it has a layer. */
export type MeshIdentity = {
  readonly source: string;
  /** Node names from the source root down to the mesh. */
  readonly path: readonly string[];
  readonly material: string;
};

export type LayerNode = {
  readonly id: string;
  readonly label: string;
  readonly depth: number;
  readonly parent: string | null;
  readonly mode: LayerMode;
  readonly finish: string | undefined;
  readonly uncut: boolean;
  /** Own travel plus every ancestor's. `null`: derive it from the layout. */
  readonly explode: Vec3 | null;
};

export type StageIndex = {
  /** Parents before their children, in definition order. */
  readonly layers: readonly LayerNode[];
  readonly layerOf: (mesh: MeshIdentity) => string;
  readonly filtersOf: (mesh: MeshIdentity) => readonly string[];
  readonly partOf: (mesh: MeshIdentity) => string;
};

const OTHER = "other";

function matcher(match: StageMatch | readonly StageMatch[] | undefined): (mesh: MeshIdentity) => boolean {
  if (match === undefined) return () => false;
  const tests = (Array.isArray(match) ? match as readonly StageMatch[] : [match as StageMatch]).map((entry) => {
    if (typeof entry !== "string") {
      const test = compilePattern(entry.material);
      return (mesh: MeshIdentity) => test(mesh.material);
    }
    const test = compilePattern(entry);
    const isExpression = entry.length > 2 && entry.startsWith("/") && entry.endsWith("/");
    return !isExpression && entry.includes("/")
      ? (mesh: MeshIdentity) => test([mesh.source, ...mesh.path].join("/"))
      // A rule on a group node covers everything inside it.
      : (mesh: MeshIdentity) => mesh.path.some(test);
  });
  return (mesh) => tests.some((test) => test(mesh));
}

/**
 * Compile a definition's rules against the meshes that were actually loaded. A
 * mesh joins the first layer that matches, nested layers before their parent;
 * whatever no rule claims is collected under "Other" instead of vanishing.
 */
export function indexStage(definition: StageDefinition, meshes: readonly MeshIdentity[]): StageIndex {
  const layers: LayerNode[] = [];
  const rules: { readonly id: string; readonly test: (mesh: MeshIdentity) => boolean }[] = [];
  const configured = definition.layers ?? [];
  // One authored distance means the author owns the exploded view.
  const authored = hasExplode(configured);

  const visit = (entries: readonly StageLayer[], parent: LayerNode | null): void => {
    for (const layer of entries) {
      const own = layer.explode ?? [0, 0, 0];
      const base = parent?.explode ?? [0, 0, 0];
      const node: LayerNode = {
        id: layer.id,
        label: layer.label,
        depth: parent === null ? 0 : parent.depth + 1,
        parent: parent?.id ?? null,
        mode: layer.mode ?? "show",
        finish: layer.finish ?? parent?.finish,
        uncut: layer.uncut ?? parent?.uncut ?? false,
        explode: authored ? [base[0] + own[0], base[1] + own[1], base[2] + own[2]] : null,
      };
      layers.push(node);
      visit(layer.layers ?? [], node);
      rules.push({ id: layer.id, test: matcher(layer.match) });
    }
  };
  visit(configured, null);

  const fixed = new Map(definition.sources.filter((s) => s.layer !== undefined).map((s) => [s.id, s.layer!]));
  const automatic = configured.length === 0 ? automaticLayers(definition, meshes) : null;
  if (automatic !== null) layers.push(...automatic.layers);

  const layerOf = (mesh: MeshIdentity): string =>
    fixed.get(mesh.source) ?? automatic?.layerOf(mesh) ?? rules.find((rule) => rule.test(mesh))?.id ?? OTHER;
  const known = new Set(layers.map((layer) => layer.id));
  for (const id of new Set(meshes.map(layerOf))) {
    if (known.has(id)) continue;
    layers.push({ id, label: id === OTHER ? "Other" : id, depth: 0, parent: null, mode: "show", finish: undefined, uncut: false, explode: authored ? [0, 0, 0] : null });
  }

  const filters = (definition.filters ?? []).map((filter: StageFilter) => ({ id: filter.id, test: matcher(filter.match) }));
  const pattern = definition.partPattern === undefined ? null : new RegExp(definition.partPattern, "u");
  return {
    layers,
    layerOf,
    filtersOf: (mesh) => filters.filter((filter) => filter.test(mesh)).map((filter) => filter.id),
    partOf: (mesh) => {
      const name = mesh.path.at(-1) ?? mesh.source;
      const found = pattern?.exec(name);
      return found?.[1] ?? found?.[0] ?? name;
    },
  };
}

function hasExplode(layers: readonly StageLayer[]): boolean {
  return layers.some((layer) => layer.explode !== undefined || hasExplode(layer.layers ?? []));
}

function automaticLayers(definition: StageDefinition, meshes: readonly MeshIdentity[]): { layers: LayerNode[]; layerOf: (mesh: MeshIdentity) => string } {
  const several = definition.sources.length > 1;
  const nameOf = (mesh: MeshIdentity): string => several
    ? definition.sources.find((source) => source.id === mesh.source)?.label ?? mesh.source
    : mesh.path[0] ?? mesh.source;
  const ids = new Map<string, string>();
  for (const mesh of meshes) {
    const name = nameOf(mesh);
    if (!ids.has(name)) ids.set(name, `layer-${ids.size + 1}`);
  }
  return {
    layers: [...ids].map(([label, id]) => ({ id, label, depth: 0, parent: null, mode: "show", finish: undefined, uncut: false, explode: null })),
    layerOf: (mesh) => ids.get(nameOf(mesh)) ?? OTHER,
  };
}

/** Displacement in the already converted stage frame. Layers are parent-first. */
export function travelOffsets(definition: StageDefinition, layers: readonly LayerNode[], travel?: { scene: string; mm: number }): Map<string, Vec3> {
  const result = new Map<string, Vec3>();
  const spec = travel && definition.scenes?.find((scene) => scene.id === travel.scene)?.travel;
  if (!spec || !travel) return result;
  const scale = travel.mm / Math.hypot(...spec.offset);
  if (!Number.isFinite(scale) || scale < 0 || scale > 1) return result;
  const [x, y, z] = spec.offset;
  const delta: Vec3 = [x * scale, y * scale, z * scale];
  for (const layer of layers) {
    if (layer.id === spec.layer || (layer.parent !== null && result.has(layer.parent))) result.set(layer.id, delta);
  }
  return result;
}
