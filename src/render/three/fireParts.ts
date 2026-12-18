import * as THREE from 'three';
import { M } from '../../core/math';
import { TEXT } from '../../data/text';
import type { Vehicle } from '../../entities/Vehicle';
import { batchable } from './Batches';
import { trimMaterial } from './carLook';
import { box } from './parts';
import { makeCanvas } from './util';
import type { FeatureCtx } from './vehicleModel';

/**
 * A FIRE ENGINE'S PARTS — named in its `features` like any other part (VEHICLE_FEATURES_3D):
 * the white band and the lettering along its red sides, the aluminium shutters of its
 * lockers, the blue beacons on the cab, the ladder on the roof, and the water cannon
 * (`monitor`, where its `hose` data puts it), which turns and lifts where it is aimed
 * (`poseHose`, each frame). All but the cannon and the beacons merge into the body.
 */

const WHITE = '#f3f2ec';
const ALU = '#c3c7cc';
const DARK = '#1f2124';

/** What the cannon is made of, to turn it each frame. */
export interface HoseView {
  /** Turns about the vertical (where it points), and lifts the barrel (how far it throws). */
  yaw: THREE.Group;
  pitch: THREE.Group;
}

/** The lifted barrel for a throw of `reach` metres: a jet of about 22 m/s comes down there, from the roof. */
export function barrelLift(reach: number): number {
  return Math.max(-0.12, Math.min(0.62, 0.5 * Math.asin(Math.min(1, (reach * 9.8) / 484)) - 0.05));
}

/** Where the engine's cannon points this frame, as `poseHose` draws it (rad, off the heading). */
export function shownYaw(v: Vehicle, alpha: number): number {
  const h = v.hose!;
  let d = h.yaw - h.pyaw;
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return h.pyaw + d * alpha;
}

export function poseHose(view: HoseView, v: Vehicle, alpha: number): void {
  const h = v.hose;
  if (!h) return;
  // the model's +z is the vehicle's right, as a steered wheel
  view.yaw.rotation.y = -shownYaw(v, alpha);
  view.pitch.rotation.z = barrelLift(h.reach / M);
}

let lettering: THREE.MeshLambertMaterial | null = null;
/** The word on the sides, drawn once for every engine (a batch: one draw call for all). */
function letteringMaterial(): THREE.MeshLambertMaterial {
  if (lettering) return lettering;
  const c = makeCanvas(512, 96);
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 512, 96);
    g.fillStyle = WHITE;
    g.font = 'bold 72px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(TEXT.vehicle.fireEngine, 256, 50);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  lettering = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false });
  return lettering;
}
const PLANE = new THREE.PlaneGeometry(1, 1);
const BARREL = new THREE.CylinderGeometry(0.055, 0.065, 0.95, 10).rotateZ(-Math.PI / 2).translate(0.475, 0, 0);
const TIP = new THREE.CylinderGeometry(0.045, 0.085, 0.2, 10).rotateZ(-Math.PI / 2).translate(1.04, 0, 0);
const BASE = new THREE.CylinderGeometry(0.2, 0.26, 0.22, 12);

/** The top of the locker body and where the cab ends, from the body's shape (m, the model's frame). */
function body(c: FeatureCtx): { top: number; cabBack: number; floor: number } {
  const s = c.def.style.shape;
  return { top: s?.cargo?.top ?? c.roofY, floor: s?.cargo?.floor ?? 1, cabBack: c.L / 2 - (s?.cab?.length ?? 2) };
}

export const FIRE_PARTS: Record<string, (c: FeatureCtx) => void> = {
  /** The white band from end to end, the shutters of the lockers, the word on each side. */
  fireLivery: (c) => {
    const { top, cabBack, floor } = body(c);
    const band = trimMaterial(WHITE);
    const alu = trimMaterial(ALU);
    for (const side of [-1, 1]) {
      const z = side * (c.W / 2 + 0.012);
      box(c.group, band, c.L * 0.985, 0.18, 0.02, 0, floor + 0.12, z);
      // three lockers behind the cab, their shutters ribbed aluminium
      const from = -c.L / 2 + 0.25,
        to = cabBack - 0.15;
      const w = (to - from) / 3;
      for (let i = 0; i < 3; i++) {
        const x = from + w * (i + 0.5);
        box(c.group, alu, w - 0.12, top - floor - 0.95, 0.02, x, (top + floor + 0.85) / 2 + 0.1, z);
        for (let k = 1; k < 6; k++) box(c.group, trimMaterial('#9da2a8'), w - 0.14, 0.015, 0.025, x, floor + 0.6 + ((top - floor - 0.95) * k) / 6 + 0.08, z);
      }
      // the word on the crew cab's doors, under its windows
      const word = batchable(new THREE.Mesh(PLANE, letteringMaterial()), 'same');
      const span = Math.min(2.3, (c.L / 2 - cabBack) * 0.85);
      word.scale.set(span, span * 0.19, 1);
      word.position.set((c.L / 2 + cabBack) / 2 - 0.15, floor + 0.5, side * (c.W / 2 + 0.03));
      word.rotation.y = side > 0 ? 0 : Math.PI;
      c.group.add(word);
    }
  },
  /** Two blue beacons on the cab's roof, flashing in turn while the siren is on. */
  fireBeacons: (c) => {
    const s = c.def.style.shape;
    const y = (s?.cab?.height ?? c.roofY) + 0.08;
    const x = c.L / 2 - 0.45;
    box(c.group, trimMaterial(DARK), 0.32, 0.07, c.W * 0.7, x, y - 0.02, 0);
    const blue = (): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color: '#2f6bff', emissive: '#2f6bff', emissiveIntensity: 0.15 });
    c.view.barRed = box(c.group, blue(), 0.28, 0.16, 0.36, x, y + 0.08, -c.W * 0.24);
    c.view.barBlue = box(c.group, blue(), 0.28, 0.16, 0.36, x, y + 0.08, c.W * 0.24);
  },
  /** The ladder along the roof of the lockers, on its brackets. */
  roofLadder: (c) => {
    const { top, cabBack } = body(c);
    const m = trimMaterial(ALU);
    const from = -c.L / 2 + 0.15,
      to = cabBack - 1.4;
    const len = to - from,
      x = (from + to) / 2;
    const z0 = -c.W * 0.28;
    for (const dz of [-0.24, 0.24]) box(c.group, m, len, 0.07, 0.05, x, top + 0.2, z0 + dz);
    for (let k = 0; k <= Math.floor(len / 0.32); k++) box(c.group, m, 0.04, 0.04, 0.46, from + 0.1 + k * 0.32, top + 0.2, z0);
    for (const bx of [from + 0.4, to - 0.4]) box(c.group, trimMaterial(DARK), 0.08, 0.16, 0.6, bx, top + 0.08, z0);
  },
  /** The water cannon (`hose` in the vehicle's data), on its turntable. */
  monitor: (c) => {
    const h = c.def.hose;
    if (!h) return;
    const red = trimMaterial('#b3141a');
    const chrome = trimMaterial('#d5d8dc');
    const y0 = h.height - 0.42;
    const base = new THREE.Mesh(BASE, trimMaterial(DARK));
    base.position.set(h.at, y0 + 0.11, 0);
    c.group.add(base);
    const yaw = new THREE.Group();
    yaw.position.set(h.at, y0 + 0.22, 0);
    box(yaw, red, 0.34, 0.2, 0.3, 0, 0.1, 0);
    box(yaw, red, 0.1, 0.3, 0.06, 0.04, 0.3, -0.12);
    box(yaw, red, 0.1, 0.3, 0.06, 0.04, 0.3, 0.12);
    const pitch = new THREE.Group();
    pitch.position.set(0.04, 0.38, 0);
    pitch.add(new THREE.Mesh(BARREL, chrome), new THREE.Mesh(TIP, chrome));
    yaw.add(pitch);
    c.group.add(yaw);
    c.view.hose = { yaw, pitch };
  },
};
