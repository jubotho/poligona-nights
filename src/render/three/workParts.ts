import * as THREE from 'three';
import { M } from '../../core/math';
import { SLOGANS } from '../../data/cityService';
import type { Vehicle } from '../../entities/Vehicle';
import { batchable } from './Batches';
import { trimMaterial } from './carLook';
import { box } from './parts';
import { makeCanvas } from './util';
import type { FeatureCtx } from './vehicleModel';

/**
 * WORKING PARTS, named in a vehicle's `features` like any other (VEHICLE_FEATURES_3D): lamps
 * that flash, a lift that tips a bin, lettering. What moves is worked out each frame from what
 * every browser knows of the vehicle (is it driven, does it stand), so nothing more is sent.
 */

/** Something of a vehicle that moves or flashes: called each frame it is seen; true when it moved. */
export type WorkingPart = (v: Vehicle, time: number) => boolean;

const works = (c: FeatureCtx, part: WorkingPart): void => {
  (c.view.working ??= []).push(part);
};

/** Driven, and standing still. */
const stands = (v: Vehicle): boolean => v.occupied && !v.wreck && Math.hypot(v.vx, v.vy) < 0.3 * M;

const AMBER_OFF = new THREE.MeshLambertMaterial({ color: '#b3690f' });
const AMBER_ON = new THREE.MeshLambertMaterial({ color: '#ffb02e', emissive: '#ff9a12', emissiveIntensity: 3.4 });

const words = new Map<string, THREE.MeshLambertMaterial>();
/** A word for a vehicle's side, drawn once. */
export function lettering(text: string, color: string): THREE.MeshLambertMaterial {
  const key = `${text}|${color}`;
  let m = words.get(key);
  if (m) return m;
  const c = makeCanvas(1024, 128);
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 1024, 128);
    g.fillStyle = color;
    g.font = 'bold 96px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 512, 68, 1000);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  words.set(key, (m = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false })));
  return m;
}
const PLANE = new THREE.PlaneGeometry(1, 1);

export const WORK_PARTS: Record<string, (c: FeatureCtx) => void> = {
  /** Two amber lamps on the cab, flashing in turn while someone is at the wheel. */
  amberBeacons: (c) => {
    const s = c.def.style.shape;
    const y = (s?.cab?.height ?? c.roofY) + 0.09;
    const x = s?.kind === 'truck' ? c.L / 2 - 0.5 : c.cabinX;
    box(c.group, trimMaterial('#1f2124'), 0.26, 0.06, c.W * 0.6, x, y - 0.03, 0);
    const lamps = [-1, 1].map((side) => batchable(box(c.group, AMBER_OFF, 0.22, 0.15, 0.24, x, y + 0.06, side * c.W * 0.22), 'same'));
    works(c, (v, time) => {
      const on = v.occupied && !v.wreck ? Math.floor(time * 3.2) % 2 : -1;
      lamps.forEach((l, i) => (l.material = i === on ? AMBER_ON : AMBER_OFF));
      return false;
    });
  },
  /** The loading end of a dustcart and its lift: while the cart stands, a bin goes up, tips and comes down. */
  binLift: (c) => {
    const back = -c.L / 2;
    const dark = trimMaterial('#22262a');
    box(c.group, dark, 0.08, 1.15, c.W * 0.86, back - 0.06, 2.1, 0);
    box(c.group, trimMaterial('#d8a018'), 0.1, 0.14, c.W * 0.96, back - 0.08, 1.42, 0);
    // the steps the men ride on
    for (const side of [-1, 1]) box(c.group, dark, 0.4, 0.05, 0.4, back - 0.2, 0.55, side * c.W * 0.38);
    const arm = new THREE.Group();
    arm.position.set(back - 0.16, 1.4, 0);
    const part = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number): void => {
      batchable(box(arm, m, sx, sy, sz, x, y, z), 'same');
    };
    for (const z of [-0.55, 0.55]) part(dark, 0.55, 0.09, 0.09, -0.27, -0.12, z);
    part(trimMaterial('#3a4348'), 0.85, 0.95, 1.2, -0.55, -0.62, 0);
    part(trimMaterial('#2c3337'), 0.92, 0.07, 1.28, -0.55, -0.12, 0);
    arm.visible = false;
    c.group.add(arm);
    let since = -1;
    works(c, (v, time) => {
      if (!stands(v)) {
        since = -1;
        if (!arm.visible) return false;
        arm.visible = false;
        return true;
      }
      if (since < 0) since = time;
      arm.visible = true;
      // up in a second and a half, shaken a moment, down again
      const t = Math.min(4.6, time - since - 0.5);
      const up = Math.max(0, Math.min(1, t < 2.8 ? t / 1.5 : (4.4 - t) / 1.6));
      const eased = up * up * (3 - 2 * up);
      arm.rotation.z = -eased * 2.1 - (up === 1 ? Math.sin(time * 26) * 0.05 : 0);
      return true;
    });
  },
  /** What it says on its sides (`SLOGANS`). */
  slogan: (c) => {
    const text = SLOGANS[c.def.id];
    const s = c.def.style.shape;
    if (!text) return;
    const from = -c.L / 2,
      to = s?.kind === 'truck' ? c.L / 2 - (s.cab?.length ?? 2) : c.L / 2 - 1.8;
    const w = Math.min(4.6, (to - from) * 0.8);
    const y = s?.cargo ? s.cargo.floor + (s.cargo.top - s.cargo.floor) * 0.6 : c.beltY + 0.45;
    for (const side of [-1, 1]) {
      const p = batchable(new THREE.Mesh(PLANE, lettering(text, '#f7f4ea')), 'same');
      p.scale.set(w, w / 8, 1);
      p.position.set((from + to) / 2, y, side * (c.W / 2 + 0.035));
      p.rotation.y = side > 0 ? 0 : Math.PI;
      c.group.add(p);
    }
  },
};
