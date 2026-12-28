import * as THREE from 'three';
import { TOUCH_FIRST } from '../../core/Device';
import { LOOK } from '../../data/look';
import { WORLD_CONFIG } from '../../data/world';
import type { Rgb, SkyState } from '../../systems/DayClock';

/**
 * What car paint and glass mirror: a surrounding painted from code and set as the scene's
 * environment (only physical materials, i.e. vehicles, use it). By day it is the picture it
 * always was: a sky, a ring of panel blocks, a sun. By night (`SkyState.night`) it is the
 * night: its sky as the dome draws it, the moon where it stands, the blocks in the night's
 * light, the street lamps and the city's far neon, magenta in the west and cyan in the east
 * (`LOOK.reflections`, `src/data/look.ts`).
 *
 * It is one picture, kept for good and painted again as the night comes or goes and, in the
 * night, when its sky has moved (`update`): by day it is painted once. A painting is a few
 * draw calls for each of a cube's six sides, then the blurring three.js does for rough paint:
 * 1.7 ms on a laptop with the graphics card waited for.
 */

type Sun = { x: number; y: number; z: number };

const R = TOUCH_FIRST ? { ...LOOK.reflections, ...LOOK.reflections.phone } : LOOK.reflections;
/** Metres from the middle: the sky, the blocks, the neon in front of them, the lamps over the street. */
const FAR = { sky: 60, blocks: 45, neon: 41, lamps: 30, discs: 52 };

/** The day's picture: its colours as light, and its sun, far brighter than white so that it leaves a sharp highlight on lacquer and glass. */
const DAY = {
  zenith: new THREE.Color(R.day.zenith),
  horizon: new THREE.Color(R.day.horizon),
  ground: new THREE.Color(R.day.ground),
  sun: new THREE.Color(14, 13, 11),
  sunAt: new THREE.Vector3(-26, 38, 20),
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The sky along a direction, as the dome's shader paints it without its clouds and stars
 * (`skyBase` in `Sky3D.ts`: change them together), in the colours the screen is given.
 */
function skyAlong(dx: number, dy: number, dz: number, s: SkyState, sun: Sun, out: Rgb): void {
  const h = Math.max(dy, 0);
  const sunLow = clamp01(1 - Math.abs(sun.y) * 2.6);
  const sunUp = smooth(-0.28, 0.02, sun.y);
  const dl = Math.hypot(dx, dz) || 1,
    sl = Math.hypot(sun.x, sun.z) || 1;
  const toward = ((dx * sun.x + dz * sun.z) / (dl * sl)) * 0.5 + 0.5;
  const up = Math.pow(h, 0.42);
  const low = Math.exp(-h * mix(10, 2.6, s.glowSize * sunLow));
  const band = clamp01(Math.pow(toward, mix(7, 1.4, s.glowSize)) * low * s.glowSize * (0.25 + 0.75 * sunLow) * sunUp * 1.25);
  const mu = Math.max(dx * sun.x + dy * sun.y + dz * sun.z, 0);
  const round = (Math.pow(mu, 6) * 0.32 + Math.pow(mu, 48) * 0.5) * sunUp * (0.45 + 0.55 * sunLow);
  for (let j = 0; j < 3; j++) out[j] = mix(mix(s.horizon[j]!, s.zenith[j]!, up), s.glow[j]!, band) + s.sun[j]! * round;
}

/** The day's sky along a direction, as light: what the picture always showed. */
function dayAlong(y: number, out: THREE.Color): void {
  if (y >= 0) out.lerpColors(DAY.horizon, DAY.zenith, Math.pow(y, 0.55));
  else out.lerpColors(DAY.horizon, DAY.ground, Math.min(1, -y * 6));
}

/** What is painted: the sky and the blocks in one mesh, the night's lights in another (not drawn by day), and where each kind of thing begins among a mesh's corners. */
interface Parts {
  geometry: THREE.BufferGeometry;
  lights: THREE.BufferGeometry;
  sky: number;
  /** Each block: its first corner, how many, how light its concrete is by night's light, and its colour in the day's picture. */
  blocks: { from: number; count: number; grey: number; day: THREE.Color }[];
  lamps: { from: number; count: number };
  west: { from: number; count: number };
  east: { from: number; count: number };
}

function build(): Parts {
  let positions: number[] = [];
  const add = (g: THREE.BufferGeometry): { from: number; count: number } => {
    const flat = g.index ? g.toNonIndexed() : g;
    const p = flat.getAttribute('position');
    const from = positions.length / 3;
    for (let i = 0; i < p.count; i++) positions.push(p.getX(i), p.getY(i), p.getZ(i));
    if (flat !== g) flat.dispose();
    g.dispose();
    return { from, count: p.count };
  };
  /** A box that stands on a ring round the middle, facing it. */
  const boxAt = (angle: number, far: number, w: number, h: number, d: number, y: number): THREE.BufferGeometry =>
    new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2 - angle).setPosition(Math.cos(angle) * far, y, Math.sin(angle) * far));

  const sky = add(new THREE.SphereGeometry(FAR.sky, 48, 24)).count;
  // panel blocks on the horizon break the reflections up the way a street does
  const blocks: Parts['blocks'] = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.07;
    const h = 6 + ((i * 7) % 11) * 1.6;
    blocks.push({ ...add(boxAt(a, FAR.blocks, 7 + (i % 5) * 2, h, 4, h / 2 - 1)), grey: 0.5 + (i % 4) * 0.07, day: new THREE.Color().setHSL(0.6, 0.06, 0.32 + (i % 4) * 0.07) });
  }
  const whole = (): THREE.BufferGeometry => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));
    positions = [];
    return geometry;
  };
  const geometry = whole();
  // the lamps of the street the car stands in, to both sides of it
  let first = -1,
    count = 0;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.2;
    const r = add(boxAt(a, FAR.lamps * (0.8 + (i % 3) * 0.25), 1.1, 0.5, 1.1, 8.5));
    if (first < 0) first = r.from;
    count += r.count;
  }
  const lamps = { from: first, count };
  // the far neon: a low band of light between the blocks, to the west and to the east
  const band = (mid: number): { from: number; count: number } => {
    let from = -1,
      n = 0;
    for (let i = -2; i <= 2; i++) {
      const r = add(boxAt(mid + i * 0.34, FAR.neon, 9, 2.4 + (i & 1) * 1.6, 0.5, 2.2 + (i & 1)));
      if (from < 0) from = r.from;
      n += r.count;
    }
    return { from, count: n };
  };
  // X is east: the sun sets in the west, where the magenta stands
  const west = band(Math.PI);
  const east = band(0);

  return { geometry, lights: whole(), sky, blocks, lamps, west, east };
}

export class Reflections {
  /** The scene's environment: the same picture for good, painted over. */
  readonly texture: THREE.Texture;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly target: THREE.WebGLCubeRenderTarget;
  private readonly cube = new THREE.WebGLCubeRenderTarget(R.size, { type: THREE.HalfFloatType });
  private readonly camera = new THREE.CubeCamera(0.1, 100, this.cube);
  private readonly scene = new THREE.Scene();
  private readonly parts = build();
  private readonly lights = new THREE.Mesh(this.parts.lights, new THREE.MeshBasicMaterial({ vertexColors: true }));
  private readonly sun = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 8), new THREE.MeshBasicMaterial());
  private readonly moon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 8), new THREE.MeshBasicMaterial());
  private readonly colour = new THREE.Color();
  private readonly other = new THREE.Color();
  private readonly rgb: Rgb = [0, 0, 0];
  private readonly lamp = new THREE.Color(WORLD_CONFIG.streetLights.color).convertLinearToSRGB();
  private readonly magenta = new THREE.Color(LOOK.palette.magenta).convertLinearToSRGB();
  private readonly cyan = new THREE.Color(LOOK.palette.cyan).convertLinearToSRGB();
  /** What the picture shows now: how much night, the sky it was painted from and where the sun stood. */
  private painted: { night: number; s: SkyState; sun: Sun } | null = null;
  private at = -Infinity;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    // seen from inside (the sky) and from outside (the blocks) alike
    this.scene.add(new THREE.Mesh(this.parts.geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })), this.lights, this.sun, this.moon);
    this.scene.background = new THREE.Color(0);
    this.sun.position.copy(DAY.sunAt);
    this.target = this.pmrem.fromCubemap(this.cube.texture);
    this.texture = this.target.texture;
  }

  /** Paints the picture again if it no longer shows the moment `s`; `now` in seconds. */
  update(s: SkyState, sun: Sun, now: number): void {
    if (this.painted && (now - this.at < R.every || !this.moved(s, sun))) return;
    this.at = now;
    this.painted ??= { night: 0, s: structuredClone(s), sun: { ...sun } };
    const kept = this.painted;
    kept.night = s.night;
    for (const k of SEEN) for (let j = 0; j < 3; j++) kept.s[k][j] = s[k][j]!;
    kept.s.glowSize = s.glowSize;
    Object.assign(kept.sun, sun);
    this.paint(s, sun);
    const r = this.renderer;
    const clear = r.autoClear;
    r.autoClear = true;
    this.camera.update(r, this.scene);
    r.autoClear = clear;
    this.pmrem.fromCubemap(this.cube.texture, this.target);
  }

  private moved(s: SkyState, sun: Sun): boolean {
    const was = this.painted!;
    if (Math.abs(was.night - s.night) > R.step || (s.night === 0) !== (was.night === 0) || (s.night === 1) !== (was.night === 1)) return true;
    // the day's picture stands still: only the night's has a sky that turns
    if (s.night === 0) return false;
    for (const k of SEEN) for (let j = 0; j < 3; j++) if (Math.abs(was.s[k][j]! - s[k][j]!) > R.colour) return true;
    return was.sun.x * sun.x + was.sun.y * sun.y + was.sun.z * sun.z < Math.cos((R.turn * Math.PI) / 180);
  }

  /** The night's colour of a thing (as the screen is given it, `times` as bright), `night` of the way from its day's `from`, into the mesh's corners. */
  private fill(colors: THREE.BufferAttribute, from: number, count: number, day: THREE.Color, r: number, g: number, b: number, night: number, times = 1): void {
    const c = this.colour.setRGB(clamp01(r), clamp01(g), clamp01(b), THREE.SRGBColorSpace).multiplyScalar(times);
    c.lerpColors(day, c, night);
    for (let i = from; i < from + count; i++) colors.setXYZ(i, c.r, c.g, c.b);
  }

  private paint(s: SkyState, sun: Sun): void {
    const P = this.parts;
    const night = s.night;
    const pos = P.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colors = P.geometry.getAttribute('color') as THREE.BufferAttribute;
    const rgb = this.rgb,
      c = this.colour,
      d = this.other;
    // by night the road under the lamps is lit their colour
    const road = 0.24,
      lit = 0.3;
    for (let i = 0; i < P.sky; i++) {
      const x = pos.getX(i) / FAR.sky,
        y = pos.getY(i) / FAR.sky,
        z = pos.getZ(i) / FAR.sky;
      dayAlong(y, d);
      if (night > 0) {
        skyAlong(x, Math.max(y, 0), z, s, sun, rgb);
        // the city's neon in the haze, as the dome has it (`skyBase`)
        const east = (x / (Math.hypot(x, z) || 1)) * 0.5 + 0.5,
          low = Math.exp(-Math.max(y, 0) * LOOK.neon.low) * LOOK.neon.sky;
        rgb[0] += (this.magenta.r * (1 - east) * (1 - east) + this.cyan.r * east * east) * low;
        rgb[1] += (this.magenta.g * (1 - east) * (1 - east) + this.cyan.g * east * east) * low;
        rgb[2] += (this.magenta.b * (1 - east) * (1 - east) + this.cyan.b * east * east) * low;
        if (y < 0) {
          const down = Math.min(1, -y * 6);
          rgb[0] = mix(rgb[0], road * s.city[0] + lit * this.lamp.r, down);
          rgb[1] = mix(rgb[1], road * s.city[1] + lit * this.lamp.g, down);
          rgb[2] = mix(rgb[2], road * s.city[2] + lit * this.lamp.b, down);
        }
        c.setRGB(clamp01(rgb[0]), clamp01(rgb[1]), clamp01(rgb[2]), THREE.SRGBColorSpace);
        d.lerp(c, night);
      }
      colors.setXYZ(i, d.r, d.g, d.b);
    }
    for (const b of P.blocks) this.fill(colors, b.from, b.count, b.day, b.grey * s.city[0], b.grey * s.city[1], b.grey * s.city[2], night);
    colors.needsUpdate = true;
    // the night's lights come on with it; by day they are not in the picture at all
    this.lights.visible = night > 0;
    const glow = P.lights.getAttribute('color') as THREE.BufferAttribute;
    this.fill(glow, P.lamps.from, P.lamps.count, BLACK, this.lamp.r, this.lamp.g, this.lamp.b, night, R.lamp);
    this.fill(glow, P.west.from, P.west.count, BLACK, this.magenta.r, this.magenta.g, this.magenta.b, night, R.neon);
    this.fill(glow, P.east.from, P.east.count, BLACK, this.cyan.r, this.cyan.g, this.cyan.b, night, R.neon);
    glow.needsUpdate = true;

    // the day's sun stands where it always stood; the night's moon opposite the real sun
    this.sun.visible = night < 1;
    (this.sun.material as THREE.MeshBasicMaterial).color.copy(DAY.sun).multiplyScalar(1 - night);
    this.moon.visible = night > 0 && sun.y < 0;
    this.moon.position.set(-sun.x * FAR.discs, -sun.y * FAR.discs, -sun.z * FAR.discs);
    (this.moon.material as THREE.MeshBasicMaterial).color.setRGB(0.75, 0.82, 1).multiplyScalar(R.moon * night);
  }
}

/** What of a sky the night's picture shows. */
const SEEN = ['zenith', 'horizon', 'glow', 'sun', 'city'] as const;
/** What the night's lights come up from as the night comes. */
const BLACK = new THREE.Color(0, 0, 0);
