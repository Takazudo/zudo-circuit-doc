// One definition drives both the WebGL background and the CSS swatch, so the
// picker cannot drift from the stage (idea from zzmod's stage-backdrops.ts).

export type StageBackdrop = {
  readonly id: string;
  readonly label: string;
  readonly tone: "light" | "dark";
  readonly top: string;
  readonly bottom: string;
  /** Soft light behind the model. */
  readonly glow?: string;
  readonly shadow: number;
};

export const STAGE_BACKDROPS: readonly StageBackdrop[] = [
  { id: "paper", label: "Paper", tone: "light", top: "#f4f3f0", bottom: "#dcdad4", glow: "#ffffff", shadow: 0.42 },
  { id: "white", label: "White", tone: "light", top: "#ffffff", bottom: "#ffffff", shadow: 0.34 },
  { id: "slate", label: "Slate", tone: "light", top: "#cfd6de", bottom: "#8f9aa8", glow: "#e4e9ef", shadow: 0.45 },
  { id: "warm", label: "Warm", tone: "light", top: "#e8d9c1", bottom: "#b09a7c", glow: "#f6ebd8", shadow: 0.42 },
  { id: "graphite", label: "Graphite", tone: "dark", top: "#2f3238", bottom: "#17181b", glow: "#4a4e57", shadow: 0.7 },
  { id: "blueprint", label: "Blueprint", tone: "dark", top: "#1d3f66", bottom: "#0f2440", glow: "#2c5a8c", shadow: 0.6 },
  { id: "black", label: "Black", tone: "dark", top: "#0a0a0b", bottom: "#0a0a0b", shadow: 0.8 },
];

/** Follows the page's light or dark theme. */
export const AUTO_BACKDROP = "auto";
export const CUSTOM_COLOR = /^#[0-9a-f]{6}$/u;

export function isBackdropId(id: string): boolean {
  return id === AUTO_BACKDROP || CUSTOM_COLOR.test(id) || STAGE_BACKDROPS.some((entry) => entry.id === id);
}

export function resolveBackdrop(id: string, pageTheme: "light" | "dark"): StageBackdrop {
  if (CUSTOM_COLOR.test(id)) {
    const tone = luminance(id) > 0.35 ? "light" : "dark";
    return { id, label: id, tone, top: id, bottom: id, shadow: tone === "light" ? 0.4 : 0.7 };
  }
  const wanted = STAGE_BACKDROPS.find((entry) => entry.id === id)
    ?? STAGE_BACKDROPS.find((entry) => entry.id === (pageTheme === "dark" ? "graphite" : "paper"));
  return wanted ?? STAGE_BACKDROPS[0]!;
}

export function backdropCss({ top, bottom, glow }: StageBackdrop): string {
  const base = `linear-gradient(${top}, ${bottom})`;
  return glow === undefined ? base : `radial-gradient(circle at 50% 42%, ${glow}, transparent 65%), ${base}`;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
