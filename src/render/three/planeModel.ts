import * as THREE from 'three';
import { hash32 } from '../../core/math';
import type { Vehicle } from '../../entities/Vehicle';
import { batchable } from './Batches';
import { contactShadow, glassMaterial, paintMaterial, RUBBER, trimMaterial } from './carLook';
import { mergeStatic } from './mergeStatic';
import { BOX, mat } from './parts';
import type { VehicleView } from './vehicleModel';

/** A plane's moving parts (`Actors3D` turns them each frame). */
export interface PlaneView {
  /** The propeller (spun by the engine's revs) and its blur, or null for a jet. */
  prop: THREE.Object3D | null;
  disc: THREE.Mesh | null;
  /** The landing gear, folded away high up. */
  gear: THREE.Object3D;
  shadow: THREE.Mesh;
  /** The ground it is drawn over, smoothed while it flies (the measured ground jumps under a fast plane). */
  ground: number | null;
  spin: number;
}

/** The ground each plane is drawn over (smoothed in flight, `Actors3D`), for the camera following it. */
export const PLANE_GROUND = new WeakMap<Vehicle, number>();

const WING_GREY = '#c4c8cd';
const DARK = '#1c1e21';
const METAL = '#9aa0a6';

/**
 * A plane built from its data (`PlaneStyle`), in metres, nose along +x, up +y, right +z,
 * standing on its wheels at y = 0: a fuselage turned on a lathe (a rounded nose, a tail
 * cone swept up), its wings, tailplane and fin as tapered slabs, the engines, the
 * propeller and the landing gear. Static parts are merged into a few draw calls; the
 * propeller and the gear stay apart, as they move.
 */
export function buildPlane(v: Vehicle, heads: { off: THREE.Material }): VehicleView {
  const def = v.def;
  const P = def.plane!;
  const L = def.length,
    W = def.width,
    H = P.body;
  const group = new THREE.Group();
  const bodyMat = paintMaterial(v.color, v.wreck);
  const livery = P.liveries[hash32(v.id) % P.liveries.length]!;
  const tailMat = trimMaterial(livery.tail);
  const stripeMat = trimMaterial(livery.stripe);
  const glass = glassMaterial('#16202a');
  const wingMat = P.kind === 'jet' ? trimMaterial(WING_GREY) : bodyMat;
  const dark = trimMaterial(DARK);
  const view: VehicleView = {
    group, bodyMat, steer: [], heads: [], tails: [], barRed: null, barBlue: null, wreck: v.wreck, color: v.color,
    plates: [], fit: null, dentFit: { belt: 0, roof: 0, wheels: [] }, dented: null, dentRev: 0, sheds: false, waited: 0, fresh: false, bike: null,
  };
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = group): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const shadow = batchable(contactShadow(L * 0.95, P.span * 0.55), 'same');
  group.add(shadow);

  // ---- the fuselage
  const yc = P.belly + H / 2;
  const small = P.windows === 'cabin';
  add(fuselage(L, W, H, small), bodyMat).position.y = yc;
  if (P.hump) {
    // the 747's upper deck
    const hump = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(L * P.hump * 0.55, H * 0.42, W * 0.36);
    add(hump, bodyMat).position.set(L / 2 - L * P.hump * 0.62, yc + H * 0.34, 0);
  }
  if (small) {
    // the glazed cabin
    const cabin = add(BOX, glass);
    cabin.scale.set(L * 0.22, H * 0.36, W * 1.01);
    cabin.position.set(L * 0.14, yc + H * 0.16, 0);
  } else {
    // the rows of windows and the cheat line under them, along the straight of the fuselage
    for (const side of [-1, 1]) {
      const row = add(BOX, glass);
      row.scale.set(L * 0.68, Math.max(0.22, H * 0.07), 0.04);
      row.position.set(-L * 0.04, yc + H * 0.12, side * (W / 2 + 0.005));
      const line = add(BOX, stripeMat);
      line.scale.set(L * 0.74, Math.max(0.18, H * 0.05), 0.04);
      line.position.set(-L * 0.03, yc - H * 0.02, side * (W / 2 + 0.005));
    }
    // the flight deck's windows
    const deck = add(BOX, glass);
    deck.scale.set(Math.max(0.6, L * 0.025), H * 0.12, W * 0.62);
    deck.position.set(L / 2 - L * 0.045, yc + H * 0.2, 0);
  }

  // ---- the wings, the tailplane and the fin
  const thick = P.chord[0] * (P.kind === 'jet' ? 0.11 : 0.13);
  // the wing's root leading edge this far ahead of the middle
  const wingX = L * (P.kind === 'jet' ? 0.13 : P.kind === 'turboprop' ? 0.12 : 0.2) - P.chord[0] / 2;
  const wingY = P.wing === 'high' ? P.belly + H + thick / 2 : P.belly + H * 0.18;
  add(slab(P.span, P.chord[0], P.chord[1], P.sweep, thick, P.dihedral), wingMat).position.set(wingX, wingY, 0);
  if (P.wing === 'high') {
    // struts from the wing down to the fuselage
    for (const side of [-1, 1]) {
      const strut = add(BOX, wingMat);
      const out = P.span * 0.22;
      const drop = H * 0.75;
      strut.scale.set(0.12, Math.hypot(out, drop), 0.05);
      strut.position.set(wingX - P.chord[0] * 0.4, wingY - drop / 2, side * (W / 2 + out / 2));
      strut.rotation.x = side * Math.atan2(out, drop);
    }
  }
  // wingtip lights: red on the left, green on the right
  for (const side of [-1, 1]) {
    const tip = add(BOX, mat(side < 0 ? '#ff2a2a' : '#22ff66', 2.5));
    tip.scale.set(0.25, 0.12, 0.12);
    tip.position.set(wingX - P.sweep - P.chord[1] * 0.2, wingY + (P.span / 2) * Math.tan(P.dihedral), side * P.span / 2);
  }
  const t = P.tail;
  const finX = -L / 2 + t.finChord * 0.55 + L * 0.02;
  const finY = yc + H * 0.32;
  const finTop = t.finChord * (P.kind === 'jet' ? 0.38 : 0.55);
  const finSweep = t.fin * (P.kind === 'jet' ? 0.75 : 0.35);
  const fin = add(fin3(t.fin, t.finChord, finTop, finSweep, Math.max(0.06, t.finChord * 0.09)), tailMat);
  fin.position.set(finX + t.finChord / 2, finY, 0);
  // the tailplane at the tail, or a T-tail's on the fin's tip
  const stabThick = t.chord * 0.1;
  const tailY = t.t ? finY + t.fin + stabThick / 2 : yc + H * 0.18;
  const tailMid = t.t ? finX + t.finChord - finSweep - finTop / 2 : -L / 2 + t.chord * 1.4 + L * 0.03;
  add(slab(t.span, t.chord, t.chord * 0.55, P.kind === 'jet' ? t.chord * 0.65 : t.chord * 0.15, stabThick, P.kind === 'jet' ? 0.1 : 0), P.kind === 'jet' ? wingMat : bodyMat).position.set(tailMid, tailY, 0);

  // ---- the engines
  let prop: THREE.Object3D | null = null;
  let disc: THREE.Mesh | null = null;
  if (P.engines) {
    const e = P.engines;
    const nacelle = new THREE.CylinderGeometry(e.r, e.r * 0.82, e.length, 18).rotateZ(-Math.PI / 2);
    const inlet = new THREE.CircleGeometry(e.r * 0.86, 18).rotateY(Math.PI / 2);
    for (const at of e.at) {
      for (const side of [-1, 1]) {
        const z = side * at * (P.span / 2);
        const x = wingX + P.chord[0] / 2 - P.sweep * at + e.length * 0.25;
        const y = wingY + at * (P.span / 2) * Math.tan(P.dihedral) - e.r * 1.15;
        add(nacelle, bodyMat).position.set(x, y, z);
        add(inlet, dark).position.set(x + e.length / 2 + 0.01, y, z);
        const pylon = add(BOX, wingMat);
        pylon.scale.set(e.length * 0.7, e.r * 0.9, e.r * 0.22);
        pylon.position.set(x - e.length * 0.1, y + e.r * 0.8, z);
      }
    }
  } else {
    // a propeller on the nose
    const r = P.kind === 'turboprop' ? 1.33 : 0.95;
    const nose = L / 2 + 0.05;
    const spinner = new THREE.ConeGeometry(W * 0.2, W * 0.45, 16).rotateZ(-Math.PI / 2);
    add(spinner, trimMaterial(METAL)).position.set(nose + W * 0.2, yc - H * 0.05, 0);
    prop = new THREE.Group();
    prop.position.set(nose + 0.08, yc - H * 0.05, 0);
    const blades = P.kind === 'turboprop' ? 4 : 2;
    for (let i = 0; i < blades; i++) {
      const b = new THREE.Mesh(BOX, mat(DARK));
      b.scale.set(0.05, r * 2 * 0.98, 0.16);
      b.rotation.x = (i * Math.PI) / blades;
      prop.add(b);
    }
    disc = new THREE.Mesh(
      new THREE.CircleGeometry(r, 28).rotateY(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#202225', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    );
    prop.add(disc);
    group.add(prop);
  }

  // ---- the landing gear: the nose wheel steers; a taildragger rolls on its tail wheel
  const gear = new THREE.Group();
  group.add(gear);
  const wr = Math.max(0.22, P.belly * 0.36);
  const tyre = new THREE.CylinderGeometry(wr, wr, wr * 0.7, 14).rotateX(Math.PI / 2);
  const wb = def.style.wheelbase ?? L * 0.4;
  const dragger = !!P.sits;
  const mainX = dragger ? L * 0.16 : -wb * 0.12;
  const spread = Math.max(W * 0.55, P.span * (small ? 0.12 : 0.07));
  const leg = (x: number, z: number, wheels: number, parent: THREE.Object3D): void => {
    const strut = new THREE.Mesh(BOX, trimMaterial(METAL));
    strut.scale.set(0.12, P.belly, 0.12);
    strut.position.set(x, P.belly / 2 + wr * 0.5, z);
    parent.add(strut);
    for (let i = 0; i < wheels; i++) {
      const w = new THREE.Mesh(tyre, RUBBER);
      w.position.set(x, wr, z + (i - (wheels - 1) / 2) * wr * 0.9);
      parent.add(w);
    }
  };
  const mains = P.hump ? [-spread, -spread * 0.4, spread * 0.4, spread] : [-spread, spread];
  for (const z of mains) leg(mainX, z, small ? 1 : 2, gear);
  const front = new THREE.Group();
  front.position.set(dragger ? -L * 0.45 : mainX + wb, 0, 0);
  leg(0, 0, small ? 1 : 2, front);
  if (!dragger) {
    // a landing light on the nose leg
    const lamp = new THREE.Mesh(BOX, heads.off);
    lamp.scale.set(0.12, 0.12, 0.2);
    lamp.position.set(0.15, P.belly * 0.8, 0);
    front.add(lamp);
    view.heads.push(lamp);
    view.steer.push(front);
  }
  gear.add(front);

  view.plane = { prop, disc, gear, shadow, ground: null, spin: 0 };
  mergeStatic(group, new Set<THREE.Object3D>([shadow]));
  // the moving parts each a draw call or two as well: their struts, tyres and blades merged
  mergeStatic(gear, new Set());
  mergeStatic(front, new Set<THREE.Object3D>(view.heads));
  if (prop) mergeStatic(prop, new Set<THREE.Object3D>(disc ? [disc] : []));
  return view;
}

/**
 * The fuselage: a lathe of the cross-section along the length (a unit circle stretched
 * to its width and height), a rounded nose, a tail cone that rises to the fin.
 */
function fuselage(L: number, W: number, H: number, small: boolean): THREE.BufferGeometry {
  const tailEnd = small ? 0.5 : 0.24;
  const noseStart = small ? 0.8 : 0.9;
  const pts: THREE.Vector2[] = [];
  const N = 36;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let r: number;
    if (t < tailEnd) r = 0.1 + 0.9 * Math.sqrt(t / tailEnd);
    else if (t > noseStart) {
      const k = (t - noseStart) / (1 - noseStart);
      r = small ? 1 - 0.45 * k * k : Math.sqrt(Math.max(0, 1 - k * k));
    } else r = 1;
    pts.push(new THREE.Vector2(Math.max(0.001, r), (t - 0.5) * L));
  }
  const geo = new THREE.LatheGeometry(pts, 18);
  // the lathe's axis (y) along the length, then the section to the fuselage's size
  geo.rotateZ(-Math.PI / 2);
  geo.scale(1, H / 2, W / 2);
  // the tail cone sweeps up towards the fin
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getX(i) / L + 0.5;
    if (t < tailEnd) {
      const k = 1 - t / tailEnd;
      pos.setY(i, pos.getY(i) + H * 0.34 * k * k);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * A wing (or a tailplane) from tip to tip, its root in the middle: chord `root` there and
 * `tip` at the tips, which sit `sweep` behind, `dihedral` up; `thick` deep. Centred on its root chord.
 */
function slab(span: number, root: number, tip: number, sweep: number, thick: number, dihedral: number): THREE.BufferGeometry {
  const h = span / 2;
  const le = root / 2;
  const s = new THREE.Shape();
  s.moveTo(le - sweep, -h);
  s.lineTo(le, 0);
  s.lineTo(le - sweep, h);
  s.lineTo(le - sweep - tip, h);
  s.lineTo(-le, 0);
  s.lineTo(le - sweep - tip, -h);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  // the shape's y along the span (z), its depth down
  geo.rotateX(Math.PI / 2);
  geo.translate(0, thick / 2, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + Math.abs(pos.getZ(i)) * Math.tan(dihedral));
  geo.computeVertexNormals();
  return geo;
}

/** The fin: `height` tall, its chord `root` at the fuselage and `top` at its tip, swept back `sweep`. */
function fin3(height: number, root: number, top: number, sweep: number, thick: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(root / 2, 0);
  s.lineTo(root / 2 - sweep, height);
  s.lineTo(root / 2 - sweep - top, height);
  s.lineTo(-root / 2, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  geo.translate(0, 0, -thick / 2);
  geo.computeVertexNormals();
  return geo;
}

