import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash32, lerp } from '../../core/math';
import { ICE, getThrower, isThrower } from '../../data/frost';
import type { Frost } from '../../entities/frost';
import type { Game } from '../../Game';
import { S } from './util';
import type { Ground } from './util';

/** Shots and frozen bodies drawn at once, at most. */
const SHOTS = 160;
const BODIES = 64;
/** An ice statue's size round a body (m): its width, how tall it stands. */
const SHELL_W = 0.62;
const SHELL_H = 2.02;
/** Blasters drawn in heroes' hands at once, at most. */
const HELD = 16;

/**
 * Frost as the view sees it (`docs/tasks/frost.md`): every snowball and bolt in the air,
 * and the ice round every frozen body (an ice statue; while only cold, ice creeping up the
 * legs). Two draw calls in all (instanced): a phone pays per draw call. What frost does
 * is `systems/Shots.ts` and `entities/frost.ts`.
 */
export class Frost3D {
  readonly group = new THREE.Group();
  private readonly balls: THREE.InstancedMesh;
  private readonly shells: THREE.InstancedMesh;
  /** Ice on the road: a flat, glassy disc a patch. */
  private readonly patches: THREE.InstancedMesh;
  /** A blaster in a hero's hand: its body of ice and glass, and the glow at its muzzle and in its tank. */
  private readonly bodies: THREE.InstancedMesh;
  private readonly glows: THREE.InstancedMesh;
  private readonly at = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly e = new THREE.Euler();

  constructor() {
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const ballMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#56708a' });
    this.balls = new THREE.InstancedMesh(ball, ballMat, SHOTS);
    this.balls.setColorAt(0, this.c.set('#ffffff'));
    this.balls.frustumCulled = false;
    this.balls.count = 0;
    // a block of ice: faceted, a little narrower at the top, open to the light
    const shell = new THREE.CylinderGeometry(0.42, 0.5, 1, 7, 1, false);
    shell.translate(0, 0.5, 0);
    const shellMat = new THREE.MeshPhongMaterial({
      color: '#bfe6ff', emissive: '#244a66', specular: '#ffffff', shininess: 90, transparent: true, opacity: 0.52, depthWrite: false, flatShading: true,
    });
    this.shells = new THREE.InstancedMesh(shell, shellMat, BODIES);
    this.shells.frustumCulled = false;
    this.shells.count = 0;
    this.shells.renderOrder = 31;
    // a toy of ice: a rounded body along +X (its length scaled per blaster), a grip, a glassy tank on top
    const body = new THREE.CylinderGeometry(0.045, 0.06, 1, 8);
    body.rotateZ(-Math.PI / 2);
    body.translate(0.5, 0, 0);
    const grip = new THREE.BoxGeometry(0.06, 0.12, 0.05);
    grip.translate(0.08, -0.08, 0);
    const blasterMat = new THREE.MeshPhongMaterial({ color: '#ffffff', emissive: '#1b3a52', specular: '#ffffff', shininess: 80, transparent: true, opacity: 0.85 });
    this.bodies = new THREE.InstancedMesh(mergeGeometries([body.toNonIndexed(), grip.toNonIndexed()])!, blasterMat, HELD);
    this.bodies.setColorAt(0, this.c.set('#ffffff'));
    this.bodies.frustumCulled = false;
    this.bodies.count = 0;
    const glow = new THREE.IcosahedronGeometry(0.05, 1);
    this.glows = new THREE.InstancedMesh(glow, new THREE.MeshBasicMaterial({ color: '#ffffff' }), HELD * 2);
    this.glows.setColorAt(0, this.c.set('#ffffff'));
    this.glows.frustumCulled = false;
    this.glows.count = 0;
    const disc = new THREE.CircleGeometry(1, 28);
    disc.rotateX(-Math.PI / 2);
    const iceMat = new THREE.MeshPhongMaterial({
      color: '#cfefff', emissive: '#1d3d52', specular: '#ffffff', shininess: 120, transparent: true, opacity: 0.62,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.patches = new THREE.InstancedMesh(disc, iceMat, ICE.most);
    this.patches.frustumCulled = false;
    this.patches.count = 0;
    this.patches.renderOrder = 2;
    this.group.add(this.balls, this.shells, this.bodies, this.glows, this.patches);
  }

  /** The patches of ice on the road, each a disc on the ground that shrinks as it melts (none indoors). */
  private ice(g: Game, ground: Ground, space: string): void {
    let k = 0;
    if (space === '') {
      for (const p of g.ice.list) {
        const left = g.ice.left(p);
        if (left <= 0 || k >= ICE.most) continue;
        const x = p.x * S,
          z = p.y * S,
          r = p.r * S * (0.4 + 0.6 * left);
        this.e.set(0, (hash32(p.id) % 628) / 100, 0);
        this.q.setFromEuler(this.e);
        this.p.set(x, ground(x, z) + 0.04, z);
        this.s.set(r, 1, r * 0.86);
        this.m.compose(this.p, this.q, this.s);
        this.patches.setMatrixAt(k++, this.m);
      }
    }
    this.patches.count = k;
    this.patches.visible = k > 0;
    if (k) this.patches.instanceMatrix.needsUpdate = true;
  }

  /** Every hero holding a blaster (on foot, in the street), at their right hand: the real body's, else where the boxes have it. */
  private held(g: Game, alpha: number, ground: Ground, space: string, hand: (key: object, out: THREE.Vector3) => THREE.Vector3 | null, time: number): void {
    let b = 0,
      l = 0;
    for (const s of g.slots) {
      const p = s.player;
      if (b >= HELD || p.vehicle || p.dead || p.indoor !== space || !isThrower(s.arsenal.held)) continue;
      const d = getThrower(s.arsenal.held);
      const look = d.blaster;
      if (!look) continue;
      const a = p.rangle(alpha);
      const x = p.rx(alpha) * S,
        z = p.ry(alpha) * S;
      const at = hand(s, this.at) ?? this.at.set(x - Math.sin(a) * 0.24 + Math.cos(a) * 0.1, ground(x, z) + p.rz(alpha) * S + 0.95, z + Math.cos(a) * 0.24 + Math.sin(a) * 0.1);
      this.e.set(0, -a, 0);
      this.q.setFromEuler(this.e);
      this.s.set(look.long, 1, 1);
      this.m.compose(at, this.q, this.s);
      this.bodies.setMatrixAt(b, this.m);
      this.bodies.setColorAt(b, this.c.set(look.body));
      b++;
      // the muzzle glows, and the tank breathes
      const pulse = 0.85 + 0.15 * Math.sin(time * 5 + p.id);
      for (const [along, up, r] of [
        [look.long, 0, 0.9 * pulse],
        [look.long * 0.45, 0.07, 1.1],
      ] as const) {
        this.p.set(at.x + Math.cos(a) * along, at.y + up, at.z + Math.sin(a) * along);
        this.s.setScalar(r);
        this.m.compose(this.p, this.q, this.s);
        this.glows.setMatrixAt(l, this.m);
        this.glows.setColorAt(l, this.c.set(look.glow));
        l++;
      }
    }
    this.bodies.count = b;
    this.glows.count = l;
    this.bodies.visible = b > 0;
    this.glows.visible = l > 0;
    if (b) {
      this.bodies.instanceMatrix.needsUpdate = true;
      this.glows.instanceMatrix.needsUpdate = true;
      if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
      if (this.glows.instanceColor) this.glows.instanceColor.needsUpdate = true;
    }
  }

  sync(g: Game, alpha: number, time: number, ground: Ground, space: string, hand: (key: object, out: THREE.Vector3) => THREE.Vector3 | null): void {
    this.held(g, alpha, ground, space, hand, time);
    this.ice(g, ground, space);
    let n = 0;
    if (space === '') {
      for (const sh of g.shots.list) {
        if (n >= SHOTS) break;
        const x = lerp(sh.px, sh.x, alpha) * S,
          z = lerp(sh.py, sh.y, alpha) * S;
        this.p.set(x, ground(x, z) + lerp(sh.pz, sh.z, alpha) * S, z);
        const r = sh.def.size / 2;
        this.s.set(r, r, r);
        this.q.identity();
        this.m.compose(this.p, this.q, this.s);
        this.balls.setMatrixAt(n, this.m);
        this.balls.setColorAt(n, this.c.set(sh.def.color));
        n++;
      }
    }
    this.balls.count = n;
    this.balls.visible = n > 0;
    if (n) {
      this.balls.instanceMatrix.needsUpdate = true;
      if (this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
    }

    let b = 0;
    const body = (f: Frost, x: number, y: number, feet: number, key: number, indoor: string): void => {
      if (b >= BODIES || indoor !== space || (f.frozen <= 0 && f.cold < 0.2)) return;
      const X = x * S,
        Z = y * S;
      // frozen: the whole statue, shivering a little near the end; only cold: ice up the legs
      const h = f.frozen > 0 ? SHELL_H : SHELL_H * 0.45 * f.cold;
      const shiver = f.frozen > 0 && f.frozen < 1.2 ? Math.sin(time * 60 + key) * 0.012 : 0;
      this.p.set(X + shiver, ground(X, Z) + feet * S - 0.05, Z);
      const k = hash32(key);
      this.e.set(0, ((k & 255) / 255) * Math.PI, 0);
      this.q.setFromEuler(this.e);
      const w = SHELL_W * (f.frozen > 0 ? 1 : 0.85);
      this.s.set(w, h, w);
      this.m.compose(this.p, this.q, this.s);
      this.shells.setMatrixAt(b++, this.m);
    };
    for (const o of g.npcs) if (o.alive && !o.vehicle) body(o.frost, o.rx(alpha), o.ry(alpha), o.z, o.id, o.indoor);
    for (const s of g.slots) {
      const p = s.player;
      if (!p.vehicle && !p.dead) body(p.frost, p.rx(alpha), p.ry(alpha), p.rz(alpha), p.id, p.indoor);
    }
    this.shells.count = b;
    this.shells.visible = b > 0;
    if (b) this.shells.instanceMatrix.needsUpdate = true;
  }
}
