import * as THREE from 'three';
import type { VehicleDef } from '../../data/vehicles';
import type { Vehicle } from '../../entities/Vehicle';
import { sideProfile } from '../vehicleShape';
import { buildProfiledBody } from './bodyProfile';
import { buildFace } from './carFace';
import { BOX, box, mat, WHEEL } from './parts';
import { parseColor } from './util';

/**
 * Procedural 3D vehicles built from boxes, sized and coloured from their
 * `VehicleDef`, with optional parts (`features`) added by VEHICLE_FEATURES_3D.
 */
export interface FeatureCtx {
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
  /** Wheel pivots (front pair steer); each wheel's outer side faces ±z by `side`. */
  wheels: { pivot: THREE.Object3D; side: number; radius: number }[];
}

/**
 * 3D VEHICLE PARTS — the counterpart of `VEHICLE_FEATURES` in EntityRenderer.
 * A vehicle's `features` list names entries here; unknown names are ignored.
 */
export const VEHICLE_FEATURES_3D: Record<string, (c: FeatureCtx) => void> = {
  taxiSign: (c) => {
    box(c.group, mat('#ffd84a', 0.8), 0.28, 0.16, 0.5, c.cabinX, c.roofY + 0.1, 0);
  },
  checker: (c) => {
    for (const side of [-1, 1]) box(c.group, mat('#18181a'), c.L * 0.6, 0.1, 0.02, 0, 0.66, side * (c.W / 2 + 0.005));
  },
  lightbar: (c) => {
    box(c.group, mat('#22252b'), 0.3, 0.06, c.W * 0.62, c.cabinX, c.roofY + 0.04, 0);
    c.view.barRed = box(c.group, new THREE.MeshLambertMaterial({ color: '#ff2b3a', emissive: '#ff2b3a', emissiveIntensity: 0.15 }), 0.26, 0.12, c.W * 0.28, c.cabinX, c.roofY + 0.12, -c.W * 0.16);
    c.view.barBlue = box(c.group, new THREE.MeshLambertMaterial({ color: '#2f6bff', emissive: '#2f6bff', emissiveIntensity: 0.15 }), 0.26, 0.12, c.W * 0.28, c.cabinX, c.roofY + 0.12, c.W * 0.16);
  },
  bullbar: (c) => {
    box(c.group, mat('#16181c'), 0.1, 0.42, c.W * 0.8, c.L / 2 + 0.1, 0.52, 0);
  },
  policeLivery: (c) => {
    for (const side of [-1, 1]) box(c.group, mat(c.def.style.trim), c.L * 0.82, 0.16, 0.02, 0, 0.6, side * (c.W / 2 + 0.005));
  },
  swatLivery: (c) => {
    for (const side of [-1, 1]) box(c.group, mat('#d8dde4'), c.L * 0.5, 0.1, 0.02, -c.L * 0.12, 1.3, side * (c.W / 2 + 0.005));
  },
  spoiler: (c) => {
    box(c.group, mat('#15161a'), 0.22, 0.05, c.W * 0.9, -c.L / 2 + 0.16, 1.06, 0);
    for (const side of [-1, 1]) box(c.group, mat('#15161a'), 0.08, 0.18, 0.06, -c.L / 2 + 0.16, 0.96, side * c.W * 0.36);
  },
  stripe: (c) => {
    for (const side of [-1, 1]) box(c.group, mat('#f3f1ea'), c.L * 0.99, 0.012, 0.16, 0, 0.887, side * 0.17);
  },
  chromeBumpers: (c) => {
    for (const end of [-1, 1]) box(c.group, mat('#c9ccd0'), 0.07, 0.07, c.W * 0.96, end * (c.L / 2 + 0.05), 0.5, 0);
  },
  /** Unpainted sills and wheel arches of a crossover. */
  cladding: (c) => {
    const m = mat(c.def.style.trim);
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
    const chrome = mat('#d3d6da');
    box(c.group, mat('#0e0f11'), 0.05, 0.22, c.W * 0.42, x, y, 0);
    for (const side of [-1, 1]) {
      const bar = box(c.group, chrome, 0.05, 0.05, 0.34, x + 0.015, y - 0.06, side * c.W * 0.11);
      bar.rotation.x = side * 0.42;
      box(c.group, chrome, 0.05, 0.05, 0.12, x + 0.015, y + 0.1, side * c.W * 0.2);
    }
  },
  roofRails: (c) => {
    const len = (c.roof1 - c.roof0) * 0.9;
    const x = (c.roof0 + c.roof1) / 2;
    const m = mat('#c9ccd0');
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
    box(c.group, mat('#15171a'), span * 0.74, 0.012, c.W * 0.62, c.roof0 + span * 0.55, c.roofY + 0.004, 0);
    box(c.group, glass, span * 0.7, 0.016, c.W * 0.57, c.roof0 + span * 0.55, c.roofY + 0.008, 0);
  },
  /** Body-coloured door mirrors on black bases at the foot of the A-pillars. */
  mirrors: (c) => {
    for (const side of [-1, 1]) {
      box(c.group, mat('#15171a'), 0.14, 0.06, 0.1, c.cowlX - 0.16, c.beltY + 0.03, side * (c.W / 2 - 0.02));
      box(c.group, c.view.bodyMat, 0.13, 0.13, 0.2, c.cowlX - 0.18, c.beltY + 0.1, side * (c.W / 2 + 0.09));
    }
  },
  /** Silver skid plate under the front bumper. */
  skidPlate: (c) => {
    box(c.group, mat('#c3c7cc'), 0.06, 0.06, c.W * 0.62, c.noseX(0.36) - 0.01, 0.36, 0);
  },
  /** Two-tone alloy wheels: machined face with dark pockets. */
  alloys: (c) => {
    const face = mat('#b9bdc2'),
      dark = mat('#2a2d31');
    for (const w of c.wheels) {
      const r = w.radius;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.66, r * 0.66, 0.02, 14).rotateX(Math.PI / 2), face);
      rim.position.z = w.side * 0.125;
      w.pivot.add(rim);
      for (let k = 0; k < 5; k++) {
        const pocket = new THREE.Mesh(BOX, dark);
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
  bodyMat: THREE.MeshPhongMaterial;
  steer: THREE.Object3D[];
  heads: THREE.Mesh[];
  tails: THREE.Mesh[];
  barRed: THREE.Mesh | null;
  barBlue: THREE.Mesh | null;
  wreck: boolean;
  color: string;
}

const glassMats = new Map<string, THREE.MeshPhongMaterial>();
/** Shared glossy glass that catches the sky. */
function glassMat(color: string): THREE.MeshPhongMaterial {
  let m = glassMats.get(color);
  if (!m) glassMats.set(color, (m = new THREE.MeshPhongMaterial({ color: parseColor(color), shininess: 150, specular: '#39414a' })));
  return m;
}

export const HEAD_OFF = new THREE.MeshLambertMaterial({ color: '#d9d6c8' });
export const HEAD_ON = new THREE.MeshLambertMaterial({ color: '#fff6d8', emissive: '#fff1c4', emissiveIntensity: 2.4 });
export const TAIL_OFF = new THREE.MeshLambertMaterial({ color: '#6a1512' });
export const TAIL_ON = new THREE.MeshLambertMaterial({ color: '#c2211c', emissive: '#ff2a20', emissiveIntensity: 1.1 });
export const TAIL_BRAKE = new THREE.MeshLambertMaterial({ color: '#ff3a30', emissive: '#ff2a20', emissiveIntensity: 3.2 });
export const TYRE = new THREE.MeshLambertMaterial({ color: '#111214' });

export function buildVehicle(v: Vehicle): VehicleView {
  const def = v.def;
  const L = def.length,
    W = def.width;
  const group = new THREE.Group();
  // glossy paint: the sun's highlight on bonnet and roof is what makes a body read as a car
  const bodyMat = new THREE.MeshPhongMaterial({ color: parseColor(v.color), shininess: 60, specular: '#4d4d4d' });
  const view: VehicleView = { group, bodyMat, steer: [], heads: [], tails: [], barRed: null, barBlue: null, wreck: false, color: v.color };
  const st = def.style;
  const glass = glassMat(st.glass);
  const roofMat = st.roof === 'body' ? bodyMat : mat(st.roof);
  const xs = -L / 2 + st.cabinStart * L,
    xe = -L / 2 + st.cabinEnd * L;
  const van = st.cabinStart > 0.6;
  const prof = sideProfile(def);
  // everything above the road stretches for bodies taller than a saloon (crossovers, 4x4s)
  const tall = van || prof ? 1 : (st.height ?? 1.4) / 1.4;
  let fit: Omit<FeatureCtx, 'group' | 'def' | 'L' | 'W' | 'tall' | 'view' | 'axle' | 'wheels' | 'cabinX'>;
  let cabinX = (xs + xe) / 2;
  const wheelScale = Math.sqrt(prof ? (st.height ?? 1.4) / 1.4 : tall);
  const wheelR = 0.34 * wheelScale;
  const axle = (st.wheelbase ?? L * 0.6) / 2;
  if (prof) {
    // traced from the real car's side view, with arches cut round the wheels
    const arches = [-1, 1].map((fx) => ({ f: 0.5 + (fx * axle) / L, y: wheelR, r: wheelR + 0.05 }));
    const f = buildProfiledBody(group, def, prof, arches, bodyMat, glass, roofMat);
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
      frontY: 0.66 * tall, rearY: 0.7 * tall, noseX: () => L / 2, tailX: () => -L / 2,
    };
  }
  // bumpers in the trim colour
  for (const end of [-1, 1]) {
    const y = 0.4 * tall;
    const tuck = prof ? 0.04 : 0; // a traced body's bumper sits inside its rounded ends
    box(group, mat(st.trim), 0.12, 0.2 * tall, W * 0.98, end > 0 ? fit.noseX(y) - tuck : fit.tailX(y) + tuck, y, 0);
  }
  // wheels: the front pair sits on pivots that follow the steering; taller bodies ride on bigger ones
  const wheels: FeatureCtx['wheels'] = [];
  for (const fx of [-1, 1]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(fx * axle, wheelR, side * (W / 2 - 0.1));
      const wheel = new THREE.Mesh(WHEEL, TYRE);
      wheel.scale.set(wheelScale, wheelScale, 1);
      pivot.add(wheel);
      group.add(pivot);
      wheels.push({ pivot, side, radius: wheelR });
      if (fx > 0) view.steer.push(pivot);
    }
  }
  // lamps: sized by the car's face when it has one; their lit states are switched per frame
  const face = st.face;
  const hw = W * (face?.lamps.width ?? 0.24),
    tw = W * (face?.tails.width ?? 0.24);
  for (const side of [-1, 1]) {
    const hz = face ? side * (W / 2 - hw / 2 - 0.05) : side * W * 0.32;
    const tz = face ? side * (W / 2 - tw / 2 - 0.04) : side * W * 0.32;
    view.heads.push(box(group, HEAD_OFF, 0.06, face?.lamps.height ?? 0.14, hw, fit.noseX(fit.frontY) + 0.01, fit.frontY, hz));
    view.tails.push(box(group, TAIL_OFF, 0.06, face?.tails.height ?? 0.13, tw, fit.tailX(fit.rearY) - 0.01, fit.rearY, tz));
  }
  if (face?.tails.bar) view.tails.push(box(group, TAIL_OFF, 0.05, 0.045, W - tw * 2 - 0.1, fit.tailX(fit.rearY) - 0.005, fit.rearY + 0.02, 0));
  const ctx: FeatureCtx = { group, def, L, W, cabinX, tall, view, axle, wheels, ...fit };
  if (face) buildFace(ctx, face);
  for (const f of def.features) VEHICLE_FEATURES_3D[f]?.(ctx);
  return view;
}
