import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash32, lerp } from '../../core/math';
import { ICE, PEEL } from '../../data/frost';
import type { Frost } from '../../entities/frost';
import type { Game } from '../../Game';
import type { Slot } from '../../game/Slot';
import type { Actors3D } from './Actors3D';
import { inHand } from './Throwers3D';
import type { Held, Holder } from './Throwers3D';
import { S } from './util';
import type { Ground, LevelGround } from './util';

/** Shots and frozen bodies drawn at once, at most. */
const SHOTS = 160;
const BODIES = 64;
/** An ice statue's size round a body (m): its width, how tall it stands. */
const SHELL_W = 0.62;
const SHELL_H = 2.02;
/** Blasters drawn in hands at once, at most. */
const HELD = 32;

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
  /** A banana's peel on the road: its flaps spread on the ground round a stub. */
  private readonly peels: THREE.InstancedMesh;
  /** A blaster in a hero's hand: its body of ice and glass, and the glow at its muzzle and in its tank. */
  private readonly bodies: THREE.InstancedMesh;
  private readonly glows: THREE.InstancedMesh;
  private readonly at = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly top = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly e = new THREE.Euler();

  /** `actors`: whose hands hold and throw it. */
  constructor(private readonly actors: Actors3D) {
    // round enough to be looked at in the hand
    const ball = new THREE.IcosahedronGeometry(1, 3);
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
    const flaps = [0, 1, 2, 3].map((i) => new THREE.ConeGeometry(0.13, 0.62, 5).scale(1, 1, 0.3).translate(0, 0.31, 0).rotateX(1.35 + (i % 2) * 0.12).rotateY((i * Math.PI) / 2 + 0.3));
    const stub = new THREE.ConeGeometry(0.09, 0.34, 6).translate(0, 0.17, 0);
    this.peels = new THREE.InstancedMesh(mergeGeometries([...flaps, stub])!, new THREE.MeshLambertMaterial({ color: '#ffd83d', emissive: '#4a3c08' }), PEEL.most);
    this.peels.frustumCulled = false;
    this.peels.count = 0;
    this.group.add(this.balls, this.shells, this.bodies, this.glows, this.patches, this.peels);
  }

  /** Whose view it is. */
  private me: Slot | null = null;

  /** The patches of ice on the road, each a disc on the ground that shrinks as it melts, and the peels thrown there (none indoors). */
  private ice(g: Game, ground: Ground, space: string): void {
    let k = 0,
      n = 0;
    if (space === '') {
      for (const p of g.ice.list) {
        const left = g.ice.left(p);
        if (left <= 0 || (p.peel ? n >= PEEL.most : k >= ICE.most)) continue;
        const x = p.x * S,
          z = p.y * S,
          r = p.r * S * (0.4 + 0.6 * left);
        this.e.set(0, (hash32(p.id) % 628) / 100, 0);
        this.q.setFromEuler(this.e);
        this.p.set(x, ground(x, z) + 0.04, z);
        if (p.peel) {
          this.m.compose(this.p, this.q, this.s.setScalar(Math.min(1, left * 8)));
          this.peels.setMatrixAt(n++, this.m);
          continue;
        }
        this.s.set(r, 1, r * 0.86);
        this.m.compose(this.p, this.q, this.s);
        this.patches.setMatrixAt(k++, this.m);
      }
    }
    this.patches.count = k;
    this.patches.visible = k > 0;
    if (k) this.patches.instanceMatrix.needsUpdate = true;
    this.peels.count = n;
    this.peels.visible = n > 0;
    if (n) this.peels.instanceMatrix.needsUpdate = true;
  }

  /** What players and officers hold: a blaster in the palm, pointing where they look; balls are drawn with the shots (`sync`). */
  private held(actors: Actors3D, time: number): void {
    let b = 0,
      l = 0;
    for (const [s, h] of actors.throwers.now()) {
      const look = h.def.blaster;
      if (!look || b >= HELD || !h.motion.up) continue;
      const at = this.grip(h, s, look.long, this.at);
      this.q.setFromRotationMatrix(this.m.makeBasis(this.dir, this.top, h.frame.right));
      this.s.set(look.long, 1, 1);
      this.m.compose(at, this.q, this.s);
      this.bodies.setMatrixAt(b, this.m);
      this.bodies.setColorAt(b, this.c.set(look.body));
      b++;
      // the muzzle glows, and the tank breathes
      const pulse = 0.85 + 0.15 * Math.sin(time * 5 + s.id);
      for (const [along, over, r] of [
        [look.long, 0, 0.9 * pulse + h.motion.kick],
        [look.long * 0.45, 0.07, 1.1],
      ] as const) {
        this.p.copy(at).addScaledVector(this.dir, along).addScaledVector(this.top, over);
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

  /** Where a blaster lies in the hand of `s` (into `out`), and the way it points (`dir`, `top` over it). */
  private grip(h: Held, s: Holder, long: number, out: THREE.Vector3): THREE.Vector3 {
    const f = h.frame;
    // along the body, up or down as the viewer's own hero looks (another's pitch is not told), kicking up at a shot
    const up = (this.me && s === this.me && !h.eyes ? this.me.player.lookPitch : 0) + h.motion.kick * 0.16;
    this.dir.copy(f.fwd).multiplyScalar(Math.cos(up)).addScaledVector(f.up, Math.sin(up));
    this.top.crossVectors(f.right, this.dir);
    // the grip in the palm, the barrel over it
    return this.actors.palm(h, s, 0.02, out).addScaledVector(this.dir, -0.08 * long - h.motion.kick * 0.05).addScaledVector(this.top, 0.08);
  }

  /** Where a shot leaves the hand that fired it: the palm (a ball), the muzzle (a bolt). */
  private readonly from = (h: Held, by: Holder, out: THREE.Vector3): THREE.Vector3 => {
    const look = h.def.blaster;
    if (look) return this.grip(h, by, look.long, out).addScaledVector(this.dir, look.long);
    return this.actors.palm(h, by, (h.def.size / 2) * inHand(h), out);
  };

  /** `actors`: drawn this frame already (their hands are where the arms have them). */
  sync(me: Slot, alpha: number, time: number, on: LevelGround, space: string): void {
    const g = me.g,
      actors = this.actors;
    this.me = me;
    this.held(actors, time);
    // ice lies on the ground (the simulation keeps none up on a bridge's deck)
    this.ice(g, on(0), space);
    let n = 0;
    this.q.identity();
    const ball = (r: number, color: string): void => {
      this.s.set(r, r, r);
      this.m.compose(this.p, this.q, this.s);
      this.balls.setMatrixAt(n, this.m);
      this.balls.setColorAt(n++, this.c.set(color));
    };
    if (space === '') {
      for (const sh of g.shots.list) {
        if (n >= SHOTS) break;
        const x = lerp(sh.px, sh.x, alpha) * S,
          z = lerp(sh.py, sh.y, alpha) * S;
        this.p.set(x, on(sh.level)(x, z) + lerp(sh.pz, sh.z, alpha) * S, z);
        ball((sh.def.size / 2) * actors.throwers.place(sh, this.p, this.from), sh.def.color);
      }
    }
    // the ball in every hand that has one to throw
    for (const [s, h] of actors.throwers.now()) {
      if (n >= SHOTS || h.def.blaster || h.motion.ball <= 0) continue;
      const r = (h.def.size / 2) * inHand(h) * h.motion.ball;
      actors.palm(h, s, r, this.p);
      ball(r, h.def.color);
    }
    // a bubble of gum before the mouth of whoever floats down under it (not before the viewer's own eyes)
    for (const o of g.slots) {
      const p = o.player;
      if (n >= SHOTS || !o.eating.bubble || p.dead || p.vehicle || p.indoor !== space || (o === me && actors.eyes)) continue;
      const x = p.rx(alpha) * S,
        z = p.ry(alpha) * S;
      this.p.set(x + Math.cos(p.angle) * 0.3, on(p.level)(x, z) + p.rz(alpha) * S + 1.62, z + Math.sin(p.angle) * 0.3);
      ball(0.2 + 0.02 * Math.sin(time * 7 + p.id), '#ff7ab8');
    }
    this.balls.count = n;
    this.balls.visible = n > 0;
    if (n) {
      this.balls.instanceMatrix.needsUpdate = true;
      if (this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
    }

    let b = 0;
    const body = (f: Frost, x: number, y: number, feet: number, key: number, indoor: string, level: number): void => {
      if (b >= BODIES || indoor !== space || (f.frozen <= 0 && f.cold < 0.2)) return;
      const X = x * S,
        Z = y * S;
      // frozen: the whole statue, shivering a little near the end; only cold: ice up the legs
      const h = f.frozen > 0 ? SHELL_H : SHELL_H * 0.45 * f.cold;
      const shiver = f.frozen > 0 && f.frozen < 1.2 ? Math.sin(time * 60 + key) * 0.012 : 0;
      this.p.set(X + shiver, on(level)(X, Z) + feet * S - 0.05, Z);
      const k = hash32(key);
      this.e.set(0, ((k & 255) / 255) * Math.PI, 0);
      this.q.setFromEuler(this.e);
      const w = SHELL_W * (f.frozen > 0 ? 1 : 0.85);
      this.s.set(w, h, w);
      this.m.compose(this.p, this.q, this.s);
      this.shells.setMatrixAt(b++, this.m);
    };
    for (const o of g.npcs) if (o.alive && !o.vehicle) body(o.frost, o.rx(alpha), o.ry(alpha), o.z, o.id, o.indoor, o.level);
    for (const s of g.slots) {
      const p = s.player;
      if (!p.vehicle && !p.dead) body(p.frost, p.rx(alpha), p.ry(alpha), p.rz(alpha), p.id, p.indoor, p.level);
    }
    this.shells.count = b;
    this.shells.visible = b > 0;
    if (b) this.shells.instanceMatrix.needsUpdate = true;
  }
}
