import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { M, clamp } from '../../core/math';
import type { Vehicle } from '../../entities/Vehicle';
import { batchable } from './Batches';
import { riderBoxes } from './bikeModel';
import { contactShadow, paintMaterial, RUBBER, trimMaterial } from './carLook';
import { mergeStatic } from './mergeStatic';
import { BOX, mat } from './parts';
import type { Ride } from './riderPose';
import type { VehicleView } from './vehicleModel';

/**
 * A bumper car in 3D (`VehicleDef.bumper`): a rounded lacquered tub in a thick rubber ring,
 * a domed nose, a tall seat back and the pole with its flag, on big road tyres that stand out
 * at its sides. Its driver sits in the open: a real body (`riderPose.ts`), or boxes further off.
 */
export interface BumperView {
  /** The wheels' rolling parts (the front ones inside their steering pivots). */
  wheels: THREE.Object3D[];
  radius: number;
  /** How far they have rolled (m). */
  rolled: number;
  /** The steering wheel, turned about its column. */
  helm: THREE.Object3D;
  /** The driver drawn as boxes (far off, or while their body loads), and what the real body is sat by. */
  boxes: THREE.Group;
  ride: Ride;
}

/** A section of a rounded body: its height, and how much smaller it is there than its outline (m). */
type Section = [y: number, inset: number];

const AROUND = 44;
/** A body rounded from above, its middle at `x`, `halfL` by `halfW`, built up of sections from the bottom, closed on top. */
function loft(x: number, halfL: number, halfW: number, sections: Section[], round = 3): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const curve = (c: number): number => Math.sign(c) * Math.pow(Math.abs(c), 2 / round);
  for (const [y, inset] of sections) {
    for (let i = 0; i < AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2;
      pos.push(x + curve(Math.cos(a)) * (halfL - inset), y, curve(Math.sin(a)) * (halfW - inset));
    }
  }
  for (let j = 0; j + 1 < sections.length; j++) {
    for (let i = 0; i < AROUND; i++) {
      const a = j * AROUND + i,
        b = j * AROUND + ((i + 1) % AROUND);
      index.push(a, a + AROUND, b, b, a + AROUND, b + AROUND);
    }
  }
  const last = (sections.length - 1) * AROUND,
    mid = pos.length / 3;
  pos.push(x, sections[sections.length - 1]![0], 0);
  for (let i = 0; i < AROUND; i++) index.push(mid, last + ((i + 1) % AROUND), last + i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** A band `half` metres to each side of the middle, laid up the front of a `loft` and over its top. */
function stripe(x: number, halfL: number, halfW: number, sections: Section[], round: number, half: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const row = (px: number, y: number): void => void pos.push(px, y, -half, px, y, half);
  const at = (inset: number): number => (halfL - inset) * Math.pow(1 - Math.pow(half / (halfW - inset), round), 1 / round);
  for (const [y, inset] of sections) row(x + at(inset) + 0.012, y + 0.006);
  const [y, inset] = sections[sections.length - 1]!;
  row(x - at(inset), y + 0.006);
  for (let i = 0; i + 1 < pos.length / 6; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** A fat road tyre with blocks on its tread, of radius 1 and width 1 (scaled to each car's). */
const TYRE = ((): THREE.BufferGeometry => {
  const side: [number, number][] = [[0.52, -0.42], [0.6, -0.5], [0.8, -0.5], [0.93, -0.42], [0.96, -0.3], [0.96, 0.3], [0.93, 0.42], [0.8, 0.5], [0.6, 0.5], [0.52, 0.42]];
  const parts: THREE.BufferGeometry[] = [new THREE.LatheGeometry(side.map(([r, y]) => new THREE.Vector2(r, y)), 30).rotateX(Math.PI / 2)];
  for (let i = 0; i < 18; i++) {
    for (const s of [-1, 1]) {
      const block = new THREE.BoxGeometry(0.09, 0.17, 0.42).translate(0.955, 0, s * 0.25);
      parts.push(block.rotateZ(((i + (s > 0 ? 0.5 : 0)) / 18) * Math.PI * 2));
    }
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()), false)!;
})();
const HUB = new THREE.CylinderGeometry(0.56, 0.56, 0.8, 24).rotateX(Math.PI / 2);
const CAP = new THREE.CylinderGeometry(0.16, 0.2, 0.92, 12).rotateX(Math.PI / 2);
const LAMP = new THREE.CylinderGeometry(0.095, 0.095, 0.05, 20).rotateZ(-Math.PI / 2);
const HELM = new THREE.TorusGeometry(0.17, 0.018, 8, 28);
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 10);
const BALL = new THREE.SphereGeometry(1, 14, 10);

export function buildBumper(v: Vehicle, lamps: { head: THREE.Material; tail: THREE.Material }): VehicleView {
  const def = v.def;
  const { tyre, accent, ring } = def.bumper!.look;
  const halfL = def.length / 2;
  /** The ring fits between the tyres. */
  const halfW = def.width / 2 - tyre.width;
  const axle = (def.style.wheelbase ?? def.length * 0.6) / 2;
  const top = def.style.height ?? 1.3;
  const group = new THREE.Group();
  const bodyMat = paintMaterial(v.color, v.wreck);
  const view: VehicleView = {
    group, bodyMat, steer: [], heads: [], tails: [], barRed: null, barBlue: null, wreck: v.wreck, color: v.color,
    plates: [], fit: null, dentFit: { belt: 0, roof: 0, wheels: [] }, dented: null, dentRev: 0, sheds: false, waited: 0, fresh: false, bike: null,
  };
  group.add(batchable(contactShadow(def.length, def.width), 'same'));
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const rod = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number): void => {
    const mesh = add(TUBE, m);
    mesh.scale.set(r, a.distanceTo(b), r);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  };
  const dark = trimMaterial('#1d1f23'),
    chrome = trimMaterial('#d3d6da'),
    trim = trimMaterial(accent);

  // the tub, the rubber ring round it, a stripe over the ring
  add(loft(0, halfL - 0.1, halfW - 0.07, [[0.24, 0.16], [0.3, 0.05], [0.44, 0], [0.7, 0], [0.79, 0.03], [0.84, 0.09], [0.855, 0.18]]), bodyMat).castShadow = true;
  add(loft(0, halfL, halfW, [[0.29, 0.12], [0.32, 0.04], [0.38, 0], [0.56, 0], [0.62, 0.04], [0.65, 0.12]]), trimMaterial(ring));
  add(loft(0, halfL - 0.09, halfW - 0.06, [[0.68, 0.01], [0.685, 0], [0.735, 0], [0.74, 0.01]]), trim);
  // the domed nose with a stripe down it, the dashboard behind
  const noseX = halfL * 0.5;
  const dome: Section[] = [[0.8, 0], [0.92, 0.03], [1.0, 0.09], [1.05, 0.18], [1.07, 0.32]];
  add(loft(noseX, 0.56, halfW - 0.14, dome, 2.6), bodyMat);
  add(stripe(noseX, 0.56, halfW - 0.14, dome, 2.6, 0.15), trim);
  add(BOX, dark, noseX - 0.52, 0.95, 0).scale.set(0.1, 0.16, halfW * 1.3);
  // the open cockpit, the seat and its tall back
  add(loft(-0.17, 0.46, halfW - 0.13, [[0.84, 0], [0.862, 0]], 3.4), dark);
  const backX = -halfL * 0.6;
  add(loft(backX, 0.4, halfW - 0.1, [[0.8, 0], [1.0, 0.02], [top - 0.12, 0.05], [top - 0.03, 0.1], [top, 0.2]], 2.8), bodyMat);
  add(loft(backX + 0.32, 0.13, halfW - 0.17, [[0.84, 0], [top - 0.13, 0.01], [top - 0.07, 0.05]], 4), trimMaterial('#2a2d33'));
  // the pole and its flag
  const foot = new THREE.Vector3(backX - 0.12, top - 0.05, 0),
    tip = foot.clone().setY(top + 1.05);
  rod(chrome, foot, tip, 0.016);
  add(BALL, trim, tip.x, tip.y, 0).scale.setScalar(0.045);
  add(BOX, trim, tip.x - 0.19, tip.y - 0.15, 0).scale.set(0.36, 0.2, 0.012);
  // the axles under it
  for (const x of [-axle, axle]) rod(dark, new THREE.Vector3(x, tyre.radius, -def.width / 2 + 0.1), new THREE.Vector3(x, tyre.radius, def.width / 2 - 0.1), 0.055);

  // lamps: two round ones on the nose, two in the tail
  for (const side of [-1, 1]) {
    const x = noseX + 0.5,
      z = side * (halfW - 0.3);
    const rim = add(LAMP, chrome, x - 0.012, 0.92, z);
    rim.scale.set(1.6, 1.22, 1.22);
    const head = batchable(add(LAMP, lamps.head, x + 0.02, 0.92, z), 'same');
    view.heads.push(head);
    const tail = batchable(add(BOX, lamps.tail, -halfL + 0.15, 0.8, side * (halfW - 0.26)), 'same');
    tail.scale.set(0.07, 0.08, 0.2);
    view.tails.push(tail);
  }

  // the wheels, out at its sides: the front pair steers, all four roll
  const wheels: THREE.Object3D[] = [];
  for (const x of [axle, -axle]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, tyre.radius, side * (def.width / 2 - tyre.width / 2));
      const roll = new THREE.Group();
      const size = (m: THREE.Mesh): THREE.Mesh => (m.scale.set(tyre.radius, tyre.radius, tyre.width), m);
      roll.add(size(batchable(new THREE.Mesh(TYRE, RUBBER), 'same')), size(batchable(new THREE.Mesh(HUB, mat('#24272c')), 'tint')), size(batchable(new THREE.Mesh(CAP, mat(accent)), 'tint')));
      for (let k = 0; k < 5; k++) {
        const spoke = batchable(new THREE.Mesh(BOX, mat(accent)), 'tint');
        const a = (k / 5) * Math.PI * 2;
        spoke.scale.set(tyre.radius * 0.4, tyre.radius * 0.15, tyre.width * 0.86);
        spoke.position.set(Math.cos(a) * tyre.radius * 0.33, Math.sin(a) * tyre.radius * 0.33, 0);
        spoke.rotation.z = a;
        roll.add(spoke);
      }
      pivot.add(roll);
      group.add(pivot);
      wheels.push(roll);
      if (x > 0) view.steer.push(pivot);
    }
  }

  // the steering wheel on its column: the driver's hands are on its rim
  const column = new THREE.Group();
  column.position.set(0.2, 1.1, 0);
  column.rotation.set(0, Math.PI / 2, 0);
  column.rotateX(-0.45);
  group.add(column);
  const helm = new THREE.Group();
  column.add(helm);
  helm.add(new THREE.Mesh(HELM, dark));
  for (let k = 0; k < 3; k++) {
    const spoke = new THREE.Mesh(BOX, dark);
    const a = -Math.PI / 2 + (k / 3) * Math.PI * 2;
    spoke.scale.set(0.16, 0.025, 0.015);
    spoke.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0);
    spoke.rotation.z = a;
    helm.add(spoke);
  }
  mergeStatic(helm, new Set());
  // left hand first; the column looks along the car, so its x runs to the left
  const grips = [-1, 1].map((side) => {
    const g = new THREE.Object3D();
    g.position.set(-side * 0.17, 0.02, 0);
    helm.add(g);
    return g;
  }) as [THREE.Object3D, THREE.Object3D];

  const seat = new THREE.Vector3(-0.24, 0.72, 0);
  const pegs = [-1, 1].map((side) => new THREE.Vector3(0.5, 0.5, side * 0.13)) as [THREE.Vector3, THREE.Vector3];
  const boxes = new THREE.Group();
  group.add(boxes);
  const headAt = riderBoxes(boxes, seat, pegs, grips, helm, 0);
  const face = batchable(new THREE.Mesh(BALL, mat('#e2b48c')), 'tint');
  face.scale.set(0.12, 0.14, 0.115);
  face.position.copy(headAt);
  const hair = batchable(new THREE.Mesh(BALL, mat('#2a2018')), 'tint');
  hair.scale.set(0.125, 0.11, 0.122);
  hair.position.copy(headAt).add(new THREE.Vector3(-0.025, 0.05, 0));
  boxes.add(face, hair);

  mergeStatic(group, new Set<THREE.Object3D>([...view.heads, ...view.tails]));
  view.bumper = { wheels, radius: tyre.radius, rolled: 0, helm, boxes, ride: { frame: group, seat, pegs, grips, tuck: 0, scale: 1, head: new THREE.Vector3() } };
  return view;
}

/** Its wheels roll and its steering wheel turns with the front ones (drawn frames only). */
export function poseBumper(b: BumperView, v: Vehicle, dt: number): void {
  b.rolled = (b.rolled + ((v.speed / M) * dt) / b.radius) % (Math.PI * 2);
  for (const w of b.wheels) w.rotation.z = -b.rolled;
  b.helm.rotation.z = -clamp(v.steerAngle * 2.2, -1.3, 1.3);
}

const UP = new THREE.Vector3(0, 1, 0);
