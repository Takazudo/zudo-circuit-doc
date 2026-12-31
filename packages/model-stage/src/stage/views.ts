import type { StageDefinition, StageView, Vec3 } from "./definition.ts";

export const STANDARD_VIEWS: readonly StageView[] = [
  { id: "iso", label: "Iso", direction: [0.62, 0.42, 1] },
  { id: "front", label: "Front", direction: [0, 0, 1] },
  { id: "back", label: "Back", direction: [0, 0, -1] },
  { id: "left", label: "Left", direction: [-1, 0, 0] },
  { id: "right", label: "Right", direction: [1, 0, 0] },
  { id: "top", label: "Top", direction: [0, 1, 0] },
  { id: "bottom", label: "Bottom", direction: [0, -1, 0] },
];

/** The definition's views replace a standard one of the same id, or follow them. */
export function stageViews(definition: Pick<StageDefinition, "views">): readonly StageView[] {
  const own = definition.views ?? [];
  return [
    ...STANDARD_VIEWS.map((view) => own.find((entry) => entry.id === view.id) ?? view),
    ...own.filter((view) => !STANDARD_VIEWS.some((standard) => standard.id === view.id)),
  ];
}

/**
 * Camera position as angles around a target, plus how many millimetres of
 * model the viewport shows vertically. The same pose means the same picture
 * size in both projections.
 */
export type CameraPose = {
  readonly target: Vec3;
  /** Radians around +Y, 0 in front. */
  readonly azimuth: number;
  /** Radians above the horizon. */
  readonly elevation: number;
  readonly height: number;
};

// OrbitControls cannot look exactly along its up axis.
const MAX_ELEVATION = Math.PI / 2 - 1e-4;

export function anglesOf([x, y, z]: Vec3): { readonly azimuth: number; readonly elevation: number } {
  const flat = Math.hypot(x, z);
  return {
    // Straight up or down has no azimuth: keep the front edge at the bottom.
    azimuth: flat < 1e-6 ? 0 : Math.atan2(x, z),
    elevation: clamp(Math.atan2(y, flat), -MAX_ELEVATION, MAX_ELEVATION),
  };
}

export function directionOf(pose: Pick<CameraPose, "azimuth" | "elevation">): Vec3 {
  const flat = Math.cos(pose.elevation);
  return [Math.sin(pose.azimuth) * flat, Math.sin(pose.elevation), Math.cos(pose.azimuth) * flat];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Interpolate the short way round. */
export function mixPose(from: CameraPose, to: CameraPose, t: number): CameraPose {
  const turn = Math.atan2(Math.sin(to.azimuth - from.azimuth), Math.cos(to.azimuth - from.azimuth));
  const mix = (a: number, b: number): number => a + (b - a) * t;
  return {
    target: [mix(from.target[0], to.target[0]), mix(from.target[1], to.target[1]), mix(from.target[2], to.target[2])],
    azimuth: from.azimuth + turn * t,
    elevation: mix(from.elevation, to.elevation),
    height: from.height * (to.height / from.height) ** t,
  };
}

export type Bounds = { readonly min: Vec3; readonly max: Vec3 };

/**
 * View height that holds all eight corners of a box, not its bounding sphere:
 * a tall thin module would otherwise fill a fraction of the frame.
 */
export function fitHeight(
  bounds: Bounds,
  angles: Pick<CameraPose, "azimuth" | "elevation">,
  aspect: number,
  projection: "perspective" | "orthographic",
  verticalFovDegrees: number,
  // Coordinates relative to the target, with space reserved for a label in CSS pixels.
  overlay?: {
    width: number; height: number; canvasHeight: number;
    points: readonly { offset: Vec3; width: number; height: number }[];
  },
): number {
  const toward = directionOf(angles);
  const right: Vec3 = [Math.cos(angles.azimuth), 0, -Math.sin(angles.azimuth)];
  const up: Vec3 = [
    toward[1] * right[2] - toward[2] * right[1],
    toward[2] * right[0] - toward[0] * right[2],
    toward[0] * right[1] - toward[1] * right[0],
  ];
  const tan = Math.tan((verticalFovDegrees * Math.PI) / 360);
  let half = 1e-3;
  let distance = 1e-3;
  for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) {
    const corner: Vec3 = [
      (bounds.max[0] - bounds.min[0]) * sx,
      (bounds.max[1] - bounds.min[1]) * sy,
      (bounds.max[2] - bounds.min[2]) * sz,
    ];
    const extent = Math.max(Math.abs(dot(corner, up)), Math.abs(dot(corner, right)) / Math.max(aspect, 1e-3));
    half = Math.max(half, extent);
    distance = Math.max(distance, dot(corner, toward) + extent / tan);
  }
  if (overlay) {
    for (const { offset, width, height } of overlay.points) {
      const extent = overlay.canvasHeight * Math.max(
        Math.abs(dot(offset, up)) / Math.max(overlay.height - height, 1),
        Math.abs(dot(offset, right)) / Math.max(overlay.width - width, 1),
      );
      half = Math.max(half, extent);
      distance = Math.max(distance, dot(offset, toward) + extent / tan);
    }
  }
  return projection === "orthographic" ? half * 2 : distance * tan * 2;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
