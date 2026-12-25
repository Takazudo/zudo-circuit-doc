import {
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  WebGLRenderTarget,
  type Box3,
  type Object3D,
  type Plane,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";

import type { StageBackdrop } from "../backdrops.ts";

const SHADOW_SIZE = 512;

/**
 * Soft contact shadow: the model's depth seen from below, blurred. It needs no
 * light and always meets the model, which is what makes it read as standing on
 * something. After three.js examples/webgl_shadow_contact.
 */
export class ContactShadow {
  readonly object = new Group();
  private readonly camera = new OrthographicCamera();
  private readonly target = new WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE);
  private readonly swap = new WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE);
  private readonly plane: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly depth = new MeshDepthMaterial({ depthTest: false, depthWrite: false });
  private readonly blur: ShaderMaterial;
  private readonly quad: Mesh;

  private readonly cutPlanes: Plane[];

  constructor(cutPlanes: Plane[]) {
    this.cutPlanes = cutPlanes;
    this.depth.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );",
        "gl_FragColor = vec4( vec3( 0.0 ), 1.0 - fragCoordZ );",
      );
    };
    this.plane = new Mesh(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: this.target.texture, transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.plane.renderOrder = -2;
    // The camera looks up from the floor, which mirrors its image vertically.
    this.plane.scale.z = -1;
    this.plane.material.side = 2;
    this.camera.rotation.x = Math.PI / 2;
    this.object.add(this.plane, this.camera);
    this.blur = new ShaderMaterial({
      uniforms: { map: { value: null as Texture | null }, step: { value: [0, 0] } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy * 2.0, 0.0, 1.0 ); }",
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec2 step; varying vec2 vUv;
        void main() {
          vec4 sum = texture2D( map, vUv ) * 0.1633;
          sum += ( texture2D( map, vUv - step ) + texture2D( map, vUv + step ) ) * 0.1531;
          sum += ( texture2D( map, vUv - 2.0 * step ) + texture2D( map, vUv + 2.0 * step ) ) * 0.12245;
          sum += ( texture2D( map, vUv - 3.0 * step ) + texture2D( map, vUv + 3.0 * step ) ) * 0.0918;
          sum += ( texture2D( map, vUv - 4.0 * step ) + texture2D( map, vUv + 4.0 * step ) ) * 0.051;
          gl_FragColor = sum;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new Mesh(new PlaneGeometry(1, 1), this.blur);
    this.quad.frustumCulled = false;
  }

  /** Fit the shadow under a box in world millimetres. */
  place(box: Box3): void {
    const width = box.max.x - box.min.x;
    const depth = box.max.z - box.min.z;
    const height = box.max.y - box.min.y;
    const margin = Math.max(Math.max(width, depth) * 0.5, height * 0.25);
    this.object.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
    this.plane.scale.set(width + margin * 2, 1, -(depth + margin * 2));
    // three ignores a camera's scale, so the frustum itself takes the size.
    Object.assign(this.camera, { left: -width / 2 - margin, right: width / 2 + margin, top: depth / 2 + margin, bottom: -depth / 2 - margin });
    this.camera.near = -0.5;
    this.camera.far = Math.max(height * 0.5, Math.min(width, depth) * 0.6, 1);
    this.camera.updateProjectionMatrix();
  }

  set opacity(value: number) {
    this.plane.material.opacity = value;
  }

  /** `withoutStage` must hide everything that casts no shadow while it runs. */
  update(renderer: WebGLRenderer, scene: Scene, withoutStage: (draw: (options: { readonly isCut: boolean; readonly isFirst: boolean }) => void) => void): void {
    const { background, overrideMaterial, environment } = scene;
    const target = renderer.getRenderTarget();
    this.plane.visible = false;
    scene.background = null;
    scene.environment = null;
    scene.overrideMaterial = this.depth;
    const { autoClear } = renderer;
    renderer.autoClear = false;
    withoutStage(({ isCut, isFirst }) => {
      this.depth.clippingPlanes = isCut ? this.cutPlanes : null;
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0x000000, 0);
      if (isFirst) renderer.clear();
      renderer.render(scene, this.camera);
    });
    renderer.autoClear = autoClear;
    Object.assign(scene, { background, overrideMaterial, environment });
    for (const [x, y] of [[5, 0], [0, 5], [2.2, 0], [0, 2.2]] as const) this.pass(renderer, x / SHADOW_SIZE, y / SHADOW_SIZE);
    renderer.setRenderTarget(target);
    this.plane.visible = true;
  }

  private read = this.target;
  private write = this.swap;

  private pass(renderer: WebGLRenderer, x: number, y: number): void {
    this.blur.uniforms.map!.value = this.read.texture;
    this.blur.uniforms.step!.value = [x, y];
    renderer.setRenderTarget(this.write);
    renderer.render(this.quad, this.camera);
    [this.read, this.write] = [this.write, this.read];
  }

  dispose(): void {
    this.target.dispose();
    this.swap.dispose();
    this.plane.geometry.dispose();
    this.plane.material.dispose();
    this.quad.geometry.dispose();
    this.blur.dispose();
    this.depth.dispose();
  }
}

/** Reference grid that fades out, so it never shows an edge or a horizon. */
export class StageGrid {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor() {
    this.object = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: { cell: { value: 10 }, radius: { value: 100 }, tint: { value: [0, 0, 0] }, strength: { value: 0.3 } },
      vertexShader: "varying vec2 vAt; void main() { vec4 world = modelMatrix * vec4( position, 1.0 ); vAt = world.xz - modelMatrix[3].xz; gl_Position = projectionMatrix * viewMatrix * world; }",
      fragmentShader: /* glsl */`
        uniform float cell; uniform float radius; uniform vec3 tint; uniform float strength; varying vec2 vAt;
        float lines( float size ) {
          vec2 at = vAt / size; vec2 width = fwidth( at );
          vec2 near = abs( fract( at - 0.5 ) - 0.5 ) / max( width, vec2( 1e-5 ) );
          return ( 1.0 - min( min( near.x, near.y ), 1.0 ) ) * ( 1.0 - smoothstep( 0.3, 0.9, max( width.x, width.y ) ) );
        }
        void main() {
          float line = max( lines( cell ) * 0.45, lines( cell * 5.0 ) );
          float fade = 1.0 - smoothstep( radius * 0.35, radius, length( vAt ) );
          gl_FragColor = vec4( tint, line * fade * strength );
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: 2,
    }));
    this.object.renderOrder = -1;
    this.object.visible = false;
  }

  /** Returns the grid pitch in millimetres. */
  place(box: Box3): number {
    const radius = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, (box.max.y - box.min.y) * 0.8) * 1.6;
    const cell = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((size) => radius / size <= 40) ?? 1000;
    this.object.material.uniforms.cell!.value = cell;
    this.object.material.uniforms.radius!.value = radius;
    this.object.scale.set(radius * 2, 1, radius * 2);
    this.object.position.set((box.min.x + box.max.x) / 2, box.min.y - 0.05, (box.min.z + box.max.z) / 2);
    return cell;
  }

  setTone(tone: "light" | "dark"): void {
    this.object.material.uniforms.tint!.value = tone === "light" ? [0.05, 0.07, 0.1] : [0.8, 0.88, 1];
    this.object.material.uniforms.strength!.value = tone === "light" ? 0.42 : 0.34;
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}

export function backdropTexture(backdrop: StageBackdrop): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d")!;
  const base = context.createLinearGradient(0, 0, 0, 512);
  base.addColorStop(0, backdrop.top);
  base.addColorStop(1, backdrop.bottom);
  context.fillStyle = base;
  context.fillRect(0, 0, 512, 512);
  if (backdrop.glow !== undefined) {
    const glow = context.createRadialGradient(256, 215, 0, 256, 215, 340);
    glow.addColorStop(0, backdrop.glow);
    glow.addColorStop(1, `${backdrop.glow}00`);
    context.fillStyle = glow;
    context.fillRect(0, 0, 512, 512);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function disposeGeometry(root: Object3D): void {
  root.traverse((object) => (object as { geometry?: { dispose(): void } }).geometry?.dispose());
}
