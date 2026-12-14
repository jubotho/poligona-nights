import * as THREE from 'three';
import { clamp01 } from '../../core/math';
import type { WeaponDef } from '../../data/weapons';
import { PERSON_SCALE_3D } from './Actors3D';
import { box, mat } from './parts';
import { S } from './util';

/** People made of boxes, and their pose (walking, punching, aiming, lying down) for a frame. */
export interface PersonLook {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
  hat: string;
  hatColor: string;
  build: number;
}
export interface PersonView {
  group: THREE.Group;
  inner: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  gun: THREE.Mesh;
}

export function buildPerson(look: PersonLook): PersonView {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);
  inner.scale.setScalar(PERSON_SCALE_3D);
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
  // held along the right forearm; only shown when a gun is drawn
  const gun = box(armR, mat('#17181b'), 0.09, 0.46, 0.07, 0.05, -0.78, 0);
  gun.visible = false;
  return { group, inner, legL, legR, armL, armR, gun };
}

export interface Pose {
  walkPhase: number;
  moving: boolean;
  weapon: WeaponDef | null;
  punch: number;
  recoil: number;
  lying: boolean;
  fade: number;
  rolling: number;
}

export function posePerson(v: PersonView, x: number, y: number, angle: number, p: Pose): void {
  v.group.position.set(x * S, 0, y * S);
  v.group.rotation.y = -angle;
  if (p.lying) {
    v.inner.rotation.z = Math.PI / 2;
    v.inner.position.set(0.85 * PERSON_SCALE_3D, 0.2 - (1 - p.fade) * 0.5, 0);
    v.legL.rotation.z = 0.25;
    v.legR.rotation.z = -0.15;
    v.armL.rotation.z = 1.2;
    v.armR.rotation.z = -0.6;
    v.gun.visible = false;
    return;
  }
  v.inner.rotation.z = 0;
  v.inner.position.set(0, 0, 0);
  v.inner.scale.set(PERSON_SCALE_3D, PERSON_SCALE_3D * (p.rolling > 0 ? 0.62 : 1), PERSON_SCALE_3D);
  const swing = p.moving ? Math.sin(p.walkPhase) * 0.62 : 0;
  v.legL.rotation.z = swing;
  v.legR.rotation.z = -swing;
  const gun = p.weapon !== null && p.weapon.kind !== 'melee';
  v.gun.visible = gun;
  if (gun) {
    // both arms forward on the weapon, kicking back with the recoil
    v.armR.rotation.z = Math.PI / 2 - p.recoil * 0.3;
    v.armL.rotation.z = Math.PI / 2 - 0.12 - p.recoil * 0.2;
    v.armL.rotation.y = -0.32;
  } else {
    v.armL.rotation.y = 0;
    v.armL.rotation.z = -swing * 0.8;
    v.armR.rotation.z = swing * 0.8 + clamp01(p.punch) * 1.7;
  }
}
