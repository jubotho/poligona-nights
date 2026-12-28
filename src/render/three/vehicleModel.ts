import * as THREE from 'three';
import { CAR_PARTS } from '../../data/carParts';
import type { VehicleDef } from '../../data/vehicles';
import type { Vehicle } from '../../entities/Vehicle';
import { sideProfile, wheelRadius } from './vehicleShape';
import { BodyForm, buildProfiledBody } from './bodyProfile';
import { contactShadow, glassMaterial, paintMaterial, plateMaterial, RIM, RUBBER, trimMaterial } from './carLook';
import { buildFace } from './carFace';
import { batchable } from './Batches';
import { mergeStatic } from './mergeStatic';
import { BOX, box, mat, WHEEL } from './parts';
import { SPORT_PARTS } from './sportParts';
import { HEAVY_PARTS } from './heavyParts';
import { FIRE_PARTS } from './fireParts';
import type { HoseView } from './fireParts';
import { BUS_PARTS } from './busParts';
import type { BellowsView } from './busParts';
import { WORK_PARTS } from './workParts';
import type { WorkingPart } from './workParts';
import type { DentedBody } from './DentedBody';
import type { DentFit } from './dentShape';
import { buildBike } from './bikeModel';
import type { BikeView } from './bikeModel';
import { buildBumper } from './bumperModel';
import type { BumperView } from './bumperModel';
import { buildPlane } from './planeModel';
import type { PlaneView } from './planeModel';

/**
 * Procedural 3D vehicles built from boxes, sized and coloured from their
 * `VehicleDef`, with optional parts (`features`) added by VEHICLE_FEATURES_3D.
 */
export interface FeatureCtx {
  /** The vehicle's id: what differs from one to the next of a kind (a bus's line). */
  id: number;
  group: THREE.Group;
  def: VehicleDef;
  L: number;
  W: number;
  /** Height of the roof above the road. */
  roofY: number;
  /** Centre of the cabin along the body. */
  cabinX: number;
  /** How much taller than a saloon the body stands (1 for ordinary cars). */
  tall: number;
  view: VehicleView;
  /** x of the front axle; the rear one is at -axle. */
  axle: number;
  /** Roof panel extent along the body. */
  roof0: number;
  roof1: number;
  /** Foot of the windscreen, and the window line there. */
  cowlX: number;
  beltY: number;
  /** Heights of the head lamps and tail lamps. */
  frontY: number;
  rearY: number;
  /** Front-most / rear-most point of the body at a height (the bumper ends for box bodies). */
  noseX: (y: number) => number;
  tailX: (y: number) => number;
  /** Top of the body above model x (bonnet, window line, boot or engine deck). */
  topAt: (x: number) => number;
  /** Wheel pivots (front pair steer); each wheel's outer side faces ±z by `side`. */
  wheels: { pivot: THREE.Object3D; side: number; radius: number }[];
  /** The bottom of the body's sides above the road. */
  floor: number;
  /** Heights of the head lamps and the tail lamps themselves (m). */
  lampH: { front: number; rear: number };
  /** Foot of the rear window: where the boot deck, if any, starts. */
  deckX: number;
  /** The front door: x of its rear and front seams; null on a body with no such door. */
  doors: [number, number] | null;
}

/**
 * VEHICLE PARTS — a vehicle's `features` list names entries here; unknown names
 * are ignored.
 */
export const VEHICLE_FEATURES_3D: Record<string, (c: FeatureCtx) => void> = {
  ...SPORT_PARTS,
  ...HEAVY_PARTS,
  ...FIRE_PARTS,
  ...BUS_PARTS,
  ...WORK_PARTS,
  taxiSign: (c) => {
    box(c.group, mat('#ffd84a', 0.8), 0.28, 0.16, 0.5, c.cabinX, c.roofY + 0.1, 0);
  },
  checker: (c) => {
    for (const side of [-1, 1]) box(c.group, trimMaterial('#18181a'), c.L * 0.6, 0.1, 0.02, 0, 0.66, side * (c.W / 2 + 0.005));
  },
  lightbar: (c) => {
    box(c.group, trimMaterial('#22252b'), 0.3, 0.06, c.W * 0.62, c.cabinX, c.roofY + 0.04, 0);
    c.view.barRed = box(c.group, new THREE.MeshLambertMaterial({ color: '#ff2b3a', emissive: '#ff2b3a', emissiveIntensity: 0.15 }), 0.26, 0.12, c.W * 0.28, c.cabinX, c.roofY + 0.12, -c.W * 0.16);
    c.view.barBlue = box(c.group, new THREE.MeshLambertMaterial({ color: '#2f6bff', emissive: '#2f6bff', emissiveIntensity: 0.15 }), 0.26, 0.12, c.W * 0.28, c.cabinX, c.roofY + 0.12, c.W * 0.16);
  },
  bullbar: (c) => {
    box(c.group, trimMaterial('#16181c'), 0.1, 0.42, c.W * 0.8, c.L / 2 + 0.1, 0.52, 0);
  },
  policeLivery: (c) => {
    for (const side of [-1, 1]) box(c.group, trimMaterial(c.def.style.trim), c.L * 0.82, 0.16, 0.02, 0, 0.6, side * (c.W / 2 + 0.005));
  },
  spoiler: (c) => {
    box(c.group, trimMaterial('#15161a'), 0.22, 0.05, c.W * 0.9, -c.L / 2 + 0.16, 1.06, 0);
    for (const side of [-1, 1]) box(c.group, trimMaterial('#15161a'), 0.08, 0.18, 0.06, -c.L / 2 + 0.16, 0.96, side * c.W * 0.36);
  },
  stripe: (c) => {
    for (const side of [-1, 1]) box(c.group, trimMaterial('#f3f1ea'), c.L * 0.99, 0.012, 0.16, 0, 0.887, side * 0.17);
  },
  chromeBumpers: (c) => {
    for (const end of [-1, 1]) box(c.group, trimMaterial('#c9ccd0'), 0.07, 0.07, c.W * 0.96, end * (c.L / 2 + 0.05), 0.5, 0);
  },
  /** Unpainted sills and wheel arches of a crossover. */
  cladding: (c) => {
    const m = trimMaterial(c.def.style.trim);
    if (sideProfile(c.def)) {
      // black rims that follow the round arches, and a sill between them
      const r = c.wheels[0]!.radius + 0.05;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, r + 0.08, -0.25, Math.PI + 0.25, false);
      shape.absarc(0, 0, r, Math.PI + 0.25, -0.25, true);
      const rim = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false, curveSegments: 10 });
      const sill = (c.axle - r) * 2;
      for (const side of [-1, 1]) {
        for (const fx of [-1, 1]) {
          const mesh = new THREE.Mesh(rim, m);
          mesh.position.set(fx * c.axle, r - 0.05, side > 0 ? c.W / 2 - 0.01 : -c.W / 2 - 0.02); // the rim extrudes toward +z
          c.group.add(mesh);
        }
        box(c.group, m, sill, 0.13, 0.03, 0, 0.36, side * (c.W / 2 + 0.008));
      }
      return;
    }
    for (const side of [-1, 1]) {
      box(c.group, m, c.L * 0.99, 0.17 * c.tall, 0.03, 0, 0.345 * c.tall, side * (c.W / 2 + 0.008));
      for (const fx of [-1, 1]) box(c.group, m, 1.02, 0.36 * c.tall, 0.03, fx * c.axle, 0.44 * c.tall, side * (c.W / 2 + 0.01));
    }
  },
  /** Black mesh grille framed by a chrome V, between the head lamps. */
  grille: (c) => {
    const y = c.frontY - 0.1;
    const x = c.noseX(y);
    const chrome = trimMaterial('#d3d6da');
    box(c.group, trimMaterial('#0e0f11'), 0.05, 0.22, c.W * 0.42, x, y, 0);
    for (const side of [-1, 1]) {
      const bar = box(c.group, chrome, 0.05, 0.05, 0.34, x + 0.015, y - 0.06, side * c.W * 0.11);
      bar.rotation.x = side * 0.42;
      box(c.group, chrome, 0.05, 0.05, 0.12, x + 0.015, y + 0.1, side * c.W * 0.2);
    }
  },
  roofRails: (c) => {
    const len = (c.roof1 - c.roof0) * 0.9;
    const x = (c.roof0 + c.roof1) / 2;
    const m = trimMaterial('#c9ccd0');
    for (const side of [-1, 1]) {
      const z = side * c.W * 0.36;
      box(c.group, m, len, 0.04, 0.05, x, c.roofY + 0.07, z);
      for (const end of [-1, 1]) box(c.group, m, 0.12, 0.08, 0.06, x + end * len * 0.46, c.roofY + 0.03, z);
    }
  },
  /** A tinted glass panel over most of the roof. */
  panoramicRoof: (c) => {
    const span = c.roof1 - c.roof0;
    const glass = new THREE.MeshLambertMaterial({ color: '#0c1219', emissive: '#1b2836', emissiveIntensity: 0.35 });
    box(c.group, trimMaterial('#15171a'), span * 0.74, 0.012, c.W * 0.62, c.roof0 + span * 0.55, c.roofY + 0.004, 0);
    box(c.group, glass, span * 0.7, 0.016, c.W * 0.57, c.roof0 + span * 0.55, c.roofY + 0.008, 0);
  },
  /** Body-coloured door mirrors on black bases at the foot of the A-pillars. */
  mirrors: (c) => {
    for (const side of [-1, 1]) {
      box(c.group, trimMaterial('#15171a'), 0.14, 0.06, 0.1, c.cowlX - 0.16, c.beltY + 0.03, side * (c.W / 2 - 0.02));
      box(c.group, c.view.bodyMat, 0.13, 0.13, 0.2, c.cowlX - 0.18, c.beltY + 0.1, side * (c.W / 2 + 0.09));
    }
  },
  /** Silver skid plate under the front bumper. */
  skidPlate: (c) => {
    box(c.group, trimMaterial('#c3c7cc'), 0.06, 0.06, c.W * 0.62, c.noseX(0.36) - 0.01, 0.36, 0);
  },
  /** Two-tone alloy wheels: machined face with dark pockets. */
  alloys: (c) => {
    const face = trimMaterial('#b9bdc2'),
      dark = trimMaterial('#2a2d31');
    for (const w of c.wheels) {
      const r = w.radius;
      // shared shapes and materials: every alloy wheel in sight is two draw calls (Batches.ts)
      const rim = batchable(new THREE.Mesh(ALLOY_FACE, face), 'same');
      rim.scale.set(r, r, 1);
      rim.position.z = w.side * 0.125;
      w.pivot.add(rim);
      for (let k = 0; k < 5; k++) {
        const pocket = batchable(new THREE.Mesh(BOX, dark), 'same');
        pocket.scale.set(r * 0.42, r * 0.13, 0.01);
        pocket.position.set(Math.cos((k / 5) * Math.PI * 2) * r * 0.36, Math.sin((k / 5) * Math.PI * 2) * r * 0.36, w.side * 0.137);
        pocket.rotation.z = (k / 5) * Math.PI * 2;
        w.pivot.add(pocket);
      }
    }
  },
};

export interface VehicleView {
  group: THREE.Group;
  bodyMat: THREE.MeshPhysicalMaterial;
  steer: THREE.Object3D[];
  heads: THREE.Mesh[];
  tails: THREE.Mesh[];
  barRed: THREE.Mesh | null;
  barBlue: THREE.Mesh | null;
  wreck: boolean;
  color: string;
  /** The number plates (drawn in batches; moved with a dent under them). */
  plates: THREE.Mesh[];
  /** Where the parts of the body are, for the parts a crash knocks off (`carPartShapes.ts`). */
  fit: FeatureCtx | null;
  /** What a dent needs to know of this body; the dents it shows (made at its first dent) and the `dentRev` they are of. */
  dentFit: Omit<DentFit, 'floor'>;
  dented: DentedBody | null;
  dentRev: number;
  /** Its damage has been shown as it is: a part that goes from now on is seen to fall off. */
  sheds: boolean;
  /** The frames it has waited, made but not in the scene yet, for its parts to be cut out (`BUILD.wait`). */
  waited: number;
  /** Its matrices are as its pose is: while it stands so it is left as it is (`Stage`); false when something of it moved. */
  fresh: boolean;
  /** A motorbike's moving parts and its rider's places (bikeModel.ts); null for everything else. */
  bike: BikeView | null;
  /** A plane's moving parts (planeModel.ts); absent for everything else. */
  plane?: PlaneView;
  /** A fire engine's water cannon (fireParts.ts); absent for everything else. */
  hose?: HoseView;
  /** An articulated bus's bellows (busParts.ts); absent for everything else. */
  bellows?: BellowsView;
  /** What flashes or moves as it works (workParts.ts); absent for everything else. */
  working?: WorkingPart[];
  /** A bumper car's wheels and its driver's place (bumperModel.ts); absent for everything else. */
  bumper?: BumperView;
}


export const HEAD_OFF = new THREE.MeshPhysicalMaterial({ color: '#cfd4d8', metalness: 0.7, roughness: 0.12, clearcoat: 1 });
export const HEAD_ON = new THREE.MeshLambertMaterial({ color: '#fff6d8', emissive: '#fff1c4', emissiveIntensity: 2.4 });
export const TAIL_OFF = new THREE.MeshPhysicalMaterial({ color: '#7a1714', metalness: 0.1, roughness: 0.15, clearcoat: 1 });
export const TAIL_ON = new THREE.MeshLambertMaterial({ color: '#c2211c', emissive: '#ff2a20', emissiveIntensity: 1.1 });
export const TAIL_BRAKE = new THREE.MeshLambertMaterial({ color: '#ff3a30', emissive: '#ff2a20', emissiveIntensity: 3.2 });
const PLATE = new THREE.PlaneGeometry(0.52, 0.11);
const RIM_DISC = new THREE.CylinderGeometry(0.21, 0.21, 0.245, 24).rotateX(Math.PI / 2);
/** The machined face of an alloy wheel, for a wheel of radius 1 (scaled to each wheel). */
const ALLOY_FACE = new THREE.CylinderGeometry(0.66, 0.66, 0.02, 14).rotateX(Math.PI / 2);

export function buildVehicle(v: Vehicle): VehicleView {
  const def = v.def;
  if (def.bike) return buildBike(v, { off: HEAD_OFF, tail: TAIL_OFF });
  if (def.plane) return buildPlane(v, { off: HEAD_OFF });
  if (def.bumper) return buildBumper(v, { head: HEAD_OFF, tail: TAIL_OFF });
  const L = def.length,
    W = def.width;
  const group = new THREE.Group();
  const bodyMat = paintMaterial(v.color, v.wreck);
  const view: VehicleView = {
    group, bodyMat, steer: [], heads: [], tails: [], barRed: null, barBlue: null, wreck: v.wreck, color: v.color,
    plates: [], fit: null, dentFit: { belt: 0, roof: 0, wheels: [] }, dented: null, dentRev: 0, sheds: false, waited: 0, fresh: false, bike: null,
  };
  const st = def.style;
  const glass = glassMaterial(st.glass);
  const roofMat = st.roof === 'body' ? bodyMat : trimMaterial(st.roof);
  const xs = -L / 2 + st.cabinStart * L,
    xe = -L / 2 + st.cabinEnd * L;
  const van = st.cabinStart > 0.6;
  const prof = sideProfile(def);
  // everything above the road stretches for bodies taller than a saloon (crossovers, 4x4s)
  const tall = van || prof ? 1 : (st.height ?? 1.4) / 1.4;
  let fit: Omit<FeatureCtx, 'id' | 'group' | 'def' | 'L' | 'W' | 'tall' | 'view' | 'axle' | 'wheels' | 'cabinX' | 'floor' | 'lampH' | 'deckX' | 'doors'>;
  let form: BodyForm | null = null;
  let cabinX = (xs + xe) / 2;
  const wheelR = prof ? wheelRadius(def) : 0.34 * Math.sqrt(tall);
  const axle = (st.wheelbase ?? L * 0.6) / 2;
  group.add(batchable(contactShadow(L, W), 'same'));
  if (prof) {
    // the real car's side view, rounded from above, with arches cut round the wheels
    const arches = (st.axles ?? [axle, -axle]).map((ax) => ({ f: 0.5 + ax / L, y: wheelR, r: wheelR + 0.05 }));
    const f = buildProfiledBody(group, def, prof, arches, bodyMat, glass, roofMat);
    form = f.form;
    fit = { ...f, frontY: prof.lamps.front, rearY: prof.lamps.rear };
    cabinX = (f.roof0 + f.roof1) / 2;
  } else {
    // lower body
    box(group, bodyMat, L, 0.62 * tall, W, 0, 0.57 * tall, 0, true);
    let roofY: number;
    if (van) {
      // tall cargo box behind a short glazed cab
      roofY = 1.98;
      box(group, bodyMat, xs + L / 2 - 0.05, 1.14, W * 0.98, (xs - L / 2) / 2, 1.44, 0, true);
      box(group, glass, xe - xs, 0.62, W * 0.92, cabinX, 1.19, 0);
      box(group, roofMat, xe - xs + 0.06, 0.08, W * 0.94, cabinX, 1.54, 0);
      cabinX = xs - 0.5;
    } else {
      roofY = 1.4 * tall;
      box(group, glass, xe - xs, 0.5 * tall, W * 0.86, cabinX, 1.13 * tall, 0, true);
      box(group, roofMat, (xe - xs) * 0.8, 0.07, W * 0.8, cabinX, roofY, 0);
      // pillars so the glasshouse does not read as a black box
      for (const side of [-1, 1]) {
        for (const px of [xs + 0.04, cabinX, xe - 0.04]) box(group, roofMat, 0.07, 0.5 * tall, 0.05, px, 1.13 * tall, side * W * 0.435);
      }
    }
    const span = (xe - xs) * 0.8;
    fit = {
      roofY: roofY + 0.04, roof0: cabinX - span / 2, roof1: cabinX + span / 2, cowlX: xe, beltY: 0.88 * tall,
      frontY: 0.66 * tall, rearY: 0.7 * tall, noseX: () => L / 2, tailX: () => -L / 2, topAt: () => 0.88 * tall,
    };
  }
  // the dark lower band of the bumpers, kept inside rounded corners; the number plates
  const bandW = form ? 2 * (W / 2 - form.rc) + 0.1 : W * 0.98;
  const plate = plateMaterial(v.id);
  const front = prof?.ends ? prof.ends.front : { bumper: 0.36, plate: 0.46 };
  const rear = prof?.ends ? prof.ends.rear : { bumper: 0.36, plate: Math.max(0.55, fit.rearY - 0.28) };
  for (const end of [-1, 1]) {
    const e = !prof ? null : end > 0 ? front : rear;
    if (prof && !e) continue; // a trailer's front, a bus at its joint: nothing there
    const y = e ? e.bumper : 0.4 * tall;
    const tuck = prof ? 0.04 : 0;
    box(group, trimMaterial(st.trim), 0.12, prof ? 0.13 : 0.2 * tall, bandW, end > 0 ? fit.noseX(y) - tuck : fit.tailX(y) + tuck, y, 0);
    const py = e ? e.plate : 0.45 * tall;
    const p = batchable(new THREE.Mesh(PLATE, plate), 'same');
    p.position.set(end > 0 ? fit.noseX(py) + 0.012 : fit.tailX(py) - 0.012, py, 0);
    p.rotation.y = (end * Math.PI) / 2;
    group.add(p);
    view.plates.push(p);
  }
  // wheels: tyres and rims on pivots, those ahead of the middle following the steering
  const wheels: FeatureCtx['wheels'] = [];
  for (const ax of st.axles ?? [axle, -axle]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(ax, wheelR, side * (W / 2 - 0.1));
      const k = wheelR / 0.34;
      const tyre = batchable(new THREE.Mesh(WHEEL, RUBBER), 'same');
      tyre.scale.set(k, k, 1);
      const rim = batchable(new THREE.Mesh(RIM_DISC, RIM), 'same');
      rim.scale.set(k, k, 1);
      pivot.add(tyre, rim);
      group.add(pivot);
      wheels.push({ pivot, side, radius: wheelR });
      // a front wheel turned to full lock reaches further out and in
      view.dentFit.wheels.push({ x: ax, y: wheelR, z: pivot.position.z, r: wheelR, half: 0.125 + (ax > 0 ? wheelR * Math.sin(def.steer) : 0) });
      if (ax > 0) view.steer.push(pivot);
    }
  }
  // lamps: sized by the car's face, wrapped round rounded corners; lit states switch per frame
  const face = st.face;
  const hw = W * (face?.lamps.width ?? 0.24),
    tw = W * (face?.tails.width ?? 0.24);
  const lamp = (m: THREE.Material, end: number, w: number, h: number, y: number, z: number): THREE.Mesh => {
    const c = form ? form.corner(z) : { inset: 0, turn: 0 };
    const x = end > 0 ? fit.noseX(y) - c.inset + 0.01 : fit.tailX(y) + c.inset - 0.01;
    const mesh = batchable(box(group, m, 0.06, h, w, x, y, z), 'same');
    mesh.rotation.y = end * -Math.sign(z) * c.turn;
    return mesh;
  };
  for (const side of [-1, 1]) {
    const hz = face ? side * (W / 2 - hw / 2 - 0.06) : side * W * 0.32;
    const tz = face ? side * (W / 2 - tw / 2 - 0.05) : side * W * 0.32;
    if (front) view.heads.push(lamp(HEAD_OFF, 1, hw, face?.lamps.height ?? 0.14, fit.frontY, hz));
    if (rear) view.tails.push(lamp(TAIL_OFF, -1, tw, face?.tails.height ?? 0.13, fit.rearY, tz));
  }
  if (face?.tails.bar) view.tails.push(batchable(box(group, TAIL_OFF, 0.05, 0.045, W - tw * 2 - 0.2, fit.tailX(fit.rearY) - 0.005, fit.rearY + 0.02, 0), 'same'));
  view.dentFit.belt = fit.beltY;
  view.dentFit.roof = fit.roofY;
  const ctx: FeatureCtx = {
    id: v.id, group, def, L, W, cabinX, tall, view, axle, wheels, ...fit,
    floor: prof ? Math.min(...prof.body.map(([, y]) => y)) : 0.26 * tall,
    lampH: { front: face?.lamps.height ?? 0.14, rear: face?.tails.height ?? 0.13 },
    deckX: prof ? (prof.marks.glassRear - 0.5) * L : xs,
    doors: prof ? (prof.door ? [(prof.door[0] - 0.5) * L, (prof.door[1] - 0.5) * L] : null) : van ? null : [cabinX - 0.05, xe - 0.06],
  };
  view.fit = ctx;
  if (face && front) buildFace(ctx, face);
  for (const f of def.features) {
    const from = group.children.length;
    VEHICLE_FEATURES_3D[f]?.(ctx);
    // what a feature builds may be a part a crash knocks off (`CAR_PARTS`): named, so it can be told from the body
    for (const o of group.children.slice(from)) {
      const part = CAR_PARTS.parts.find((p) => p.needs?.includes(f) && (p.zone.side === 'left' ? o.position.z < 0 : p.zone.side === 'right' ? o.position.z > 0 : true));
      if (part) o.userData.part = part.id;
    }
  }
  // dozens of parts, a handful of draw calls: only what changes per frame stays apart;
  // tyres, rims, lamps, plates and the shadow are drawn with every other car's (Batches.ts)
  const live = new Set<THREE.Object3D>([...view.heads, ...view.tails]);
  if (view.barRed) live.add(view.barRed);
  if (view.barBlue) live.add(view.barBlue);
  mergeStatic(group, live);
  return view;
}
