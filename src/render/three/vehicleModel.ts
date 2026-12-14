import * as THREE from 'three';
import type { VehicleDef } from '../../data/vehicles';
import type { Vehicle } from '../../entities/Vehicle';
import { box, mat, WHEEL } from './parts';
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
    for (const side of [-1, 1]) {
      box(c.group, m, c.L * 0.99, 0.17 * c.tall, 0.03, 0, 0.345 * c.tall, side * (c.W / 2 + 0.008));
      for (const fx of [-1, 1]) box(c.group, m, 1.02, 0.36 * c.tall, 0.03, fx * c.L * 0.3, 0.44 * c.tall, side * (c.W / 2 + 0.01));
    }
  },
  grille: (c) => {
    box(c.group, mat('#0e0f11'), 0.05, 0.2 * c.tall, c.W * 0.44, c.L / 2 + 0.015, 0.7 * c.tall, 0);
    box(c.group, mat('#d3d6da'), 0.05, 0.035, c.W * 0.38, c.L / 2 + 0.03, 0.61 * c.tall, 0);
    for (const side of [-1, 1]) box(c.group, mat('#d3d6da'), 0.05, 0.19 * c.tall, 0.035, c.L / 2 + 0.03, 0.7 * c.tall, side * c.W * 0.2);
  },
  roofRails: (c) => {
    const len = (c.def.style.cabinEnd - c.def.style.cabinStart) * c.L * 0.74;
    for (const side of [-1, 1]) box(c.group, mat('#c9ccd0'), len, 0.05, 0.05, c.cabinX, c.roofY + 0.04, side * c.W * 0.36);
  },
};

export interface VehicleView {
  group: THREE.Group;
  bodyMat: THREE.MeshLambertMaterial;
  steer: THREE.Object3D[];
  heads: THREE.Mesh[];
  tails: THREE.Mesh[];
  barRed: THREE.Mesh | null;
  barBlue: THREE.Mesh | null;
  wreck: boolean;
  color: string;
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
  const bodyMat = new THREE.MeshLambertMaterial({ color: parseColor(v.color) });
  const view: VehicleView = { group, bodyMat, steer: [], heads: [], tails: [], barRed: null, barBlue: null, wreck: false, color: v.color };
  const st = def.style;
  const glass = mat(st.glass);
  const roofMat = st.roof === 'body' ? bodyMat : mat(st.roof);
  const xs = -L / 2 + st.cabinStart * L,
    xe = -L / 2 + st.cabinEnd * L;
  const van = st.cabinStart > 0.6;
  // everything above the road stretches for bodies taller than a saloon (crossovers, 4x4s)
  const tall = van ? 1 : (st.height ?? 1.4) / 1.4;
  // lower body
  box(group, bodyMat, L, 0.62 * tall, W, 0, 0.57 * tall, 0, true);
  let roofY: number;
  let cabinX = (xs + xe) / 2;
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
  // bumpers in the trim colour
  for (const end of [-1, 1]) box(group, mat(st.trim), 0.12, 0.2 * tall, W * 0.98, end * (L / 2), 0.4 * tall, 0);
  // wheels: the front pair sits on pivots that follow the steering; taller bodies ride on bigger ones
  const wheelScale = Math.sqrt(tall);
  for (const fx of [-1, 1]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(fx * L * 0.3, 0.34 * wheelScale, side * (W / 2 - 0.1));
      const wheel = new THREE.Mesh(WHEEL, TYRE);
      wheel.scale.set(wheelScale, wheelScale, 1);
      pivot.add(wheel);
      group.add(pivot);
      if (fx > 0) view.steer.push(pivot);
    }
  }
  for (const side of [-1, 1]) {
    view.heads.push(box(group, HEAD_OFF, 0.06, 0.14, W * 0.24, L / 2 + 0.01, 0.66 * tall, side * W * 0.32));
    view.tails.push(box(group, TAIL_OFF, 0.06, 0.13, W * 0.24, -L / 2 - 0.01, 0.7 * tall, side * W * 0.32));
  }
  const ctx: FeatureCtx = { group, def, L, W, roofY: roofY + 0.04, cabinX, tall, view };
  for (const f of def.features) VEHICLE_FEATURES_3D[f]?.(ctx);
  return view;
}
