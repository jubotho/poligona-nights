import * as THREE from 'three';
import type { VehicleDef } from '../../data/vehicles';
import type { ProfilePoint, SideProfile } from '../vehicleShape';
import { mat } from './parts';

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

export function buildProfiledBody(
  group: THREE.Group,
  def: VehicleDef,
  p: SideProfile,
  arches: Arch[],
  bodyMat: THREE.Material,
  glassMat: THREE.Material,
  roofMat: THREE.Material,
): ProfileFit {
  const L = def.length,
    W = def.width;
  const gw = W * p.glassWidth;
  const add = (g: THREE.BufferGeometry, m: THREE.Material, z = 0, shadow = true): void => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.z = z;
    mesh.castShadow = shadow;
    group.add(mesh);
  };
  add(extruded(`${def.id}:body`, cutArches(p.body, L, arches), L, W, BODY_BEVEL), bodyMat);
  add(extruded(`${def.id}:glass`, p.glass, L, gw, GLASS_BEVEL), glassMat);
  add(extruded(`${def.id}:roof`, p.roof, L, gw + 0.02, GLASS_BEVEL), roofMat);
  p.sides.forEach((s, i) => {
    const m = s.color === 'body' ? bodyMat : mat(s.color === 'trim' ? def.style.trim : s.color);
    const g = extruded(`${def.id}:side${i}`, s.pts, L, 0.02, null);
    for (const side of [-1, 1]) add(g, m, side * (gw / 2 + 0.012), false);
  });

  const roofXs = p.roof.map(([f]) => (f - 0.5) * L);
  const cowlX = Math.max(...p.glass.map(([f]) => (f - 0.5) * L));
  return {
    roofY: Math.max(...p.roof.map(([, y]) => y)) + GLASS_BEVEL.around,
    roof0: Math.min(...roofXs),
    roof1: Math.max(...roofXs),
    cowlX,
    beltY: topAtX(p.body, L, cowlX - 0.02),
    noseX: (y) => Math.max(-L / 2, ...crossingsAtY(p.body, L, y)) + BODY_BEVEL.around,
    tailX: (y) => Math.min(L / 2, ...crossingsAtY(p.body, L, y)) - BODY_BEVEL.around,
  };
}
