import * as THREE from 'three';
import { M } from '../../core/math';
import { GOOGLE_3D } from '../../data/google3d';
import { OWN_TREES } from '../../data/trees';
import type { Building } from '../../world/OsmParser';
import type { Crown, WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';
import type { GoogleTiles3D } from './GoogleTiles3D';
import { GroundGrid } from './GroundGrid';
import { GroundPhoto } from './GroundPhoto';
import type { HeightImage, TerrainMap } from './TerrainMap';
import { growTrees } from './treeCut';
import { buildTreeMeshes } from './treeModels';
import { makeCanvas } from './util';

/**
 * Which trees the city has: ours in place of Google's photographed ones (the default),
 * Google's (`?trees=google`), or none at all (`?trees=none`: cut out, nothing drawn).
 */
export type TreeMode = 'ours' | 'google' | 'none';
export function treeMode(): TreeMode {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('trees');
  return v === 'google' || v === 'none' ? v : 'ours';
}

/** Texels across the height image (TerrainMap), and across the walls map and the ground photo: all span GOOGLE_3D.terrain.size metres. */
const N = GOOGLE_3D.terrain.texels;
const FINE = 1024;
/** Metres our ground reaches past the cut. */
const PATCH_REACH = 1.5;
/** Milliseconds between tries to paint the ground photo while its tiles come in. */
const REPAINT = 1000;

/**
 * Added to the tiles' shaders: where a photographed tree stands, and not by a wall, nothing
 * above the ground is drawn. All maps share the height image's square round uTreeC.
 */
const CLIP_PARS = /* glsl */ `
uniform sampler2D uTreeCut;
uniform sampler2D uTreeKeep;
uniform sampler2D uTreeGround;
uniform vec2 uTreeC;
uniform float uTreeSize;
uniform float uTreeAbove;
varying vec3 vTreeWorld;
`;
const CLIP = /* glsl */ `
  {
    vec2 tu = vec2(vTreeWorld.x - uTreeC.x, uTreeC.y - vTreeWorld.z) / uTreeSize + 0.5;
    if (tu.x > 0.0 && tu.y > 0.0 && tu.x < 1.0 && tu.y < 1.0 && texture2D(uTreeCut, tu).r > 0.5 && texture2D(uTreeKeep, tu).a < 0.5
        && vTreeWorld.y > texture2D(uTreeGround, tu).r + uTreeAbove) discard;
  }
`;

/** The ground laid where a photographed tree was cut out. */
const PATCH_VERT = /* glsl */ `
uniform sampler2D uTreeGround;
uniform vec2 uTreeC;
uniform float uTreeSize;
varying vec2 vUv;
varying vec2 vWorldXZ;
#include <fog_pars_vertex>
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorldXZ = w.xz;
  vUv = vec2(w.x - uTreeC.x, uTreeC.y - w.z) / uTreeSize + 0.5;
  // just under the photographed ground: it only shows where the photographed tree left a hole
  w.y = texture2D(uTreeGround, vUv).r - 0.12;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const PATCH_FRAG = /* glsl */ `
uniform sampler2D uTreeCut;
uniform sampler2D uTreeColor;
uniform float uTreeNoise;
uniform float uTreeSize;
varying vec2 vUv;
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
  float c = max(texture2D(uTreeCut, vUv).r,
    max(max(texture2D(uTreeCut, vUv + vec2(d, 0.0)).r, texture2D(uTreeCut, vUv - vec2(d, 0.0)).r),
        max(texture2D(uTreeCut, vUv + vec2(0.0, d)).r, texture2D(uTreeCut, vUv - vec2(0.0, d)).r)));
  if (c < 0.5) discard;
  // trodden earth and grass, not a flat colour
  float n = noise(vWorldXZ * 0.35) * 0.55 + noise(vWorldXZ * 1.7) * 0.3 + noise(vWorldXZ * 6.0) * 0.15;
  gl_FragColor = vec4(texture2D(uTreeColor, vUv).rgb * mix(1.0, 0.78 + 0.42 * n, uTreeNoise), 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/**
 * Round the player, Google's photographed trees are cut out of the city and drawn again
 * as ours (or not at all). Where a tree stands is found in the height image of the city
 * seen from above (TerrainMap), grown from the crowns found in the aerial photos over
 * whatever stands tall there (treeCut.ts), and kept once seen like the ground. Walls are
 * never cut: Google's buildings are hollow, and a cut balcony would show through the
 * whole block. The ground under a cut tree is the aerial photo round it (GroundPhoto),
 * laid on the real ground. Farther away the photographed trees stay. Looks:
 * src/data/trees.ts.
 */
export class OwnTrees {
  readonly group = new THREE.Group();
  private readonly size = GOOGLE_3D.terrain.size;
  private readonly terrain: TerrainMap;
  /** Alpha where walls stand (with OWN_TREES.wallGap round them): never cut. */
  private readonly keep: CanvasRenderingContext2D;
  private readonly keepTex: THREE.CanvasTexture;
  private readonly photo: GroundPhoto;
  private readonly photoTex: THREE.CanvasTexture;
  private readonly groundTex: THREE.DataTexture;
  private readonly cutTex: THREE.DataTexture;
  /** Where photographed trees stand (1), kept once measured like the ground. */
  private readonly cuts: GroundGrid;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly trunks: THREE.InstancedMesh;
  private readonly crowns: THREE.InstancedMesh;
  private picked: Crown[] = [];
  private at: { x: number; z: number } | null = null;
  /** Per height-image texel: a wall stands there / a photo crown covers it. */
  private readonly blocked = new Uint8Array(N * N);
  private readonly seeds = new Uint8Array(N * N);
  private readonly above = new Float32Array(N * N);
  private readonly flags = new Float32Array(N * N);
  private readonly flagErr = new Float32Array(N * N);
  private readonly win = new Float32Array(N * N);
  private photoDue = Infinity;
  private tmpC: Crown[] = [];
  private tmpB: Building[] = [];
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v3 = new THREE.Vector3();
  private s3 = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private colors = OWN_TREES.leaves.map((c) => new THREE.Color(c));

  constructor(
    google: GoogleTiles3D,
    imagery: ImageryLayer | null,
    /** Draw our trees where Google's are cut out (`none`: leave the ground bare). */
    private readonly draw: boolean,
  ) {
    this.terrain = google.terrain;
    const n = N;
    this.cuts = new GroundGrid(this.size / n);
    this.keep = makeCanvas(FINE, FINE).getContext('2d', { willReadFrequently: true })!;
    this.keepTex = new THREE.CanvasTexture(this.keep.canvas);
    this.keepTex.generateMipmaps = false;
    this.keepTex.minFilter = THREE.LinearFilter;
    this.photo = new GroundPhoto(imagery, FINE);
    this.photoTex = new THREE.CanvasTexture(this.photo.canvas);
    this.photoTex.colorSpace = THREE.SRGBColorSpace;
    this.groundTex = new THREE.DataTexture(new Uint16Array(n * n), n, n, THREE.RedFormat, THREE.HalfFloatType);
    this.cutTex = new THREE.DataTexture(new Uint8Array(n * n), n, n, THREE.RedFormat, THREE.UnsignedByteType);
    for (const t of [this.keepTex, this.photoTex, this.groundTex, this.cutTex]) {
      t.flipY = false;
      t.magFilter = THREE.LinearFilter;
    }
    this.groundTex.minFilter = this.cutTex.minFilter = THREE.LinearFilter;
    this.uniforms = {
      uTreeCut: { value: this.cutTex },
      uTreeKeep: { value: this.keepTex },
      uTreeGround: { value: this.groundTex },
      uTreeColor: { value: this.photoTex },
      // the photo, filled in under the crowns, is smooth there: a little grain keeps it from looking like plastic
      uTreeNoise: { value: this.photo.photo ? 0.35 : 1 },
      uTreeAbove: { value: this.photo.photo ? OWN_TREES.cutAbove.photo : OWN_TREES.cutAbove.plain },
      // nothing is cut until the first height image
      uTreeC: { value: new THREE.Vector2(0, -1e6) },
      uTreeSize: { value: this.size },
    };
    google.onTileMaterial = (m) => this.clip(m);
    this.terrain.onMap = (img, world) => this.onMap(img, world);

    ({ trunks: this.trunks, crowns: this.crowns } = buildTreeMeshes(OWN_TREES.max));
    const patch = new THREE.Mesh(
      new THREE.PlaneGeometry(this.size, this.size, 160, 160).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.uniforms },
        vertexShader: PATCH_VERT,
        fragmentShader: PATCH_FRAG,
        fog: true,
      }),
    );
    for (const m of [this.trunks, this.crowns, patch]) m.frustumCulled = false;
    this.group.add(patch);
    if (draw) this.group.add(this.trunks, this.crowns);
  }

  /**
   * Every material of Google's city learns to leave out the cut-out trees. Its buildings
   * are hollow shells: where a tree grew into a wall, the cut opens it, and the inside
   * of the far walls is drawn too so the block never shows through.
   */
  private clip(m: THREE.Material): void {
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('void main() {', 'varying vec3 vTreeWorld;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vTreeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', `${CLIP_PARS}\nvoid main() {${CLIP}`);
    };
    m.customProgramCacheKey = () => 'own-trees';
  }

  /** A new height image: the ground and the trees in it; walls, crowns and the ground photo when it has moved. */
  private onMap(img: HeightImage, world: WorldMap): void {
    const { cx, cz } = img;
    if (!this.at || this.at.x !== cx || this.at.z !== cz) {
      this.at = { x: cx, z: cz };
      this.pick(cx, cz, world);
      this.drawWalls(cx, cz, world, img.n);
      this.seed(cx, cz, img.n);
      this.photoDue = 0;
      (this.uniforms.uTreeC!.value as THREE.Vector2).set(cx, cz);
    }
    const d = this.groundTex.image.data as Uint16Array;
    for (let k = 0; k < img.ground.length; k++) d[k] = THREE.DataUtils.toHalfFloat(img.ground[k]!);
    this.groundTex.needsUpdate = true;
    this.findTrees(img);
    const now = performance.now();
    if (now >= this.photoDue) {
      this.photoDue = this.photo.paint(world, this.picked, cx, cz, this.size) ? Infinity : now + REPAINT;
      this.photoTex.needsUpdate = true;
    }
    if (this.draw) this.place();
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
  }

  /** Walls and the gap round them, sharp for the shaders and at the height image's texels for finding trees. */
  private drawWalls(cx: number, cz: number, world: WorldMap, n: number): void {
    const c = this.keep;
    const size = this.size;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, FINE, FINE);
    // world px → texel (column, row); rows run from the south edge, like the height image
    const k = FINE / (size * M);
    c.setTransform(k, 0, 0, -k, -(cx - size / 2) * (FINE / size), (cz + size / 2) * (FINE / size));
    c.fillStyle = c.strokeStyle = '#000';
    c.lineWidth = OWN_TREES.wallGap * 2 * M;
    c.lineJoin = 'round';
    const half = (size / 2) * M;
    for (const b of world.buildingGrid.query(cx * M - half, cz * M - half, cx * M + half, cz * M + half, (this.tmpB.length = 0, this.tmpB))) {
      c.beginPath();
      b.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.closePath();
      c.fill();
      c.stroke();
    }
    this.keepTex.needsUpdate = true;
    const px = c.getImageData(0, 0, FINE, FINE).data;
    for (let j = 0; j < n; j++) {
      const y = Math.floor(((j + 0.5) * FINE) / n);
      for (let i = 0; i < n; i++) this.blocked[j * n + i] = px[(y * FINE + Math.floor(((i + 0.5) * FINE) / n)) * 4 + 3]! > 127 ? 1 : 0;
    }
  }

  /** The height image's texels the picked crowns cover. */
  private seed(cx: number, cz: number, n: number): void {
    const cell = this.size / n;
    const s = this.seeds.fill(0);
    const x0 = cx - this.size / 2,
      zS = cz + this.size / 2;
    for (const t of this.picked) {
      const fi = (t.x / M - x0) / cell,
        fj = (zS - t.y / M) / cell,
        r = t.r / cell + 0.5;
      for (let j = Math.max(0, Math.floor(fj - r)); j <= Math.min(n - 1, Math.ceil(fj + r)); j++) {
        for (let i = Math.max(0, Math.floor(fi - r)); i <= Math.min(n - 1, Math.ceil(fi + r)); i++) {
          if ((i + 0.5 - fi) ** 2 + (j + 0.5 - fj) ** 2 <= r * r) s[j * n + i] = 1;
        }
      }
    }
  }

  /** Where photographed trees stand in this image, kept with what was seen before; then laid out for the shaders. */
  private findTrees(img: HeightImage): void {
    const { n, top, ground, err } = img;
    for (let k = 0; k < n * n; k++) this.above[k] = top[k]! - ground[k]!;
    const tree = growTrees(this.above, this.seeds, this.blocked, n, OWN_TREES.find);
    // the kept grid takes rows from north to south, and only what was seen
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const s = j * n + i,
          k = (n - 1 - j) * n + i;
        this.flags[k] = tree[s]!;
        this.flagErr[k] = top[s] === top[s] ? err[k]! : Infinity;
      }
    }
    this.cuts.merge(img.i0, img.j0, n, this.flags, this.flagErr);
    const w = this.cuts.window(img.i0, img.j0 + n - 1, n, this.win);
    const out = this.cutTex.image.data as Uint8Array;
    for (let k = 0; k < n * n; k++) out[k] = w[k]! > 0.5 ? 255 : 0;
    this.cutTex.needsUpdate = true;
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
      const gy = this.terrain.heightAt(x, z);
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
