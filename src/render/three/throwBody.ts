import * as THREE from 'three';
import { face, reach, turn } from './limbs';
import { AT } from './throwMotion';

/**
 * `throwMotion.ts` on a real body: over the pose its clip left it in (standing, walking,
 * running), the chest turns, the arms reach, the hand lies as the thing in it needs, and
 * someone standing steps into the throw, their feet on the ground. The clips never write
 * a bone they do not move, so what is turned here is put back before the next frame.
 */
export interface ThrowBones {
  pelvis: THREE.Bone;
  spine: THREE.Bone[];
  neck: THREE.Bone;
  arms: [THREE.Bone, THREE.Bone, THREE.Bone][];
  legs: [THREE.Bone, THREE.Bone, THREE.Bone][];
  /** Every bone turned, and how it lay (the hips' place too). */
  all: THREE.Bone[];
  lay: THREE.Quaternion[];
  hips: THREE.Vector3;
  turned: boolean;
}

export function throwBones(root: THREE.Object3D): ThrowBones | null {
  const names = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot'];
  const all = names.map((n) => root.getObjectByName(`Bip01_${n}`) as THREE.Bone | undefined);
  if (!all.every((b): b is THREE.Bone => !!b)) return null;
  const [pelvis, s0, s1, s2, neck, lu, lf, lh, ru, rf, rh, lt, lc, lo, rt, rc, ro] = all as THREE.Bone[];
  return {
    pelvis: pelvis!, spine: [s0!, s1!, s2!], neck: neck!, arms: [[lu!, lf!, lh!], [ru!, rf!, rh!]], legs: [[lt!, lc!, lo!], [rt!, rc!, ro!]],
    all: all as THREE.Bone[], lay: all.map(() => new THREE.Quaternion()), hips: new THREE.Vector3(), turned: false,
  };
}

/** The body's own way of facing: its axes in the world, and where its feet are. */
export interface Frame {
  fwd: THREE.Vector3;
  up: THREE.Vector3;
  right: THREE.Vector3;
  feet: THREE.Vector3;
  size: number;
}

const to = new THREE.Vector3(),
  has = new THREE.Vector3(),
  pole = new THREE.Vector3(),
  x = new THREE.Vector3(),
  y = new THREE.Vector3(),
  z = new THREE.Vector3();
const q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  lies = new THREE.Quaternion();
const m = new THREE.Matrix4();
const feet = [new THREE.Vector3(), new THREE.Vector3()];
const soles = [new THREE.Quaternion(), new THREE.Quaternion()];

/** The bones as the clip left them. */
export function putBack(b: ThrowBones): void {
  if (!b.turned) return;
  b.turned = false;
  b.all.forEach((bone, i) => bone.quaternion.copy(b.lay[i]!));
  b.pelvis.position.copy(b.hips);
}

/** Pose the body (`root`, posed by its clip this frame) as `pose` (`ThrowMotion.pose`) says. `stands`: it may step into the throw. */
export function poseThrow(root: THREE.Object3D, b: ThrowBones, f: Frame, pose: readonly number[], stands: boolean): void {
  b.all.forEach((bone, i) => b.lay[i]!.copy(bone.quaternion));
  b.hips.copy(b.pelvis.position);
  b.turned = true;
  root.updateMatrixWorld(true);
  const P = (i: number): number => pose[i]!;
  const dir = (i: number, out: THREE.Vector3): THREE.Vector3 => out.set(0, 0, 0).addScaledVector(f.fwd, P(i)).addScaledVector(f.up, P(i + 1)).addScaledVector(f.right, P(i + 2));

  if (stands && (P(AT.hips) || P(AT.sink) || P(AT.step))) {
    // the feet stay where they are (the front one steps), the hips go over them
    b.legs.forEach(([, , foot], i) => {
      foot.getWorldPosition(feet[i]!);
      foot.getWorldQuaternion(soles[i]!);
    });
    feet[0]!.addScaledVector(f.fwd, P(AT.step) * f.size).addScaledVector(f.up, Math.max(0, P(AT.lift)) * f.size);
    b.pelvis.getWorldPosition(to).addScaledVector(f.fwd, P(AT.hips) * f.size).addScaledVector(f.up, P(AT.sink) * f.size);
    b.pelvis.position.copy(b.pelvis.parent!.worldToLocal(to));
    b.pelvis.updateMatrixWorld(true);
    b.legs.forEach((leg, i) => {
      reach(leg, feet[i]!, pole.copy(f.fwd).addScaledVector(f.right, i ? 0.25 : -0.1));
      face(leg[2], soles[i]!);
    });
  }

  // the chest over the hips, a part in each joint of the back; the head keeps looking ahead
  const twist = P(AT.twist),
    lean = P(AT.lean);
  if (twist || lean) {
    q.setFromAxisAngle(f.right, -lean / 3).premultiply(q2.setFromAxisAngle(f.up, -twist / 3));
    for (const s of b.spine) turn(s, q);
    q.setFromAxisAngle(f.up, twist * 0.85).premultiply(q2.setFromAxisAngle(f.right, lean * 0.7));
    turn(b.neck, q);
  }

  for (let i = 0; i < 2; i++) {
    const w = i ? P(AT.hold) : P(AT.otherHold);
    if (w < 0.01) continue;
    const arm = b.arms[i]!;
    // from where the clip has the hand to where it is wanted: a little of the arm's own swing stays
    arm[2].getWorldPosition(has);
    dir(i ? AT.hand : AT.other, to).multiplyScalar(f.size).add(f.feet);
    if (stands) to.addScaledVector(f.fwd, P(AT.hips) * f.size);
    to.lerpVectors(has, to, w * 0.95);
    if (i) dir(AT.elbow, pole);
    else pole.set(0, 0, 0).addScaledVector(f.right, -0.8).addScaledVector(f.up, -0.7);
    reach(arm, to, pole);
    if (!i) continue;
    // the hand: its fingers run along its own x, its palm faces its own y
    dir(AT.fingers, x).normalize();
    dir(AT.palm, y).addScaledVector(x, -y.dot(x)).normalize();
    m.makeBasis(x, y, z.crossVectors(x, y));
    arm[2].getWorldQuaternion(lies);
    face(arm[2], lies.slerp(q.setFromRotationMatrix(m), w));
  }
}

/** The middle of a ball `r` (m) in radius lying in the palm of `hand` (into `out`, the world). */
export function inPalm(hand: THREE.Object3D, r: number, out: THREE.Vector3): THREE.Vector3 {
  // the bones are in centimetres
  return hand.localToWorld(out.set(8.5, 2.2 + r * 100 * 0.85, 0));
}
