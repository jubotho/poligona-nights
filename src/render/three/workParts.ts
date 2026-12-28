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

/** Something of a vehicle that moves or flashes: called each frame it is seen, with the car on its bed if it carries one; true when it moved. */
export type WorkingPart = (v: Vehicle, time: number, load: Vehicle | null) => boolean;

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
  /** Two blue beacons over the windscreen and one at the back, flashing in turn while the siren is on. */
  blueBeacons: (c) => {
    const y = c.roofY + 0.03;
    const front = c.cabinX > 0 ? c.L * 0.18 : c.cabinX,
      back = -c.L / 2 + 0.35;
    const blue = (): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color: '#2f6bff', emissive: '#2f6bff', emissiveIntensity: 0.15 });
    for (const x of [front, back]) box(c.group, trimMaterial('#d9dbdc'), 0.36, 0.08, c.W * 0.72, x, y, 0);
    c.view.barRed = box(c.group, blue(), 0.26, 0.15, c.W * 0.26, front, y + 0.1, -c.W * 0.22);
    c.view.barBlue = box(c.group, blue(), 0.26, 0.15, c.W * 0.26, front, y + 0.1, c.W * 0.22);
  },
  /** An ambulance: a red band with a yellow line under it, a red cross and the word on both sides. */
  medicalLivery: (c) => {
    const red = trimMaterial('#c8231d'),
      yellow = trimMaterial('#e8c21c');
    for (const side of [-1, 1]) {
      const z = side * (c.W / 2 + 0.012);
      box(c.group, red, c.L * 0.72, 0.2, 0.02, -c.L * 0.1, 1.12, z);
      box(c.group, yellow, c.L * 0.72, 0.07, 0.02, -c.L * 0.1, 0.96, z);
      box(c.group, red, 0.5, 0.16, 0.02, -c.L * 0.38, 1.95, z);
      box(c.group, red, 0.16, 0.5, 0.02, -c.L * 0.38, 1.95, z);
      const p = batchable(new THREE.Mesh(PLANE, lettering(SLOGANS[c.def.id] ?? '', '#c8231d')), 'same');
      p.scale.set(2.8, 0.35, 1);
      p.position.set(-c.L * 0.08, 1.95, side * (c.W / 2 + 0.03));
      p.rotation.y = side > 0 ? 0 : Math.PI;
      c.group.add(p);
    }
  },
  /** A driving school's board across the roof, its word to the front and the back. */
  schoolBoard: (c) => {
    const y = c.roofY + 0.14;
    box(c.group, trimMaterial('#f3f2ec'), 0.12, 0.24, 1.0, c.cabinX, y, 0);
    for (const end of [-1, 1]) {
      const p = batchable(new THREE.Mesh(PLANE, lettering(SLOGANS[c.def.id] ?? '', '#c8231d')), 'same');
      p.scale.set(1.5, 0.19, 1);
      p.position.set(c.cabinX + end * 0.07, y, 0);
      p.rotation.y = (end * Math.PI) / 2;
      c.group.add(p);
    }
  },
  /** Indicators of a learner: the one on the far side from where it turns, forgotten on for a while after. */
  wrongIndicator: (c) => {
    const y = { front: c.frontY + c.lampH.front / 2 + 0.05, rear: c.rearY + c.lampH.rear / 2 + 0.05 };
    const lamps = [-1, 1].map((side) =>
      [1, -1].map((end) => {
        const h = end > 0 ? y.front : y.rear;
        return batchable(box(c.group, AMBER_OFF, 0.12, 0.07, 0.2, end > 0 ? c.noseX(h) - 0.05 : c.tailX(h) + 0.05, h, side * (c.W / 2 - 0.3)), 'same');
      }),
    );
    let angle = NaN,
      at = 0,
      side = 0,
      until = 0;
    works(c, (v, time) => {
      if (time - at > 0.1) {
        const turned = Math.atan2(Math.sin(v.angle - angle), Math.cos(v.angle - angle)) / (time - at);
        if (Math.abs(turned) > 0.2 && Math.abs(turned) < 3) {
          side = turned > 0 ? 0 : 1;
          until = time + 7;
        }
        angle = v.angle;
        at = time;
      }
      const on = v.occupied && !v.wreck && time < until && Math.floor(time * 2.8) % 2 === 0;
      lamps.forEach((pair, i) => pair.forEach((l) => (l.material = on && i === side ? AMBER_ON : AMBER_OFF)));
      return false;
    });
  },
  /** An ice-cream van: a cone on the roof, the hatch with its counter and striped awning on the right, the word on both sides. */
  iceCreamParlour: (c) => {
    const x = c.def.vendor?.hatch ?? 0;
    const z = c.W / 2;
    const cream = trimMaterial('#f3f2ec'),
      pink = trimMaterial('#e0457b');
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.75, 10), trimMaterial('#c98a3c'));
    cone.rotation.x = Math.PI;
    cone.position.set(c.cabinX > 0 ? 0.6 : 0.4, c.roofY + 0.36, 0);
    c.group.add(cone);
    for (const [dx, dy, r, m] of [[0, 0.8, 0.29, cream], [0.03, 1.12, 0.24, pink], [-0.02, 1.36, 0.08, trimMaterial('#a3121f')]] as const) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), m);
      ball.position.set(cone.position.x + dx, c.roofY + dy, 0);
      c.group.add(ball);
    }
    box(c.group, trimMaterial('#22262b'), 1.7, 0.8, 0.03, x, 1.75, z + 0.005);
    box(c.group, cream, 1.9, 0.06, 0.34, x, 1.33, z + 0.15);
    for (let i = 0; i < 6; i++) {
      const slat = box(c.group, i % 2 ? cream : pink, 0.32, 0.03, 0.62, x - 0.8 + i * 0.32, 2.16, z + 0.27);
      slat.rotation.x = 0.3;
    }
    for (const side of [-1, 1]) {
      const p = batchable(new THREE.Mesh(PLANE, lettering(SLOGANS[c.def.id] ?? '', '#b01657')), 'same');
      p.scale.set(3.4, 0.42, 1);
      p.position.set(x, side > 0 ? 0.95 : 1.7, side * (z + 0.03));
      p.rotation.y = side > 0 ? 0 : Math.PI;
      c.group.add(p);
    }
  },
  /** The newlyweds' car: ribbons down the bonnet to a bouquet, one round the boot, their word on the back and tins on strings. */
  weddingRibbon: (c) => {
    const white = trimMaterial('#f7f4ea'),
      red = trimMaterial('#c2183c'),
      green = trimMaterial('#3f7d3a');
    const nose = c.noseX(c.frontY) - 0.12,
      foot = c.cowlX - 0.05;
    const tip = new THREE.Vector3(nose, c.topAt(nose) + 0.02, 0);
    for (const side of [-1, 1]) {
      const from = new THREE.Vector3(foot, c.topAt(foot) + 0.02, side * c.W * 0.4);
      const mid = tip.clone().add(from).multiplyScalar(0.5);
      mid.y = Math.max(mid.y, c.topAt(mid.x) + 0.015);
      for (const [a, b] of [[tip, mid], [mid, from]] as const) {
        const strip = box(c.group, red, a.distanceTo(b), 0.014, 0.12, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        strip.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.clone().sub(a).normalize());
      }
    }
    const x = nose - 0.25;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        r = 0.11 * Math.sqrt(i);
      const rose = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 5), i % 4 === 3 ? green : i % 2 ? red : white);
      rose.position.set(x + Math.cos(a) * r, c.topAt(x) + 0.08, Math.sin(a) * r);
      c.group.add(rose);
    }
    const back = c.tailX(c.rearY) - 0.03;
    const p = batchable(new THREE.Mesh(PLANE, lettering(SLOGANS[c.def.id] ?? '', '#c2183c')), 'same');
    p.scale.set(1.7, 0.21, 1);
    p.position.set(back, c.rearY - 0.16, 0);
    p.rotation.y = -Math.PI / 2;
    c.group.add(p);
    for (const [dx, z] of [[0.35, -0.4], [0.6, -0.1], [0.45, 0.2], [0.7, 0.45]] as const) {
      const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8), trimMaterial('#c9ccd0'));
      tin.rotation.z = Math.PI / 2;
      tin.position.set(back - dx, 0.06, z);
      c.group.add(tin);
      box(c.group, white, dx, 0.008, 0.008, back - dx / 2, 0.16, z).rotation.z = 0.25;
    }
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
  /** The crane of a tow truck: its boom turns to the car it lifts, four straps down to its wheels. */
  towCrane: (c) => {
    const bed = c.def.carries;
    if (!bed) return;
    const steel = trimMaterial('#d7a410'),
      dark = trimMaterial('#22262a');
    const x = bed.at + 2.55,
      top = 3.35;
    box(c.group, dark, 0.5, 0.3, 1.0, x, bed.height + 0.15, 0);
    box(c.group, steel, 0.3, top - bed.height, 0.3, x, (top + bed.height) / 2, 0);
    const boom = new THREE.Group();
    boom.position.set(x, top, 0);
    batchable(box(boom, steel, 2.7, 0.24, 0.22, -1.2, 0, 0), 'same');
    batchable(box(boom, dark, 0.5, 0.3, 0.34, 0.2, 0, 0), 'same');
    const frame = new THREE.Group();
    batchable(box(frame, dark, 1.5, 0.08, 0.1, 0, 0, 0), 'same');
    for (const e of [-0.72, 0.72]) batchable(box(frame, dark, 0.09, 0.08, 1.7, e, 0, 0), 'same');
    const straps = [-0.72, 0.72].flatMap((e) => [-0.8, 0.8].map((z) => batchable(box(frame, trimMaterial('#c8502a'), 0.05, 1, 0.05, e, -0.5, z), 'same')));
    const rope = batchable(box(boom, dark, 0.06, 1, 0.06, -2.45, -0.4, 0), 'same');
    boom.add(frame);
    c.group.add(boom);
    let last = '';
    works(c, (v, _time, load) => {
      // where the car is over the bed: straight back while it rides, or with nothing on it
      let dx = -2.45,
        dz = 0;
      if (load) {
        const co = Math.cos(v.angle),
          si = Math.sin(v.angle);
        dx = ((load.x - v.x) * co + (load.y - v.y) * si) / M - x;
        dz = (-(load.x - v.x) * si + (load.y - v.y) * co) / M;
      }
      const reach = Math.min(3.4, Math.max(1.6, Math.hypot(dx, dz)));
      const pose = `${dx.toFixed(2)},${dz.toFixed(2)},${load ? load.id : 0}`;
      if (pose === last) return false;
      last = pose;
      boom.rotation.y = Math.atan2(dz, -dx);
      // the frame hangs over the car's roof, or drawn up under the boom
      const roof = load ? bed.height + (load.def.style.height ?? 1.45) + 0.25 : top - 0.35;
      const down = Math.max(0.3, top - roof);
      frame.position.set(-reach, -down, 0);
      frame.rotation.y = load ? -boom.rotation.y : 0;
      rope.scale.y = down;
      rope.position.set(-reach, -down / 2, 0);
      for (const s of straps) s.visible = !!load;
      const len = Math.max(0.5, roof - bed.height - 0.3);
      for (const s of straps) {
        s.scale.y = len;
        s.position.y = -len / 2;
      }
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
    const w = Math.min(4.6, (to - from) * 0.8, s?.cargo && s.cargo.top - s.cargo.floor < 0.5 ? 1.7 : 9);
    // on the box, or along the edge of a flat bed
    const flat = !!s?.cargo && s.cargo.top - s.cargo.floor < 0.5;
    const y = s?.cargo ? s.cargo.floor + (s.cargo.top - s.cargo.floor) * (flat ? 0.5 : 0.6) : c.beltY + 0.45;
    for (const side of [-1, 1]) {
      const p = batchable(new THREE.Mesh(PLANE, lettering(text, '#f7f4ea')), 'same');
      p.scale.set(w, w / 8, 1);
      p.position.set((from + to) / 2, y, side * (c.W / 2 + 0.035));
      p.rotation.y = side > 0 ? 0 : Math.PI;
      c.group.add(p);
    }
  },
};
