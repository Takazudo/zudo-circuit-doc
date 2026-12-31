import {
  Box3,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Frustum,
  Group,
  LineSegments,
  Matrix4,
  MathUtils,
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PMREMGenerator,
  Raycaster,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

import { resolveBackdrop } from "../backdrops.ts";
import type { LayerMode, StageDefinition, Vec3 } from "../definition.ts";
import { indexStage, travelOffsets, type LayerNode } from "../layers.ts";
import { resolvePieceMode, type StageState } from "../state.ts";
import { anglesOf, clamp, directionOf, fitHeight, mixPose, stageViews, type Bounds, type CameraPose } from "../views.ts";
import { collectMeshes } from "./collect.ts";
import { backdropTexture, ContactShadow, StageGrid } from "./ground.ts";
import { loadSource, sourceResources, type StageObjects } from "./load.ts";
import { MaterialLibrary, type Look } from "./materials.ts";
import { dimensionLines, LabelLayer, LineSet, millimetres } from "./overlays.ts";

export type { StageObjects } from "./load.ts";

export type StagePart = {
  readonly id: string;
  readonly layer: string;
  readonly layers: readonly string[];
  /** Width, height and depth of the assembled part, in millimetres. */
  readonly size: Vec3;
};

export type StageMeasurement = { readonly distance: number; readonly delta: Vec3 };

export type StageOptions = {
  readonly definition: StageDefinition;
  readonly state: StageState;
  readonly pageTheme?: "light" | "dark";
  readonly objects?: StageObjects;
  readonly signal?: AbortSignal;
  readonly reducedMotion?: boolean;
  /** Pixels on the left covered by the host's own panel; the model centres in the rest. */
  readonly inset?: () => number;
  /** Additional space occupied by controls when fitting dimensions, in CSS pixels. */
  readonly dimensionInsets?: () => { top: number; right: number; bottom: number };
  /** Bytes received across every source; `total` is 0 while unknown. */
  readonly onProgress?: (progress: { readonly loaded: number; readonly total: number }) => void;
  /** A click on a part, or `null` on empty space. */
  readonly onPick?: (part: string | null) => void;
  readonly onCamera?: (pose: CameraPose) => void;
  /** The reader took over from a preset view. */
  readonly onInteract?: () => void;
  readonly onMeasure?: (measurement: StageMeasurement | null) => void;
  readonly onContextLost?: () => void;
};

export type Stage = {
  readonly layers: readonly LayerNode[];
  readonly parts: readonly StagePart[];
  /** Draw this state. The stage works out what changed. */
  readonly setState: (state: StageState) => void;
  readonly setPageTheme: (theme: "light" | "dark") => void;
  readonly goTo: (viewId: string) => void;
  /** Frame what is visible, or one part, keeping the viewing angle. */
  readonly fit: (part?: string) => void;
  readonly orbit: (azimuth: number, elevation: number) => void;
  readonly pan: (x: number, y: number) => void;
  readonly zoom: (factor: number) => void;
  readonly camera: () => CameraPose;
  /** A variant switch can opt into Fit when its entire visible box misses the view. */
  readonly setCamera: (pose: CameraPose, options?: { readonly fitIfOutside: boolean }) => void;
  /** While off, the wheel and vertical swipes scroll the page. */
  readonly setWheelZoom: (enabled: boolean) => void;
  readonly setMeasuring: (enabled: boolean) => void;
  /** Read `inset` again after the host opened or closed its panel. */
  readonly layout: () => void;
  readonly capture: () => Promise<Blob>;
  readonly renderCount: () => number;
  readonly dispose: () => void;
};

const FOV = 28;
const FIT_MARGIN = 1.1;
const TWEEN_MS = 520;
const EDGE_ANGLE = 28;

/** One rigid group: the meshes of one part on one layer, which move together. */
type Piece = {
  readonly part: string;
  readonly layer: string;
  readonly filters: readonly string[];
  readonly group: Group;
  readonly meshes: { readonly mesh: Mesh; readonly base: MeshStandardMaterial; edges: LineSegments | null }[];
  /** Assembled bounds, millimetres. */
  readonly box: Box3;
  readonly uncut: boolean;
  travel: Vector3;
  mode: LayerMode;
};

/** Load every source and build an interactive stage inside `host`. */
export async function createStage(host: HTMLElement, options: StageOptions): Promise<Stage> {
  const { definition } = options;
  const lifetime = new AbortController();
  options.signal?.throwIfAborted();

  const progress = definition.sources.map(() => ({ loaded: 0, total: 0 }));
  const owned = new Set<{ dispose(): void }>();
  // Late parsers and earlier sources may share geometry, materials or textures.
  // Keep identity local to this attempt, even after cleanup clears the strong set.
  const released = new WeakSet<object>();
  function release(resource: { dispose(): void }): void {
    if (released.has(resource)) return;
    released.add(resource);
    resource.dispose();
  }
  const abort = () => cleanup();
  options.signal?.addEventListener("abort", abort, { once: true });
  const cleanup = () => {
    options.signal?.removeEventListener("abort", abort);
    lifetime.abort(options.signal?.reason);
    for (const resource of owned) release(resource);
    owned.clear();
  };
  let sources: readonly Object3D[];
  let renderer: WebGLRenderer;
  try {
    sources = await Promise.all(definition.sources.map(async (source, index) => {
      const object = await loadSource(source, index, lifetime.signal, options.objects ?? {}, (at) => {
        if (lifetime.signal.aborted) return;
        progress[index] = at;
        options.onProgress?.({
          loaded: progress.reduce((sum, entry) => sum + entry.loaded, 0),
          total: progress.some((entry) => entry.total === 0) ? 0 : progress.reduce((sum, entry) => sum + entry.total, 0),
        });
      }, release);
      for (const resource of sourceResources(object)) owned.add(resource);
      if (lifetime.signal.aborted) cleanup();
      return object;
    }));
    lifetime.signal.throwIfAborted();
    renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance", stencil: false });
  } catch (error) {
    cleanup();
    throw error;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.append(renderer.domElement);
  const labels = new LabelLayer(host);
  try {
    const stage = assemble({ host, options, lifetime, sources, renderer, labels, owned, cleanup });
    options.signal?.removeEventListener("abort", abort);
    options.signal?.addEventListener("abort", stage.dispose, { once: true });
    return stage;
  } catch (error) {
    cleanup();
    labels.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    throw error;
  }
}

function assemble({ host, options, lifetime, sources, renderer, labels, owned, cleanup }: {
  readonly host: HTMLElement;
  readonly options: StageOptions;
  readonly lifetime: AbortController;
  readonly sources: readonly Object3D[];
  readonly renderer: WebGLRenderer;
  readonly labels: LabelLayer;
  readonly owned: Set<{ dispose(): void }>;
  readonly cleanup: () => void;
}): Stage {
  const { definition, reducedMotion = false } = options;

  // ── Light and ground ──────────────────────────────────────────────────────
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  let environment: Texture;
  try {
    const target = pmrem.fromScene(room, 0.03);
    owned.add(target);
    environment = target.texture;
  } finally {
    room.dispose();
    pmrem.dispose();
  }
  scene.environment = environment;
  scene.environmentIntensity = 0.5;
  const key = new DirectionalLight("#fff8ee", 1.55);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.intensity = 0.62;
  const fill = new DirectionalLight("#e6efff", 0.7);
  const rim = new DirectionalLight("#ffffff", 0.9);
  scene.add(key, key.target, fill, fill.target, rim, rim.target);

  const materials = new MaterialLibrary(definition.finishes);
  const model = new Group();
  scene.add(model);
  const shadow = new ContactShadow(materials.cutPlanes);
  const grid = new StageGrid();
  const dimensionSet = new LineSet("#2f7de1", false);
  const measureSet = new LineSet("#e2552f", true);
  const planeOutline = new LineSet("#e2552f", false);
  for (const resource of [materials, shadow, grid, dimensionSet, measureSet, planeOutline, key.shadow]) owned.add(resource);
  scene.add(shadow.object, grid.object, dimensionSet.object, measureSet.object, planeOutline.object);

  // ── Sort meshes into pieces ───────────────────────────────────────────────
  const found = sources.flatMap((source, index) => collectMeshes(source, definition.sources[index]!.id));
  if (found.length === 0) throw new Error("The model contains no meshes");
  const index = indexStage(definition, found.map((entry) => entry.identity));
  const layerById = new Map(index.layers.map((layer) => [layer.id, layer]));
  const pieces: Piece[] = [];
  const byKey = new Map<string, Piece>();
  const pieceOf = new Map<Object3D, Piece>();
  for (const { mesh, identity, world } of found) {
    const layer = index.layerOf(identity);
    const part = index.partOf(identity);
    const filters = index.filtersOf(identity);
    const id = JSON.stringify([layer, part, filters]);
    let piece = byKey.get(id);
    if (piece === undefined) {
      piece = { part, layer, filters, group: new Group(), meshes: [], box: new Box3(), uncut: layerById.get(layer)?.uncut ?? false, travel: new Vector3(), mode: "show" };
      byKey.set(id, piece);
      pieces.push(piece);
      model.add(piece.group);
    }
    // Baking the transform into one matrix lets a piece move in plain millimetres.
    mesh.removeFromParent();
    mesh.clear();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(world);
    piece.group.add(mesh);
    if (mesh.geometry.getAttribute("normal") === undefined) mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingBox();
    piece.box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(world));
    const own = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    const base = materials.base(own, layerById.get(layer)?.finish);
    owned.add(base);
    mesh.material = base;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (base.transparent) mesh.renderOrder = 1;
    piece.meshes.push({ mesh, base, edges: null });
    pieceOf.set(mesh, piece);
  }
  const assembled = pieces.reduce((box, piece) => box.union(piece.box), new Box3());
  const assembledSize = assembled.getSize(new Vector3());
  assignTravel(pieces, layerById, assembled);
  const parts = describeParts(pieces);

  // ── Camera ────────────────────────────────────────────────────────────────
  const perspective = new PerspectiveCamera(FOV);
  const orthographic = new OrthographicCamera();
  let state = options.state;
  let camera: PerspectiveCamera | OrthographicCamera = state.projection === "orthographic" ? orthographic : perspective;
  const controls = new OrbitControls(camera, renderer.domElement);
  owned.add(controls);
  controls.enableDamping = !reducedMotion;
  controls.dampingFactor = 0.12;
  controls.zoomToCursor = true;
  controls.rotateSpeed = 0.9;
  let aspect = 1;
  let fittedAspect = 1;
  let inset = 0;
  let top = 0;
  let right = 0;
  let bottom = 0;
  let fittedPart: string | undefined;
  let preserveCamera = false;
  const tan = Math.tan(MathUtils.degToRad(FOV / 2));
  const span = Math.max(assembledSize.length(), 1e-3);

  function readPose(): CameraPose {
    const offset = camera.position.clone().sub(controls.target);
    const height = camera === perspective ? offset.length() * tan * 2 : (orthographic.top - orthographic.bottom) / orthographic.zoom;
    return { target: controls.target.toArray(), ...anglesOf(offset.toArray()), height };
  }
  function writePose(pose: CameraPose): void {
    // A shared camera can deliberately frame a much larger or smaller variant.
    const height = pose.height;
    controls.minDistance = Math.min(span * 0.004, height) / 2 / tan;
    controls.maxDistance = Math.max(span * 12, height) / 2 / tan;
    const toward = new Vector3(...directionOf(pose));
    controls.target.set(...pose.target);
    perspective.position.copy(controls.target).addScaledVector(toward, height / 2 / tan);
    // Far enough back that no part ends up behind an orthographic camera.
    orthographic.position.copy(controls.target).addScaledVector(toward, span * 4);
    orthographic.zoom = 1;
    orthographic.top = height / 2;
    orthographic.bottom = -height / 2;
    controls.minZoom = Math.min(1, height / (span * 12));
    controls.maxZoom = Math.max(1, height / (span * 0.004));
    shapeCameras();
    // Damping left over from a drag would push the new pose away.
    const { enableDamping } = controls;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = enableDamping;
  }
  function shapeCameras(): void {
    perspective.aspect = aspect;
    orthographic.left = orthographic.bottom * aspect;
    orthographic.right = orthographic.top * aspect;
    const width = host.clientWidth;
    const height = host.clientHeight;
    for (const each of [perspective, orthographic]) each.setViewOffset(width, height, (right - inset) / 2, (bottom - top) / 2, width, height);
  }
  controls.minDistance = (span * 0.004) / 2 / tan;
  controls.maxDistance = (span * 12) / 2 / tan;

  function visibleBounds(part?: string): Box3 {
    const box = new Box3();
    for (const piece of pieces) {
      if (piece.mode === "hide" || (part !== undefined && piece.part !== part)) continue;
      box.union(piece.box.clone().translate(piece.group.position));
    }
    return box.isEmpty() ? assembled.clone() : box;
  }
  function fitted(angles: Pick<CameraPose, "azimuth" | "elevation">, part?: string): CameraPose {
    fittedAspect = aspect;
    // Fit where an explode in progress will end, not where it is now.
    const explode = shownExplode;
    placePieces(state.explode);
    const box = visibleBounds(part);
    const measured = state.selected === null ? visibleBounds() : visibleBounds(state.selected);
    placePieces(explode);
    preserveCamera = false;
    fittedPart = part;
    const center = box.getCenter(new Vector3());
    const width = Math.max(1, host.clientWidth - inset - right);
    const height = Math.max(1, host.clientHeight - top - bottom);
    const canvasHeight = Math.max(1, host.clientHeight);
    const fit = fitHeight(toBounds(box), angles, width / height, state.projection, FOV) * canvasHeight / height;
    let needed = fit * (part === undefined ? FIT_MARGIN : 2.4);
    if (state.dimensions) {
      const lines = dimensionLines(measured, directionOf(angles));
      const offset = (point: Vector3): Vec3 => point.clone().sub(center).toArray();
      const points = [
        ...lines.points.map((point) => ({ offset: offset(point), width: 0, height: 0 })),
        ...lines.labels.map((label) => ({ offset: offset(label.at), ...labels.measureDimension(label.text) })),
      ];
      needed = Math.max(needed, fitHeight(toBounds(box), angles, aspect, state.projection, FOV,
        { width: width - 12, height: height - 12, canvasHeight, points }));
    }
    return { ...angles, target: center.toArray(), height: needed };
  }

  // ── Frame loop: runs only while something moves ───────────────────────────
  let frame = 0;
  let renders = 0;
  let disposed = false;
  let flight: { readonly from: CameraPose; readonly to: CameraPose; readonly start: number } | null = null;
  let shownExplode = 0;
  let explodeFlight: { readonly from: number; readonly to: number; readonly start: number } | null = null;
  let groundDirty = true;
  const bounds = new Box3();
  const sphere = new Sphere();
  const corner = new Vector3();

  function invalidate(): void {
    if (frame === 0 && !disposed) frame = requestAnimationFrame(tick);
  }
  function tick(now: number): void {
    frame = 0;
    if (disposed) return;
    let moving = false;
    if (explodeFlight !== null) {
      const t = easeAt(now, explodeFlight.start);
      placePieces(MathUtils.lerp(explodeFlight.from, explodeFlight.to, t));
      applyNotes();
      if (t === 1) explodeFlight = null;
      else moving = true;
    }
    if (flight !== null) {
      const t = easeAt(now, flight.start);
      writePose(mixPose(flight.from, flight.to, t));
      if (t === 1) flight = null;
      else moving = true;
    } else {
      moving = controls.update() || moving;
    }
    if (!moving) updateOcclusion();
    draw();
    if (moving) invalidate();
  }
  function draw(): void {
    if (groundDirty) updateGround();
    fitClipping();
    updateLights();
    if (state.dimensions) updateDimensions();
    renderer.render(scene, camera);
    labels.update(camera, host.clientWidth, host.clientHeight);
    renders += 1;
    options.onCamera?.(readPose());
  }
  function fly(to: CameraPose): void {
    if (reducedMotion) {
      flight = null;
      writePose(to);
    } else {
      flight = { from: readPose(), to, start: performance.now() };
    }
    invalidate();
  }

  // Depth precision goes to the model: a fixed near and far makes copper and
  // mask, tens of micrometres apart, flicker.
  function fitClipping(): void {
    camera.updateMatrixWorld();
    let near = Infinity;
    let far = -Infinity;
    const reach = grid.object.visible ? Math.max(grid.object.scale.x, grid.object.scale.z) / 2 : 0;
    const { min, max } = bounds;
    const pad = Math.max(max.x - min.x, max.z - min.z) * 0.6 + reach;
    for (const x of [min.x - pad, max.x + pad]) for (const y of [min.y, max.y]) for (const z of [min.z - pad, max.z + pad]) {
      const depth = -corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse).z;
      near = Math.min(near, depth);
      far = Math.max(far, depth);
    }
    if (camera === orthographic) {
      camera.near = near - span * 0.1;
    } else {
      // Inside the padding but outside the model, measure to the model itself.
      const gap = bounds.distanceToPoint(camera.position);
      camera.near = Math.max(near, gap * 0.8, span * 0.0015);
    }
    camera.far = Math.max(far * 1.02, camera.near + 1);
    camera.updateProjectionMatrix();
  }

  // The rig turns with the camera around the vertical axis, so the back of a
  // board is lit as well as its front, while the light still comes from above.
  function updateLights(): void {
    const { azimuth } = readPose();
    const at = (light: DirectionalLight, turn: number, height: number): void => {
      light.target.position.copy(sphere.center);
      light.position.set(Math.sin(azimuth + turn), height, Math.cos(azimuth + turn)).normalize().multiplyScalar(sphere.radius * 3).add(sphere.center);
      light.target.updateMatrixWorld();
    };
    at(key, -0.5, 0.8);
    at(fill, 1.1, 0.25);
    at(rim, 2.7, 0.8);
    const reach = sphere.radius * 1.05;
    Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: sphere.radius, far: sphere.radius * 5 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = sphere.radius * 0.0012;
    key.shadow.bias = -0.0004;
    renderer.shadowMap.needsUpdate = true;
  }
  function updateGround(): void {
    groundDirty = false;
    bounds.copy(visibleBounds());
    bounds.getBoundingSphere(sphere);
    shadow.place(bounds);
    grid.place(bounds);
    updateSection();
    shadow.object.visible = state.shadow;
    grid.object.visible = state.grid;
    if (!state.shadow) return;
    shadow.update(renderer, scene, (render) => {
      const hidden: Object3D[] = [grid.object, dimensionSet.object, measureSet.object, planeOutline.object];
      for (const piece of pieces) {
        if (piece.mode === "ghost") hidden.push(piece.group);
        for (const { edges } of piece.meshes) if (edges !== null) hidden.push(edges);
      }
      const visible = hidden.map((object) => object.visible);
      for (const object of hidden) object.visible = false;
      renderShadowCasters(render);
      hidden.forEach((object, at) => { object.visible = visible[at]!; });
    });
  }

  /** Parts that a section leaves whole keep their whole shadow. */
  function renderShadowCasters(render: (options: { readonly isCut: boolean; readonly isFirst: boolean }) => void): void {
    const shown = pieces.filter((piece) => piece.group.visible);
    const whole = state.section === null ? [] : shown.filter((piece) => piece.uncut);
    for (const piece of whole) piece.group.visible = false;
    render({ isCut: true, isFirst: true });
    if (whole.length === 0) return;
    for (const piece of shown) piece.group.visible = piece.uncut;
    render({ isCut: false, isFirst: false });
    for (const piece of shown) piece.group.visible = true;
  }

  const raycaster = new Raycaster();
  const pointer = new Vector2();

  // ── Applying state ────────────────────────────────────────────────────────
  let offsets = travelOffsets(definition, index.layers, state.travel);
  function placePieces(amount: number): void {
    shownExplode = amount;
    for (const piece of pieces) {
      const position = piece.group.position.copy(piece.travel).multiplyScalar(amount);
      const delta = offsets.get(piece.layer);
      if (delta) {
        position.x += delta[0];
        position.y += delta[1];
        position.z += delta[2];
      }
    }
    groundDirty = true;
  }
  let hovered: string | null = null;
  function applyModes(): void {
    const resolve = resolvePieceMode(state, layerById);
    for (const piece of pieces) {
      piece.mode = resolve(piece);
      piece.group.visible = piece.mode !== "hide";
    }
    applyLooks();
    groundDirty = true;
  }
  function applyLooks(): void {
    const cutting = state.section !== null;
    for (const piece of pieces) {
      if (piece.mode === "hide") continue;
      const selected = piece.part === state.selected;
      const look: Look = piece.mode === "ghost" ? "ghost"
        : selected ? "selected"
          : piece.part === hovered ? "hover"
            : state.shading === "technical" ? "technical"
              : state.shading === "xray" ? "xray" : "normal";
      const faint = look === "ghost" || look === "xray";
      const outlined = selected || look === "ghost" || state.shading !== "shaded";
      for (const entry of piece.meshes) {
        entry.mesh.material = materials.get(entry.base, look, cutting && !piece.uncut);
        entry.mesh.castShadow = !faint && !entry.base.transparent;
        entry.mesh.receiveShadow = !faint;
        if (outlined && entry.edges === null) {
          entry.edges = new LineSegments(new EdgesGeometry(entry.mesh.geometry as BufferGeometry, EDGE_ANGLE));
          owned.add(entry.edges.geometry);
          entry.edges.raycast = () => {};
          entry.mesh.add(entry.edges);
        }
        if (entry.edges === null) continue;
        entry.edges.visible = outlined;
        const edges = piece.uncut ? materials.wholeEdges : materials.cutEdges;
        entry.edges.material = selected ? edges.accent : look === "ghost" ? edges.ghost : edges.plain;
        entry.edges.renderOrder = selected ? 9 : 2;
      }
    }
  }
  const cutPlane = new Plane();
  function updateSection(): void {
    const { section } = state;
    if (section === null) {
      materials.cutPlanes.length = 0;
      planeOutline.set([]);
      return;
    }
    const axis = section.axis;
    const { min, max } = bounds;
    // Never exactly on a face, where half the triangles would be clipped.
    const at = MathUtils.lerp(min[axis] - span * 1e-4, max[axis] + span * 1e-4, section.at);
    cutPlane.normal.set(0, 0, 0)[axis] = section.flip === true ? 1 : -1;
    cutPlane.constant = section.flip === true ? -at : at;
    materials.cutPlanes[0] = cutPlane;
    const [u, v] = (["x", "y", "z"] as const).filter((other) => other !== axis) as ["x" | "y", "y" | "z"];
    const grow = span * 0.03;
    const corners = [[min[u] - grow, min[v] - grow], [max[u] + grow, min[v] - grow], [max[u] + grow, max[v] + grow], [min[u] - grow, max[v] + grow]]
      .map(([a, b]) => {
        const point = new Vector3();
        point[axis] = at;
        point[u] = a!;
        point[v] = b!;
        return point;
      });
    planeOutline.set(corners.flatMap((point, i) => [point, corners[(i + 1) % 4]!]));
  }
  let backdrop: Texture | null = null;
  let pageTheme = options.pageTheme ?? "light";
  function applyBackdrop(): void {
    const preset = resolveBackdrop(state.background, pageTheme);
    const previous = backdrop;
    // The background has to live in the scene: transmission refracts it.
    backdrop = preset.top === preset.bottom && preset.glow === undefined ? null : backdropTexture(preset);
    scene.background = backdrop ?? new Color(preset.top);
    previous?.dispose();
    host.dataset.tone = preset.tone;
    shadow.opacity = preset.shadow;
    materials.setTone(preset.tone);
    grid.setTone(preset.tone);
    dimensionSet.object.material.color.set(preset.tone === "light" ? "#3a4653" : "#cfd8e3");
  }
  function updateDimensions(): void {
    const box = state.selected === null ? bounds : visibleBounds(state.selected);
    const { points, labels: texts } = dimensionLines(box, directionOf(readPose()));
    dimensionSet.set(points);
    labels.clear("dim:");
    for (const text of texts) labels.set(`dim:${text.id}`, "dimension", text.text, text.at);
  }
  /** Closed with ";" so that clearing note 1 leaves note 10 alone. */
  const noteId = (i: number): string => `note:${i};`;
  function applyNotes(): void {
    if (!state.notes) {
      labels.clear("note:");
      return;
    }
    definition.notes?.forEach((note, i) => {
      const at = note.at !== undefined ? new Vector3(...note.at) : partAnchor(note.part!);
      if (at === null) labels.clear(noteId(i));
      else labels.set(noteId(i), "note", note.label, at);
    });
  }
  /** Fade a note whose subject something else covers. Too slow to run mid-turn. */
  function updateOcclusion(): void {
    if (!state.notes) return;
    camera.updateMatrixWorld();
    const solid = pieces.filter((piece) => piece.mode === "show").map((piece) => piece.group);
    definition.notes?.forEach((note, i) => {
      const at = labels.at(noteId(i));
      if (at === null) return;
      const { x, y } = at.clone().project(camera);
      raycaster.setFromCamera(pointer.set(x, y), camera);
      const reach = raycaster.ray.origin.distanceTo(at) - span * 0.01;
      const [hit] = raycaster.intersectObjects(solid, true);
      labels.fade(noteId(i), hit !== undefined && hit.distance < reach && pieceOf.get(hit.object)?.part !== note.part);
    });
  }
  function partAnchor(part: string): Vector3 | null {
    const own = pieces.filter((piece) => piece.part === part && piece.mode !== "hide");
    if (own.length === 0) return null;
    return own.reduce((box, piece) => box.union(piece.box.clone().translate(piece.group.position)), new Box3()).getCenter(new Vector3());
  }

  function setState(next: StageState): void {
    const last = state;
    state = next;
    const changed = (...keys: (keyof StageState)[]): boolean => keys.some((name) => last[name] !== next[name]);
    if (changed("projection")) {
      const pose = flight?.to ?? readPose();
      flight = null;
      camera = next.projection === "orthographic" ? orthographic : perspective;
      controls.object = camera;
      writePose(pose);
    }
    if (changed("background")) applyBackdrop();
    if (changed("layers", "isolate", "hiddenParts", "filtersOff")) applyModes();
    else if (changed("selected", "shading") || (last.section === null) !== (next.section === null)) applyLooks();
    if (changed("travel", "explode")) {
      setMeasurePoints([]);
      hover(null);
    }
    if (changed("travel")) {
      offsets = travelOffsets(definition, index.layers, next.travel);
      placePieces(shownExplode);
    }
    if (changed("explode")) {
      // A dragged slider is already continuous; only jumps are animated.
      if (reducedMotion || Math.abs(next.explode - shownExplode) < 0.12) {
        explodeFlight = null;
        placePieces(next.explode);
      } else {
        explodeFlight = { from: shownExplode, to: next.explode, start: performance.now() };
      }
    }
    if (changed("section", "shadow", "grid")) groundDirty = true;
    if (changed("dimensions")) {
      resize();
      if (next.dimensions) fly(fitted(flight?.to ?? readPose()));
    }
    if (!next.dimensions) {
      dimensionSet.set([]);
      labels.clear("dim:");
    }
    if (changed("notes", "travel", "explode", "layers", "isolate", "hiddenParts", "filtersOff")) applyNotes();
    invalidate();
  }

  // ── Pointer: pick, hover and measure ──────────────────────────────────────
  function hitAt(event: PointerEvent): { readonly piece: Piece; readonly point: Vector3 } | null {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    const solid = pieces.filter((piece) => piece.mode === "show").map((piece) => piece.group);
    for (const hit of raycaster.intersectObjects(solid, true)) {
      const piece = pieceOf.get(hit.object);
      if (piece === undefined) continue;
      if (!piece.uncut && materials.cutPlanes.some((plane) => plane.distanceToPoint(hit.point) < 0)) continue;
      return { piece, point: measuring ? snap(hit.object as Mesh, hit.face ?? null, hit.point, rect) : hit.point };
    }
    return null;
  }
  /** Prefer a corner of the hit triangle within a few pixels: that is what people measure between. */
  function snap(mesh: Mesh, face: { a: number; b: number; c: number } | null, point: Vector3, rect: DOMRect): Vector3 {
    if (face === null) return point;
    const position = mesh.geometry.getAttribute("position");
    const screen = (at: Vector3): Vector2 => {
      const { x, y } = at.clone().project(camera);
      return new Vector2((x * rect.width) / 2, (y * rect.height) / 2);
    };
    const origin = screen(point);
    let best = point;
    let reach = 12;
    for (const i of [face.a, face.b, face.c]) {
      const vertex = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const distance = screen(vertex).distanceTo(origin);
      if (distance < reach) {
        reach = distance;
        best = vertex;
      }
    }
    return best;
  }

  let measuring = false;
  let measured: { readonly piece: Piece; readonly local: Vector3 }[] = [];
  function setMeasurePoints(points: typeof measured): void {
    measured = points;
    const world = points.map(({ piece, local }) => local.clone().add(piece.group.position));
    labels.clear("measure:");
    world.forEach((point, i) => labels.set(`measure:p${i}`, "point", "", point));
    measureSet.set(world.length === 2 ? world : []);
    if (points.length === 2) {
      // Measured between assembled positions, so an exploded view still tells the truth.
      const delta = points[1]!.local.clone().sub(points[0]!.local);
      const measurement: StageMeasurement = { distance: delta.length(), delta: delta.toArray().map(Math.abs) as unknown as Vec3 };
      labels.set("measure:text", "measure", `${millimetres(measurement.distance)} mm`, world[0]!.clone().lerp(world[1]!, 0.5));
      options.onMeasure?.(measurement);
    } else {
      options.onMeasure?.(null);
    }
    invalidate();
  }

  const listen = <K extends keyof HTMLElementEventMap>(type: K, listener: (event: HTMLElementEventMap[K]) => void): void =>
    renderer.domElement.addEventListener(type, listener, { signal: lifetime.signal });
  let pressed: { readonly x: number; readonly y: number } | null = null;
  let hoverFrame = 0;
  listen("pointerdown", (event) => {
    pressed = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  });
  listen("pointerup", (event) => {
    const start = pressed;
    pressed = null;
    if (start === null || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const hit = hitAt(event);
    if (!measuring) {
      options.onPick?.(hit?.piece.part ?? null);
    } else if (hit !== null) {
      const point = { piece: hit.piece, local: hit.point.clone().sub(hit.piece.group.position) };
      setMeasurePoints(measured.length === 1 ? [measured[0]!, point] : [point]);
    }
  });
  listen("pointercancel", () => { pressed = null; });
  function hover(part: string | null, at?: Vector3): void {
    if (part !== null && at !== undefined) labels.set("hover", "hover", definition.parts?.[part]?.label ?? part, at);
    if (part === hovered) return;
    if (part === null) labels.clear("hover");
    hovered = part;
    renderer.domElement.style.cursor = part === null ? "" : "pointer";
    applyLooks();
    invalidate();
  }
  listen("pointermove", (event) => {
    if (event.pointerType !== "mouse" || event.buttons !== 0 || hoverFrame !== 0) return;
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      if (disposed || flight !== null) return;
      const hit = hitAt(event);
      hover(hit?.piece.part ?? null, hit?.piece.box.getCenter(new Vector3()).add(hit.piece.group.position));
    });
  });
  listen("pointerleave", () => hover(null));
  renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    if (!disposed) options.onContextLost?.();
  }, { signal: lifetime.signal });
  controls.addEventListener("start", () => {
    preserveCamera = true;
    flight = null;
    hover(null);
    options.onInteract?.();
  });
  controls.addEventListener("change", invalidate);

  // ── Size ──────────────────────────────────────────────────────────────────
  function resize(): void {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    aspect = width / height;
    inset = clamp(options.inset?.() ?? 0, 0, width * 0.6);
    const room = state.dimensions ? options.dimensionInsets?.() : undefined;
    top = room?.top ?? 0;
    right = room?.right ?? 0;
    bottom = room?.bottom ?? 0;
    shapeCameras();
  }
  let layoutKey = "";
  function refreshLayout(force = false): void {
    if (disposed) return;
    resize();
    const key = [host.clientWidth, host.clientHeight, inset, top, right, bottom].join();
    const changed = layoutKey !== "" && layoutKey !== key;
    layoutKey = key;
    if (state.dimensions && !preserveCamera && (changed || force)) {
      fly(fitted(flight?.to ?? readPose(), fittedPart));
    }
    invalidate();
  }
  const observer = new ResizeObserver(() => {
    if (disposed) return;
    refreshLayout();
    // A new shape (rotated phone, fullscreen) deserves a new fit, also when it
    // is reached in many small steps.
    if (Math.abs(aspect / fittedAspect - 1) > 0.15) fly(fitted(flight?.to ?? readPose()));
    // Resizing clears the canvas; waiting for the next frame would flash.
    if (!disposed) draw();
  });

  const views = stageViews(definition);
  const startView = views.find((view) => view.id === (definition.view ?? "iso")) ?? views[0]!;
  owned.add({ dispose() {
    disposed = true;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(hoverFrame);
    observer.disconnect();
    backdrop?.dispose();
  } });
  refreshLayout();
  applyBackdrop();
  placePieces(state.explode);
  applyModes();
  applyNotes();
  writePose(fitted(anglesOf(startView.direction)));
  draw();
  observer.observe(host);
  host.ownerDocument.fonts.addEventListener("loadingdone", () => refreshLayout(true), { signal: lifetime.signal });

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    options.signal?.removeEventListener("abort", dispose);
    cleanup();
    labels.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }

  return {
    layers: index.layers,
    parts,
    setState,
    setPageTheme(theme) {
      pageTheme = theme;
      applyBackdrop();
      invalidate();
    },
    goTo(viewId) {
      const view = views.find((entry) => entry.id === viewId);
      if (view !== undefined) fly(fitted(anglesOf(view.direction)));
    },
    fit: (part) => fly(fitted(flight?.to ?? readPose(), part)),
    orbit(azimuth, elevation) {
      preserveCamera = true;
      const pose = flight?.to ?? readPose();
      fly({ ...pose, azimuth: pose.azimuth + azimuth, elevation: clamp(pose.elevation + elevation, -1.57, 1.57) });
    },
    pan(x, y) {
      preserveCamera = true;
      const pose = flight?.to ?? readPose();
      const move = new Vector3(x, y, 0).applyQuaternion(camera.quaternion).multiplyScalar(pose.height);
      fly({ ...pose, target: new Vector3(...pose.target).add(move).toArray() });
    },
    zoom(factor) {
      preserveCamera = true;
      const pose = flight?.to ?? readPose();
      fly({ ...pose, height: clamp(pose.height * factor, span * 0.004, span * 12) });
    },
    camera: () => flight?.to ?? readPose(),
    setCamera(pose, settings) {
      flight = null;
      preserveCamera = true;
      writePose(pose);
      if (settings?.fitIfOutside) {
        // Keep even partial framing. Fit only if one camera plane excludes
        // the entire visible box. Never translate or rescale the model.
        fitClipping();
        const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        if (!new Frustum().setFromProjectionMatrix(projection).intersectsBox(visibleBounds())) {
          writePose(fitted(pose));
        }
      }
      invalidate();
    },
    setWheelZoom(enabled) {
      controls.enableZoom = enabled;
      renderer.domElement.style.touchAction = enabled ? "none" : "pan-y";
    },
    setMeasuring(enabled) {
      measuring = enabled;
      if (!enabled) setMeasurePoints([]);
    },
    layout: () => refreshLayout(),
    capture() {
      draw();
      // Values and notes are HTML above the canvas; lines without them say nothing.
      const picture = labels.flatten(renderer.domElement);
      return new Promise((resolve, reject) => picture.toBlob(
        (blob) => blob === null ? reject(new Error("The browser could not encode the image")) : resolve(blob),
        "image/png",
      ));
    },
    renderCount: () => renders,
    dispose,
  };
}

function easeAt(now: number, start: number): number {
  const t = clamp((now - start) / TWEEN_MS, 0, 1);
  return 1 - (1 - t) ** 3;
}

function toBounds(box: Box3): Bounds {
  return { min: box.min.toArray(), max: box.max.toArray() };
}

/**
 * Authored distances win. Without any, layers move away from the centre; when
 * they all share one centre (parts exported each around their own origin),
 * they stack upwards in order instead.
 */
function assignTravel(pieces: readonly Piece[], layers: ReadonlyMap<string, LayerNode>, assembled: Box3): void {
  const center = assembled.getCenter(new Vector3());
  const reach = assembled.getSize(new Vector3()).length();
  const boxes = new Map<string, Box3>();
  for (const id of layers.keys()) boxes.set(id, new Box3());
  for (const piece of pieces) boxes.get(piece.layer)?.union(piece.box);
  const automatic = new Map<string, Vector3>();
  let spread = 0;
  let stacked = 0;
  for (const [id, box] of boxes) {
    if (box.isEmpty()) continue;
    const away = box.getCenter(new Vector3()).sub(center);
    spread = Math.max(spread, away.length());
    automatic.set(id, away.multiplyScalar(1.4));
  }
  if (spread < reach * 0.08) {
    for (const [id, box] of boxes) {
      if (box.isEmpty()) continue;
      automatic.set(id, new Vector3(0, stacked, 0));
      stacked += (box.max.y - box.min.y) * 1.3;
    }
  }
  for (const piece of pieces) {
    const authored = layers.get(piece.layer)?.explode;
    if (authored != null) piece.travel.set(...authored);
    else piece.travel.copy(automatic.get(piece.layer) ?? piece.travel);
  }
}

function describeParts(pieces: readonly Piece[]): readonly StagePart[] {
  const byPart = new Map<string, { layers: string[]; box: Box3 }>();
  for (const piece of pieces) {
    const known = byPart.get(piece.part) ?? { layers: [], box: new Box3() };
    if (!known.layers.includes(piece.layer)) known.layers.push(piece.layer);
    known.box.union(piece.box);
    byPart.set(piece.part, known);
  }
  return [...byPart]
    .map(([id, { layers, box }]) => ({ id, layer: layers[0]!, layers, size: box.getSize(new Vector3()).toArray() }))
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
}
