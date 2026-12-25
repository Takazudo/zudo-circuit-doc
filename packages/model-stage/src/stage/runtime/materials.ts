import {
  Color,
  DoubleSide,
  LineBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Material,
  type MeshPhongMaterial,
  type Plane,
  type WebGLProgramParametersWithUniforms,
} from "three";

import type { StageFinish } from "../definition.ts";

/** A finish without a colour keeps the model's own and changes only the surface. */
export const STANDARD_FINISHES: Readonly<Record<string, StageFinish>> = {
  metal: { roughness: 0.32, metalness: 0.9 },
  steel: { color: "#b9bec4", roughness: 0.3, metalness: 0.95 },
  aluminium: { color: "#cfd2d6", roughness: 0.38, metalness: 0.85 },
  "anodised-black": { color: "#17181a", roughness: 0.42, metalness: 0.55 },
  gold: { color: "#d9b45a", roughness: 0.28, metalness: 0.95 },
  solder: { color: "#c5c8cb", roughness: 0.34, metalness: 0.85 },
  "mask-green": { color: "#0d4a32", roughness: 0.36, metalness: 0.05, clearcoat: 0.5, opacity: 1 },
  "mask-black": { color: "#141618", roughness: 0.4, metalness: 0.05, clearcoat: 0.4, opacity: 1 },
  "mask-blue": { color: "#123f78", roughness: 0.36, metalness: 0.05, clearcoat: 0.5, opacity: 1 },
  "mask-white": { color: "#e9ebea", roughness: 0.42, metalness: 0, clearcoat: 0.4, opacity: 1 },
  silkscreen: { color: "#f3f3ee", roughness: 0.8, metalness: 0, opacity: 1 },
  fr4: { color: "#a69a63", roughness: 0.75, metalness: 0 },
  plastic: { roughness: 0.5, metalness: 0 },
  "plastic-black": { color: "#1c1d20", roughness: 0.48, metalness: 0 },
  rubber: { roughness: 0.92, metalness: 0 },
  filament: { roughness: 0.74, metalness: 0.02 },
  acrylic: { roughness: 0.06, metalness: 0, transmission: 0.92, clearcoat: 0.2 },
};

export type Look = "normal" | "hover" | "selected" | "ghost" | "technical" | "xray";

const HATCH = /* glsl */`
	if ( ! gl_FrontFacing ) {
		float zcdStripe = smoothstep( 0.62, 0.72, abs( fract( ( gl_FragCoord.x + gl_FragCoord.y ) / zcdHatch ) - 0.5 ) * 2.0 );
		vec3 zcdCut = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( 0.333 ) ) ), 0.25 ) * 0.75 + 0.1;
		gl_FragColor = vec4( mix( zcdCut, zcdCut * 0.45, zcdStripe * 0.6 ), 1.0 );
	}
`;

const RIM = /* glsl */`
	gl_FragColor.a *= mix( 0.35, 2.6, pow( 1.0 - abs( dot( normalize( normal ), normalize( vViewPosition ) ) ), 2.0 ) );
`;

/** Insert after lighting, before tone mapping. */
function inject(material: Material, key: string, code: string, uniforms: Record<string, { value: number }> = {}): void {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    const declared = Object.keys(uniforms).map((name) => `uniform float ${name};\n`).join("");
    shader.fragmentShader = declared + shader.fragmentShader.replace("#include <tonemapping_fragment>", `${code}\n#include <tonemapping_fragment>`);
  };
  material.customProgramCacheKey = () => key;
}

function standardMaterial(source: Material): MeshStandardMaterial {
  if ((source as MeshStandardMaterial).isMeshStandardMaterial === true) return source as MeshStandardMaterial;
  // WRL materials are Phong and say nothing about metal. Bright neutral greys in
  // package models are almost always plated pins.
  const phong = source as MeshPhongMaterial;
  const color = phong.color ?? new Color("#8b9096");
  const { r, g, b } = color;
  const metallic = Math.max(r, g, b) - Math.min(r, g, b) < 0.12 && (r + g + b) / 3 > 0.35;
  const material = new MeshStandardMaterial({
    name: source.name,
    color,
    map: phong.map ?? null,
    vertexColors: source.vertexColors,
    roughness: metallic ? 0.34 : 0.6,
    metalness: metallic ? 0.75 : 0.04,
    opacity: source.opacity,
    transparent: source.opacity < 1,
    side: source.side,
  });
  source.dispose();
  return material;
}

type EdgeMaterials = { readonly plain: LineBasicMaterial; readonly ghost: LineBasicMaterial; readonly accent: LineBasicMaterial };

function edgeMaterials(clippingPlanes: Plane[] | null): EdgeMaterials {
  return {
    plain: new LineBasicMaterial({ transparent: true, opacity: 0.55, clippingPlanes }),
    ghost: new LineBasicMaterial({ transparent: true, opacity: 0.16, depthWrite: false, clippingPlanes }),
    accent: new LineBasicMaterial({ transparent: true, depthTest: false, clippingPlanes }),
  };
}

/**
 * Owns every material on the stage. Pieces share base materials, and each look
 * is derived once per base, so switching a display mode allocates nothing after
 * its first use.
 */
export class MaterialLibrary {
  readonly cutPlanes: Plane[] = [];
  readonly hatch = { value: 9 };
  readonly cutEdges = edgeMaterials(this.cutPlanes);
  /** For parts that a section leaves whole. */
  readonly wholeEdges = edgeMaterials(null);
  private readonly accent = new Color("#2f7de1");
  private readonly bases = new Map<string, MeshStandardMaterial>();
  private readonly looks = new Map<string, Material>();
  private readonly finishes: Readonly<Record<string, StageFinish>>;

  constructor(finishes: Readonly<Record<string, StageFinish>> = {}) {
    this.finishes = { ...STANDARD_FINISHES, ...finishes };
  }

  base(source: Material, finishName: string | undefined): MeshStandardMaterial {
    const key = `${source.uuid}|${finishName ?? ""}`;
    const known = this.bases.get(key);
    if (known !== undefined) return known;
    let material = standardMaterial(source);
    const finish = finishName === undefined ? undefined : this.finishes[finishName];
    if (finishName !== undefined && finish === undefined) throw new Error(`Unknown finish "${finishName}"`);
    if (finish !== undefined) {
      const physical = new MeshPhysicalMaterial({
        name: material.name,
        color: finish.color ?? material.color,
        map: material.map,
        vertexColors: material.vertexColors,
        side: material.side,
        roughness: finish.roughness ?? material.roughness,
        metalness: finish.metalness ?? material.metalness,
        clearcoat: finish.clearcoat ?? 0,
        clearcoatRoughness: 0.25,
        opacity: finish.opacity ?? material.opacity,
        alphaTest: material.alphaTest,
        alphaMap: material.alphaMap,
        normalMap: material.normalMap,
        normalScale: material.normalScale,
        aoMap: material.aoMap,
        aoMapIntensity: material.aoMapIntensity,
        emissive: material.emissive,
        emissiveIntensity: material.emissiveIntensity,
        emissiveMap: material.emissiveMap,
        // These maps multiply the value, so a finish that sets it replaces them.
        roughnessMap: finish.roughness === undefined ? material.roughnessMap : null,
        metalnessMap: finish.metalness === undefined ? material.metalnessMap : null,
      });
      if (finish.transmission !== undefined) {
        Object.assign(physical, { transmission: finish.transmission, thickness: 6, ior: 1.49, opacity: 1 });
        physical.attenuationColor.copy(physical.color);
        physical.attenuationDistance = 40;
      }
      // A texture can be see-through at opacity 1, as a printed logo is.
      physical.transparent = physical.opacity < 1 || (finish.opacity === undefined && finish.transmission === undefined && material.transparent);
      material = physical;
    }
    if (material.transparent) material.depthWrite = false;
    this.bases.set(key, material);
    return material;
  }

  get(base: MeshStandardMaterial, look: Look, cut: boolean): Material {
    if (look === "normal" && !cut) return base;
    // Faint looks carry no colour of their own worth a material per base.
    const shared = look === "technical" || look === "xray" || look === "ghost";
    const key = `${shared ? "" : base.uuid}|${look}|${cut}`;
    const known = this.looks.get(key);
    if (known !== undefined) return known;
    const material = this.derive(base, look);
    if (cut) {
      material.clippingPlanes = this.cutPlanes;
      material.clipShadows = true;
      if (look !== "ghost" && look !== "xray") {
        // Seen through the cut, back faces are the inside of a solid: paint
        // them as a flat hatched face instead of building cap geometry.
        material.side = DoubleSide;
        inject(material, `zcd-hatch`, HATCH, { zcdHatch: this.hatch });
      }
    }
    this.looks.set(key, material);
    return material;
  }

  private derive(base: MeshStandardMaterial, look: Look): Material {
    if (look === "technical") {
      return new MeshStandardMaterial({ color: "#f1f1ee", roughness: 0.95, metalness: 0, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    }
    if (look === "ghost" || look === "xray") {
      const material = new MeshStandardMaterial({
        color: look === "ghost" ? "#8d97a5" : "#6f9fd8",
        roughness: 1,
        metalness: 0,
        transparent: true,
        opacity: look === "ghost" ? 0.09 : 0.2,
        depthWrite: false,
      });
      inject(material, "zcd-rim", RIM);
      return material;
    }
    const material = base.clone();
    if (look !== "normal") {
      material.emissive.copy(this.accent);
      material.emissiveIntensity = look === "selected" ? 0.16 : 0.08;
    }
    return material;
  }

  setTone(tone: "light" | "dark"): void {
    for (const { plain, ghost, accent } of [this.cutEdges, this.wholeEdges]) {
      plain.color.set(tone === "light" ? "#1b1f24" : "#d5dbe3");
      plain.opacity = tone === "light" ? 0.6 : 0.38;
      ghost.color.set(tone === "light" ? "#39424e" : "#cdd6e2");
      accent.color.copy(this.accent);
    }
  }

  dispose(): void {
    for (const material of this.looks.values()) material.dispose();
    for (const material of this.bases.values()) {
      for (const value of Object.values(material)) if ((value as { isTexture?: boolean } | null)?.isTexture === true) (value as { dispose(): void }).dispose();
      material.dispose();
    }
    for (const edges of [this.cutEdges, this.wholeEdges]) for (const material of Object.values(edges)) material.dispose();
  }
}
