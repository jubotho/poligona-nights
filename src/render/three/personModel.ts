import * as THREE from 'three';
import { batchAll } from './Batches';
import { box, mat } from './parts';
import { AT } from './throwMotion';
import { S } from './util';

/** People are drawn a little larger than life so they read from the camera's height. */
const PERSON_SCALE_3D = 1.28;

/** People made of flat-coloured boxes, and their pose (walking, jumping, lying down) for a frame. */
export interface PersonLook {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
  hat: string;
  hatColor: string;
  build: number;
  /** Height multiplier, 1 when left out. */
  height?: number;
}
export interface PersonView {
  group: THREE.Group;
  inner: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
}

export function buildPerson(look: PersonLook): PersonView {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);
  inner.scale.setScalar(PERSON_SCALE_3D);
  group.scale.y = look.height ?? 1;
  const b = look.build;
  const shirt = mat(look.shirt),
    pants = mat(look.pants),
    skin = mat(look.skin);
  const limb = (m: THREE.Material, len: number, thick: number, x: number, y: number, z: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    box(pivot, m, thick, len, thick, 0, -len / 2, 0, true);
    inner.add(pivot);
    return pivot;
  };
  const legL = limb(pants, 0.82, 0.18, 0, 0.82, -0.11),
    legR = limb(pants, 0.82, 0.18, 0, 0.82, 0.11);
  box(inner, shirt, 0.28, 0.6, 0.44 * b, 0, 1.12, 0, true);
  const armL = limb(shirt, 0.56, 0.13, 0, 1.4, -(0.22 * b + 0.075)),
    armR = limb(shirt, 0.56, 0.13, 0, 1.4, 0.22 * b + 0.075);
  box(armL, skin, 0.12, 0.1, 0.12, 0, -0.6, 0);
  box(armR, skin, 0.12, 0.1, 0.12, 0, -0.6, 0);
  box(inner, skin, 0.24, 0.25, 0.22, 0.01, 1.57, 0, true);
  if (look.hat === 'helmet') box(inner, mat(look.hatColor), 0.3, 0.2, 0.28, 0, 1.69, 0);
  else if (look.hat === 'cap') {
    box(inner, mat(look.hatColor), 0.26, 0.09, 0.24, 0, 1.73, 0);
    box(inner, mat(look.hatColor), 0.14, 0.03, 0.2, 0.18, 1.7, 0);
  } else if (look.hat === 'beanie') box(inner, mat(look.hatColor), 0.26, 0.13, 0.24, 0, 1.72, 0);
  else {
    box(inner, mat(look.hair), 0.26, 0.09, 0.24, -0.01, 1.72, 0);
    box(inner, mat(look.hair), 0.07, 0.2, 0.24, -0.11, 1.62, 0);
  }
  // flat-coloured boxes only: all people together are one draw call (Batches.ts)
  batchAll(group, 'tint');
  return { group, inner, legL, legR, armL, armR };
}

export interface Pose {
  walkPhase: number;
  moving: boolean;
  /** Knocked out (or being arrested): lying on the ground. */
  lying: boolean;
  /** In a jump: legs tucked, arms up. */
  air: boolean;
  /** How the arms hold or throw something (`ThrowMotion.pose`); left out: they swing. */
  arms?: readonly number[];
}

export function posePerson(v: PersonView, x: number, y: number, angle: number, p: Pose): void {
  poseBody(v, x, y, angle, p);
  if (!p.arms || p.lying) return;
  // each arm is one box: it points from the shoulder at where its hand is
  for (const [arm, at, hold] of [[v.armR, AT.hand, AT.hold], [v.armL, AT.other, AT.otherHold]] as const) {
    const w = p.arms[hold]!;
    arm.rotation.z += (Math.atan2(p.arms[at]!, SHOULDER - p.arms[at + 1]!) - arm.rotation.z) * w;
  }
}

/** A shoulder's height (m), as `throwMotion.ts` measures a body. */
const SHOULDER = 1.42;

function poseBody(v: PersonView, x: number, y: number, angle: number, p: Pose): void {
  v.group.position.set(x * S, 0, y * S);
  v.group.rotation.y = -angle;
  if (p.lying) {
    v.inner.rotation.z = Math.PI / 2;
    v.inner.position.set(0.85 * PERSON_SCALE_3D, 0.2, 0);
    v.legL.rotation.z = 0.25;
    v.legR.rotation.z = -0.15;
    v.armL.rotation.z = 1.2;
    v.armR.rotation.z = -0.6;
    return;
  }
  v.inner.rotation.z = 0;
  v.inner.position.set(0, 0, 0);
  v.inner.scale.set(PERSON_SCALE_3D, PERSON_SCALE_3D, PERSON_SCALE_3D);
  if (p.air) {
    v.legL.rotation.z = 0.55;
    v.legR.rotation.z = -0.35;
    v.armL.rotation.z = -1.1;
    v.armR.rotation.z = 1.1;
    return;
  }
  const swing = p.moving ? Math.sin(p.walkPhase) * 0.62 : 0;
  v.legL.rotation.z = swing;
  v.legR.rotation.z = -swing;
  v.armL.rotation.z = -swing * 0.8;
  v.armR.rotation.z = swing * 0.8;
}
