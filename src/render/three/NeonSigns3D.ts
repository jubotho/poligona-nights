import * as THREE from 'three';
import { M } from '../../core/math';
import { LOOK } from '../../data/look';
import { NEON_SIGNS } from '../../data/neonSigns';
import type { Landmark } from '../../world/OsmParser';
import type { WorldMap } from '../../world/WorldMap';
import { DISPLAY } from '../hud/kit';
import { tintLight } from './NeonMap';
import type { NeonLights, NeonMap } from './NeonMap';
import { S } from './util';
import type { Ground } from './util';

const CFG = LOOK.signs;
/** Letters a sign has at most, and the side of a letter's square in the picture of them all (pixels). */
const LETTERS = 8;
const PX = 64;
/** The signs' picture is this many letters wide: a column a sign. */
const COLS = 32;

/** The sign of a kind of place, by the kind: which column of the picture, how many letters, its colour. */
const BY_KIND = new Map<string, { col: number; letters: number; tint: THREE.Vector3 }>();
NEON_SIGNS.slice(0, COLS).forEach((s, col) => {
  const sign = { col, letters: Math.min(LETTERS, [...s.text].length), tint: tintLight(s.tint) };
  for (const k of s.kinds) BY_KIND.set(k, sign);
});

/** A whole number out of another, well mixed: the same place always gets the same sign. */
function mixed(n: number): number {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Where a place's sign hangs: scene metres, the way it sticks out of the wall, how high its foot is, and its own number 0–1. */
interface Hung {
  x: number;
  z: number;
  nx: number;
  nz: number;
  foot: number;
  seed: number;
  sign: { col: number; letters: number; tint: THREE.Vector3 };
}

/**
 * Every sign's word in one picture, a column each, its letters stacked from the top: the
 * tube itself in red and the glow round it in green.
 */
function signsTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = COLS * PX;
  c.height = LETTERS * PX;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000';
  x.fillRect(0, 0, c.width, c.height);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `${Math.round(PX * 0.78)}px ${DISPLAY}`;
  x.globalCompositeOperation = 'lighter';
  NEON_SIGNS.slice(0, COLS).forEach((s, col) => {
    [...s.text].slice(0, LETTERS).forEach((ch, row) => {
      const cx = col * PX + PX / 2,
        cy = row * PX + PX / 2 + 2;
      x.save();
      x.beginPath();
      x.rect(col * PX, row * PX, PX, PX);
      x.clip();
      // the glow round the tube
      x.shadowColor = '#0f0';
      x.shadowBlur = 7;
      x.fillStyle = '#0f0';
      x.fillText(ch, cx, cy, PX - 16);
      // the tube
      x.shadowBlur = 0;
      x.fillStyle = '#f00';
      x.fillText(ch, cx, cy, PX - 16);
      x.restore();
    });
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

const VERTEX = /* glsl */ `
attribute vec4 cell;
attribute vec4 tint;
varying vec2 vUv;
varying vec4 vCell;
varying vec4 vTint;
varying float vFar;
void main() {
  vUv = uv;
  vCell = cell;
  vTint = tint;
  vec4 at = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vFar = -at.z;
  gl_Position = projectionMatrix * at;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uSigns;
uniform float uOn;
uniform float uTime;
uniform vec2 uFade;
varying vec2 vUv;
varying vec4 vCell;
varying vec4 vTint;
varying float vFar;
void main() {
  // read from either side: a blade has two faces
  float ux = gl_FrontFacing ? vUv.x : 1.0 - vUv.x;
  // read a little sharper than the distance asks for: a word is to be read from across the street
  vec4 t = texture2D(uSigns, vec2(vCell.x + ux * vCell.y, 1.0 - (1.0 - vUv.y) * vCell.z), -0.8);
  float seed = vTint.a;
  // a tube hums; one sign in a few has a letter that is on its way out
  float hum = 0.93 + 0.07 * sin(uTime * 41.0 + seed * 50.0);
  float letter = floor((1.0 - vUv.y) * vCell.w);
  float going = step(seed, ${CFG.flicker.toFixed(3)}) * step(abs(letter - floor(fract(seed * 91.7) * vCell.w)), 0.5);
  float blink = step(0.4, fract(sin(floor(uTime * 9.0) * 12.9898 + seed * 78.233) * 43758.5453));
  float lit = hum * mix(1.0, 0.08 + 0.92 * blink, going);
  // the tube in the sign's colour, whiter where it is hottest, and its glow round it; a tube round the whole blade
  vec3 col = (mix(vTint.rgb, vec3(1.0), 0.3) * t.r + vTint.rgb * (t.g * ${CFG.glow.toFixed(2)})) * (lit * ${CFG.bright.toFixed(2)});
  vec2 edge = vec2(abs(vUv.x - 0.5) * 2.0, abs(vUv.y - 0.5) * 2.0);
  vec2 thick = vec2(0.06, 0.06 / vCell.w);
  float frame = max(smoothstep(1.0 - thick.x * 2.0, 1.0 - thick.x * 1.2, edge.x), smoothstep(1.0 - thick.y * 2.0, 1.0 - thick.y * 1.2, edge.y));
  col += vTint.rgb * (frame * hum);
  // on a dark board: it is read against a lit wall too
  float there = uOn * (1.0 - smoothstep(uFade.x, uFade.y, vFar));
  gl_FragColor = vec4(col * there, ${CFG.board.toFixed(2)} * there);
}
`;

/**
 * Neon signs over the map's real places, by night (`LOOK.signs`; which place says what:
 * `NEON_SIGNS`): a blade of stacked letters that sticks out of the wall towards the street,
 * and a pool of its colour on the street under it, through the coloured lights' map
 * (`NeonMap`). All of them are one draw call, their words one picture. By day there are none.
 *
 * A place's sign hangs where a line from the nearest street to the place meets a building's
 * wall (the map's footprint: Google's wall is near it, not on it, which a blade forgives),
 * or at the place itself where there is no building. Which places have one is the same for
 * everyone and at every visit: by the place's own number, no two closer than `apart`.
 */
export class NeonSigns3D {
  readonly mesh: THREE.InstancedMesh;
  private readonly uniforms = {
    uSigns: { value: null as THREE.Texture | null },
    uOn: { value: 0 },
    uTime: { value: 0 },
    uFade: { value: new THREE.Vector2(CFG.reach * 0.75, CFG.reach) },
  };
  private readonly cell = new THREE.InstancedBufferAttribute(new Float32Array(CFG.most * 4), 4);
  private readonly tint = new THREE.InstancedBufferAttribute(new Float32Array(CFG.most * 4), 4);
  private readonly pools: NeonLights;
  /** The places of the map that have a sign, as the map stood at `rev`. */
  private hung: Hung[] = [];
  private rev = -1;
  private lastX = Infinity;
  private lastZ = Infinity;
  private lastAt = 0;
  private near: { h: Hung; d: number }[] = [];
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private at = new THREE.Vector3();
  private size = new THREE.Vector3();

  constructor(
    private readonly world: WorldMap,
    private readonly neon: NeonMap,
  ) {
    this.pools = neon.lights(CFG.most);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('cell', this.cell);
    geo.setAttribute('tint', this.tint);
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      // its light is added to what is behind it, which its board has dimmed
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, material, CFG.most);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Signs hung now. */
  get count(): number {
    return this.mesh.count;
  }

  /** Per frame: the camera at (x, z), metres; `night` 0–1 how much of the night it is, `time` seconds, `ground` the street. */
  update(x: number, z: number, night: number, time: number, ground: Ground): void {
    const u = this.uniforms;
    u.uOn.value = night;
    u.uTime.value = time % 1000;
    this.mesh.visible = night > 0.01;
    if (!this.mesh.visible) return;
    u.uSigns.value ??= signsTexture();
    // again as the camera goes, when the map round it changed, and now and then (the ground under far ones gets measured late)
    const now = performance.now();
    if (this.rev !== this.world.rev || Math.hypot(x - this.lastX, z - this.lastZ) >= 12 || now - this.lastAt >= 2500) {
      if (this.rev !== this.world.rev) this.choose();
      this.lastX = x;
      this.lastZ = z;
      this.lastAt = now;
      this.place(x, z, ground);
    }
  }

  /** Which places of the map have a sign, and where it hangs. */
  private choose(): void {
    this.rev = this.world.rev;
    const apart = CFG.apart * M;
    const taken = new Map<string, Landmark[]>();
    const key = (x: number, y: number): string => `${Math.floor(x / apart)},${Math.floor(y / apart)}`;
    const free = (l: Landmark): boolean => {
      const cx = Math.floor(l.x / apart),
        cy = Math.floor(l.y / apart);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of taken.get(`${cx + i},${cy + j}`) ?? []) if (Math.hypot(o.x - l.x, o.y - l.y) < apart) return false;
      return true;
    };
    this.hung = [];
    const wanted = this.world.landmarks.filter((l) => BY_KIND.has(l.kind)).sort((a, b) => mixed(a.id) - mixed(b.id));
    for (const l of wanted) {
      if (!free(l)) continue;
      const h = this.hang(l);
      if (!h) continue;
      const k = key(l.x, l.y);
      taken.set(k, [...(taken.get(k) ?? []), l]);
      this.hung.push(h);
    }
  }

  private hang(l: Landmark): Hung | null {
    const road = this.world.nearestRoad(l.x, l.y, 70 * M, (r) => r.drivable);
    if (!road) return null;
    let x = l.x,
      y = l.y,
      nx = road.x - l.x,
      ny = road.y - l.y;
    const wall = this.world.raycast(road.x, road.y, l.x, l.y);
    if (wall) {
      x = wall.x;
      y = wall.y;
      // out of the wall, to the side the street is on
      const out = wall.nx * (road.x - x) + wall.ny * (road.y - y) >= 0 ? 1 : -1;
      nx = wall.nx * out;
      ny = wall.ny * out;
    }
    const n = Math.hypot(nx, ny);
    if (n < 1e-6) return null;
    const seed = mixed(l.id * 7 + 3);
    return {
      x: x * S, z: y * S, nx: nx / n, nz: ny / n, seed,
      foot: CFG.foot[0] + (CFG.foot[1] - CFG.foot[0]) * mixed(l.id * 13 + 1),
      sign: BY_KIND.get(l.kind)!,
    };
  }

  private place(x: number, z: number, ground: Ground): void {
    const near = this.near;
    near.length = 0;
    for (const h of this.hung) {
      const d = Math.hypot(h.x - x, h.z - z);
      if (d < CFG.reach) near.push({ h, d });
    }
    near.sort((a, b) => a.d - b.d);
    if (near.length > CFG.most) near.length = CFG.most;
    const cell = this.cell.array as Float32Array,
      tint = this.tint.array as Float32Array,
      pools = this.pools;
    const w = CFG.letter;
    // the farthest first: a near sign's board is drawn over a far sign's light, not under it
    near.reverse();
    for (let i = 0; i < near.length; i++) {
      const { h } = near[i]!;
      const tall = h.sign.letters * CFG.letter;
      // the middle of the blade: out of the wall by its gap and half its width
      const cx = h.x + h.nx * (CFG.out + w / 2),
        cz = h.z + h.nz * (CFG.out + w / 2);
      const y = ground(cx, cz) + h.foot + tall / 2;
      // the picture's right along the way out of the wall
      this.q.setFromAxisAngle(this.up, Math.atan2(-h.nz, h.nx));
      this.m4.compose(this.at.set(cx, y, cz), this.q, this.size.set(w, tall, 1));
      this.mesh.setMatrixAt(i, this.m4);
      cell.set([h.sign.col / COLS, 1 / COLS, h.sign.letters / LETTERS, h.sign.letters], i * 4);
      tint.set([h.sign.tint.x, h.sign.tint.y, h.sign.tint.z, h.seed], i * 4);
      // its light on the street: a little way out from the wall
      pools.light.set([h.x + h.nx * 2.5, h.z + h.nz * 2.5, CFG.radius], i * 3);
      pools.tint.set([h.sign.tint.x * CFG.pool, h.sign.tint.y * CFG.pool, h.sign.tint.z * CFG.pool], i * 3);
    }
    this.mesh.count = pools.count = near.length;
    this.mesh.instanceMatrix.needsUpdate = this.cell.needsUpdate = this.tint.needsUpdate = true;
    this.neon.changed();
  }
}
