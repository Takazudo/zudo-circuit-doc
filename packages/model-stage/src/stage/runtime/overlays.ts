import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Vector3, type Box3, type Camera } from "three";

import type { Vec3 } from "../definition.ts";

export type LabelKind = "dimension" | "note" | "measure" | "point" | "hover";

/** HTML labels pinned to points in the scene: crisp, themeable and selectable. */
export class LabelLayer {
  readonly element: HTMLElement;
  private readonly labels = new Map<string, { readonly node: HTMLElement; readonly at: Vector3 }>();
  private readonly point = new Vector3();

  constructor(host: HTMLElement) {
    this.element = host.ownerDocument.createElement("div");
    this.element.className = "zcd-stage__labels";
    this.element.setAttribute("aria-hidden", "true");
    host.append(this.element);
  }

  set(id: string, kind: LabelKind, text: string, at: Vector3): void {
    let label = this.labels.get(id);
    if (label === undefined) {
      const node = this.element.ownerDocument.createElement("span");
      node.className = "zcd-stage__label";
      node.dataset.kind = kind;
      this.element.append(node);
      label = { node, at: new Vector3() };
      this.labels.set(id, label);
    }
    if (label.node.textContent !== text) label.node.textContent = text;
    label.at.copy(at);
  }

  /** Measure with the same cascade, font and padding as the visible labels. */
  measureDimension(text: string): { width: number; height: number } {
    const probe = this.element.ownerDocument.createElement("span");
    probe.className = "zcd-stage__label";
    probe.dataset.kind = "dimension";
    probe.textContent = text;
    this.element.append(probe);
    const box = probe.getBoundingClientRect();
    probe.remove();
    return { width: box.width, height: box.height };
  }

  at(id: string): Vector3 | null {
    return this.labels.get(id)?.at ?? null;
  }

  fade(id: string, faded: boolean): void {
    this.labels.get(id)?.node.toggleAttribute("data-faded", faded);
  }

  /** Remove every label whose id starts with the prefix. */
  clear(prefix: string): void {
    for (const [id, { node }] of this.labels) {
      if (!id.startsWith(prefix)) continue;
      node.remove();
      this.labels.delete(id);
    }
  }

  update(camera: Camera, width: number, height: number): void {
    const occupied: { x: number; y: number; width: number; height: number }[] = [];
    for (const { node, at } of this.labels.values()) {
      const { x, y, z } = this.point.copy(at).project(camera);
      const visible = z > -1 && z < 1 && Math.abs(x) < 1.1 && Math.abs(y) < 1.1;
      node.style.visibility = visible ? "visible" : "hidden";
      if (!visible) continue;
      const cx = ((x + 1) / 2) * width;
      let cy = ((1 - y) / 2) * height;
      if (node.dataset.kind === "dimension") {
        const w = node.offsetWidth;
        const h = node.offsetHeight;
        // Thin parts can put two labels on the same projected point.
        const positions = [0, -1, 1, -2, 2].map((step) => cy + step * (h + 4));
        cy = positions.find((candidate) => candidate >= h / 2 && candidate <= height - h / 2 &&
          occupied.every((box) => Math.abs(box.x - cx) >= (w + box.width) / 2 + 2 ||
            Math.abs(box.y - candidate) >= (h + box.height) / 2 + 2)) ?? cy;
        occupied.push({ x: cx, y: cy, width: w, height: h });
      }
      node.style.transform = `translate(${cx}px, ${cy}px) translate(-50%, -50%)`;
    }
  }

  /** The canvas with the visible labels painted on, as the page shows them. */
  flatten(source: HTMLCanvasElement): HTMLCanvasElement {
    const picture = this.element.ownerDocument.createElement("canvas");
    picture.width = source.width;
    picture.height = source.height;
    const context = picture.getContext("2d")!;
    context.drawImage(source, 0, 0);
    const frame = this.element.getBoundingClientRect();
    if (frame.width === 0) return picture;
    const scale = source.width / frame.width;
    context.scale(scale, scale);
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (const { node } of this.labels.values()) {
      if (node.style.visibility === "hidden" || node.dataset.kind === "hover") continue;
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const border = Number.parseFloat(style.borderTopWidth) || 0;
      context.globalAlpha = Number(style.opacity);
      context.beginPath();
      context.roundRect(box.left - frame.left + border / 2, box.top - frame.top + border / 2, box.width - border, box.height - border, Math.min(Number.parseFloat(style.borderTopLeftRadius) || 0, box.width / 2));
      context.fillStyle = style.backgroundColor;
      context.fill();
      if (border > 0) {
        context.lineWidth = border;
        context.strokeStyle = style.borderTopColor;
        context.stroke();
      }
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      context.fillStyle = style.color;
      context.fillText(node.textContent ?? "", box.left - frame.left + box.width / 2, box.top - frame.top + box.height / 2);
    }
    return picture;
  }

  dispose(): void {
    this.element.remove();
  }
}

/** A growable set of screen-space lines drawn over or among the model. */
export class LineSet {
  readonly object: LineSegments<BufferGeometry, LineBasicMaterial>;

  constructor(color: string, overlay: boolean) {
    this.object = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color, transparent: true, depthTest: !overlay }));
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.visible = false;
  }

  set(points: readonly Vector3[]): void {
    this.object.visible = points.length > 0;
    if (points.length === 0) return;
    const position = this.object.geometry.getAttribute("position") as BufferAttribute | undefined;
    if (position === undefined || position.count !== points.length) {
      this.object.geometry.dispose();
      this.object.geometry = new BufferGeometry().setFromPoints([...points]);
      return;
    }
    points.forEach((point, index) => position.setXYZ(index, point.x, point.y, point.z));
    position.needsUpdate = true;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}

export function millimetres(value: number): string {
  return value >= 100 ? value.toFixed(1).replace(/\.0$/u, "") : value.toFixed(2).replace(/\.?0+$/u, "");
}

/**
 * Width, height and depth of a box, drawn along the edges on the camera's side
 * so they never cross the model.
 */
export function dimensionLines(box: Box3, toward: Vec3): { readonly points: Vector3[]; readonly labels: readonly { readonly id: string; readonly text: string; readonly at: Vector3 }[] } {
  const { min, max } = box;
  const size = new Vector3().subVectors(max, min);
  const gap = Math.max(size.x, size.y, size.z) * 0.05;
  const tick = gap * 0.35;
  const front = toward[2] >= 0 ? max.z + gap : min.z - gap;
  const side = toward[0] >= 0 ? max.x + gap : min.x - gap;
  const back = toward[0] >= 0 ? min.x - gap : max.x + gap;
  const nearZ = toward[2] >= 0 ? max.z : min.z;
  const points: Vector3[] = [];
  const labels: { id: string; text: string; at: Vector3 }[] = [];
  const line = (id: string, from: Vector3, to: Vector3, end: Vector3): void => {
    points.push(from, to);
    for (const at of [from, to]) points.push(at.clone().sub(end), at.clone().add(end));
    labels.push({ id, text: `${millimetres(from.distanceTo(to))} mm`, at: from.clone().lerp(to, 0.5) });
  };
  const [ax, ay, az] = [Math.abs(toward[0]), Math.abs(toward[1]), Math.abs(toward[2])];
  const above = ay > 0.97;
  // Seen level, a line in front of the model would lie on its edge: drop it below.
  const low = ay < 0.12 ? min.y - gap : min.y;
  const edgeOn = az < 0.1;
  // Seen end-on, a dimension is a dot with a label on top of the others.
  if (ax < 0.97) line("w", new Vector3(min.x, low, front), new Vector3(max.x, low, front), new Vector3(0, above ? 0 : tick, above ? tick : 0));
  if (!above) {
    const x = edgeOn ? min.x : back;
    const z = edgeOn ? front : nearZ;
    line("h", new Vector3(x, min.y, z), new Vector3(x, max.y, z), edgeOn ? new Vector3(0, 0, tick) : new Vector3(tick, 0, 0));
  }
  if (az < 0.97) line("d", new Vector3(side, low, min.z), new Vector3(side, low, max.z), new Vector3(above ? tick : 0, above ? 0 : tick, 0));
  return { points, labels };
}
