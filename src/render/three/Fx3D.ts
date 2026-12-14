import * as THREE from 'three';
import { clamp01 } from '../../core/math';
import { SKID_LIFE } from '../../systems/FxSystem';
import type { FxSystem } from '../../systems/FxSystem';
import { S, parseColor } from './util';
import type { Ground } from './util';

const MAX_SPRITES = 1100;
const MAX_SKIDS = 1500;

// modes: 0 soft disc facing the camera, 1 ring facing the camera, 2 soft disc on the ground, 3 solid chip
const VERT = /* glsl */ `
attribute vec3 iPos;
attribute float iSize;
attribute vec4 iColor;
attribute float iMode;
attribute float iRot;
varying vec2 vUv;
varying vec4 vColor;
varying float vMode;
void main() {
  vUv = position.xy;
  vColor = iColor;
  vMode = iMode;
  float c = cos(iRot), s = sin(iRot);
  vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iSize;
  if (iMode > 1.5 && iMode < 2.5) {
    gl_Position = projectionMatrix * viewMatrix * vec4(iPos.x + q.x, iPos.y, iPos.z + q.y, 1.0);
  } else {
    vec4 mv = viewMatrix * vec4(iPos, 1.0);
    mv.xy += q;
    gl_Position = projectionMatrix * mv;
  }
}`;
const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying float vMode;
void main() {
  float d = length(vUv);
  float a;
  if (vMode < 0.5) a = smoothstep(1.0, 0.0, d);
  else if (vMode < 1.5) a = smoothstep(1.0, 0.86, d) * smoothstep(0.6, 0.86, d);
  else if (vMode < 2.5) a = smoothstep(1.0, 0.2, d);
  else a = step(max(abs(vUv.x), abs(vUv.y)), 0.8);
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #include <colorspace_fragment>
}`;

class SpriteBatch {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private pos = new Float32Array(MAX_SPRITES * 3);
  private size = new Float32Array(MAX_SPRITES);
  private color = new Float32Array(MAX_SPRITES * 4);
  private mode = new Float32Array(MAX_SPRITES);
  private rot = new Float32Array(MAX_SPRITES);
  private attrs: THREE.InstancedBufferAttribute[];
  n = 0;

  constructor(additive: boolean, order: number) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    const attr = (name: string, arr: Float32Array, n: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(arr, n);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.attrs = [attr('iPos', this.pos, 3), attr('iSize', this.size, 1), attr('iColor', this.color, 4), attr('iMode', this.mode, 1), attr('iRot', this.rot, 1)];
    geo.instanceCount = 0;
    this.geo = geo;
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  begin(): void {
    this.n = 0;
  }
  /** Position and size in metres. */
  add(x: number, y: number, z: number, size: number, c: THREE.Color, alpha: number, mode: number, rot = 0): void {
    const i = this.n;
    if (i >= MAX_SPRITES || alpha <= 0.004) return;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.size[i] = size;
    this.color[i * 4] = c.r;
    this.color[i * 4 + 1] = c.g;
    this.color[i * 4 + 2] = c.b;
    this.color[i * 4 + 3] = alpha;
    this.mode[i] = mode;
    this.rot[i] = rot;
    this.n = i + 1;
  }
  end(): void {
    this.geo.instanceCount = this.n;
    for (const a of this.attrs) a.needsUpdate = true;
  }
}

const BLOOD = new THREE.Color('#760a16');
const SOOT = new THREE.Color('#0c0a0a');
const OIL = new THREE.Color('#0c0c10');
const BRASS = new THREE.Color('#d9a441');

/**
 * The FxSystem in 3D: smoke that rises, sparks, fireballs, shockwaves, debris,
 * blood and scorch marks on the ground, tyre marks, and short-lived lights for
 * explosions and muzzle flashes.
 */
export class Fx3D {
  readonly group = new THREE.Group();
  private soft = new SpriteBatch(false, 50);
  private glow = new SpriteBatch(true, 51);
  private skidGeo = new THREE.BufferGeometry();
  private skidPos = new Float32Array(MAX_SKIDS * 18);
  private skidCol = new Float32Array(MAX_SKIDS * 24);
  private lights: THREE.PointLight[] = [];
  private frame = 0;

  constructor() {
    this.group.add(this.soft.mesh, this.glow.mesh);
    const pa = new THREE.BufferAttribute(this.skidPos, 3),
      ca = new THREE.BufferAttribute(this.skidCol, 4);
    pa.setUsage(THREE.DynamicDrawUsage);
    ca.setUsage(THREE.DynamicDrawUsage);
    this.skidGeo.setAttribute('position', pa);
    this.skidGeo.setAttribute('color', ca);
    this.skidGeo.setDrawRange(0, 0);
    const skids = new THREE.Mesh(
      this.skidGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -9, polygonOffsetUnits: -18,
      }),
    );
    skids.frustumCulled = false;
    skids.renderOrder = 8;
    this.group.add(skids);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 30, 1.6);
      this.lights.push(l);
      this.group.add(l);
    }
  }

  /** Effects stand on the real ground: their heights are above `ground`. */
  sync(fx: FxSystem, ground: Ground): void {
    this.frame++;
    const now = fx.time;
    const soft = this.soft,
      glow = this.glow;
    soft.begin();
    glow.begin();

    // ---- things lying on the ground
    for (const d of fx.decals) {
      const fade = clamp01((d.life - (now - d.born)) / 8);
      if (fade <= 0) continue;
      const c = d.kind === 'blood' ? BLOOD : d.kind === 'scorch' ? SOOT : OIL;
      const a = (d.kind === 'blood' ? 0.8 : d.kind === 'scorch' ? 0.85 : 0.6) * fade;
      soft.add(d.x * S, ground(d.x * S, d.y * S) + 0.1, d.y * S, d.r * S * (d.kind === 'scorch' ? 1.15 : 0.95), c, a, 2, d.rot);
    }
    for (const c of fx.casings) soft.add(c.x * S, ground(c.x * S, c.y * S) + 0.06 + c.z * S * 0.4, c.y * S, 0.05, BRASS, 1, 3, c.rot);

    // ---- particles: the simulation is flat, so height comes from each particle's age
    for (const p of fx.particles) {
      const t = clamp01(p.life / p.max);
      const age = p.max - p.life;
      const x = p.x * S,
        z = p.y * S;
      const gy = ground(x, z);
      const size = p.size * S;
      switch (p.kind) {
        case 'smoke':
        case 'dust': {
          const a = (p.kind === 'dust' ? 0.3 : 0.44) * Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 6 + 0.25);
          soft.add(x, gy + (p.kind === 'dust' ? 0.3 : 0.9) + age * (p.kind === 'dust' ? 0.7 : 2.6), z, size * 1.15, parseColor(p.color), a, 0);
          break;
        }
        case 'fire':
          glow.add(x, gy + 0.7 + age * 2.2, z, size * 2.1, parseColor(p.color), t * 0.9, 0);
          break;
        case 'spark':
          glow.add(x, gy + 0.9 + Math.sin(t * Math.PI) * 0.8, z, Math.max(0.08, size * 1.4), parseColor(p.color), t, 0);
          break;
        case 'flash':
          glow.add(x, gy + 1.3, z, size * 0.9, parseColor(p.color), 0.95, 0);
          break;
        case 'ring':
          glow.add(x, gy + 0.6, z, size, parseColor(p.color), t * 0.8, 1);
          break;
        case 'blood':
          soft.add(x, gy + 0.2 + Math.sin(t * Math.PI) * 0.9, z, size * 1.1, parseColor(p.color), t, 0);
          break;
        default:
          // debris and glass tumble through a short arc
          soft.add(x, gy + 0.15 + Math.sin(t * Math.PI) * 1.6, z, size * 0.7, parseColor(p.color), Math.min(1, t * 2), 3, p.rot);
      }
    }
    soft.end();
    glow.end();

    // ---- tyre marks: rebuilt every other frame while there are any
    if (this.frame % 2 === 0) {
      let n = 0;
      const pos = this.skidPos,
        col = this.skidCol;
      const skids = fx.skids;
      for (let i = skids.length - 1; i >= 0 && n < MAX_SKIDS; i--) {
        const s = skids[i]!;
        const age = now - s.born;
        if (age > SKID_LIFE) continue;
        const a = s.a * (1 - age / SKID_LIFE) * 0.62;
        const dx = s.x2 - s.x1,
          dy = s.y2 - s.y1;
        const l = Math.hypot(dx, dy);
        if (l < 1e-3) continue;
        const nx = (-dy / l) * 1.7,
          ny = (dx / l) * 1.7; // half width in world px (≈ 12 cm)
        const o = n * 18;
        const quad = [s.x1 + nx, s.y1 + ny, s.x2 + nx, s.y2 + ny, s.x2 - nx, s.y2 - ny, s.x1 + nx, s.y1 + ny, s.x2 - nx, s.y2 - ny, s.x1 - nx, s.y1 - ny];
        for (let k = 0; k < 6; k++) {
          const qx = quad[k * 2]! * S,
            qz = quad[k * 2 + 1]! * S;
          pos[o + k * 3] = qx;
          pos[o + k * 3 + 1] = ground(qx, qz) + 0.085;
          pos[o + k * 3 + 2] = qz;
          const co = n * 24 + k * 4;
          col[co] = 0.02;
          col[co + 1] = 0.02;
          col[co + 2] = 0.025;
          col[co + 3] = a;
        }
        n++;
      }
      this.skidGeo.setDrawRange(0, n * 6);
      (this.skidGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.skidGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }

    // ---- flashes of real light for the strongest effects
    const ranked = fx.lights.slice().sort((a, b) => (b.life / b.max) * b.r - (a.life / a.max) * a.r);
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i]!;
      const f = ranked[i];
      if (!f) {
        l.intensity = 0;
        continue;
      }
      const k = clamp01(f.life / f.max);
      l.position.set(f.x * S, ground(f.x * S, f.y * S) + 2.4, f.y * S);
      l.color.copy(parseColor(f.color));
      l.distance = Math.max(8, f.r * S * 1.5);
      l.intensity = k * Math.min(900, 30 + f.r * S * 34);
    }
  }
}
