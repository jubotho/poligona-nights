import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleDef } from '../../data/vehicles';
import type { ProfilePoint, SideProfile } from './vehicleShape';
import { trimMaterial } from './carLook';

/**
 * Bodies built from a real side view (`style.shape`, see vehicleShape.ts): the painted body, the
 * glasshouse and the roof are side outlines extruded across the width; pillars and
 * chrome lines are thin outlines laid on both flanks. Geometry is shared by every
 * car of the same type.
 */

/** Where the parts of a profiled body ended up, in model metres (x forward, y up). */
export interface ProfileFit {
  roofY: number;
  /** Roof panel extent along the body. */
  roof0: number;
  roof1: number;
  /** Foot of the windscreen. */
  cowlX: number;
  /** Top of the painted body (window line) at the windscreen foot. */
  beltY: number;
  /** Front-most / rear-most point of the body at a height. */
  noseX: (y: number) => number;
  tailX: (y: number) => number;
  /** Top of the painted body above model x (the bonnet, the window line, the boot or engine deck). */
  topAt: (x: number) => number;
}

/** Rounding of the edges: across the flanks (shoulders) and around the outline. */
const BODY_BEVEL = { across: 0.14, around: 0.06 };
const GLASS_BEVEL = { across: 0.05, around: 0.025 };
const geometries = new Map<string, THREE.BufferGeometry>();

function extruded(key: string, pts: ProfilePoint[], L: number, width: number, bevel: { across: number; around: number } | null): THREE.BufferGeometry {
  let g = geometries.get(key);
  if (g) return g;
  const shape = new THREE.Shape(pts.map(([f, y]) => new THREE.Vector2((f - 0.5) * L, y)));
  const depth = Math.max(0.005, width - 2 * (bevel?.across ?? 0));
  g = new THREE.ExtrudeGeometry(shape, {
    depth, curveSegments: 1, bevelEnabled: bevel !== null, bevelThickness: bevel?.across ?? 0, bevelSize: bevel?.around ?? 0, bevelSegments: 3,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  geometries.set(key, g);
  return g;
}

/** A wheel arch to cut from the bottom of the body: centre along the body (fraction) and height, radius (m). */
export interface Arch {
  f: number;
  y: number;
  r: number;
}

/**
 * Cuts round wheel arches into the flat bottom of a body outline: every bottom edge
 * that passes under an arch gets the arch's upper arc inserted.
 */
export function cutArches(pts: ProfilePoint[], L: number, arches: Arch[], steps = 10): ProfilePoint[] {
  const bottom = Math.min(...pts.map(([, y]) => y));
  const out: ProfilePoint[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!,
      b = pts[(i + 1) % pts.length]!;
    out.push(a);
    if (Math.abs(a[1] - bottom) > 1e-6 || Math.abs(b[1] - bottom) > 1e-6) continue;
    const dir = Math.sign(b[0] - a[0]);
    const cuts = arches
      .filter((ar) => ar.y + ar.r > bottom && (ar.f - a[0]) * dir > 0 && (b[0] - ar.f) * dir > 0)
      .sort((p, q) => (p.f - q.f) * dir);
    for (const ar of cuts) {
      const dy = bottom - ar.y;
      if (Math.abs(dy) >= ar.r) continue;
      const half = Math.acos(dy / ar.r); // angle from straight up to where the arc meets the bottom
      for (let k = 0; k <= steps; k++) {
        // sweep the upper arc in the direction this edge runs
        const t = -half + (2 * half * k) / steps;
        const ang = dir > 0 ? -t : t;
        out.push([ar.f - (Math.sin(ang) * ar.r) / L, ar.y + Math.cos(ang) * ar.r]);
      }
    }
  }
  return out;
}

/** x of every crossing of a closed outline with the horizontal line at height y (model metres). */
function crossingsAtY(pts: ProfilePoint[], L: number, y: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [fa, ya] = pts[i]!,
      [fb, yb] = pts[(i + 1) % pts.length]!;
    if ((ya - y) * (yb - y) > 0 || ya === yb) continue;
    const t = (y - ya) / (yb - ya);
    out.push((fa + (fb - fa) * t - 0.5) * L);
  }
  return out;
}

/** Highest point of a closed outline above model x (metres). */
function topAtX(pts: ProfilePoint[], L: number, x: number): number {
  const f = x / L + 0.5;
  let top = 0;
  for (let i = 0; i < pts.length; i++) {
    const [fa, ya] = pts[i]!,
      [fb, yb] = pts[(i + 1) % pts.length]!;
    if ((fa - f) * (fb - f) > 0 || fa === fb) continue;
    top = Math.max(top, ya + ((yb - ya) * (f - fa)) / (fb - fa));
  }
  return top;
}

/**
 * Shapes the extruded slabs into a car seen from above: corners rounded with radius
 * `rc` at both ends, and (for the body) flanks that bulge at door height and curve in
 * toward the sill and the window line. Works on positions in model metres.
 */
export class BodyForm {
  readonly xEnd: number;
  constructor(
    readonly L: number,
    readonly W: number,
    readonly rc: number,
  ) {
    this.xEnd = L / 2 + BODY_BEVEL.around;
  }

  /**
   * Fraction of the full half-width left at x: the ends curve in gently over their
   * last 0.7 m (no car is a box from above) and the corners round off with radius rc.
   */
  plan(x: number): number {
    const ax = Math.abs(x);
    const sweep = Math.max(0, (ax - (this.xEnd - 0.7)) / 0.7);
    const ends = 1 - 0.05 * sweep * sweep;
    const x0 = this.xEnd - this.rc;
    if (ax <= x0) return ends;
    const t = Math.min(1, (ax - x0) / this.rc);
    return ends * ((this.W / 2 - this.rc + this.rc * Math.sqrt(1 - t * t)) / (this.W / 2));
  }

  /** Fraction of the half-width left at height y by the curved flanks. */
  bulge(y: number): number {
    const k = (y - 0.62) / 0.42;
    return Math.max(0.94, 1 - 0.03 * k * k);
  }

  /** Half-width of the body surface at (x, y). */
  halfAt(x: number, y: number): number {
    return (this.W / 2) * this.plan(x) * this.bulge(y);
  }

  /** Where a part `half` wide sits on the rounded nose or tail: x inset and turn (radians). */
  corner(z: number): { inset: number; turn: number } {
    const d = Math.abs(z) - (this.W / 2 - this.rc);
    if (d <= 0) return { inset: 0, turn: 0 };
    const dd = Math.min(d, this.rc * 0.98);
    return { inset: this.rc - Math.sqrt(this.rc * this.rc - dd * dd), turn: Math.asin(dd / this.rc) };
  }

  /** Bends a slab into this form and gives it smooth normals, so the panels shade like pressed metal. */
  apply(geometry: THREE.BufferGeometry, flanks: boolean): THREE.BufferGeometry {
    geometry.deleteAttribute('normal');
    geometry.deleteAttribute('uv');
    const g = mergeVertices(geometry, 1e-4);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i);
      pos.setZ(i, pos.getZ(i) * this.plan(x) * (flanks ? this.bulge(y) : 1));
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** Where the parts of a profiled body ended up, plus its form for placing lamps. */
export interface ProfiledBody extends ProfileFit {
  form: BodyForm;
}

export function buildProfiledBody(
  group: THREE.Group,
  def: VehicleDef,
  p: SideProfile,
  arches: Arch[],
  bodyMat: THREE.Material,
  glassMat: THREE.Material,
  roofMat: THREE.Material,
): ProfiledBody {
  const L = def.length,
    W = def.width;
  const gw = W * p.glassWidth;
  const form = new BodyForm(L, W, p.corner);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true): void => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = shadow;
    group.add(mesh);
  };
  const formed = (key: string, make: () => THREE.BufferGeometry, flanks: boolean): THREE.BufferGeometry => {
    const k = `${key}:formed`;
    let g = geometries.get(k);
    if (!g) {
      g = form.apply(make().clone(), flanks);
      geometries.set(k, g);
    }
    return g;
  };
  const flanks = !p.straight;
  add(formed(`${def.id}:body`, () => extruded(`${def.id}:body`, cutArches(p.body, L, arches), L, W, BODY_BEVEL), flanks), bodyMat);
  if (p.glass.length) add(formed(`${def.id}:glass`, () => extruded(`${def.id}:glass`, p.glass, L, gw, GLASS_BEVEL), false), glassMat);
  if (p.roof.length) add(formed(`${def.id}:roof`, () => extruded(`${def.id}:roof`, p.roof, L, gw + 0.02, GLASS_BEVEL), false), roofMat);
  // more slabs: a cargo box, a chassis, an underframe
  p.parts?.forEach((part, i) => {
    const m = part.color === 'body' ? bodyMat : trimMaterial(part.color);
    add(formed(`${def.id}:part${i}`, () => extruded(`${def.id}:part${i}`, part.pts, L, W * part.width, BODY_BEVEL), false), m);
  });
  p.sides.forEach((s, i) => {
    const m = s.color === 'body' ? bodyMat : trimMaterial(s.color === 'trim' ? def.style.trim : s.color);
    const onBody = s.on === 'body';
    for (const side of [-1, 1]) {
      const z = side * (onBody ? W / 2 + 0.004 : gw / 2 + 0.012);
      const g = formed(`${def.id}:side${i}:${side}`, () => extruded(`${def.id}:side${i}`, s.pts, L, 0.02, null).clone().translate(0, 0, z), onBody && flanks);
      add(g, m, false);
    }
  });

  // the outline of everything solid along the body: the body and its extra slabs
  const outlines = [p.body, ...(p.parts ?? []).map((q) => q.pts)];
  const at = (y: number): number[] => outlines.flatMap((o) => crossingsAtY(o, L, y));
  const roofPts = p.roof.length ? p.roof : p.body;
  const roofXs = roofPts.map(([f]) => (f - 0.5) * L);
  const cowlX = Math.max(...(p.glass.length ? p.glass : p.body).map(([f]) => (f - 0.5) * L));
  return {
    form,
    roofY: Math.max(...outlines.flat().map(([, y]) => y), ...roofPts.map(([, y]) => y)) + GLASS_BEVEL.around,
    roof0: Math.min(...roofXs),
    roof1: Math.max(...roofXs),
    cowlX,
    beltY: topAtX(p.body, L, cowlX - 0.02),
    noseX: (y) => {
      const xs = at(y);
      return xs.length ? Math.max(...xs) + BODY_BEVEL.around : L / 2;
    },
    tailX: (y) => {
      const xs = at(y);
      return xs.length ? Math.min(...xs) - BODY_BEVEL.around : -L / 2;
    },
    topAt: (x) => Math.max(...outlines.map((o) => topAtX(o, L, x))) + BODY_BEVEL.around * 0.5,
  };
}
