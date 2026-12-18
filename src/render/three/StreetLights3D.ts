import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { M } from '../../core/math';
import { WORLD_CONFIG } from '../../data/world';
import type { StreetLamp } from '../../world/StreetLamps';
import type { WorldMap } from '../../world/WorldMap';
import { S } from './util';
import type { Ground } from './util';

const CFG = WORLD_CONFIG.streetLights;
/** The most lamps a shader lights the city with (the computer's count; a phone uses fewer of them). */
export const LAMP_SLOTS = Math.max(CFG.nearest.computer, CFG.nearest.phone);
/** Poles drawn at most. */
const POLES = 700;
/** How far the arm reaches over the road (metres). */
const ARM = 1.6;

/** GLSL: `lampLight(p)`, the light of the nearest street lamps at a point of the scene (metres). */
export const LAMP_GLSL = /* glsl */ `
#define LAMP_SLOTS ${LAMP_SLOTS}
uniform vec3 uLamps[LAMP_SLOTS];
uniform int uLampCount;
uniform float uLampOn;
uniform vec3 uLampColor;
uniform float uLampRadius;
vec3 lampLight(vec3 p) {
  vec3 sum = vec3(0.0);
  if (uLampOn <= 0.0) return sum;
  float r2 = uLampRadius * uLampRadius;
  for (int i = 0; i < LAMP_SLOTS; i++) {
    if (i >= uLampCount) break;
    vec3 l = uLamps[i] - p;
    float d2 = dot(l, l);
    if (d2 > r2) continue;
    float f = 1.0 - d2 / r2;
    sum += vec3(f * f);
  }
  return sum * uLampColor * uLampOn;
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
 * Google's city round them through `lampLight` in its shader (see `Sky3D.tint`): the
 * `nearest` lamps to the camera, found again as it moves.
 */
export class StreetLights3D {
  readonly group = new THREE.Group();
  readonly uniforms = {
    uLamps: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Vector3()) },
    uLampCount: { value: 0 },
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
    private readonly slots: number,
  ) {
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
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
    });
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(this.glowPos, 3));
    this.glow = new THREE.Points(gg, this.glowMat);
    this.glow.frustumCulled = false;
    for (const m of [this.poles, this.heads]) {
      m.count = 0;
      m.frustumCulled = false;
    }
    this.group.add(this.poles, this.heads, this.glow);
  }

  /**
   * Per frame: `x`, `z` the camera (metres), `lights` 0–1 how far the street lights are on;
   * `ground` the street, `deck` a bridge's deck at a point (NaN where there is none), which
   * a bridge's lamps stand on.
   */
  update(x: number, z: number, lights: number, ground: Ground, deck: Ground): void {
    const u = this.uniforms;
    u.uLampOn.value = lights;
    this.glowMat.opacity = lights * 0.9;
    this.glow.visible = lights > 0.01;
    this.headMat.color.copy(this.off).lerp(this.on, lights);
    // again once the camera has moved, and every second (the ground under far lamps gets measured late)
    const now = performance.now();
    if (Math.hypot(x - this.lastX, z - this.lastZ) < 4 && now - this.lastAt < 1000) return;
    this.lastX = x;
    this.lastZ = z;
    this.lastAt = now;
    this.place(x, z, ground, deck);
  }

  private place(x: number, z: number, ground: Ground, deck: Ground): void {
    const r = CFG.drawn;
    const near = this.near;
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
      if (i < this.slots) this.uniforms.uLamps.value[i]!.set(hx, hy, hz);
    }
    this.poles.count = this.heads.count = near.length;
    this.poles.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    const pos = this.glow.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.needsUpdate = true;
    this.glow.geometry.setDrawRange(0, near.length);
    this.uniforms.uLampCount.value = Math.min(this.slots, near.length);
  }

  /** The deck a lamp of a bridge's road stands by (the nearest point of its road), once a lamp. */
  private bridgeOf(l: StreetLamp): { x: number; z: number } | null {
    if (this.bridgesOf !== this.world.rev) {
      this.bridgesOf = this.world.rev;
      this.onBridge = new WeakMap();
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
