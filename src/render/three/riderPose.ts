import * as THREE from 'three';

/**
 * A real body sat on a motorbike (`bikeModel.ts`): the hips on the seat, the back bent
 * over the tank as far as the bike's `tuck`, the hands on the grips and the feet on the
 * pegs, each limb a two-bone reach worked out in the world, so it holds whichever way
 * the bike leans, pitches or steers. Over the recorded standing pose, every frame.
 */

/** Where the rider goes this frame, given by the bike. */
export interface Ride {
  /** The bike's own frame (x forward, y up, z right), its world matrix up to date. */
  frame: THREE.Object3D;
  seat: THREE.Vector3;
  pegs: [THREE.Vector3, THREE.Vector3];
  /** The grips, on the turning bars, their world matrices up to date. */
  grips: [THREE.Object3D, THREE.Object3D];
  /** 0 upright .. 1 flat over the tank. */
  tuck: number;
  /** How large the body is drawn (it sits on a life-size bike). */
  scale: number;
  /** Out: the middle of the rider's head (for the helmet), in the world. */
  head: THREE.Vector3;
}

/** A body's bones, by the names all the bodies share. */
export interface RiderBones {
  pelvis: THREE.Bone;
  spine: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  arms: [THREE.Bone, THREE.Bone, THREE.Bone][];
  legs: [THREE.Bone, THREE.Bone, THREE.Bone][];
}

export function riderBones(root: THREE.Object3D): RiderBones | null {
  const b = (n: string): THREE.Bone | null => (root.getObjectByName(`Bip01_${n}`) as THREE.Bone | undefined) ?? null;
  const all = ['Pelvis', 'Spine', 'Neck', 'Head', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot'].map(b);
  if (all.some((x) => !x)) return null;
  const [pelvis, spine, neck, head, lu, lf, lh, ru, rf, rh, lt, lc, lfo, rt, rc, rfo] = all as THREE.Bone[];
  return { pelvis: pelvis!, spine: spine!, neck: neck!, head: head!, arms: [[lu!, lf!, lh!], [ru!, rf!, rh!]], legs: [[lt!, lc!, lfo!], [rt!, rc!, rfo!]] };
}

const v1 = new THREE.Vector3(),
  v2 = new THREE.Vector3(),
  v3 = new THREE.Vector3(),
  v4 = new THREE.Vector3(),
  v5 = new THREE.Vector3();
const q1 = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  q3 = new THREE.Quaternion();
const m1 = new THREE.Matrix4();
const fwd = new THREE.Vector3(),
  up = new THREE.Vector3(),
  right = new THREE.Vector3();
// kept for the poses, so a rider costs no garbage a frame
const pa = new THREE.Vector3(),
  pb = new THREE.Vector3(),
  pc = new THREE.Vector3(),
  elbow = new THREE.Vector3(),
  spineAt = new THREE.Vector3(),
  chest = new THREE.Vector3(),
  joint = new THREE.Vector3(),
  shoulder = new THREE.Vector3(),
  neckAt = new THREE.Vector3(),
  headAt = new THREE.Vector3(),
  aimAt = new THREE.Vector3(),
  pole = new THREE.Vector3(),
  peg = new THREE.Vector3();
const grips = [new THREE.Vector3(), new THREE.Vector3()];

/** Turns `bone` so the point `from` (world) it carries comes to lie towards `to` (world). */
function aim(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3): void {
  const at = bone.getWorldPosition(v1);
  const a = v2.copy(from).sub(at);
  const b = v3.copy(to).sub(at);
  if (a.lengthSq() < 1e-10 || b.lengthSq() < 1e-10) return;
  q1.setFromUnitVectors(a.normalize(), b.normalize());
  bone.getWorldQuaternion(q2);
  q2.premultiply(q1);
  bone.parent!.getWorldQuaternion(q3).invert();
  bone.quaternion.copy(q3.multiply(q2));
  bone.updateMatrixWorld(true);
}

/** A limb of two bones reaching for `target`, its middle joint bent towards `pole` (a direction). */
function reach(chain: [THREE.Bone, THREE.Bone, THREE.Bone], target: THREE.Vector3, bend: THREE.Vector3): void {
  const [a, b, c] = chain;
  a.getWorldPosition(pa);
  b.getWorldPosition(pb);
  c.getWorldPosition(pc);
  const l1 = pa.distanceTo(pb),
    l2 = pb.distanceTo(pc);
  const toT = v4.copy(target).sub(pa);
  const d = Math.min(Math.max(toT.length(), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const n = toT.normalize();
  // the bend: the pole's part across the reach
  const q = v5.copy(bend).addScaledVector(n, -bend.dot(n));
  if (q.lengthSq() < 1e-8) q.set(0, 1, 0).addScaledVector(n, -n.y);
  q.normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  elbow.copy(pa).addScaledVector(n, l1 * cosA).addScaledVector(q, l1 * sinA);
  aim(a, pb, elbow);
  aim(b, c.getWorldPosition(pc), target);
}

/**
 * Sits the body (`root`, its bones posed by the mixer this frame) on the bike. `facing` is
 * the body's own heading in its model (radians about y from +x).
 */
export function seatRider(root: THREE.Object3D, bones: RiderBones, facing: number, ride: Ride): void {
  const f = ride.frame;
  // the body in the bike's frame: facing along it, sized for it
  m1.compose(ride.seat, q1.setFromAxisAngle(UP_AXIS, facing), v1.setScalar(ride.scale));
  m1.premultiply(f.matrixWorld);
  m1.decompose(root.position, root.quaternion, root.scale);
  root.updateMatrixWorld(true);
  // the bike's axes in the world
  f.getWorldQuaternion(q3);
  fwd.set(1, 0, 0).applyQuaternion(q3);
  up.set(0, 1, 0).applyQuaternion(q3);
  right.set(0, 0, 1).applyQuaternion(q3);
  // the hips onto the seat
  const seat = f.localToWorld(v4.copy(ride.seat));
  const hips = bones.pelvis.getWorldPosition(v5);
  root.position.add(seat.sub(hips).addScaledVector(up, 0.05 * ride.scale));
  root.updateMatrixWorld(true);

  // the back over the tank
  const s = ride.scale;
  bones.spine.getWorldPosition(spineAt);
  for (let i = 0; i < 2; i++) ride.grips[i]!.getWorldPosition(grips[i]!);
  // bent as far as the bike asks, and further where the arms would not reach the bars
  let lean = 0.18 + ride.tuck * 0.9;
  for (let k = 0; k < 5; k++) {
    chest.copy(spineAt).addScaledVector(fwd, Math.sin(lean)).addScaledVector(up, Math.cos(lean));
    aim(bones.spine, bones.neck.getWorldPosition(joint), chest);
    let short = 0;
    for (let i = 0; i < 2; i++) {
      const [ua, fa, hand] = bones.arms[i]!;
      ua.getWorldPosition(shoulder);
      const arm = shoulder.distanceTo(fa.getWorldPosition(v1)) + v1.distanceTo(hand.getWorldPosition(v2));
      short = Math.max(short, shoulder.distanceTo(grips[i]!) - arm * 0.97);
    }
    if (short <= 0 || lean > 1.45) break;
    lean = Math.min(1.5, lean + short * 2.2 + 0.03);
  }
  // the head up, looking down the road
  bones.neck.getWorldPosition(neckAt);
  const look = 0.12 + ride.tuck * 0.35;
  aim(bones.neck, bones.head.getWorldPosition(joint), aimAt.copy(neckAt).addScaledVector(fwd, Math.sin(look)).addScaledVector(up, Math.cos(look)));

  // the hands on the grips, elbows out and down; the feet on the pegs, knees forward and in to the tank
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    reach(bones.arms[i]!, grips[i]!, pole.set(0, 0, 0).addScaledVector(right, side * 0.8).addScaledVector(up, -0.6).addScaledVector(fwd, -0.2));
    f.localToWorld(peg.copy(ride.pegs[i]!));
    reach(bones.legs[i]!, peg, pole.set(0, 0, 0).addScaledVector(fwd, 1).addScaledVector(up, 0.3).addScaledVector(right, side * 0.15));
  }
  // the middle of the head, for the helmet
  bones.head.getWorldPosition(headAt);
  const out = joint.copy(headAt).sub(bones.neck.getWorldPosition(neckAt)).setLength(0.1 * s);
  ride.head.copy(headAt).add(out).addScaledVector(fwd, 0.025 * s);
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);
