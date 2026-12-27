import * as THREE from 'three';

/** Posing a skeleton's bones towards points in the world, over whatever pose its clip left them in. */

const at = new THREE.Vector3(),
  va = new THREE.Vector3(),
  vb = new THREE.Vector3(),
  toTarget = new THREE.Vector3(),
  side = new THREE.Vector3(),
  elbow = new THREE.Vector3(),
  pa = new THREE.Vector3(),
  pb = new THREE.Vector3(),
  pc = new THREE.Vector3();
const turnBy = new THREE.Quaternion(),
  world = new THREE.Quaternion(),
  parent = new THREE.Quaternion();

/** Turns `bone` to face as `q` says in the world. */
export function face(bone: THREE.Object3D, q: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(parent).invert();
  bone.quaternion.copy(parent.multiply(q));
  bone.updateMatrixWorld(true);
}

/** Turns `bone` by `q`, a turn in the world, on top of how it lies. */
export function turn(bone: THREE.Object3D, q: THREE.Quaternion): void {
  face(bone, bone.getWorldQuaternion(world).premultiply(q));
}

/** Turns `bone` so the point `from` (world) it carries comes to lie towards `to` (world). */
export function aim(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3): void {
  bone.getWorldPosition(at);
  va.copy(from).sub(at);
  vb.copy(to).sub(at);
  if (va.lengthSq() < 1e-10 || vb.lengthSq() < 1e-10) return;
  turn(bone, turnBy.setFromUnitVectors(va.normalize(), vb.normalize()));
}

/** A limb of two bones reaching for `target`, its middle joint bent towards `bend` (a direction). */
export function reach(chain: [THREE.Bone, THREE.Bone, THREE.Bone], target: THREE.Vector3, bend: THREE.Vector3): void {
  const [a, b, c] = chain;
  a.getWorldPosition(pa);
  b.getWorldPosition(pb);
  c.getWorldPosition(pc);
  const l1 = pa.distanceTo(pb),
    l2 = pb.distanceTo(pc);
  toTarget.copy(target).sub(pa);
  const d = Math.min(Math.max(toTarget.length(), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const n = toTarget.normalize();
  // the bend: the pole's part across the reach
  side.copy(bend).addScaledVector(n, -bend.dot(n));
  if (side.lengthSq() < 1e-8) side.set(0, 1, 0).addScaledVector(n, -n.y);
  side.normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  elbow.copy(pa).addScaledVector(n, l1 * cosA).addScaledVector(side, l1 * sinA);
  aim(a, pb, elbow);
  aim(b, c.getWorldPosition(pc), target);
}
