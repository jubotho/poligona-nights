import * as THREE from 'three';
import { box, mat } from './parts';
import type { PropBuilder } from './propKit';

/**
 * The furniture of a home (data/interiors.ts): the safe, a bed, a wardrobe, a rug. Same
 * frame as roomProps.ts: the front looks along +Z, the footprint is centred, y = 0 is the floor.
 */

const DIAL = new THREE.CylinderGeometry(0.5, 0.5, 1, 24).rotateX(Math.PI / 2);

export const HOME_PROPS = {
  safe(p) {
    const o = new THREE.Group();
    const steel = mat(p.color ?? '#4a5560'),
      dark = mat('#2c333b'),
      brass = mat('#d9b25a');
    box(o, dark, p.w, 0.06, p.d, 0, 0.03, 0);
    box(o, steel, p.w, p.h - 0.06, p.d, 0, 0.06 + (p.h - 0.06) / 2, 0);
    // the door, standing a little proud, its hinges on the left
    const front = p.d / 2;
    box(o, dark, p.w - 0.1, p.h - 0.2, 0.03, 0, 0.06 + (p.h - 0.06) / 2, front + 0.015);
    for (const y of [0.3, p.h - 0.22]) box(o, brass, 0.03, 0.1, 0.04, -p.w / 2 + 0.08, y, front + 0.03);
    // the dial and the handle
    const dial = new THREE.Mesh(DIAL, brass);
    dial.scale.set(0.16, 0.16, 0.04);
    dial.position.set(0.04, p.h * 0.6, front + 0.05);
    o.add(dial);
    const knob = new THREE.Mesh(DIAL, dark);
    knob.scale.set(0.07, 0.07, 0.05);
    knob.position.set(0.04, p.h * 0.6, front + 0.07);
    o.add(knob);
    box(o, brass, 0.2, 0.035, 0.04, 0.04, p.h * 0.36, front + 0.05);
    return o;
  },

  bed(p) {
    const o = new THREE.Group();
    const wood = mat('#7a5a3c');
    // the frame and its head at the back, the mattress, the cover turned down, a pillow
    box(o, wood, p.w, p.h * 0.45, p.d, 0, p.h * 0.225, 0);
    box(o, wood, p.w, p.h * 1.7, 0.06, 0, p.h * 0.85, -p.d / 2 + 0.03);
    box(o, mat('#efe9dc'), p.w - 0.08, p.h * 0.4, p.d - 0.12, 0, p.h * 0.65, 0.02);
    box(o, mat(p.color ?? '#3f5f8f'), p.w - 0.04, p.h * 0.2, p.d * 0.62, 0, p.h * 0.9, p.d * 0.17);
    box(o, mat('#ffffff'), p.w * 0.5, 0.12, 0.36, 0, p.h * 0.85 + 0.06, -p.d / 2 + 0.3);
    return o;
  },

  wardrobe(p) {
    const o = new THREE.Group();
    box(o, mat(p.color ?? '#8a6a48'), p.w, p.h, p.d, 0, p.h / 2, 0);
    // two doors with a gap between, a handle on each
    const front = p.d / 2;
    for (const side of [-1, 1]) {
      box(o, mat('#9c7a54'), p.w / 2 - 0.04, p.h - 0.16, 0.02, (side * p.w) / 4, p.h / 2 + 0.02, front + 0.01);
      box(o, mat('#2c333b'), 0.02, 0.22, 0.03, side * 0.06, p.h * 0.52, front + 0.03);
    }
    return o;
  },

  rug(p) {
    const o = new THREE.Group();
    const cloth = mat(p.color ?? '#8f3a3a');
    box(o, cloth, p.w, p.h, p.d, 0, p.h / 2, 0);
    box(o, mat('#e3d2b0'), p.w - 0.3, p.h, p.d - 0.3, 0, p.h / 2 + 0.002, 0);
    box(o, cloth, p.w - 0.5, p.h, p.d - 0.5, 0, p.h / 2 + 0.004, 0);
    return o;
  },
} satisfies Record<string, PropBuilder>;
