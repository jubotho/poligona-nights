import * as THREE from 'three';
import { M, hash32 } from '../../core/math';
import type { Game } from '../../Game';
import { shownYaw } from './fireParts';
import { S } from './util';
import type { LevelGround } from './util';

/** Drops along one jet, drops of its splash, and how many jets are drawn at once. */
const DROPS = 220;
const SPLASH = 60;
const JETS = 4;
/** How fast the drops run along the arc (m/s), how high the arc rises over its length. */
const FLOW = 24;
const RISE = 0.14;

const DROP = new THREE.IcosahedronGeometry(1, 0);

/**
 * The water of every cannon that sprays (`Vehicle.hose`): drops running along an arc from
 * the nozzle to where it lands (short of the first wall), and a splash there. One draw call
 * for all of them; the drops move by the view's clock alone (what the water does is
 * `systems/Hoses.ts`).
 */
export class Water3D {
  readonly group = new THREE.Group();
  private readonly drops: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private static readonly X = new THREE.Vector3(1, 0, 0);

  constructor() {
    const mat = new THREE.MeshLambertMaterial({ color: '#cfe8ff', emissive: '#2c4a66', transparent: true, opacity: 0.8, depthWrite: false });
    this.drops = new THREE.InstancedMesh(DROP, mat, JETS * (DROPS + SPLASH));
    this.drops.frustumCulled = false;
    this.drops.count = 0;
    this.drops.renderOrder = 30;
    this.group.add(this.drops);
  }

  sync(g: Game, alpha: number, time: number, on: LevelGround, space: string): void {
    let n = 0,
      jets = 0;
    if (space === '') {
      for (const v of g.vehicles) {
        const h = v.hose,
          d = v.def.hose;
        if (!h?.on || !d || !v.alive || jets >= JETS) continue;
        jets++;
        const a = v.rangle(alpha),
          yaw = a + shownYaw(v, alpha);
        const nx = v.rx(alpha) + Math.cos(a) * d.at * M,
          ny = v.ry(alpha) + Math.sin(a) * d.at * M;
        const dx = Math.cos(yaw),
          dy = Math.sin(yaw);
        let reach = h.reach;
        const wall = g.world.raycast(nx, ny, nx + dx * reach, ny + dy * reach);
        if (wall) reach *= wall.t;
        // from the level the engine stands on, onto the same
        const ground = on(v.level);
        const x0 = nx * S,
          z0 = ny * S,
          y0 = ground(x0, z0) + d.height + 0.1;
        const x1 = (nx + dx * reach) * S,
          z1 = (ny + dy * reach) * S,
          y1 = ground(x1, z1);
        const len = reach * S;
        const rise = len * RISE + 0.4;
        const seed = hash32(v.id);
        for (let i = 0; i < DROPS; i++) {
          const k = hash32(seed + i * 7919);
          const u = (i / DROPS + (time * FLOW) / Math.max(4, len) + (k & 255) / 2550) % 1;
          // spreading as it goes, falling apart near the end
          const spread = 0.05 + u * u * 0.9;
          const side = (((k >>> 8) & 255) / 255 - 0.5) * spread,
            up = (((k >>> 16) & 255) / 255 - 0.5) * spread;
          this.p.set(x0 + (x1 - x0) * u - dy * side, y0 + (y1 - y0) * u + 4 * rise * u * (1 - u) + up, z0 + (z1 - z0) * u + dx * side);
          // a drop drawn long along the way it flies: the jet reads as one stream
          const r = 0.11 + u * 0.24;
          this.t.set(x1 - x0, y1 - y0 + 4 * rise * (1 - 2 * u), z1 - z0).normalize();
          this.q.setFromUnitVectors(Water3D.X, this.t);
          this.s.set(r * 3.2, r, r);
          this.m.compose(this.p, this.q, this.s);
          this.drops.setMatrixAt(n++, this.m);
        }
        for (let i = 0; i < SPLASH; i++) {
          const k = hash32(seed ^ (i * 104729));
          const t = (i / SPLASH + time * 1.9 + (k & 255) / 255) % 1;
          const ang = (((k >>> 8) & 1023) / 1023) * Math.PI * 2;
          const out = 0.3 + t * (1.2 + ((k >>> 18) & 63) / 40);
          this.p.set(x1 + Math.cos(ang) * out, y1 + Math.sin(t * Math.PI) * (0.5 + ((k >>> 24) & 63) / 70), z1 + Math.sin(ang) * out);
          const r = 0.26 * (1 - t) + 0.06;
          this.q.identity();
          this.s.set(r, r, r);
          this.m.compose(this.p, this.q, this.s);
          this.drops.setMatrixAt(n++, this.m);
        }
      }
    }
    this.drops.count = n;
    this.drops.visible = n > 0;
    if (n) this.drops.instanceMatrix.needsUpdate = true;
  }
}
