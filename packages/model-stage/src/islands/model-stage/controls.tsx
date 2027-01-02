/** @jsxRuntime automatic */
/** @jsxImportSource @takazudo/zfb/zudo-react */

import { computed, For, getScope, Show, signal, type ReadonlySignal, type Ref } from "@takazudo/zfb/zudo-react";

import { AUTO_BACKDROP, backdropCss, CUSTOM_COLOR, STAGE_BACKDROPS } from "../../stage/backdrops.ts";
import type { SectionAxis, StageShading } from "../../stage/definition.ts";
import type { LayerNode } from "../../stage/layers.ts";
import type { StagePart } from "../../stage/runtime/create-stage.ts";
import { stageViews } from "../../stage/views.ts";
import type { StageController } from "./controller.ts";
import { Icon, type IconName } from "./icons.tsx";
import type { StageStrings } from "./strings.ts";

type ControlProps = { readonly stage: StageController; readonly strings: StageStrings };

export function ToolButton({ icon, label, text = false, pressed, onClick, buttonRef }: {
  readonly buttonRef?: Ref<HTMLButtonElement>;
  readonly icon: IconName;
  readonly label: string;
  /** Also print the label beside the icon where there is room. */
  readonly text?: boolean;
  readonly pressed?: ReadonlySignal<boolean>;
  readonly onClick: () => void;
}) {
  return (
    <button
      {...(buttonRef === undefined ? {} : { ref: buttonRef })}
      type="button"
      class="zcd-stage__button"
      title={label}
      aria-label={label}
      {...(pressed === undefined ? {} : { "aria-pressed": computed(() => pressed.value ? "true" : "false") })}
      on:click={onClick}
    >
      <Icon name={icon} />
      {text && <span class="zcd-stage__button-text">{label}</span>}
    </button>
  );
}

export function Slider({ label, value, onInput, maxMm }: { readonly maxMm?: number; readonly label: string; readonly value: ReadonlySignal<number>; readonly onInput: (value: number) => void }) {
  const ref: Ref<HTMLInputElement> = { current: null };
  getScope().effect(() => {
    const next = String(value.value);
    if (ref.current !== null && ref.current.value !== next) ref.current.value = next;
  });
  return (
    <input
      ref={ref}
      type="range"
      class="zcd-stage__slider"
      min="0"
      max={String(maxMm ?? 1)}
      step={maxMm === undefined ? "0.005" : "any"}
      value="0"
      aria-label={label}
      aria-valuetext={computed(() => maxMm === undefined ? `${Math.round(value.value * 100)}%` : distance(value.value))}
      on:input={(event) => onInput(Number(event.currentTarget.value))}
    />
  );
}

const distance = (mm: number): string => `${Number(mm.toPrecision(6))} mm`;

export function TravelBar({ stage }: Pick<ControlProps, "stage">) {
  // Key by scene so dragging never replaces the focused input.
  const active = computed(() => {
    const move = stage.state.value.travel;
    if (!stage.ready.value || !move) return [];
    return stage.definition.value?.scenes?.filter((scene) => scene.id === move.scene && scene.travel) ?? [];
  });
  return (
    <For each={active} by={(scene) => scene.id}>{(item) => {
      const scene = item.value;
      const spec = scene.travel!;
      const value = computed(() => stage.state.value.travel?.mm ?? 0);
      return (
        <label class="zcd-stage__travel">
          <span>{spec.label}</span>
          <Slider label={spec.label} maxMm={Math.hypot(...spec.offset)} value={value}
            onInput={(mm) => stage.update({ travel: { scene: scene.id, mm } })} />
          <span>{computed(() => distance(value.value))}</span>
        </label>
      );
    }}</For>
  );
}

function Segmented<T extends string>({ label, options, value, onChange }: {
  readonly label: string;
  readonly options: readonly (readonly [value: T, label: string])[];
  readonly value: ReadonlySignal<T>;
  readonly onChange: (value: T) => void;
}) {
  return (
    <div class="zcd-stage__segmented" role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button key={option} type="button" class="zcd-stage__segment" aria-pressed={computed(() => value.value === option ? "true" : "false")} on:click={() => onChange(option)}>{text}</button>
      ))}
    </div>
  );
}

/** A button with a small panel above it; Escape or a press elsewhere closes it. */
function Popover({ icon, label, children }: { readonly icon: IconName; readonly label: string; readonly children: () => unknown }) {
  const isOpen = signal(false);
  const ref: Ref<HTMLDivElement> = { current: null };
  getScope().effect(() => {
    if (!isOpen.value) return;
    const onPress = (event: PointerEvent): void => {
      if (!event.composedPath().includes(ref.current!)) isOpen.value = false;
    };
    document.addEventListener("pointerdown", onPress, true);
    return () => document.removeEventListener("pointerdown", onPress, true);
  });
  return (
    <div
      ref={ref}
      class="zcd-stage__popover"
      on:keydown={(event) => {
        if (event.key !== "Escape" || !isOpen.value) return;
        event.stopPropagation();
        isOpen.value = false;
        ref.current?.querySelector("button")?.focus();
      }}
    >
      <button type="button" class="zcd-stage__button" title={label} aria-label={label} aria-expanded={computed(() => isOpen.value ? "true" : "false")} on:click={() => { isOpen.value = !isOpen.value; }}>
        <Icon name={icon} />
        <span class="zcd-stage__button-text">{label}</span>
      </button>
      <Show when={isOpen}>{() => <div class="zcd-stage__sheet" role="group" aria-label={label}>{children() as never}</div>}</Show>
    </div>
  );
}

// ── Layers ──────────────────────────────────────────────────────────────────

export function LayerPanel({ stage, strings, onClose }: ControlProps & { readonly onClose: () => void }) {
  const query = signal("");
  const isSearching = computed(() => query.value.trim() !== "");
  const matches = computed(() => {
    const wanted = query.value.trim().toLowerCase();
    if (wanted === "") return [];
    const known = stage.definition.value?.parts ?? {};
    return stage.parts.value.filter((part) => part.id.toLowerCase().includes(wanted) || known[part.id]?.label?.toLowerCase().includes(wanted) === true).slice(0, 60);
  });
  const isEmpty = computed(() => isSearching.value && matches.value.length === 0);
  const filters = computed(() => stage.definition.value?.filters ?? []);
  const hasFilters = computed(() => filters.value.length > 0);
  return (
    <div class="zcd-stage__panel" role="group" aria-label={strings.layers}>
      <div class="zcd-stage__panel-head">
        <strong>{strings.layers}</strong>
        <ToolButton icon="eye" label={strings.showAll} onClick={() => stage.showEverything()} />
        <ToolButton icon="close" label={strings.closeLayers} onClick={onClose} />
      </div>
      <input type="search" class="zcd-stage__search" placeholder={strings.findPart} aria-label={strings.findPart} modelValue={query} />
      <div class="zcd-stage__panel-body">
        <Show when={isSearching} fallback={() => (
          <ul class="zcd-stage__tree">
            <For each={stage.layers} by={(layer) => layer.id}>{(layer) => <LayerRow stage={stage} strings={strings} layer={layer.value} />}</For>
          </ul>
        )}>{() => <PartList stage={stage} strings={strings} parts={matches} />}</Show>
        <Show when={isEmpty}>{() => <p class="zcd-stage__empty">{strings.noMatch}</p>}</Show>
      </div>
      <Show when={hasFilters}>{() => (
        <div class="zcd-stage__filters" role="group" aria-label={strings.include}>
          <For each={filters} by={(filter) => filter.id}>{(filter) => (
            <button type="button" class="zcd-stage__chip" aria-pressed={computed(() => stage.state.value.filtersOff.includes(filter.value.id) ? "false" : "true")} on:click={() => stage.toggleFilter(filter.value.id)}>
              {computed(() => filter.value.label)}
            </button>
          )}</For>
        </div>
      )}</Show>
    </div>
  );
}

function LayerRow({ stage, strings, layer }: ControlProps & { readonly layer: LayerNode }) {
  const isExpanded = signal(false);
  const mode = computed(() => stage.modeOf(layer));
  const isIsolated = computed(() => stage.state.value.isolate?.kind === "layer" && stage.state.value.isolate.id === layer.id);
  const parts = computed(() => stage.parts.value.filter((part) => part.layers.includes(layer.id)));
  const count = parts.value.length;
  return (
    <li class="zcd-stage__node" data-mode={mode} data-isolated={computed(() => isIsolated.value ? "" : null)} style={{ "--zcd-stage-depth": String(layer.depth) }}>
      <div class="zcd-stage__row">
        {count > 1
          ? (
            <button type="button" class="zcd-stage__twist" aria-label={`${strings.expand} ${layer.label}`} aria-expanded={computed(() => isExpanded.value ? "true" : "false")} on:click={() => { isExpanded.value = !isExpanded.value; }}>
              <Icon name="chevron" />
            </button>
          )
          : <span class="zcd-stage__twist" />}
        <button
          type="button"
          class="zcd-stage__name"
          title={layer.label}
          aria-pressed={computed(() => mode.value === "hide" ? "false" : "true")}
          on:click={() => stage.setLayer(layer.id, mode.value === "hide" ? "show" : "hide")}
        >
          <span class="zcd-stage__eye"><Show when={computed(() => mode.value === "hide")} fallback={() => <Icon name="eye" />}>{() => <Icon name="eyeOff" />}</Show></span>
          <span class="zcd-stage__label-text">{layer.label}</span>
          {count > 1 && <span class="zcd-stage__count">{count}</span>}
        </button>
        <RowButton icon="ghost" label={`${strings.ghost}: ${layer.label}`} pressed={computed(() => mode.value === "ghost")} onClick={() => stage.setLayer(layer.id, mode.value === "ghost" ? "show" : "ghost")} />
        <RowButton icon="isolate" label={`${strings.isolate}: ${layer.label}`} pressed={isIsolated} onClick={() => stage.isolate("layer", layer.id)} />
      </div>
      <Show when={isExpanded}>{() => <PartList stage={stage} strings={strings} parts={parts} />}</Show>
    </li>
  );
}

function RowButton({ icon, label, pressed, onClick }: { readonly icon: IconName; readonly label: string; readonly pressed: ReadonlySignal<boolean>; readonly onClick: () => void }) {
  return (
    <button type="button" class="zcd-stage__row-button" title={label} aria-label={label} aria-pressed={computed(() => pressed.value ? "true" : "false")} on:click={onClick}>
      <Icon name={icon} />
    </button>
  );
}

function PartList({ stage, strings, parts }: ControlProps & { readonly parts: ReadonlySignal<readonly StagePart[]> }) {
  return (
    <ul class="zcd-stage__parts">
      <For each={parts} by={(part) => part.id}>{(part) => {
        const { id } = part.value;
        const label = stage.definition.value?.parts?.[id]?.label;
        const isHidden = computed(() => stage.state.value.hiddenParts.includes(id));
        return (
          <li class="zcd-stage__row" data-mode={computed(() => isHidden.value ? "hide" : "show")}>
            <button type="button" class="zcd-stage__row-button" title={`${strings.show}: ${id}`} aria-label={`${strings.show}: ${id}`} aria-pressed={computed(() => isHidden.value ? "false" : "true")} on:click={() => stage.togglePart(id)}>
              <Show when={isHidden} fallback={() => <Icon name="eye" />}>{() => <Icon name="eyeOff" />}</Show>
            </button>
            <button
              type="button"
              class="zcd-stage__name"
              title={label === undefined ? id : `${id} — ${label}`}
              aria-current={computed(() => stage.state.value.selected === id ? "true" : null)}
              on:click={() => {
                stage.select(id);
                stage.fit(id);
              }}
            >
              <span class="zcd-stage__label-text">{id}{label !== undefined && <small> {label}</small>}</span>
            </button>
          </li>
        );
      }}</For>
    </ul>
  );
}

// ── Selected part ───────────────────────────────────────────────────────────

export function Inspector({ stage, strings }: ControlProps) {
  const selected = computed(() => stage.selectedPart.value === null ? [] : [stage.selectedPart.value]);
  return (
    <For each={selected} by={(part) => part.id}>{(item) => {
      const part = item.value;
      const info = stage.definition.value?.parts?.[part.id];
      const layers = part.layers.map((id) => stage.layers.value.find((layer) => layer.id === id)?.label ?? id);
      return (
        <div class="zcd-stage__inspector" role="group" aria-label={part.id}>
          <div class="zcd-stage__panel-head">
            <strong>{part.id}</strong>
            <ToolButton icon="close" label={strings.close} onClick={() => stage.select(null)} />
          </div>
          {info?.label !== undefined && <p class="zcd-stage__part-label">{info.label}</p>}
          <dl class="zcd-stage__facts">
            {info?.facts?.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
            <div><dt>{strings.layer}</dt><dd>{layers.join(", ")}</dd></div>
            <div><dt>{strings.size}</dt><dd>{part.size.map((value) => value.toFixed(value < 10 ? 2 : 1)).join(" × ")} mm</dd></div>
          </dl>
          {info?.href !== undefined && <a class="zcd-stage__part-link" href={info.href}>{info.linkLabel ?? info.href}</a>}
          <div class="zcd-stage__actions">
            <ToolButton icon="focus" label={strings.focus} onClick={() => stage.fit(part.id)} />
            <ToolButton icon="isolate" label={strings.isolate} pressed={computed(() => stage.state.value.isolate?.kind === "part" && stage.state.value.isolate.id === part.id)} onClick={() => stage.isolate("part", part.id)} />
            <ToolButton icon="eyeOff" label={strings.hide} onClick={() => stage.togglePart(part.id)} />
          </div>
        </div>
      );
    }}</For>
  );
}

// ── Toolbar ─────────────────────────────────────────────────────────────────

export function SectionBar({ stage, strings, onClose }: ControlProps & { readonly onClose: () => void }) {
  const section = computed(() => stage.state.value.section ?? { axis: "x" as const, at: 0.5 });
  const change = (patch: Partial<{ axis: SectionAxis; at: number; flip: boolean }>): void => stage.update({ section: { ...section.value, ...patch } });
  return (
    <div class="zcd-stage__section-bar" role="group" aria-label={strings.section}>
      <Segmented label={strings.sectionAxis} options={[["x", "X"], ["y", "Y"], ["z", "Z"]] as const} value={computed(() => section.value.axis as SectionAxis)} onChange={(axis) => change({ axis })} />
      <Slider label={strings.sectionAt} value={computed(() => section.value.at)} onInput={(at) => change({ at })} />
      <ToolButton icon="flip" label={strings.flip} pressed={computed(() => stage.state.value.section?.flip === true)} onClick={() => change({ flip: section.value.flip !== true })} />
      <ToolButton icon="close" label={strings.close} onClick={onClose} />
    </div>
  );
}

export function Toolbar({ stage, strings, sectionRef }: ControlProps & { readonly sectionRef: Ref<HTMLButtonElement> }) {
  const { state } = stage;
  const views = computed(() => stageViews(stage.definition.value ?? {}));
  const hasNotes = computed(() => (stage.definition.value?.notes?.length ?? 0) > 0);
  const flag = (key: "grid" | "shadow" | "dimensions" | "notes") => ({
    pressed: computed(() => state.value[key]),
    onClick: () => stage.update({ [key]: !state.value[key] }),
  });
  return (
    <div class="zcd-stage__toolbar" role="toolbar" aria-label={strings.region} inert={computed(() => !stage.ready.value)}>
      <div class="zcd-stage__group">
        <ToolButton icon="fit" label={strings.fitHint} onClick={() => stage.fit()} />
        <Popover icon="view" label={strings.view}>{() => (
          <>
            <div class="zcd-stage__view-list">
              <For each={views} by={(view) => view.id}>{(view) => (
                <button type="button" class="zcd-stage__chip" on:click={() => stage.goTo(view.value.id)}>{computed(() => strings.views[view.value.id] ?? view.value.label)}</button>
              )}</For>
            </div>
            <div class="zcd-stage__view-list">
              <button type="button" class="zcd-stage__chip" on:click={() => stage.zoom(0.8)}>{strings.zoomIn}</button>
              <button type="button" class="zcd-stage__chip" on:click={() => stage.zoom(1.25)}>{strings.zoomOut}</button>
            </div>
            <Segmented label={strings.view} options={[["perspective", strings.perspective], ["orthographic", strings.orthographic]] as const} value={computed(() => state.value.projection)} onChange={(projection) => stage.update({ projection })} />
          </>
        )}</Popover>
        <Popover icon="display" label={strings.display}>{() => <DisplaySheet stage={stage} strings={strings} />}</Popover>
      </div>
      <div class="zcd-stage__group zcd-stage__group--grow">
        <ToolButton icon="explode" label={strings.explode} text pressed={computed(() => state.value.explode > 0)} onClick={() => stage.update({ explode: state.value.explode > 0 ? 0 : 1 })} />
        <Slider label={strings.explode} value={computed(() => state.value.explode)} onInput={(explode) => stage.update({ explode })} />
      </div>
      <div class="zcd-stage__group">
        <ToolButton buttonRef={sectionRef} icon="section" label={strings.section} text pressed={computed(() => state.value.section !== null)} onClick={() => stage.update({ section: state.value.section === null ? { axis: "x", at: 0.5 } : null })} />
        <ToolButton icon="measure" label={strings.measure} pressed={stage.measuring} onClick={() => stage.setMeasuring(!stage.measuring.value)} />
        <ToolButton icon="dimensions" label={strings.dimensions} {...flag("dimensions")} />
        <Show when={hasNotes}>{() => <ToolButton icon="notes" label={strings.notes} {...flag("notes")} />}</Show>
      </div>
      <div class="zcd-stage__group">
        <ToolButton icon="image" label={strings.image} onClick={() => void stage.saveImage()} />
        <ToolButton icon="link" label={strings.link} onClick={() => void stage.copyLink()} />
        <ToolButton icon="reset" label={strings.reset} onClick={() => stage.reset()} />
      </div>
    </div>
  );
}

function DisplaySheet({ stage, strings }: ControlProps) {
  const { state } = stage;
  const isCustom = computed(() => CUSTOM_COLOR.test(state.value.background));
  const swatches: readonly (readonly [id: string, css: string])[] = [
    [AUTO_BACKDROP, "linear-gradient(135deg, #f4f3f0 50%, #24262b 50%)"],
    ...STAGE_BACKDROPS.map((entry) => [entry.id, backdropCss(entry)] as const),
  ];
  return (
    <>
      <p class="zcd-stage__heading">{strings.shading}</p>
      <Segmented<StageShading>
        label={strings.shading}
        options={(["shaded", "edges", "technical", "xray"] as const).map((id) => [id, strings[id]] as const)}
        value={computed(() => state.value.shading)}
        onChange={(shading) => stage.update({ shading })}
      />
      <p class="zcd-stage__heading">{strings.background}</p>
      <div class="zcd-stage__swatches" role="group" aria-label={strings.background}>
        {swatches.map(([id, css]) => (
          <button key={id} type="button" class="zcd-stage__swatch" style={{ background: css }} title={strings.backdrops[id] ?? id} aria-label={strings.backdrops[id] ?? id} aria-pressed={computed(() => state.value.background === id ? "true" : "false")} on:click={() => stage.update({ background: id })} />
        ))}
        <label class="zcd-stage__swatch zcd-stage__swatch--custom" title={strings.custom} data-active={computed(() => isCustom.value ? "" : null)}>
          <input type="color" value="#7a8f6a" aria-label={strings.custom} on:input={(event) => stage.update({ background: event.currentTarget.value.toLowerCase() })} />
        </label>
      </div>
      <div class="zcd-stage__view-list">
        {(["grid", "shadow"] as const).map((key) => (
          <button key={key} type="button" class="zcd-stage__chip" aria-pressed={computed(() => state.value[key] ? "true" : "false")} on:click={() => stage.update({ [key]: !state.value[key] })}>{strings[key]}</button>
        ))}
      </div>
    </>
  );
}
