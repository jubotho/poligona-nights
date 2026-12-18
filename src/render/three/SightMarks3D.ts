import * as THREE from 'three';
import { SIGHT_MARK } from '../../data/sights';
import type { Slot } from '../../game/Slot';
import { S } from './util';
import type { Ground } from './util';

/** The most columns drawn at once (the nearest are, within `SIGHT_MARK.reach`). */
const MOST = 48;

/** A column: its colour, see-through toward its top; how much of it shows is each one's `fade`. */
const VERTEX = /* glsl */ `
attribute float fade;
varying float vFade;
varying float vUp;
void main() {
  vFade = fade;
  vUp = position.y;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const FRAGMENT = /* glsl */ `
uniform vec3 color;
uniform float opacity;
varying float vFade;
varying float vUp;
void main() {
  gl_FragColor = vec4(color, opacity * vFade * (1.0 - 0.85 * vUp * vUp));
}`;

/**
 * A thin red column over every sight to be photographed (a monument, `SIGHT_PHOTO`) this
 * player has not photographed yet, near them: where it stands is what the page was told
 * (`g.sights.marks()`), what they photographed is their `stats.seen`. All of them are one draw
 * call: one instanced mesh, blended as it is (red against a bright sky too: added light went
 * white there), each fading by an attribute of its own.
 */
export class SightMarks3D {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly fade = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
  /** What this player has photographed, of each kind: made again when its list grows. */
  private readonly seen = new Map<string, { of: readonly string[]; length: number; ids: Set<string> }>();
  /** The marks within reach this frame, nearest first (kept: no array a frame). */
  private readonly near: number[] = [];
  private dists = new Float64Array(0);

  constructor() {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0);
    geo.setAttribute('fade', this.fade);
    const mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(SIGHT_MARK.color) }, opacity: { value: SIGHT_MARK.opacity } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MOST);
    this.mesh.renderOrder = 44;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Whether this player has photographed it. */
  private has(me: Slot, kind: string, id: string): boolean {
    const list = me.stats.seen[kind] ?? [];
    let k = this.seen.get(kind);
    if (!k || k.of !== list || k.length !== list.length) this.seen.set(kind, (k = { of: list, length: list.length, ids: new Set(list) }));
    return k.ids.has(id);
  }

  /** `eyeX` / `eyeZ`: the camera (metres); `outside`: on the street, not taking a picture (not in it either). */
  sync(me: Slot, eyeX: number, eyeZ: number, ground: Ground, time: number, outside: boolean): void {
    const mesh = this.mesh;
    mesh.count = 0;
    if (!outside) return;
    const marks = me.g.sights.marks();
    if (!marks.length) return;
    const k = SIGHT_MARK;
    const w = k.radius * (0.9 + 0.1 * Math.sin(time * 3));
    if (this.dists.length < marks.length) this.dists = new Float64Array(marks.length);
    const dists = this.dists,
      order = this.near;
    order.length = 0;
    for (let i = 0; i < marks.length; i++) {
      const [id, kind, x, y] = marks[i]!;
      const d = Math.hypot(x * S - eyeX, y * S - eyeZ);
      if (d > k.reach || this.has(me, kind, id)) continue;
      dists[i] = d;
      order.push(i);
    }
    if (order.length > MOST) order.sort((a, b) => dists[a]! - dists[b]!);
    let n = 0;
    for (const i of order) {
      if (n >= MOST) break;
      const [, , x, y] = marks[i]!;
      const mx = x * S,
        mz = y * S;
      const d = dists[i]!;
      const near = Math.min(1, Math.max(0, (d - k.fadeFrom) / (k.fadeTo - k.fadeFrom)));
      // and fainter far away, so that the near ones stand out, not a forest of them
      const far = 1 - 0.5 * Math.min(1, d / k.reach);
      if (near < 0.01) continue;
      this.m.makeScale(w, k.height, w).setPosition(mx, ground(mx, mz), mz);
      mesh.setMatrixAt(n, this.m);
      this.fade.setX(n, near * far);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    this.fade.needsUpdate = true;
  }
}
