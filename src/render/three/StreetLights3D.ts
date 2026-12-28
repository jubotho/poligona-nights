import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { M } from '../../core/math';
import { LOOK } from '../../data/look';
import { WORLD_CONFIG } from '../../data/world';
import type { StreetLamp } from '../../world/StreetLamps';
import type { WorldMap } from '../../world/WorldMap';
import { LIGHT_MAP_FRAGMENT, LIGHT_MAP_VERTEX, LightMap } from './LightMap';
import { tintLight } from './NeonMap';
import type { NeonLights, NeonMap } from './NeonMap';
import { S } from './util';
import type { Ground } from './util';

const CFG = WORLD_CONFIG.streetLights;
/** Poles drawn at most. */
const POLES = 700;
/** How far the arm reaches over the road (metres). */
const ARM = 1.6;

/**
 * The colours a street's lamps may have by night (`LOOK.lamps`), the amber they always had
 * first: each as light on the city, and as what the amber of a lamp's head and glow is
 * multiplied by to show it. A street picks one by its name, by `share`.
 */
const TINTS = (() => {
  const amber = new THREE.Color(CFG.color);
  const sum = LOOK.lamps.tints.reduce((n, [, share]) => n + share, 0);
  let upTo = 0;
  return LOOK.lamps.tints.map(([tint, share]) => {
    const c = new THREE.Color(LOOK.palette[tint]);
    const k = Math.max(c.r, c.g, c.b);
    upTo += share / sum;
    return { amber: tint === 'amber', upTo, light: tintLight(tint).multiplyScalar(LOOK.lamps.strength), shown: new THREE.Color(c.r / k / amber.r, c.g / k / amber.g, c.b / k / amber.b) };
  });
})();

/** A number 0–1 out of a street's name: the same street, the same number. */
function ofName(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * GLSL: `lampLight(p)`, the light of the street lamps at a point of the scene (metres), read
 * from their light map. A lamp's light is a ball round its head: `(1 - d² / r²)²` at `d`
 * metres from it. The map keeps, of the lamps over a texel, the sums of `a²` and of `a`
 * (`a = 1 - d² / r²` along the ground) and of `a²` times each head's height; from those the
 * one lamp that stands for them is made (how strong, how many, how high) and the height of
 * the point over or under it taken off. Exact for one lamp and for lamps alike; where a
 * strong and a weak one meet it is within a few hundredths of their sum, and lamps of one
 * height never light where none of them reaches.
 */
export const LAMP_GLSL = /* glsl */ `
uniform sampler2D uLampMap;
uniform vec4 uLampMapBox;
uniform vec3 uLampMapScale;
uniform float uLampOn;
uniform vec3 uLampColor;
uniform float uLampRadius;
vec3 lampLight(vec3 p) {
  if (uLampOn <= 0.0) return vec3(0.0);
  vec2 uv = lightMapUv(uLampMapBox, p);
  float edge = lightMapEdge(uv);
  if (edge <= 0.0) return vec3(0.0);
  vec3 t = texture2D(uLampMap, uv).rgb * uLampMapScale;
  if (t.r < 1e-4) return vec3(0.0);
  float dy = (p.y - uLampMapBox.w - t.b / t.r) / uLampRadius;
  float f = max(0.0, t.r / t.g - dy * dy);
  return uLampColor * (uLampOn * edge * f * f * t.g * t.g / t.r);
}
`;

/** One lamp into the map: a round pool of one radius round its head, `dim` of its light (one whose light has turned to a colour is in the coloured lights' map with the rest). */
const POOL_VERTEX = /* glsl */ `
attribute vec3 lamp;
attribute float dim;
uniform float uRadius;
varying vec2 vOff;
varying float vUp;
varying float vDim;
${LIGHT_MAP_VERTEX}
void main() {
  vOff = position.xy;
  vDim = dim;
  vUp = lamp.y - uBox.w;
  gl_Position = toLightMap(lamp.xz + position.xy * uRadius);
}
`;

const POOL_FRAGMENT = /* glsl */ `
varying vec2 vOff;
varying float vUp;
varying float vDim;
${LIGHT_MAP_FRAGMENT}
void main() {
  float a = 1.0 - dot(vOff, vOff);
  if (a <= 0.0) discard;
  gl_FragColor = lightMapSums(vec3(a * a, a, a * a * vUp) * vDim);
}
`;

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The street lamps (`WorldMap.streetLamps`): thin poles with an arm over the road
 * and a lamp at its end that glows once the street lights are on. They light
 * Google's city round them through `lampLight` in its shader (see `Sky3D.tint`), which
 * reads their light from a map of it round the camera (`LightMap`): every lamp that is
 * drawn lights the city, and the map is drawn again as the camera moves.
 *
 * By night a street's lamps take the street's colour (`LOOK.lamps`): the light of one that is
 * not amber moves, as the night comes, from this map into the coloured lights' (`NeonMap`),
 * and its head and glow turn with it. Until the night every lamp is amber, as it always was.
 */
export class StreetLights3D {
  readonly group = new THREE.Group();
  /** The lamps' light round the camera, as the city's shader reads it. */
  private readonly map = new LightMap({
    reach: CFG.drawn, cell: CFG.cell, most: POLES, attributes: { lamp: 3, dim: 1 },
    vertexShader: POOL_VERTEX, fragmentShader: POOL_FRAGMENT, uniforms: { uRadius: { value: CFG.radius } },
    // bytes hold sums up to four, and no heights: the lamps then light as if all stood as high as the nearest
    bytes: [0.25, 0.25, 0],
  });
  readonly uniforms = {
    uLampMap: this.map.map,
    uLampMapBox: this.map.box,
    uLampMapScale: this.map.scale,
    uLampOn: { value: 0 },
    uLampColor: { value: new THREE.Vector3() },
    uLampRadius: { value: CFG.radius },
  };
  private found: StreetLamp[] = [];
  private poles: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private headMat: THREE.MeshBasicMaterial;
  private glow: THREE.Points;
  private glowMat: THREE.PointsMaterial;
  private glowPos = new Float32Array(POLES * 3);
  private glowTint = new Float32Array(POLES * 3).fill(1);
  /** The lamps whose light has a colour, as the coloured lights' map takes them. */
  private readonly coloured: NeonLights;
  /** How much of the night it is, 0–1: how far a coloured street's lamps have turned. */
  private night = 0;
  /** Which of `TINTS` a lamp has, by its street's name. */
  private tintOf = new WeakMap<StreetLamp, number>();
  private shown = new THREE.Color();
  private lastX = Infinity;
  private lastZ = Infinity;
  private lastAt = 0;
  private near: { l: StreetLamp; d: number; y: number }[] = [];
  /** Where a lamp of a bridge's road reaches its deck (scene metres); null: a lamp of the street. */
  private onBridge = new WeakMap<StreetLamp, { x: number; z: number } | null>();
  /** The map's `rev` those were found at: a cell that came since may bring a lamp's bridge. */
  private bridgesOf = -1;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private one = new THREE.Vector3(1, 1, 1);
  private at = new THREE.Vector3();
  private off = new THREE.Color('#3a3a3a');
  private on = new THREE.Color(CFG.color);

  constructor(
    private readonly world: WorldMap,
    private readonly neon: NeonMap,
  ) {
    this.coloured = neon.lights(POLES);
    // sRGB, like every colour the city's shader mixes
    const c = new THREE.Color(CFG.color).convertLinearToSRGB();
    this.uniforms.uLampColor.value.set(c.r, c.g, c.b).multiplyScalar(CFG.strength);
    // a pole and its arm, from the foot (the arm along +x)
    const h = CFG.height;
    const pole = new THREE.CylinderGeometry(0.07, 0.1, h, 6).translate(0, h / 2, 0);
    const arm = new THREE.BoxGeometry(ARM, 0.07, 0.07).translate(ARM / 2, h - 0.05, 0);
    const geo = mergeGeometries([pole, arm], false);
    this.poles = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#2c3036' }), POLES);
    this.headMat = new THREE.MeshBasicMaterial({ color: this.off });
    this.heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.12, 0.3).translate(ARM - 0.2, h - 0.13, 0), this.headMat, POLES);
    this.glowMat = new THREE.PointsMaterial({
      map: glowTexture(), color: CFG.color, size: 5.5, sizeAttenuation: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, vertexColors: true,
    });
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(this.glowPos, 3));
    gg.setAttribute('color', new THREE.BufferAttribute(this.glowTint, 3));
    this.glow = new THREE.Points(gg, this.glowMat);
    this.glow.frustumCulled = false;
    for (const m of [this.poles, this.heads]) {
      m.count = 0;
      m.frustumCulled = false;
    }
    this.group.add(this.poles, this.heads, this.glow);
  }

  /**
   * Per frame: `x`, `z` the camera (metres), `lights` 0–1 how far the street lights are on,
   * `night` 0–1 how much of the night it is (the coloured streets' lamps turn with it);
   * `ground` the street, `deck` a bridge's deck at a point (NaN where there is none), which
   * a bridge's lamps stand on. The map of their light is drawn with `renderer` when they changed.
   */
  update(x: number, z: number, lights: number, night: number, ground: Ground, deck: Ground, renderer: THREE.WebGLRenderer): void {
    const u = this.uniforms;
    u.uLampOn.value = lights;
    // the night came or went: the lamps turn at once, not at the next look round
    if (Math.abs(night - this.night) > 0.02 || (night === 0) !== (this.night === 0) || (night === 1) !== (this.night === 1)) this.lastAt = 0;
    this.night = night;
    this.glowMat.opacity = lights * 0.9;
    this.glow.visible = lights > 0.01;
    this.headMat.color.copy(this.off).lerp(this.on, lights);
    // again once the camera has moved, and every second (the ground under far lamps gets measured late)
    const now = performance.now();
    if (Math.hypot(x - this.lastX, z - this.lastZ) >= 4 || now - this.lastAt >= 1000) {
      this.lastX = x;
      this.lastZ = z;
      this.lastAt = now;
      this.place(x, z, ground, deck);
    }
    // by day nothing reads the map: it is drawn when the lights come on
    if (lights > 0) this.map.draw(renderer);
  }

  /** Lamps that light the city now: those in the map of their light, once it has been drawn. */
  get lit(): number {
    return this.map.draws > 0 ? this.map.count : 0;
  }

  private place(x: number, z: number, ground: Ground, deck: Ground): void {
    const r = CFG.drawn;
    const near = this.near;
    const lit = this.map.array('lamp'),
      dim = this.map.array('dim'),
      night = this.night,
      coloured = this.coloured;
    let turned = 0;
    near.length = 0;
    for (const l of this.world.lampsNear(x * M, z * M, r * M, (this.found.length = 0, this.found))) {
      const d = Math.hypot(l.x * S - x, l.y * S - z);
      if (d < r && !this.underDeck(l, ground, deck)) near.push({ l, d, y: 0 });
    }
    near.sort((a, b) => a.d - b.d);
    if (near.length > POLES) near.length = POLES;
    for (let i = 0; i < near.length; i++) {
      const n = near[i]!;
      const lx = n.l.x * S,
        lz = n.l.y * S;
      const on = this.bridgeOf(n.l);
      const d = on ? deck(on.x, on.z) : NaN;
      n.y = d === d ? d : ground(lx, lz);
      this.q.setFromAxisAngle(this.up, -n.l.angle);
      this.m4.compose(this.at.set(lx, n.y, lz), this.q, this.one);
      this.poles.setMatrixAt(i, this.m4);
      this.heads.setMatrixAt(i, this.m4);
      // the lamp hangs at the end of the arm
      const hx = lx + Math.cos(n.l.angle) * (ARM - 0.2),
        hz = lz + Math.sin(n.l.angle) * (ARM - 0.2),
        hy = n.y + CFG.height - 0.2;
      this.glowPos.set([hx, hy, hz], i * 3);
      lit.set([hx, hy, hz], i * 3);
      // a coloured street's lamp: its light leaves the amber map for the coloured one as the night comes
      const t = TINTS[this.tint(n.l)]!;
      const k = t.amber ? 0 : night;
      dim[i] = 1 - k;
      const shown = this.shown.setRGB(1, 1, 1).lerp(t.shown, k);
      this.glowTint.set([shown.r, shown.g, shown.b], i * 3);
      this.heads.setColorAt(i, shown);
      if (k > 0) {
        coloured.light.set([hx, hz, CFG.radius], turned * 3);
        coloured.tint.set([t.light.x * k, t.light.y * k, t.light.z * k], turned * 3);
        turned++;
      }
    }
    coloured.count = turned;
    this.neon.changed();
    if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;
    (this.glow.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    this.map.centre(x, z);
    // heights are told from the nearest lamp's
    this.map.show(near.length, near.length ? lit[1]! : 0);
    this.poles.count = this.heads.count = near.length;
    this.poles.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    const pos = this.glow.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.needsUpdate = true;
    this.glow.geometry.setDrawRange(0, near.length);
  }

  /** Which of `TINTS` a lamp has: its street's, by the street's name (a street with none: by the road). */
  private tint(l: StreetLamp): number {
    let i = this.tintOf.get(l);
    if (i !== undefined) return i;
    const hit = this.world.nearestRoad(l.x, l.y, 30 * M, (r) => r.drivable);
    const at = hit ? ofName(hit.road.name || `#${hit.road.osmId}`) : 0;
    i = Math.max(0, TINTS.findIndex((t) => at < t.upTo));
    this.tintOf.set(l, i);
    return i;
  }

  /** The deck a lamp of a bridge's road stands by (the nearest point of its road), once a lamp. */
  private bridgeOf(l: StreetLamp): { x: number; z: number } | null {
    if (this.bridgesOf !== this.world.rev) {
      this.bridgesOf = this.world.rev;
      this.onBridge = new WeakMap();
      this.tintOf = new WeakMap();
    }
    let on = this.onBridge.get(l);
    if (on !== undefined) return on;
    const hit = this.world.nearestRoad(l.x, l.y, 30 * M, (r) => r.drivable);
    const reach = (CFG.kerb + CFG.moveBack + 1) * M;
    // the lamp's own road is the one its arm reaches over
    const ahead = hit ? Math.cos(l.angle) * (hit.x - l.x) + Math.sin(l.angle) * (hit.y - l.y) : 0;
    on = hit && hit.road.bridge && hit.dist <= hit.road.width / 2 + reach && ahead > hit.dist * 0.7 ? { x: hit.x * S, z: hit.y * S } : null;
    this.onBridge.set(l, on);
    return on;
  }

  /** A street's lamp under a bridge whose deck is too low for it: its head would come up through the deck, and light it. */
  private underDeck(l: StreetLamp, ground: Ground, deck: Ground): boolean {
    if (this.bridgeOf(l)) return false;
    const x = l.x * S,
      z = l.y * S;
    const over = deck(x, z) - ground(x, z);
    return over > 1 && over < CFG.height + 1.5;
  }
}
