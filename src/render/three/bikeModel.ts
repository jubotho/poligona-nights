import * as THREE from 'three';
import type { BikeStyle } from '../../data/bikes';
import { MOTORBIKES } from '../../data/bikes';
import type { Vehicle } from '../../entities/Vehicle';
import { batchable } from './Batches';
import { contactShadow, glassMaterial, paintMaterial, plateMaterial, RUBBER, trimMaterial } from './carLook';
import { mergeStatic } from './mergeStatic';
import { BOX, mat } from './parts';
import type { VehicleView } from './vehicleModel';
import type { Ride } from './riderPose';

/**
 * A motorbike in 3D (`VehicleDef.bike`): its bodywork a side outline per kind of bike
 * (faired superbike, naked roadster, adventure tourer, scooter) extruded across and
 * narrowed where the real one is narrow, on a frame with its engine, exhaust, swingarm,
 * a fork on the raked steering head and two spoked wheels. Stretched to the model's own
 * wheelbase, height and seat. It leans about the line its tyres touch the road on, lifts
 * its front wheel (or its back, braking hard) and its wheels turn (`Actors3D`); its rider
 * is a real body sat on it (`riderPose.ts`), or boxes further off.
 */

/** What moves on a bike, and where its rider's seat, grips and pegs are. */
export interface BikeView {
  style: BikeStyle;
  /** Rolls about the tyres' line (rotation.x = lean, + to the right). */
  lean: THREE.Group;
  /** Pitch the front up about the rear tyre, or the rear up about the front one (rotation.z). */
  rear: THREE.Group;
  front: THREE.Group;
  /** Everything on the bike, in its own frame: x forward, y up, z to the right. */
  body: THREE.Group;
  /** The two wheels' spinning pivots and their radii (front, rear). */
  wheels: [THREE.Object3D, THREE.Object3D];
  radii: [number, number];
  /** The rider's seat, feet (left, right) in `body`'s frame; the grips (left, right) on the turning bars. */
  seat: THREE.Vector3;
  pegs: [THREE.Vector3, THREE.Vector3];
  grips: [THREE.Object3D, THREE.Object3D];
  /** The rider drawn as boxes (far off, or while their body loads). */
  boxes: THREE.Group;
  /** The rider's helmet: on the real body's head, or on the boxes. */
  helmet: THREE.Group;
  helmetAt: THREE.Vector3;
  /** The side stand, down while nobody rides it. */
  stand: THREE.Object3D;
  /** Shown this frame: lean, pitch, the distance the wheels have rolled (m). */
  shownLean: number;
  shownPitch: number;
  rolled: number;
  /** What the rider's real body is sat by (riderPose.ts), made the first time it is. */
  ride: Ride | null;
}

type Pts = [number, number][];
type Widths = [number, number][];

/** A kind of bike's outline, measured on one bike of its kind (`ref`: its wheelbase and height). */
interface Outline {
  ref: { wb: number; h: number };
  /** The painted bodywork: one or more side outlines, each with its width along the bike. */
  paint: { pts: Pts; w: Widths }[];
  accent: { pts: Pts; w: Widths }[];
  seat: { pts: Pts; w: Widths };
  screen?: { pts: Pts; w: Widths };
  /** The steering head (top of the fork). */
  head: [number, number];
  /** Bars: grips' height and reach (forward of the head) and half-width; low clip-ons or a wide bar. */
  bars: { up: number; ahead: number; half: number };
  /** The rider: hips on the seat at x (the seat's height is the model's), feet at x, y, z out. */
  rider: { seatX: number; foot: [number, number, number] };
  /** Lamps: head lamps' place (x, y, half spread), the tail lamp's (x, y), the plate's (x, y, tilt). */
  lamps: { head: [number, number, number]; round?: boolean; tail: [number, number]; plate: [number, number, number] };
  mirrors?: [number, number, number];
  /** Engine block: centre x, y and size; cylinders sticking out the sides (a boxer twin). */
  engine: { at: [number, number]; size: [number, number, number]; boxer?: boolean; open?: boolean };
  /** Exhaust: from (x, y) to (x, y), its radius, on the right. */
  exhaust: { from: [number, number]; to: [number, number]; r: number };
}

const W = (...a: Widths): Widths => a;
const OUTLINES: Record<BikeStyle['kind'], Outline> = {
  sport: {
    ref: { wb: 1.42, h: 1.16 },
    paint: [{
      pts: [[0.98, 0.8], [0.88, 0.96], [0.72, 1.03], [0.52, 1.05], [0.36, 1.09], [0.16, 1.1], [0, 1.02], [-0.1, 0.9], [-0.42, 0.87], [-0.66, 0.95], [-0.96, 1.0], [-0.98, 0.93], [-0.62, 0.8], [-0.36, 0.7], [-0.16, 0.56], [-0.02, 0.3], [0.34, 0.28], [0.37, 0.5], [0.5, 0.64], [0.7, 0.66], [0.92, 0.7]],
      w: W([0.98, 0.26], [0.8, 0.5], [0.5, 0.58], [0.2, 0.52], [0, 0.42], [-0.2, 0.3], [-0.5, 0.25], [-0.8, 0.2], [-0.98, 0.13]),
    }],
    accent: [
      { pts: [[-0.02, 0.3], [0.34, 0.28], [0.36, 0.44], [0.0, 0.42]], w: W([-0.02, 0.44], [0.36, 0.56]) },
      { pts: [[0.32, 0.62], [0.86, 0.71], [0.88, 0.76], [0.34, 0.69]], w: W([0.3, 0.58], [0.6, 0.6], [0.9, 0.44]) },
    ],
    seat: { pts: [[-0.08, 0.92], [-0.44, 0.89], [-0.46, 0.93], [-0.1, 0.96]], w: W([-0.08, 0.3], [-0.46, 0.24]) },
    screen: { pts: [[0.72, 1.03], [0.54, 1.05], [0.57, 1.15], [0.67, 1.13]], w: W([0.54, 0.26], [0.72, 0.32]) },
    head: [0.5, 0.98],
    bars: { up: -0.04, ahead: 0.0, half: 0.31 },
    rider: { seatX: -0.27, foot: [-0.33, 0.44, 0.17] },
    lamps: { head: [0.95, 0.84, 0.08], tail: [-0.97, 0.96], plate: [-0.9, 0.7, 0.5] },
    mirrors: [0.66, 1.02, 0.31],
    engine: { at: [0.18, 0.46], size: [0.42, 0.32, 0.36] },
    exhaust: { from: [-0.28, 0.42], to: [-0.6, 0.6], r: 0.065 },
  },
  naked: {
    ref: { wb: 1.43, h: 1.19 },
    paint: [{
      pts: [[0.52, 0.98], [0.38, 1.07], [0.14, 1.07], [-0.02, 0.95], [-0.42, 0.88], [-0.7, 0.97], [-0.92, 1.0], [-0.92, 0.94], [-0.6, 0.82], [-0.3, 0.75], [-0.05, 0.73], [0.2, 0.78], [0.48, 0.85]],
      w: W([0.52, 0.42], [0.3, 0.52], [0.05, 0.46], [-0.2, 0.3], [-0.6, 0.24], [-0.92, 0.14]),
    }],
    accent: [{ pts: [[0.12, 0.86], [0.48, 0.88], [0.5, 0.95], [0.16, 0.95]], w: W([0.1, 0.5], [0.5, 0.44]) }],
    seat: { pts: [[-0.02, 0.95], [-0.46, 0.88], [-0.48, 0.92], [-0.04, 0.99]], w: W([-0.02, 0.32], [-0.48, 0.24]) },
    head: [0.52, 1.0],
    bars: { up: 0.12, ahead: -0.04, half: 0.39 },
    rider: { seatX: -0.24, foot: [-0.24, 0.4, 0.17] },
    lamps: { head: [0.68, 0.88, 0], round: true, tail: [-0.93, 0.97], plate: [-0.88, 0.72, 0.45] },
    mirrors: [0.48, 1.24, 0.36],
    engine: { at: [0.16, 0.48], size: [0.46, 0.44, 0.34], open: true },
    exhaust: { from: [0.0, 0.26], to: [-0.3, 0.34], r: 0.08 },
  },
  adventure: {
    ref: { wb: 1.525, h: 1.43 },
    paint: [{
      pts: [[1.0, 0.94], [0.78, 0.96], [0.72, 1.12], [0.55, 1.18], [0.3, 1.17], [0.06, 1.11], [-0.08, 0.99], [-0.5, 0.97], [-0.98, 1.02], [-0.98, 0.94], [-0.55, 0.84], [-0.2, 0.8], [0.25, 0.82], [0.55, 0.85], [0.75, 0.88], [0.96, 0.9]],
      w: W([1.0, 0.16], [0.75, 0.48], [0.4, 0.62], [0.1, 0.56], [-0.2, 0.36], [-0.6, 0.3], [-0.98, 0.22]),
    }],
    accent: [{ pts: [[0.25, 0.84], [0.62, 0.86], [0.64, 0.94], [0.27, 0.95]], w: W([0.25, 0.6], [0.64, 0.56]) }],
    seat: { pts: [[-0.06, 1.0], [-0.62, 0.97], [-0.62, 1.02], [-0.08, 1.05]], w: W([-0.06, 0.34], [-0.62, 0.3]) },
    screen: { pts: [[0.74, 1.12], [0.6, 1.18], [0.64, 1.42], [0.72, 1.4]], w: W([0.6, 0.32], [0.74, 0.36]) },
    head: [0.56, 1.06],
    bars: { up: 0.16, ahead: -0.08, half: 0.45 },
    rider: { seatX: -0.22, foot: [-0.14, 0.44, 0.19] },
    lamps: { head: [0.82, 0.98, 0.06], tail: [-0.99, 0.98], plate: [-0.92, 0.76, 0.4] },
    mirrors: [0.5, 1.36, 0.4],
    engine: { at: [0.14, 0.44], size: [0.5, 0.36, 0.34], boxer: true, open: true },
    exhaust: { from: [-0.2, 0.42], to: [-0.62, 0.66], r: 0.085 },
  },
  scooter: {
    ref: { wb: 1.315, h: 1.105 },
    paint: [
      // the shield in front of the knees, and the body over the engine under the seat
      { pts: [[0.6, 0.3], [0.64, 0.58], [0.62, 0.92], [0.54, 1.02], [0.44, 1.0], [0.4, 0.58], [0.3, 0.42], [0.3, 0.32]], w: W([0.64, 0.3], [0.5, 0.46], [0.3, 0.42]) },
      { pts: [[-0.14, 0.32], [-0.14, 0.62], [-0.06, 0.75], [-0.45, 0.78], [-0.86, 0.84], [-0.95, 0.78], [-0.92, 0.6], [-0.58, 0.54], [-0.34, 0.44]], w: W([-0.14, 0.4], [-0.5, 0.42], [-0.95, 0.24]) },
    ],
    accent: [{ pts: [[0.32, 0.32], [0.32, 0.4], [-0.16, 0.4], [-0.16, 0.32]], w: W([0.32, 0.36], [-0.16, 0.36]) }],
    seat: { pts: [[-0.06, 0.76], [-0.72, 0.81], [-0.74, 0.87], [-0.1, 0.83]], w: W([-0.06, 0.34], [-0.74, 0.3]) },
    screen: { pts: [[0.6, 0.98], [0.52, 1.03], [0.5, 1.14], [0.56, 1.12]], w: W([0.5, 0.3], [0.6, 0.34]) },
    head: [0.5, 0.98],
    bars: { up: 0.04, ahead: -0.06, half: 0.33 },
    rider: { seatX: -0.32, foot: [0.14, 0.42, 0.14] },
    lamps: { head: [0.63, 0.78, 0.07], tail: [-0.95, 0.8], plate: [-0.9, 0.62, 0.3] },
    mirrors: [0.46, 1.18, 0.32],
    engine: { at: [-0.42, 0.34], size: [0.4, 0.2, 0.22] },
    exhaust: { from: [-0.36, 0.3], to: [-0.72, 0.4], r: 0.07 },
  },
};

const ENGINE = '#2b2d31';
const CHROME = '#c9ccd0';
const PLATE = new THREE.PlaneGeometry(0.52, 0.11);

/** The outline as a solid: extruded across, each point as wide as the bike is there. */
function solid(pts: Pts, w: Widths, sx: number, sy: number, extra = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * sx, y * sy)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.8, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.022, bevelSegments: 2, curveSegments: 2 });
  geo.translate(0, 0, -0.4);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (widthAt(w, p.getX(i) / sx) + extra));
  geo.computeVertexNormals();
  return geo;
}

function widthAt(w: Widths, x: number): number {
  if (x >= w[0]![0]) return w[0]![1];
  for (let i = 1; i < w.length; i++) {
    const [x1, w1] = w[i]!;
    const [x0, w0] = w[i - 1]!;
    if (x >= x1) return w1 + ((w0 - w1) * (x - x1)) / (x0 - x1 || 1);
  }
  return w[w.length - 1]![1];
}

/** A box from point a to point b (in x / y), `t` thick and `d` deep, at `z`. */
function rod(parent: THREE.Object3D, m: THREE.Material, a: [number, number], b: [number, number], t: number, d: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(BOX, m);
  mesh.scale.set(Math.hypot(b[0] - a[0], b[1] - a[1]), t, d);
  mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z);
  mesh.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  parent.add(mesh);
  return mesh;
}

/** A round tube from a to b (3D points), radius r. */
function tube(parent: THREE.Object3D, m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.Mesh {
  const len = a.distanceTo(b);
  const mesh = new THREE.Mesh(TUBE, m);
  mesh.scale.set(r, len, r);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  parent.add(mesh);
  return mesh;
}
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 10);
const UP = new THREE.Vector3(0, 1, 0);

/** Each wheel size's tyre, rim and spokes, shared by every bike with it (drawn in batches). */
const wheelGeos = new Map<number, { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry; disc: THREE.BufferGeometry }>();
function wheelGeo(r: number): { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry; disc: THREE.BufferGeometry } {
  const k = Math.round(r * 100);
  let g = wheelGeos.get(k);
  if (!g) {
    const t = r * 0.24;
    wheelGeos.set(k, (g = {
      tyre: new THREE.TorusGeometry(r - t, t, 8, 26),
      rim: new THREE.CylinderGeometry(r - t * 1.7, r - t * 1.7, 0.05, 20, 1, true).rotateX(Math.PI / 2),
      disc: new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.012, 18).rotateX(Math.PI / 2),
    }));
  }
  return g;
}

function wheel(parent: THREE.Object3D, at: THREE.Vector3, r: number, frame: string, front: boolean): THREE.Object3D {
  const pivot = new THREE.Group();
  pivot.position.copy(at);
  const g = wheelGeo(r);
  pivot.add(batchable(new THREE.Mesh(g.tyre, RUBBER), 'same'));
  pivot.add(batchable(new THREE.Mesh(g.rim, trimMaterial(frame)), 'same'));
  // five spokes, and the brake discs
  for (let k = 0; k < 5; k++) {
    const s = batchable(new THREE.Mesh(BOX, mat(frame)), 'tint');
    const a = (k / 5) * Math.PI * 2;
    s.scale.set(r * 0.72, 0.035, 0.03);
    s.position.set(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, 0);
    s.rotation.z = a;
    pivot.add(s);
  }
  for (const side of front ? [-1, 1] : [1]) {
    const d = batchable(new THREE.Mesh(g.disc, mat('#9a9ea4')), 'tint');
    d.position.z = side * 0.06;
    pivot.add(d);
  }
  parent.add(pivot);
  return pivot;
}

/** A body part drawn as a box between two points (the rider far off). */
function limb(parent: THREE.Object3D, color: string, a: THREE.Vector3, b: THREE.Vector3, t: number): void {
  const m = batchable(new THREE.Mesh(BOX, mat(color)), 'tint');
  m.scale.set(t, a.distanceTo(b) + t * 0.5, t);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  parent.add(m);
}

const HELMET = new THREE.SphereGeometry(0.165, 14, 10).scale(1.08, 0.98, 0.92);
const VISOR = new THREE.SphereGeometry(0.168, 10, 6, -0.9, 1.8, 1.05, 0.62).scale(1.08, 0.98, 0.92).rotateY(Math.PI / 2);

export function buildBike(v: Vehicle, heads: { off: THREE.Material; tail: THREE.Material }): VehicleView {
  const def = v.def;
  const st = def.bike!;
  const o = OUTLINES[st.kind];
  const wb = def.style.wheelbase ?? def.length * 0.68;
  const sx = wb / o.ref.wb,
    sy = (def.style.height ?? o.ref.h) / o.ref.h;
  const P = (x: number, y: number, z = 0): THREE.Vector3 => new THREE.Vector3(x * sx, y * sy, z);
  const group = new THREE.Group();
  const bodyMat = paintMaterial(v.color, v.wreck);
  const view: VehicleView = {
    group, bodyMat, steer: [], heads: [], tails: [], barRed: null, barBlue: null, wreck: v.wreck, color: v.color,
    plates: [], fit: null, dentFit: { belt: 0, roof: 0, wheels: [] }, dented: null, dentRev: 0, sheds: false, waited: 0, fresh: false, bike: null,
  };
  group.add(batchable(contactShadow(def.length * 0.95, 0.7), 'same'));

  const [rf, rr] = st.wheels;
  const lean = new THREE.Group();
  const front = new THREE.Group();
  front.position.set(wb / 2, 0, 0);
  const rear = new THREE.Group();
  rear.position.set(-wb, 0, 0);
  const body = new THREE.Group();
  body.position.set(wb / 2, 0, 0);
  group.add(lean);
  lean.add(front);
  front.add(rear);
  rear.add(body);

  const paint = bodyMat;
  const accent = trimMaterial(st.accent);
  const frame = trimMaterial(st.frame);
  const dark = trimMaterial(ENGINE);
  const seatMat = trimMaterial('#141416');
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = body): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    parent.add(mesh);
    return mesh;
  };
  for (const s of o.paint) add(solid(s.pts, s.w, sx, sy), paint);
  for (const s of o.accent) add(solid(s.pts, s.w, sx, sy, 0.014), accent);
  add(solid(o.seat.pts, o.seat.w, sx, sy), seatMat);
  if (o.screen) add(solid(o.screen.pts, o.screen.w, sx, sy), glassMaterial('#2a3644'));

  // the engine, open to see on a naked bike, a boxer's cylinders out to the sides
  const e = o.engine;
  const eng = new THREE.Mesh(BOX, dark);
  eng.scale.set(e.size[0] * sx, e.size[1] * sy, e.size[2]);
  eng.position.set(e.at[0] * sx, e.at[1] * sy, 0);
  body.add(eng);
  if (e.open) {
    // the cylinders' fins, and the radiator in front of them
    for (let k = 0; k < 3; k++) {
      const fin = add(BOX, trimMaterial('#55585d'));
      fin.scale.set(e.size[0] * sx * 0.62, 0.022, e.size[2] * 1.04);
      fin.position.set(e.at[0] * sx, e.at[1] * sy + e.size[1] * sy * (0.1 + k * 0.16), 0);
    }
    const rad = add(BOX, dark);
    rad.scale.set(0.04, 0.3 * sy, 0.34);
    rad.position.set((e.at[0] + e.size[0] / 2 + 0.06) * sx, (e.at[1] + 0.16) * sy, 0);
  }
  if (e.boxer) for (const z of [-1, 1]) tube(body, trimMaterial('#8e9298'), P(e.at[0] + 0.05, e.at[1], z * 0.16), P(e.at[0] + 0.05, e.at[1], z * 0.42), 0.08);
  // the frame from the steering head to the swingarm's pivot, and the swingarm to the rear axle
  const pivot: [number, number] = [-0.12 * sx, 0.42 * sy];
  for (const z of [-1, 1]) {
    rod(body, frame, [o.head[0] * sx, o.head[1] * sy], [pivot[0], pivot[1] + 0.12], 0.07, 0.05, z * 0.13);
    rod(body, frame, pivot, [-wb / 2, rr], 0.07, 0.045, z * 0.11);
    // the footpegs
    rod(body, dark, [o.rider.foot[0] * sx - 0.06, o.rider.foot[1] * sy], [o.rider.foot[0] * sx + 0.06, o.rider.foot[1] * sy], 0.025, 0.08, z * (o.rider.foot[2] + 0.02));
  }
  // the exhaust on the right, and its header under the engine
  const ex = o.exhaust;
  tube(body, trimMaterial('#6d7177'), P(ex.from[0], ex.from[1], 0.17), P(ex.to[0], ex.to[1], 0.2), ex.r);
  tube(body, trimMaterial('#55585d'), P(e.at[0] + 0.1, e.at[1] - 0.12, 0.08), P(ex.from[0], ex.from[1], 0.16), 0.03);

  // lamps and the plate
  const L = o.lamps;
  const tail = batchable(new THREE.Mesh(BOX, heads.tail), 'same');
  tail.scale.set(0.04, 0.045, 0.11);
  tail.position.copy(P(L.tail[0], L.tail[1]));
  body.add(tail);
  view.tails.push(tail);
  const plate = batchable(new THREE.Mesh(PLATE, plateMaterial(v.id)), 'same');
  plate.scale.set(0.42, 1.25, 1);
  plate.position.copy(P(L.plate[0], L.plate[1]));
  plate.rotation.set(0, -Math.PI / 2, 0);
  plate.rotateX(-L.plate[2] * 0.4);
  body.add(plate);
  view.plates.push(plate);

  // the steering: a fork down the raked head to the front axle, the bars on top
  const head = P(o.head[0], o.head[1]);
  const axle = new THREE.Vector3(wb / 2, rf, 0);
  const down = axle.clone().sub(head);
  const rake = new THREE.Group();
  rake.position.copy(head);
  rake.rotation.z = Math.atan2(down.x, -down.y);
  body.add(rake);
  const turn = new THREE.Group();
  rake.add(turn);
  view.steer.push(turn);
  const len = down.length();
  const forkTop = new THREE.Vector3(0, 0.06, 0);
  for (const z of [-1, 1]) {
    tube(turn, trimMaterial(st.kind === 'sport' ? '#c89b3c' : CHROME), forkTop.clone().setZ(z * 0.1), new THREE.Vector3(0, -len * 0.55, z * 0.1), 0.026);
    tube(turn, dark, new THREE.Vector3(0, -len * 0.5, z * 0.1), new THREE.Vector3(0, -len, z * 0.1), 0.034);
  }
  // the bars: the grips are where the rider's hands go
  const b = o.bars;
  const gripY = 0.06 + b.up;
  const grips = [-1, 1].map((z) => {
    const g = new THREE.Object3D();
    g.position.set(b.ahead + 0.02, gripY, z * b.half);
    turn.add(g);
    return g;
  }) as [THREE.Object3D, THREE.Object3D];
  tube(turn, dark, new THREE.Vector3(b.ahead, gripY, -b.half), new THREE.Vector3(b.ahead, gripY, b.half), 0.016);
  for (const z of [-1, 1]) tube(turn, trimMaterial('#141416'), new THREE.Vector3(b.ahead, gripY, z * (b.half - 0.1)), new THREE.Vector3(b.ahead, gripY, z * (b.half + 0.02)), 0.022);
  // a naked bike's round lamp turns with the bars; a faired one's sit in the fairing
  const lamp = (parent: THREE.Object3D, at: THREE.Vector3, w: number, h: number): void => {
    const m = batchable(new THREE.Mesh(BOX, heads.off), 'same');
    m.scale.set(0.05, h, w);
    m.position.copy(at);
    parent.add(m);
    view.heads.push(m);
  };
  if (L.round) {
    const at = turn.worldToLocal(rakeLocal(rake, turn, P(L.head[0], L.head[1])));
    tube(turn, dark, at.clone().setX(at.x - 0.08), at.clone().setX(at.x + 0.02), 0.095);
    lamp(turn, at.clone().setX(at.x + 0.035), 0.15, 0.15);
  } else for (const z of L.head[2] ? [-1, 1] : [0]) lamp(body, P(L.head[0], L.head[1], z * L.head[2]), 0.11, 0.05);
  if (o.mirrors) {
    const [mx, my, mz] = o.mirrors;
    for (const z of [-1, 1]) {
      const onBars = st.kind !== 'sport';
      const parent = onBars ? turn : body;
      const at = onBars ? turn.worldToLocal(rakeLocal(rake, turn, P(mx, my, z * mz))) : P(mx, my, z * mz);
      const m = new THREE.Mesh(BOX, onBars ? dark : paint);
      m.scale.set(0.05, 0.06, 0.12);
      m.position.copy(at);
      parent.add(m);
    }
  }
  // the wheels: the rear on the swingarm, the front at the foot of the fork, turning with it
  const rearWheel = wheel(body, new THREE.Vector3(-wb / 2, rr, 0), rr, st.frame, false);
  const frontWheel = wheel(turn, new THREE.Vector3(0, -len, 0), rf, st.frame, true);
  // the front wheel's own frame is upright in the bike, not along the fork
  frontWheel.rotation.z = frontWheel.userData.upright = -rake.rotation.z;

  // the side stand, down on the left while it stands
  const stand = new THREE.Group();
  rod(stand, dark, [pivot[0] + 0.05, pivot[1] - 0.05], [pivot[0] - 0.12, 0.02], 0.025, 0.025, 0);
  stand.position.z = -0.16;
  stand.rotation.x = -0.5;
  body.add(stand);

  // where the rider sits, and the rider as boxes
  const seat = P(o.rider.seatX, 0).setY(st.seat + 0.03);
  const pegs = [-1, 1].map((z) => P(o.rider.foot[0], o.rider.foot[1], z * o.rider.foot[2])) as [THREE.Vector3, THREE.Vector3];
  const boxes = new THREE.Group();
  body.add(boxes);
  const helmet = new THREE.Group();
  const hc = MOTORBIKES.helmets[v.id % MOTORBIKES.helmets.length]!;
  helmet.add(batchable(new THREE.Mesh(HELMET, mat(hc)), 'tint'));
  helmet.add(batchable(new THREE.Mesh(VISOR, mat('#0c0f13')), 'tint'));
  body.add(helmet);
  const helmetAt = riderBoxes(boxes, seat, pegs, grips, turn, st.tuck);
  helmet.position.copy(helmetAt);

  // a handful of draw calls: the frame, the steering and the stand are each one body, whatever they are built from
  const live = new Set<THREE.Object3D>([...view.heads, ...view.tails]);
  mergeStatic(body, live);
  mergeStatic(turn, live);
  mergeStatic(stand, live);
  view.bike = {
    style: st, lean, rear, front, body, wheels: [frontWheel, rearWheel], radii: [rf, rr], seat, pegs, grips, boxes, helmet, helmetAt, stand,
    shownLean: 0, shownPitch: 0, rolled: 0, ride: null,
  };
  return view;
}

/** A point given in the bike's frame, in the world (the model is not placed yet: its own frame is the world). */
function rakeLocal(rake: THREE.Object3D, turn: THREE.Object3D, p: THREE.Vector3): THREE.Vector3 {
  rake.updateWorldMatrix(true, false);
  turn.updateWorldMatrix(false, false);
  return rake.parent!.localToWorld(p.clone());
}

/** A rider or an open car's driver far off: a jacket and jeans between the seat, the pegs and the grips. Returns where the head goes. */
export function riderBoxes(parent: THREE.Object3D, seat: THREE.Vector3, pegs: THREE.Vector3[], grips: THREE.Object3D[], turn: THREE.Object3D, tuck: number): THREE.Vector3 {
  const jacket = '#2b2d31',
    jeans = '#2f3b52';
  const hip = seat.clone().setY(seat.y + 0.1);
  const lean = 0.2 + tuck * 0.85;
  const shoulder = hip.clone().add(new THREE.Vector3(Math.sin(lean) * 0.5, Math.cos(lean) * 0.5, 0));
  limb(parent, jacket, hip, shoulder, 0.3);
  turn.updateWorldMatrix(true, true);
  parent.updateWorldMatrix(true, false);
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const h = hip.clone().setZ(side * 0.1);
    const foot = pegs[i]!;
    const knee = h.clone().lerp(foot, 0.5).add(new THREE.Vector3(0.26, 0.12, side * 0.05));
    limb(parent, jeans, h, knee, 0.15);
    limb(parent, jeans, knee, foot, 0.12);
    const sh = shoulder.clone().setZ(side * 0.19);
    const grip = parent.worldToLocal(grips[i]!.getWorldPosition(new THREE.Vector3()));
    const elbow = sh.clone().lerp(grip, 0.5).add(new THREE.Vector3(-0.04, -0.07, side * 0.06));
    limb(parent, jacket, sh, elbow, 0.1);
    limb(parent, jacket, elbow, grip, 0.09);
  }
  return shoulder.clone().add(new THREE.Vector3(Math.sin(lean * 0.6) * 0.18, 0.2, 0));
}
