import * as THREE from 'three';
import { hash32, lerp } from '../../core/math';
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
    this.group.add(this.balls, this.shells);
  }

  sync(g: Game, alpha: number, time: number, ground: Ground, space: string): void {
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
