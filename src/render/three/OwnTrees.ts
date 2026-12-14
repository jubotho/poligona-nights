import * as THREE from 'three';
import { M } from '../../core/math';
import { GOOGLE_3D } from '../../data/google3d';
import { OWN_TREES } from '../../data/trees';
import type { Building, Road } from '../../world/OsmParser';
import type { Crown, WorldMap } from '../../world/WorldMap';
import type { GoogleTiles3D } from './GoogleTiles3D';
import type { TerrainMap } from './TerrainMap';
import { buildTreeMeshes } from './treeModels';
import { makeCanvas } from './util';

/** Our trees in place of Google's photographed ones, unless the page says `?trees=google`. */
export function wantsOwnTrees(): boolean {
  return typeof location === 'undefined' || new URLSearchParams(location.search).get('trees') !== 'google';
}

/** Texels across the cut-out mask (it spans GOOGLE_3D.terrain.size metres). */
const MASK = 1024;
/** Metres the player moves before the trees round them are picked again. */
const MOVE = 30;
/** Metres the ground under a tree must change by before the tree moves (finer tiles coming in). */
const HOLD = 0.35;
/** Metres our ground reaches past the cut. */
const PATCH_REACH = 1.5;

/** Added to the tiles' shaders: inside a cut-out crown, nothing above the ground is drawn. */
const CLIP_PARS = /* glsl */ `
uniform sampler2D uTreeMask;
uniform sampler2D uTreeGround;
uniform vec2 uTreeMaskC;
uniform vec2 uTreeGroundC;
uniform float uTreeSize;
uniform float uTreeShift;
varying vec3 vTreeWorld;
`;
const CLIP = /* glsl */ `
  {
    vec2 mu = vec2(vTreeWorld.x - uTreeMaskC.x, uTreeMaskC.y - vTreeWorld.z) / uTreeSize + 0.5;
    if (mu.x > 0.0 && mu.y > 0.0 && mu.x < 1.0 && mu.y < 1.0 && texture2D(uTreeMask, mu).a > 0.5) {
      vec2 gu = vec2(vTreeWorld.x - uTreeGroundC.x, uTreeGroundC.y - vTreeWorld.z) / uTreeSize + 0.5;
      if (vTreeWorld.y - uTreeShift > texture2D(uTreeGround, gu).r - 1.0) discard;
    }
  }
`;

/** The ground laid where a photographed tree was cut out: the mask's colour on the real ground. */
const PATCH_VERT = /* glsl */ `
uniform sampler2D uTreeGround;
uniform vec2 uTreeGroundC;
uniform vec2 uTreeMaskC;
uniform float uTreeSize;
varying vec2 vMaskUv;
varying vec2 vWorldXZ;
#include <fog_pars_vertex>
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorldXZ = w.xz;
  // the ground map is in the city's frame; the city (and this group with it) is shifted by modelMatrix[3].y
  w.y = texture2D(uTreeGround, vec2(w.x - uTreeGroundC.x, uTreeGroundC.y - w.z) / uTreeSize + 0.5).r + modelMatrix[3].y + 0.08;
  vMaskUv = vec2(w.x - uTreeMaskC.x, uTreeMaskC.y - w.z) / uTreeSize + 0.5;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const PATCH_FRAG = /* glsl */ `
uniform sampler2D uTreeMask;
uniform float uTreeSize;
varying vec2 vMaskUv;
varying vec2 vWorldXZ;
#include <fog_pars_fragment>
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  // a little wider than the cut: seen low across the edge, the real ground may stand higher than ours
  float d = ${PATCH_REACH.toFixed(1)} / uTreeSize;
  vec4 c = texture2D(uTreeMask, vMaskUv);
  vec4 s = c * c.a;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i == 0 ? d : i == 1 ? -d : 0.0, i == 2 ? d : i == 3 ? -d : 0.0);
    vec4 e = texture2D(uTreeMask, vMaskUv + o);
    s += e * e.a;
  }
  if (s.a < 0.5) discard;
  c.rgb = s.rgb / s.a;
  // trodden earth and grass, not a flat colour
  float n = noise(vWorldXZ * 0.35) * 0.55 + noise(vWorldXZ * 1.7) * 0.3 + noise(vWorldXZ * 6.0) * 0.15;
  gl_FragColor = vec4(c.rgb * (0.78 + 0.42 * n), 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/**
 * Round the player, every crown found in the aerial photos is cut out of Google's city
 * (walls are never cut), the ground under it is laid again (earth, or street where an
 * OSM road runs), and a tree of ours stands there: trunk and leafy crown, the size of
 * the real one. Farther away the photographed trees stay. Looks: src/data/trees.ts.
 */
export class OwnTrees {
  readonly group = new THREE.Group();
  private readonly size = GOOGLE_3D.terrain.size;
  private readonly mask: CanvasRenderingContext2D;
  private readonly maskTex: THREE.CanvasTexture;
  private readonly groundTex: THREE.DataTexture;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly trunks: THREE.InstancedMesh;
  private readonly crowns: THREE.InstancedMesh;
  private readonly patch: THREE.Mesh;
  private picked: Crown[] = [];
  /** Where each picked tree stands (city frame): it only moves when the ground really changed. */
  private heights = new Map<Crown, number>();
  private at: { x: number; z: number } | null = null;
  private tmpC: Crown[] = [];
  private tmpB: Building[] = [];
  private tmpR: Road[] = [];
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v3 = new THREE.Vector3();
  private s3 = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private colors = OWN_TREES.leaves.map((c) => new THREE.Color(c));

  private readonly terrain: TerrainMap;

  constructor(private readonly google: GoogleTiles3D) {
    this.terrain = google.terrain;
    const cv = makeCanvas(MASK, MASK);
    this.mask = cv.getContext('2d')!;
    this.maskTex = new THREE.CanvasTexture(cv);
    this.maskTex.flipY = false;
    this.maskTex.colorSpace = THREE.SRGBColorSpace;
    const n = GOOGLE_3D.terrain.texels;
    this.groundTex = new THREE.DataTexture(new Uint16Array(n * n), n, n, THREE.RedFormat, THREE.HalfFloatType);
    this.groundTex.minFilter = this.groundTex.magFilter = THREE.LinearFilter;
    this.uniforms = {
      uTreeMask: { value: this.maskTex },
      uTreeGround: { value: this.groundTex },
      uTreeMaskC: { value: new THREE.Vector2(0, -1e6) },
      uTreeGroundC: { value: new THREE.Vector2() },
      uTreeSize: { value: this.size },
      uTreeShift: { value: 0 },
    };
    google.onTileMaterial = (m) => this.clip(m);
    this.terrain.onMap = (h, cx, cz, world) => this.onMap(h, cx, cz, world);

    ({ trunks: this.trunks, crowns: this.crowns } = buildTreeMeshes(OWN_TREES.max));
    this.patch = new THREE.Mesh(
      new THREE.PlaneGeometry(this.size, this.size, 160, 160).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.uniforms },
        vertexShader: PATCH_VERT,
        fragmentShader: PATCH_FRAG,
        fog: true,
      }),
    );
    for (const m of [this.trunks, this.crowns, this.patch]) m.frustumCulled = false;
    this.group.add(this.patch, this.trunks, this.crowns);
  }

  /** Per frame: the trees go up and down with the city, which is shifted to keep the street at y = 0. */
  sync(): void {
    const shift = this.google.group.position.y;
    this.group.position.y = shift;
    this.uniforms.uTreeShift!.value = shift;
  }

  /** Every material of Google's city learns to leave out the cut-out crowns. */
  private clip(m: THREE.Material): void {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('void main() {', 'varying vec3 vTreeWorld;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vTreeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', `${CLIP_PARS}\nvoid main() {${CLIP}`);
    };
    m.customProgramCacheKey = () => 'own-trees';
  }

  /** A new ground map: lay it out for the shaders, and pick the trees again when the player has moved. */
  private onMap(h: Float32Array, cx: number, cz: number, world: WorldMap): void {
    const d = this.groundTex.image.data as Uint16Array;
    for (let k = 0; k < h.length; k++) d[k] = THREE.DataUtils.toHalfFloat(h[k]!);
    this.groundTex.needsUpdate = true;
    (this.uniforms.uTreeGroundC!.value as THREE.Vector2).set(cx, cz);
    if (!this.at || Math.hypot(cx - this.at.x, cz - this.at.z) > MOVE) {
      this.at = { x: cx, z: cz };
      this.pick(cx, cz, world);
      this.drawMask(cx, cz, world);
      (this.uniforms.uTreeMaskC!.value as THREE.Vector2).set(cx, cz);
      this.patch.position.set(cx, 0, cz);
    }
    this.place();
  }

  /** The crowns in the square round (cx, cz), nearest first, none on a roof. */
  private pick(cx: number, cz: number, world: WorldMap): void {
    const half = (this.size / 2) * M;
    const list = world.crownGrid.query(cx * M - half, cz * M - half, cx * M + half, cz * M + half, (this.tmpC.length = 0, this.tmpC));
    const d2 = (t: Crown): number => (t.x - cx * M) ** 2 + (t.y - cz * M) ** 2;
    this.picked = list
      .filter((t) => Math.abs(t.x - cx * M) < half && Math.abs(t.y - cz * M) < half && !world.isInsideBuilding(t.x, t.y))
      .sort((a, b) => d2(a) - d2(b))
      .slice(0, OWN_TREES.max);
    const kept = new Map<Crown, number>();
    for (const t of this.picked) {
      const h = this.heights.get(t);
      if (h !== undefined) kept.set(t, h);
    }
    this.heights = kept;
  }

  /** What is cut out: the picked crowns, with streets painted where they run, minus the walls. */
  private drawMask(cx: number, cz: number, world: WorldMap): void {
    const c = this.mask;
    const size = this.size;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, MASK, MASK);
    // world px → texel (column, row); rows run from the south edge, like the ground map
    const k = MASK / (size * M);
    c.setTransform(k, 0, 0, -k, -(cx - size / 2) * (MASK / size), (cz + size / 2) * (MASK / size));
    c.fillStyle = OWN_TREES.ground.soil;
    c.beginPath();
    for (const t of this.picked) {
      const r = (t.r + OWN_TREES.cutMargin) * M;
      c.moveTo(t.x + r, t.y);
      c.arc(t.x, t.y, r, 0, Math.PI * 2);
    }
    c.fill();
    const half = (size / 2) * M;
    const [x0, y0, x1, y1] = [cx * M - half, cz * M - half, cx * M + half, cz * M + half];
    c.globalCompositeOperation = 'source-atop';
    c.strokeStyle = OWN_TREES.ground.street;
    c.lineCap = c.lineJoin = 'round';
    for (const r of world.roadGrid.query(x0, y0, x1, y1, (this.tmpR.length = 0, this.tmpR))) {
      c.lineWidth = r.width;
      c.beginPath();
      r.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.stroke();
    }
    c.globalCompositeOperation = 'destination-out';
    c.lineWidth = OWN_TREES.wallGap * 2 * M;
    for (const b of world.buildingGrid.query(x0, y0, x1, y1, (this.tmpB.length = 0, this.tmpB))) {
      c.beginPath();
      b.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    this.maskTex.needsUpdate = true;
  }

  /** Every picked tree on the latest ground. */
  private place(): void {
    const tr = OWN_TREES.trunk;
    const [lo, hi] = OWN_TREES.crownTall;
    let i = 0;
    for (const t of this.picked) {
      const x = t.x / M,
        z = t.y / M;
      // the same look for the same tree on every load
      const h1 = fract(Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453),
        h2 = fract(h1 * 91.7),
        h3 = fract(h1 * 317.3);
      const now = this.terrain.heightAt(x, z);
      let gy = this.heights.get(t);
      if (gy === undefined || Math.abs(now - gy) > HOLD) this.heights.set(t, (gy = now));
      const r = t.r;
      const trunkH = tr.base + tr.perRadius * r,
        tw = tr.width + tr.widthPerRadius * r;
      const tall = lo + (hi - lo) * h2;
      this.q.setFromAxisAngle(this.up, h1 * Math.PI * 2);
      // the trunk reaches a little into the ground, which may settle a few centimetres
      this.m4.compose(this.v3.set(x, gy - 0.5, z), this.q, this.s3.set(tw, trunkH + 0.5 + r * tall * 0.6, tw));
      this.trunks.setMatrixAt(i, this.m4);
      this.m4.compose(this.v3.set(x, gy + trunkH + r * tall, z), this.q, this.s3.set(r, r * tall, r));
      this.crowns.setMatrixAt(i, this.m4);
      this.crowns.setColorAt(i, this.colors[Math.floor(h3 * this.colors.length)]!);
      i++;
    }
    this.trunks.count = this.crowns.count = i;
    this.trunks.instanceMatrix.needsUpdate = this.crowns.instanceMatrix.needsUpdate = true;
    if (this.crowns.instanceColor) this.crowns.instanceColor.needsUpdate = true;
  }
}

const fract = (v: number): number => v - Math.floor(v);
