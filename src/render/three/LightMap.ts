import * as THREE from 'three';

/**
 * GLSL for a shader that reads a light map (the city's): where a point of the scene falls
 * in a map, and how much of the map's light is kept there.
 */
export const LIGHT_MAP_GLSL = /* glsl */ `
vec2 lightMapUv(vec4 box, vec3 p) {
  return (p.xz - box.xy) * box.z;
}
// 0 at the map's edge and outside it, 1 well inside: its light fades out where the map ends
float lightMapEdge(vec2 uv) {
  vec2 e = min(uv, 1.0 - uv);
  return smoothstep(0.0, 0.05, min(e.x, e.y));
}
`;

/** GLSL for the vertex shader that draws one light into a map: `toLightMap(xz)`, a point of the scene (metres) as the map's own; `uBox.w` is the height that the lights' heights are told from. */
export const LIGHT_MAP_VERTEX = /* glsl */ `
uniform vec4 uBox;
vec4 toLightMap(vec2 xz) {
  return vec4((xz - uBox.xy) * uBox.z * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** GLSL for its fragment shader: `lightMapSums(sums)`, what one light adds to the map's three sums. */
export const LIGHT_MAP_FRAGMENT = /* glsl */ `
uniform vec3 uKeep;
vec4 lightMapSums(vec3 sums) {
  return vec4(sums * uKeep, 1.0);
}
`;

export interface LightMapSpec {
  /** Metres round the camera the map covers (its half side), in texels of `cell` metres. */
  reach: number;
  cell: number;
  /** Lights drawn at most. */
  most: number;
  /** What a light is told by: each attribute's name and how many numbers it is. */
  attributes: Record<string, number>;
  /**
   * The shaders that draw one light into the map, added to the others: over a square of
   * ±1 (`position.xy`), placed with `toLightMap`, its sums written with `lightMapSums`.
   */
  vertexShader: string;
  fragmentShader: string;
  uniforms?: Record<string, { value: unknown }>;
  /**
   * A device that cannot draw into half floats keeps the sums in bytes, each multiplied
   * by this to fit under one (0: that sum is left out, and reads as nothing).
   */
  bytes: [number, number, number];
}

/**
 * The light of many lights round the camera, as a picture of the ground seen from above
 * that the city's shader reads: each light is drawn into it once, added to the others, and
 * lighting a point of the city is then one lookup, however many lights there are. Walking
 * through the lights for every pixel of the city was, by night, most of the graphics' work.
 *
 * A map keeps three sums a texel, which its shaders choose (how strong, and what the
 * reader needs to tell the height from: a map is flat, the city is not). What reads it
 * (`LIGHT_MAP_GLSL`) gets them through `uniforms`: the texture, the box (corner x and z,
 * one over the side, the height that heights are told from) and what to multiply a texel by.
 */
export class LightMap {
  readonly map: { value: THREE.Texture | null } = { value: null };
  readonly box = { value: new THREE.Vector4(0, 0, 1, 0) };
  readonly scale = { value: new THREE.Vector3(1, 1, 1) };
  /** Lights in the map now. */
  count = 0;
  /** Times the map has been drawn. */
  draws = 0;
  private readonly size: number;
  private readonly keep = { value: new THREE.Vector3(1, 1, 1) };
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly told = new Map<string, THREE.InstancedBufferAttribute>();
  private readonly was = new THREE.Color();
  /** The lights or the square changed since the map was drawn. */
  private stale = false;

  constructor(private readonly spec: LightMapSpec) {
    this.size = Math.round((spec.reach * 2) / spec.cell);
    this.box.value.z = 1 / (this.size * spec.cell);
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    for (const [name, n] of Object.entries(spec.attributes)) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(spec.most * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
      this.told.set(name, a);
    }
    this.geometry.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...spec.uniforms, uBox: this.box, uKeep: this.keep },
      vertexShader: spec.vertexShader,
      fragmentShader: spec.fragmentShader,
      // the lights add up
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  /** How many lights the map can hold. */
  get most(): number {
    return this.spec.most;
  }

  /** The numbers of an attribute, light after light: written before `show`. */
  array(name: string): Float32Array {
    return this.told.get(name)!.array as Float32Array;
  }

  /** Puts the map round (x, z), metres: by whole texels, so a light does not shimmer as the camera goes. */
  centre(x: number, z: number): void {
    const { reach, cell } = this.spec;
    this.box.value.x = Math.round((x - reach) / cell) * cell;
    this.box.value.y = Math.round((z - reach) / cell) * cell;
  }

  /** Whether a light that reaches `r` metres round (x, z) falls in the map where it is now. */
  reaches(x: number, z: number, r: number): boolean {
    const b = this.box.value,
      side = this.size * this.spec.cell;
    return x >= b.x - r && x <= b.x + side + r && z >= b.y - r && z <= b.y + side + r;
  }

  /** The first `count` lights of the arrays light the city from the next `draw`; `base` is the height that theirs are told from (near them: small numbers keep their inches). */
  show(count: number, base: number): void {
    this.count = this.geometry.instanceCount = Math.min(count, this.spec.most);
    for (const a of this.told.values()) a.needsUpdate = true;
    this.box.value.w = base;
    this.stale = true;
  }

  /** Draws the map if its lights changed: before the scene that reads it is drawn. */
  draw(renderer: THREE.WebGLRenderer): void {
    if (!this.stale) return;
    this.stale = false;
    this.draws++;
    this.target ??= this.make(renderer);
    const target = renderer.getRenderTarget(),
      alpha = renderer.getClearAlpha(),
      auto = renderer.autoClear;
    renderer.getClearColor(this.was);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
    renderer.setClearColor(this.was, alpha);
    renderer.setRenderTarget(target);
  }

  /** Sums go past one and heights have a sign: half floats, read between texels; bytes where the device cannot draw into those. */
  private make(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const precise = renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float');
    const target = new THREE.WebGLRenderTarget(this.size, this.size, {
      type: precise ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: false,
    });
    if (!precise) {
      const [r, g, b] = this.spec.bytes;
      this.keep.value.set(r, g, b);
      this.scale.value.set(r ? 1 / r : 0, g ? 1 / g : 0, b ? 1 / b : 0);
    }
    this.map.value = target.texture;
    return target;
  }

  dispose(): void {
    this.target?.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
