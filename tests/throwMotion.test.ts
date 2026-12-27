import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { THROWERS } from '../src/data/frost';
import { poseThrow, putBack, throwBones } from '../src/render/three/throwBody';
import { AT, LETS_GO, ThrowMotion } from '../src/render/three/throwMotion';
import type { Asked } from '../src/render/three/throwMotion';

const DT = 1 / 60;
const WINDUP = THROWERS.find((t) => t.id === 'snowball')!.windup;
const holding: Asked = { kind: 'throw', loaded: true, fire: false, auto: true, shot: false, windup: WINDUP, pause: 0.14, eyes: false };
const run = (m: ThrowMotion, a: Partial<Asked>, seconds: number): void => {
  for (let t = 0; t < seconds; t += DT) m.update(DT, { ...holding, ...a });
};
const forward = (m: ThrowMotion): number => m.pose[AT.hand]!;

describe('the throwing arm', () => {
  it('carries a ball while there is one to throw, and hangs empty when there is none', () => {
    const m = new ThrowMotion();
    run(m, {}, 1);
    expect(m.ball).toBe(1);
    expect(m.pose[AT.hold]).toBeCloseTo(1);
    run(m, { loaded: false }, 1);
    expect(m.ball).toBe(0);
    expect(m.pose[AT.hold]).toBeCloseTo(0);
  });

  it('holds a blaster out while asked to, and puts it away', () => {
    const m = new ThrowMotion();
    run(m, { kind: 'blast' }, 0.6);
    expect(m.up).toBe(true);
    expect(forward(m)).toBeGreaterThan(0.4);
    run(m, { kind: 'none' }, 0.6);
    expect(m.up).toBe(false);
  });

  it('goes back behind the shoulder, comes over it, lets the ball go in front, and takes the next', () => {
    const m = new ThrowMotion();
    run(m, {}, 1);
    run(m, { fire: true }, WINDUP);
    expect(forward(m)).toBeLessThan(-0.15);
    expect(m.ball).toBe(1);
    m.update(DT, { ...holding, shot: true });
    // the shot itself is drawn in the hand from here on, till it is let go of
    expect(m.ball).toBe(0);
    expect(m.letsGoIn).toBeGreaterThan(0);
    run(m, {}, LETS_GO);
    expect(m.letsGoIn).toBe(0);
    expect(forward(m)).toBeGreaterThan(0.3);
    run(m, {}, 1);
    expect(m.ball).toBe(1);
  });

  it('does not go back for a throw pressed in the pause after the last one', () => {
    const m = new ThrowMotion();
    const bomb = { auto: false, windup: 0.36, pause: 0.72 };
    run(m, bomb, 1);
    m.update(DT, { ...holding, ...bomb, shot: true });
    run(m, bomb, 0.4);
    let back = Infinity;
    for (let t = 0; t < 0.8; t += DT) {
      m.update(DT, { ...holding, ...bomb, fire: t < 0.1 });
      back = Math.min(back, forward(m));
    }
    expect(back).toBeGreaterThan(0.2);
  });

  it('gives a throw up that never comes, and never jumps from one pose to another', () => {
    const m = new ThrowMotion();
    run(m, {}, 1);
    let most = 0;
    for (let i = 0; i < 200; i++) {
      const before = m.pose.slice(0, 3);
      m.update(DT, { ...holding, fire: i < 120, shot: i === 15 || i === 40 });
      most = Math.max(most, Math.hypot(...before.map((v, k) => v - m.pose[k]!)));
    }
    // a hand at 25 m/s is a very good throw
    expect(most / DT).toBeLessThan(25);
    run(m, { fire: true }, 1.5);
    run(m, {}, 1);
    expect(forward(m)).toBeGreaterThan(0.2);
  });
});

/** The bones of a body standing, arms hanging (cm, as the real ones), facing +x. */
function body(): THREE.Object3D {
  const root = new THREE.Object3D();
  root.scale.setScalar(0.01);
  const add = (name: string, to: THREE.Object3D, px: number, py: number, pz: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = `Bip01_${name}`;
    b.position.set(px, py, pz);
    to.add(b);
    return b;
  };
  const pelvis = add('Pelvis', root, 0, 95, 0);
  const top = ['Spine', 'Spine1', 'Spine2'].reduce<THREE.Object3D>((on, n) => add(n, on, 0, 13, 0), pelvis);
  add('Neck', top, 0, 14, 0);
  for (const [s, z] of [['L', -1], ['R', 1]] as const) {
    add(`${s}_Hand`, add(`${s}_Forearm`, add(`${s}_UpperArm`, top, 0, 8, 19 * z), 0, -29, 0), 0, -27, 0);
    add(`${s}_Foot`, add(`${s}_Calf`, add(`${s}_Thigh`, pelvis, 0, -3, 10 * z), 1, -42, 0), -1, -42, 0);
  }
  return root;
}

describe('a throw on a real body', () => {
  it('puts the hand where the movement says and the bones back as the clip left them', () => {
    const root = body();
    const b = throwBones(root)!;
    const lay = b.all.map((x) => x.quaternion.clone()),
      hips = b.pelvis.position.clone();
    const m = new ThrowMotion();
    run(m, {}, 1);
    const f = { fwd: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0), right: new THREE.Vector3(0, 0, 1), feet: new THREE.Vector3(), size: 1 };
    const place = (stands: boolean): THREE.Vector3 => {
      poseThrow(root, b, f, m.pose, stands);
      root.updateMatrixWorld(true);
      return b.arms[1]![2].getWorldPosition(new THREE.Vector3());
    };
    const at = place(true);
    expect(at.distanceTo(new THREE.Vector3(m.pose[0], m.pose[1], m.pose[2]))).toBeLessThan(0.08);
    putBack(b);
    run(m, { fire: true }, WINDUP);
    m.update(DT, { ...holding, shot: true });
    run(m, {}, LETS_GO);
    place(true);
    // stepping into it, the feet stay on the ground
    for (const leg of b.legs) expect(Math.abs(leg[2].getWorldPosition(new THREE.Vector3()).y - 0.08)).toBeLessThan(0.06);
    putBack(b);
    b.all.forEach((x, i) => expect(x.quaternion.angleTo(lay[i]!)).toBeLessThan(1e-6));
    expect(b.pelvis.position.distanceTo(hips)).toBeLessThan(1e-6);
  });
});
