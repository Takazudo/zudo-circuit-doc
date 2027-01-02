"use client";

/** @jsxRuntime automatic */
/** @jsxImportSource @takazudo/zfb/zudo-react */

import { computed, For, getScope, Show, signal, type Ref } from "@takazudo/zfb/zudo-react";

import type { StageDefinition, StageVariant } from "../stage/definition.ts";
import { STANDARD_VIEWS } from "../stage/views.ts";
import { StageController } from "./model-stage/controller.ts";
import { Inspector, LayerPanel, SectionBar, Toolbar, ToolButton, TravelBar } from "./model-stage/controls.tsx";
import { Icon } from "./model-stage/icons.tsx";
import { stageStrings } from "./model-stage/strings.ts";

export type ModelStageIslandProps = {
  readonly id: string;
  /** Mutually exclusive with src and definition. Only the chosen model loads. */
  readonly variants?: readonly StageVariant[];
  /** A model file (`.glb`, `.stl`, `.wrl`) or a stage definition (`.json`). */
  readonly src?: string;
  readonly definition?: StageDefinition;
  readonly title?: string;
  readonly height: string;
  readonly scene?: string;
  readonly background?: string;
  /**
   * `visible` starts at once: zfb hydrates the island only when it is in view.
   * `in-view` is for ./mount, which has no such gate, and waits here instead.
   */
  readonly load: "visible" | "in-view" | "click";
  readonly lang?: string;
};

const CUBE_FACES = STANDARD_VIEWS.filter((view) => view.id !== "iso").map((view) => view.id);
const PANEL_MIN_REM = 42.5;

export function ModelStageIsland(props: ModelStageIslandProps) {
  const strings = stageStrings(props.lang);
  const scope = getScope();
  const stage = new StageController(scope, {
    id: props.id,
    variants: props.variants,
    src: props.src,
    definition: props.definition,
    title: props.title,
    scene: props.scene,
    background: props.background,
    strings,
  });
  const rootRef: Ref<HTMLElement> = { current: null };
  const hostRef: Ref<HTMLDivElement> = { current: null };
  const cubeRef: Ref<HTMLDivElement> = { current: null };
  const layersRef: Ref<HTMLButtonElement> = { current: null };
  const sectionRef: Ref<HTMLButtonElement> = { current: null };
  const isPanelOpen = signal(false);
  const isExpanded = signal(false);
  const isEngaged = signal(false);

  const title = computed(() => props.title ?? stage.definition.value?.title ?? "");
  const scenes = computed(() => stage.definition.value?.scenes ?? []);
  const hasScenes = computed(() => stage.ready.value && scenes.value.length > 0);
  const showPanel = computed(() => stage.ready.value && isPanelOpen.value);
  const showSection = computed(() => stage.ready.value && stage.state.value.section !== null);
  const showCover = computed(() => stage.phase.value !== "ready");
  const canStart = computed(() => ["idle", "error"].includes(stage.phase.value));
  const coverText = computed(() => {
    const { value: phase } = stage.phase;
    if (phase === "no-js") return strings.noScript;
    if (phase === "loading") return stage.progress.value === null ? `${strings.loading}…` : `${strings.loading} ${Math.round(stage.progress.value * 100)}%`;
    return stage.problem.value;
  });
  const message = computed(() => {
    if (stage.notice.value !== "") return stage.notice.value;
    if (!stage.measuring.value || !stage.ready.value) return "";
    const found = stage.measurement.value;
    if (found === null) return strings.measureFirst;
    const [x, y, z] = found.delta.map((value) => value.toFixed(2));
    return `${found.distance.toFixed(2)} mm  (X ${x}  Y ${y}  Z ${z})`;
  });

  const start = (choice?: string): void => {
    if (hostRef.current !== null) void stage.load(hostRef.current, choice);
  };

  const leaveExpanded = (): void => {
    isExpanded.value = false;
    // The original trigger disappears outside fullscreen during loading and
    // errors. Return to the active choice or retry action in that case.
    queueMicrotask(() => {
      const root = rootRef.current;
      if (!root?.isConnected) return;
      const target = root.querySelector<HTMLElement>(
        '[data-stage-fullscreen], .zcd-stage__choices [aria-pressed="true"], .zcd-stage__start',
      );
      (target ?? hostRef.current)?.focus();
    });
  };

  scope.onActivate(() => {
    const root = rootRef.current;
    const host = hostRef.current;
    if (root === null || host === null) return;
    stage.onCamera = ({ azimuth, elevation }) => {
      if (cubeRef.current !== null) cubeRef.current.style.transform = `rotateX(${-elevation}rad) rotateY(${-azimuth}rad)`;
    };
    const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
    isPanelOpen.value = root.clientWidth >= PANEL_MIN_REM * rem();
    stage.inset = () => {
      if (!isPanelOpen.value || root.clientWidth <= 34 * rem()) return 0;
      const panel = root.querySelector(".zcd-stage__panel");
      return panel ? panel.getBoundingClientRect().right - host.getBoundingClientRect().left : 16 * rem();
    };
    const body = host.parentElement!;
    stage.dimensionInsets = () => {
      const rect = host.getBoundingClientRect();
      const box = (name: string) => body.querySelector(".zcd-stage__" + name)?.getBoundingClientRect();
      const panel = box("panel");
      const inspector = box("inspector");
      const section = box("section-bar");
      const cube = box("compass");
      const narrow = root.clientWidth <= 34 * rem();
      const top = cube ? cube.bottom - rect.top + rem() : 0;
      const lowerInspector = narrow || (panel && root.clientWidth <= 46 * rem());
      const right = inspector && !lowerInspector ? rect.right - inspector.left : 0;
      let bottom = section ? rect.bottom - section.top : 0;
      if (narrow && panel) bottom = Math.max(bottom, rect.bottom - panel.top);
      if (lowerInspector && inspector) bottom = Math.max(bottom, rect.bottom - inspector.top);
      return { top, right, bottom };
    };
    const sizes = new ResizeObserver(() => stage.layout());
    const controls = new MutationObserver(() => {
      sizes.disconnect();
      for (const control of body.querySelectorAll(".zcd-stage__panel,.zcd-stage__inspector,.zcd-stage__section-bar,.zcd-stage__compass")) sizes.observe(control);
      stage.layout();
    });
    controls.observe(body, { childList: true });
    const themes = new MutationObserver(() => stage.syncTheme());
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const system = matchMedia("(prefers-color-scheme: dark)");
    const onSystem = (): void => stage.syncTheme();
    system.addEventListener("change", onSystem);
    const onPress = (event: PointerEvent): void => { isEngaged.value = event.composedPath().includes(host); };
    document.addEventListener("pointerdown", onPress, true);
    const onFullscreen = (): void => {
      if (document.fullscreenElement === root) isExpanded.value = true;
      else if (isExpanded.value) leaveExpanded();
    };
    // The viewport may have lost focus when a load changed the controls.
    // Give the viewport and open popovers first refusal on Escape.
    const onEscape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented || !isExpanded.value || document.fullscreenElement !== null) return;
      event.preventDefault();
      leaveExpanded();
    };
    document.addEventListener("keydown", onEscape);
    document.addEventListener("fullscreenchange", onFullscreen);
    const arrival = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      arrival.disconnect();
      start();
    }, { rootMargin: "200px" });
    if (props.load === "click") {
      stage.phase.value = "idle";
    } else if (props.load === "in-view") {
      stage.phase.value = "loading";
      arrival.observe(host);
    } else {
      start();
    }
    return () => {
      arrival.disconnect();
      themes.disconnect();
      controls.disconnect();
      sizes.disconnect();
      system.removeEventListener("change", onSystem);
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("keydown", onEscape);
    };
  });
  scope.effect(() => {
    void isPanelOpen.value;
    stage.layout();
  });
  scope.effect(() => {
    if (stage.ready.value) stage.setWheelZoom(isEngaged.value || isExpanded.value);
  });

  const toggleFullscreen = async (): Promise<void> => {
    const root = rootRef.current;
    if (root === null) return;
    if (document.fullscreenElement === root) {
      await document.exitFullscreen();
    } else if (isExpanded.value) {
      leaveExpanded();
    } else {
      // iPhone Safari has no element fullscreen; a fixed layer looks the same.
      try {
        await root.requestFullscreen();
      } catch {
        isExpanded.value = true;
      }
    }
  };

  const onKey = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || !stage.ready.value) return;
    const { selected } = stage.state.value;
    const step = Math.PI / 12;
    const arrows: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const arrow = arrows[event.key];
    const key = event.key.toLowerCase();
    const view = STANDARD_VIEWS[Number(key) - 1];
    if (arrow !== undefined) {
      if (event.shiftKey) stage.pan(arrow[0] * 0.08, arrow[1] * 0.08);
      else stage.orbit(arrow[0] * step, arrow[1] * step);
    } else if (view !== undefined) stage.goTo(view.id);
    else if (key === "+" || key === "=" || key === ";") stage.zoom(0.8);
    else if (key === "-") stage.zoom(1.25);
    else if (key === "f") stage.fit(event.shiftKey && selected !== null ? selected : undefined);
    else if (key === "h" && selected !== null) stage.togglePart(selected);
    else if (key === "i" && selected !== null) stage.isolate("part", selected);
    else if (key === "escape" && stage.measuring.value) stage.setMeasuring(false);
    else if (key === "escape" && stage.state.value.isolate !== null) stage.update({ isolate: null });
    else if (key === "escape" && selected !== null) stage.select(null);
    else return;
    event.preventDefault();
  };

  return (
    <figure
      ref={rootRef}
      id={props.id}
      class="zcd-stage"
      style={{ "--zcd-stage-height": props.height }}
      data-stage-phase={stage.phase}
      data-stage-expanded={computed(() => isExpanded.value ? "" : null)}
      data-stage-panel={computed(() => showPanel.value ? "" : null)}
    >
      <div class="zcd-stage__header">
        <Show when={stage.ready}>{() => <ToolButton buttonRef={layersRef} icon="layers" label={strings.layers} text pressed={isPanelOpen} onClick={() => { isPanelOpen.value = !isPanelOpen.value; }} />}</Show>
        <figcaption class="zcd-stage__title">{title}</figcaption>
        <Show when={hasScenes}>{() => (
          <div class="zcd-stage__scenes" role="group" aria-label={strings.scenes}>
            <For each={scenes} by={(scene) => scene.id}>{(scene) => (
              <button type="button" class="zcd-stage__chip" aria-pressed={computed(() => stage.scene.value === scene.value.id ? "true" : "false")} on:click={() => stage.showScene(scene.value.id)}>{computed(() => scene.value.label)}</button>
            )}</For>
          </div>
        )}</Show>
        <Show when={computed(() => stage.ready.value || isExpanded.value)}>{() => (
          <button type="button" data-stage-fullscreen="" class="zcd-stage__button" title={computed(() => isExpanded.value ? strings.exitFullscreen : strings.fullscreen)} aria-label={computed(() => isExpanded.value ? strings.exitFullscreen : strings.fullscreen)} on:click={toggleFullscreen}>
            <Show when={isExpanded} fallback={() => <Icon name="fullscreen" />}>{() => <Icon name="exitFullscreen" />}</Show>
          </button>
        )}</Show>
      </div>
      <Show when={computed(() => stage.variant.value !== null)}>{() => (
        <div class="zcd-stage__choices" role="group" aria-label={strings.variants}>
          {props.variants?.map(({ id, label }) => (
            <button key={id} type="button" class="zcd-stage__chip"
              aria-pressed={computed(() => stage.variant.value === id ? "true" : "false")}
              on:click={() => { if (stage.variant.value !== id || !stage.ready.value) start(id); }}>{label}</button>
          ))}
        </div>
      )}</Show>
      <TravelBar stage={stage} />
      <div class="zcd-stage__body">
        <div
          ref={hostRef}
          class="zcd-stage__viewport"
          tabindex={computed(() => stage.ready.value ? 0 : -1)}
          role="application"
          aria-label={computed(() => `${strings.region}: ${title.value}`)}
          aria-describedby={`${props.id}-keys`}
          on:keydown={onKey}
          on:wheel={() => { if (!isEngaged.value && !isExpanded.value && stage.ready.value) stage.notify(strings.zoomHint); }}
        />
        <p id={`${props.id}-keys`} hidden>{strings.keys}</p>
        <Show when={stage.ready}>{() => (
          <div class="zcd-stage__compass" aria-hidden="true">
            <div ref={cubeRef} class="zcd-stage__cube">
              {CUBE_FACES.map((id) => (
                <button key={id} type="button" tabindex={-1} class="zcd-stage__face" data-face={id} on:click={() => stage.goTo(id)}>{strings.views[id]}</button>
              ))}
            </div>
          </div>
        )}</Show>
        <Show when={showPanel}>{() => <LayerPanel stage={stage} strings={strings} onClose={() => {
          isPanelOpen.value = false;
          layersRef.current?.focus();
        }} />}</Show>
        <Inspector stage={stage} strings={strings} />
        <Show when={showSection}>{() => <SectionBar stage={stage} strings={strings} onClose={() => {
          stage.update({ section: null });
          sectionRef.current?.focus();
        }} />}</Show>
        <p class="zcd-stage__message" role="status">{message}</p>
        <Show when={showCover}>{() => (
          <div class="zcd-stage__cover">
            <p>{coverText}</p>
            <Show when={canStart}>{() => <button type="button" class="zcd-stage__start" on:click={() => start()}>{computed(() => stage.phase.value === "idle" ? strings.load : strings.retry)}</button>}</Show>
            {props.src !== undefined && !/\.json(?:[?#]|$)/u.test(props.src) && <a href={props.src}>{strings.openModel}</a>}
          </div>
        )}</Show>
      </div>
      <Toolbar stage={stage} strings={strings} sectionRef={sectionRef} />
    </figure>
  );
}
