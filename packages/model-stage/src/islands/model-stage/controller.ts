import { batch, computed, signal, type Scope, type ReadonlySignal, type Signal } from "@takazudo/zfb/zudo-react";

import { definitionForModel, parseStageDefinition, validateVariants, type StageVariant, type LayerMode, type StageDefinition } from "../../stage/definition.ts";
import type { LayerNode } from "../../stage/layers.ts";
import type { Stage, StageMeasurement, StageOptions, StagePart } from "../../stage/runtime/create-stage.ts";
import { applyScene, decodeState, dropUnknown, encodeState, initialState, layerMode, type StageLook, type StageState } from "../../stage/state.ts";
import type { CameraPose } from "../../stage/views.ts";
import type { StageStrings } from "./strings.ts";

export type StagePhase = "no-js" | "idle" | "loading" | "ready" | "error" | "unavailable";

export type StageControllerOptions = {
  readonly id: string;
  readonly variants?: readonly StageVariant[];
  readonly src: string | undefined;
  readonly definition: StageDefinition | undefined;
  readonly title: string | undefined;
  readonly scene: string | undefined;
  readonly background: string | undefined;
  readonly strings: StageStrings;
};

/** What a scene arranges; changing any of it means the scene is no longer shown. */
const ARRANGEMENT = ["layers", "isolate", "hiddenParts", "filtersOff", "explode", "section"] as const;

const lookOf = ({ shading, projection, background }: StageLook): StageLook => ({ shading, projection, background });

/** Signals the controls bind to, and the only code that talks to the engine. */
export class StageController {
  readonly variant = signal<string | null>(null);
  readonly phase: Signal<StagePhase> = signal<StagePhase>("no-js");
  readonly progress = signal<number | null>(null);
  readonly problem = signal("");
  readonly definition: Signal<StageDefinition | null>;
  readonly state: Signal<StageState>;
  readonly scene = signal<string | null>(null);
  readonly layers = signal<readonly LayerNode[]>([]);
  readonly parts = signal<readonly StagePart[]>([]);
  readonly measuring = signal(false);
  readonly measurement = signal<StageMeasurement | null>(null);
  readonly notice = signal("");
  readonly ready: ReadonlySignal<boolean>;
  readonly selectedPart: ReadonlySignal<StagePart | null>;
  onCamera: (pose: CameraPose) => void = () => {};
  inset: () => number = () => 0;
  dimensionInsets: StageOptions["dimensionInsets"];

  private stage: Stage | null = null;
  private start: { readonly state: StageState; readonly scene: string | null; readonly look: StageLook } | null = null;
  /** The look outside scenes: the page's own, then whatever the reader picks. */
  private look: StageLook | null = null;
  private attempt: AbortController | null = null;
  // Keep the last good framing through any number of pending or failed choices.
  private transfer: { pose: CameraPose; scene: string | null; projection: StageLook["projection"] } | null = null;
  private closed = false;
  private noticeTimer = 0;
  private readonly options: StageControllerOptions;

  constructor(scope: Scope, options: StageControllerOptions) {
    validateVariants(options);
    this.options = options;
    const inline = options.definition ?? null;
    this.definition = signal(inline);
    this.state = signal(initialState(inline ?? definitionForModel("", "")));
    this.ready = computed(() => this.phase.value === "ready");
    this.selectedPart = computed(() => this.parts.value.find((part) => part.id === this.state.value.selected) ?? null);
    scope.onCleanup(() => {
      this.closed = true;
      this.release();
    });
  }

  private release(): void {
    clearTimeout(this.noticeTimer);
    this.notice.value = "";
    this.attempt?.abort();
    this.attempt = null;
    this.stage?.dispose();
    this.stage = null;
  }

  private get variantKey(): string {
    return `variant-${this.options.id}`;
  }

  async load(host: HTMLElement, choice?: string): Promise<void> {
    if (this.closed) return;
    const { variants, strings } = this.options;
    const params = new URL(location.href).searchParams;
    const id = choice ?? this.variant.value ?? params.get(this.variantKey) ?? variants?.[0]?.id;
    const variant = variants?.find((item) => item.id === id);
    const switching = choice !== undefined && choice !== this.variant.value;
    if (this.stage !== null) {
      this.transfer = { pose: this.stage.camera(), scene: this.scene.value ?? this.state.value.travel?.scene ?? null, projection: this.state.value.projection };
    }
    this.release();
    const attempt = new AbortController();
    this.attempt = attempt;
    const current = () => this.attempt === attempt && !attempt.signal.aborted;
    batch(() => {
      this.phase.value = "loading";
      if (variants !== undefined) this.variant.value = id ?? null;
      this.measurement.value = null;
      if (switching) {
        this.start = this.look = null;
        this.measuring.value = false;
        this.parts.value = [];
        this.layers.value = [];
        this.definition.value = null;
        this.scene.value = null;
        this.state.value = initialState(definitionForModel("", ""));
      }
      this.progress.value = null;
      this.problem.value = "";
    });
    try {
      if (variants && !variant) {
        this.fail("error", strings.unknownVariant);
        return;
      }
      if (!hasWebgl()) {
        this.fail("unavailable", this.options.strings.noWebgl);
        return;
      }
      const [definition, { createStage }] = await Promise.all([this.resolveDefinition(attempt.signal, variant?.src ?? this.options.src), import("../../stage/runtime/create-stage.ts")]);
      attempt.signal.throwIfAborted();
      const transfer = this.transfer;
      const linked = transfer === null && (variants === undefined || id === (params.get(this.variantKey) ?? variants[0]!.id)) ? params.get(this.linkKey) : null;
      const scene = definition.scenes?.find((entry) => entry.id === this.options.scene) ?? (this.options.scene === undefined || variants !== undefined ? definition.scenes?.[0] : undefined);
      const base = initialState(this.options.background === undefined ? definition : { ...definition, background: this.options.background });
      const start = { state: scene === undefined ? base : applyScene(base, definition, scene, base), scene: scene?.id ?? null, look: lookOf(base) };
      const restored = linked === null ? null : decodeState(linked, definition);
      // A retry keeps what the reader had arranged.
      const isFirst = this.start === null;
      const matching = definition.scenes?.find((entry) => entry.id === transfer?.scene);
      const target = matching ? applyScene(base, definition, matching, base) : start.state;
      const wanted = !isFirst ? this.state.value : transfer === null ? restored?.state ?? start.state : { ...target, projection: transfer.projection };
      const options: StageOptions = {
        definition: scene?.view === undefined ? definition : { ...definition, view: scene.view },
        state: wanted,
        pageTheme: pageTheme(),
        signal: attempt.signal,
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        inset: () => this.inset(),
        dimensionInsets: this.dimensionInsets,
        onProgress: ({ loaded, total }) => { if (current()) this.progress.value = total > 0 ? Math.min(loaded / total, 1) : null; },
        onPick: (part) => { if (current()) this.select(part); },
        onCamera: (pose) => { if (current()) this.onCamera(pose); },
        onMeasure: (measurement) => { if (current()) this.measurement.value = measurement; },
        onContextLost: () => {
          if (!current()) return;
          if (this.stage) this.transfer = { pose: this.stage.camera(), scene: this.scene.value, projection: this.state.value.projection };
          this.release();
          this.fail("error", this.options.strings.contextLost);
        },
      };
      const stage = await createStage(host, options);
      if (attempt.signal.aborted) {
        stage.dispose();
        return;
      }
      const state = dropUnknown(wanted, stage.layers, stage.parts);
      if (state !== wanted) stage.setState(state);
      this.stage = stage;
      const pose = transfer?.pose ?? restored?.camera;
      if (pose !== undefined) stage.setCamera(pose, { fitIfOutside: isFirst && transfer !== null });
      this.transfer = null;
      this.start = start;
      this.look ??= start.look;
      stage.setMeasuring(this.measuring.value);
      const used = usedLayers(stage.layers, stage.parts);
      const unused = stage.layers.filter((layer) => !used.has(layer.id));
      if (unused.length > 0) console.warn(`[ModelStage] no mesh matched: ${unused.map((layer) => layer.id).join(", ")}`);
      batch(() => {
        this.definition.value = definition;
        this.state.value = state;
        if (isFirst) this.scene.value = restored === null ? matching?.id ?? start.scene : restored.scene ?? null;
        this.layers.value = stage.layers.filter((layer) => used.has(layer.id));
        this.parts.value = stage.parts;
        this.phase.value = "ready";
      });
    } catch (error) {
      if (attempt.signal.aborted) return;
      console.error("[ModelStage]", error);
      this.release();
      this.fail("error", variant ? `${variant.label} — ${strings.failed}` : strings.failed);
    }
  }

  private fail(phase: "error" | "unavailable", message: string): void {
    batch(() => {
      this.phase.value = phase;
      this.problem.value = message;
    });
  }

  private async resolveDefinition(abort: AbortSignal, src: string | undefined): Promise<StageDefinition> {
    const { definition, title } = this.options;
    if (definition !== undefined) return parseStageDefinition(definition);
    if (src === undefined) throw new Error('ModelStage needs "src" or "definition"');
    if (!/\.json(?:[?#]|$)/u.test(src)) return definitionForModel(src, title ?? "");
    const response = await fetch(src, { signal: abort });
    if (!response.ok) throw new Error(`${src} answered ${response.status}`);
    const parsed = parseStageDefinition(await response.json());
    const base = new URL(src, location.href);
    // Files named beside a definition keep working wherever both are deployed.
    return { ...parsed, sources: parsed.sources.map((source) => source.url === undefined ? source : { ...source, url: new URL(source.url, base).href }) };
  }

  // ── Changes ───────────────────────────────────────────────────────────────

  /** Tell the engine first, not from an effect: a camera move may follow at once. */
  private commit(state: StageState, scene: string | null): void {
    this.stage?.setState(state);
    batch(() => {
      this.state.value = state;
      this.scene.value = scene;
    });
  }

  update(patch: Partial<StageState>): void {
    const rearranged = ARRANGEMENT.some((key) => key in patch);
    if (this.look !== null) this.look = lookOf({ ...this.look, ...patch });
    this.commit({ ...this.state.value, ...patch }, rearranged ? null : this.scene.value);
  }

  showScene(id: string): void {
    const definition = this.definition.value;
    const scene = definition?.scenes?.find((entry) => entry.id === id);
    if (definition === null || scene === undefined) return;
    this.commit(applyScene(this.state.value, definition, scene, this.look ?? undefined), id);
    this.goToScene(id);
  }

  reset(): void {
    if (this.start === null) return;
    const { state, scene, look } = this.start;
    this.look = look;
    this.commit(state, scene);
    this.setMeasuring(false);
    this.goToScene(scene);
  }

  private goToScene(id: string | null): void {
    const definition = this.definition.value;
    this.stage?.goTo(definition?.scenes?.find((entry) => entry.id === id)?.view ?? definition?.view ?? "iso");
  }

  setLayer(id: string, mode: LayerMode): void {
    this.update({ layers: { ...this.state.value.layers, [id]: mode } });
  }

  modeOf(layer: LayerNode): LayerMode {
    return layerMode(this.state.value, layer);
  }

  isolate(kind: "layer" | "part", id: string): void {
    const now = this.state.value.isolate;
    this.update({ isolate: now?.kind === kind && now.id === id ? null : { kind, id } });
  }

  togglePart(id: string): void {
    const { hiddenParts, selected, isolate } = this.state.value;
    const hide = !hiddenParts.includes(id);
    this.update({
      hiddenParts: hide ? [...hiddenParts, id] : hiddenParts.filter((part) => part !== id),
      selected: hide && selected === id ? null : selected,
      isolate: hide && isolate?.kind === "part" && isolate.id === id ? null : isolate,
    });
  }

  toggleFilter(id: string): void {
    const { filtersOff } = this.state.value;
    this.update({ filtersOff: filtersOff.includes(id) ? filtersOff.filter((filter) => filter !== id) : [...filtersOff, id] });
  }

  showEverything(): void {
    this.update({ layers: Object.fromEntries(this.layers.value.map((layer) => [layer.id, "show" as const])), hiddenParts: [], filtersOff: [], isolate: null });
  }

  select(part: string | null): void {
    if (this.state.value.selected !== part) this.update({ selected: part });
  }

  setMeasuring(on: boolean): void {
    this.measuring.value = on;
    this.stage?.setMeasuring(on);
  }

  // ── Camera ────────────────────────────────────────────────────────────────

  goTo(view: string): void { this.stage?.goTo(view); }
  fit(part?: string): void { this.stage?.fit(part); }
  orbit(azimuth: number, elevation: number): void { this.stage?.orbit(azimuth, elevation); }
  pan(x: number, y: number): void { this.stage?.pan(x, y); }
  zoom(factor: number): void { this.stage?.zoom(factor); }
  setWheelZoom(on: boolean): void { this.stage?.setWheelZoom(on); }
  layout(): void { this.stage?.layout(); }
  syncTheme(): void { this.stage?.setPageTheme(pageTheme()); }

  // ── Sharing ───────────────────────────────────────────────────────────────

  private get linkKey(): string {
    return `stage-${this.options.id}`;
  }

  async copyLink(): Promise<void> {
    const definition = this.definition.value;
    if (this.stage === null || definition === null) return;
    const attempt = this.attempt;
    const encoded = encodeURIComponent(encodeState(this.state.value, definition, this.stage.camera(), this.scene.value))
      .replace(/%(?:3A|3B|2C)/gu, decodeURIComponent);
    const url = new URL(location.href);
    url.searchParams.delete(this.linkKey);
    if (this.variant.value !== null) url.searchParams.set(this.variantKey, this.variant.value);
    url.hash = this.options.id;
    url.search = `${url.search === "" ? "?" : `${url.search}&`}${this.linkKey}=${encoded}`;
    try {
      await navigator.clipboard.writeText(url.href);
      if (this.attempt === attempt) this.notify(this.options.strings.copied);
    } catch {
      if (this.attempt === attempt) this.notify(this.options.strings.copyFailed);
    }
  }

  async saveImage(): Promise<void> {
    if (this.stage === null) return;
    const attempt = this.attempt;
    const blob = await this.stage.capture();
    if (attempt !== this.attempt) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${this.options.id}.png`;
    link.click();
    const revoke = () => {
      clearTimeout(timer);
      attempt?.signal.removeEventListener("abort", revoke);
      URL.revokeObjectURL(url);
    };
    const timer = setTimeout(revoke, 10_000);
    attempt?.signal.addEventListener("abort", revoke, { once: true });
  }

  notify(message: string): void {
    clearTimeout(this.noticeTimer);
    this.notice.value = message;
    this.noticeTimer = window.setTimeout(() => { this.notice.value = ""; }, 2600);
  }
}

/** Layers holding at least one part, plus their ancestors. */
function usedLayers(layers: readonly LayerNode[], parts: readonly StagePart[]): ReadonlySet<string> {
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const used = new Set<string>();
  for (const part of parts) for (const layer of part.layers) {
    for (let at: string | null = layer; at !== null; at = byId.get(at)?.parent ?? null) used.add(at);
  }
  return used;
}

function pageTheme(): "light" | "dark" {
  const theme = document.documentElement.dataset.theme;
  if (theme === "light" || theme === "dark") return theme;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function hasWebgl(): boolean {
  const context = document.createElement("canvas").getContext("webgl2");
  // Browsers keep only a few contexts alive; give the probe's back at once.
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
}
