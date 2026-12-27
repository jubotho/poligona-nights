import * as THREE from 'three';
import type { GarmentDef } from '../../data/clothes';

/**
 * Clothes on a real body (`src/data/clothes.ts`). A garment is made from the body itself:
 * the part of its surface the garment covers is cut out along clean lines (hem, wrists,
 * neck), made finer, smoothed until the shirt's folds and the muscles are gone, and moved
 * out; the edges are turned in, so it has a thickness, and a collar stands on the neck. Each
 * point keeps the bones of the skin under it, so every clip and pose moves it. What it hides
 * of the body is not drawn. Its look (quilting, zip, pockets, seams) is worked out per pixel
 * from where the point lay on the standing body, so it needs no picture.
 */

/** Model units (cm) in a metre. */
const CM = 100;
const FAR = 1e3;

/** A body as a garment is cut from it: plain numbers, so a worker can be sent them. */
export interface BodyPlan {
  position: Float32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  index: Uint32Array;
  bones: { name: string; inverse: number[] }[];
}

/** A garment cut to a body: its mesh's numbers. */
export interface GarmentCut {
  position: Float32Array;
  normal: Float32Array;
  lay: Float32Array;
  part: Float32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  index: Uint32Array;
  /** By a point of the body: covered by it, further in than its edge. */
  hides: Uint8Array;
}

/** A garment ready to be worn. */
export interface Garment {
  geometry: THREE.BufferGeometry;
  hides: Uint8Array;
}

export function planOf(skin: THREE.SkinnedMesh, body: THREE.BufferGeometry): BodyPlan {
  const all = (name: string, each: number): number[] => {
    const a = body.getAttribute(name);
    return Array.from({ length: a.count * each }, (_, i) => a.getComponent(Math.floor(i / each), i % each));
  };
  return {
    position: new Float32Array(all('position', 3)),
    skinIndex: new Uint16Array(all('skinIndex', 4)),
    skinWeight: new Float32Array(all('skinWeight', 4)),
    index: new Uint32Array(body.getIndex()!.array),
    bones: skin.skeleton.bones.map((b, i) => ({ name: b.name, inverse: skin.skeleton.boneInverses[i]!.toArray() })),
  };
}

export function sewn(cut: GarmentCut): Garment {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(cut.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(cut.normal, 3));
  geometry.setAttribute('lay', new THREE.BufferAttribute(cut.lay, 3));
  geometry.setAttribute('part', new THREE.BufferAttribute(cut.part, 4));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(cut.skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(cut.skinWeight, 4));
  geometry.setIndex(new THREE.BufferAttribute(cut.index, 1));
  return { geometry, hides: cut.hides };
}

interface Arm {
  side: number;
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  wrist: THREE.Vector3;
  upper: THREE.Vector3;
  lower: THREE.Vector3;
  a: number;
  b: number;
}

/** The body's joints as it was modelled: z up, facing -y. */
interface Joints {
  neck: THREE.Vector3;
  hips: THREE.Vector3;
  arms: Arm[];
}

function jointsOf(plan: BodyPlan): Joints {
  const at = (name: string): THREE.Vector3 => {
    const bone = plan.bones.find((b) => b.name === `Bip01_${name}`)!;
    return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(bone.inverse).invert());
  };
  const arms = ['L', 'R'].map((s): Arm => {
    const shoulder = at(`${s}_UpperArm`),
      elbow = at(`${s}_Forearm`),
      wrist = at(`${s}_Hand`);
    const upper = elbow.clone().sub(shoulder),
      lower = wrist.clone().sub(elbow);
    const a = upper.length(),
      b = lower.length();
    return { side: Math.sign(shoulder.x), shoulder, elbow, wrist, upper: upper.divideScalar(a), lower: lower.divideScalar(b), a, b };
  });
  return { neck: at('Neck'), hips: at('Pelvis'), arms };
}

/** One point of a garment being made. */
interface Point {
  p: THREE.Vector3;
  /** What each bone carries of it. */
  w: Map<number, number>;
  /** How deep inside the garment it lies (cm to the nearest edge; below 0: outside). */
  in: number;
  /** Of it, what the arm and hand carry. */
  arm: number;
}

const tmp = new THREE.Vector3(),
  tmp2 = new THREE.Vector3();

/** How far along the arm a point lies (cm from the shoulder, past the wrist too). */
function along(arm: Arm, p: THREE.Vector3): number {
  const lower = tmp.copy(p).sub(arm.elbow).dot(arm.lower);
  if (lower > 0) return arm.a + lower;
  return Math.min(arm.a, tmp.copy(p).sub(arm.shoulder).dot(arm.upper));
}

/**
 * Past the armhole (cm, + out on the sleeve): a plane between straight down and across the
 * arm, and only where the arm carries the cloth (the plane goes on down through the waist).
 */
function pastArmhole(arm: Arm, p: THREE.Vector3, carried: number): number {
  tmp2.set(arm.side, 0, 0).add(arm.upper).normalize();
  return Math.min(tmp.copy(p).sub(arm.shoulder).dot(tmp2) - 1.5, (carried - 0.3) * 30);
}

export function makeGarment(plan: BodyPlan, def: GarmentDef): GarmentCut {
  const J = jointsOf(plan);
  const names = plan.bones.map((b) => b.name);
  const ofArm = names.map((n) => /_(UpperArm|Forearm|Hand)$/.test(n));
  const count = plan.position.length / 3;
  const index = plan.index;
  const armOf = (p: THREE.Vector3): Arm => J.arms.find((a) => a.side === (p.x < 0 ? -1 : 1))!;

  // ---- the body's points, those at the same place as one
  const points: Point[] = [];
  const known = new Map<string, number>();
  const welded = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const p = new THREE.Vector3().fromArray(plan.position, i * 3);
    const key = `${Math.round(p.x * 20)},${Math.round(p.y * 20)},${Math.round(p.z * 20)}`;
    let n = known.get(key);
    if (n === undefined) {
      const w = new Map<number, number>();
      let arm = 0;
      for (let k = 0; k < 4; k++) {
        const v = plan.skinWeight[i * 4 + k]!,
          j = plan.skinIndex[i * 4 + k]!;
        if (v <= 0) continue;
        w.set(j, (w.get(j) ?? 0) + v);
        if (ofArm[j]) arm += v;
      }
      known.set(key, (n = points.length));
      points.push({ p, w, in: 0, arm });
    }
    welded[i] = n;
  }

  // ---- where its edges are
  const hem = J.hips.z - (def.hem ?? 0) * CM;
  // the neck's opening: lower at the throat than at the nape
  const neckUp = new THREE.Vector3(0, -0.42, 0.9).normalize();
  const neckAt = J.neck.clone().add(new THREE.Vector3(0, 0, 1));
  // cut from the body down to the waist only: below it a shirt's hem and a belt lie in folds, so a skirt of its own goes on from there
  const waist = Math.max(hem + 4, J.hips.z + 14);
  const depth = (q: Point, low = hem): number => {
    const arm = armOf(q.p);
    if (def.covers === 'hands') return q.arm > 0.5 ? along(arm, q.p) - (arm.a + arm.b - 6) : -FAR;
    let d = FAR;
    if (q.arm > 0.5) {
      if (def.covers === 'torso+arms') d = Math.min(d, arm.a + arm.b + 0.5 - along(arm, q.p));
    } else {
      d = Math.min(d, q.p.z - low);
      if (Math.abs(q.p.x) < 13) d = Math.min(d, -tmp.copy(q.p).sub(neckAt).dot(neckUp));
    }
    if (def.covers === 'torso') d = Math.min(d, Math.max(1 - pastArmhole(arm, q.p, 1), (0.3 - q.arm) * 30));
    return d;
  };
  const hides = new Uint8Array(count);
  for (let i = 0; i < count; i++) hides[i] = depth(points[welded[i]!]!) > 1.5 ? 1 : 0;
  for (const q of points) q.in = depth(q, waist);

  // ---- its triangles, cut along the edges
  let tris: number[] = [];
  const cuts = new Map<string, number>();
  const between = (a: number, b: number, t: number): number => {
    const A = points[a]!,
      B = points[b]!;
    const w = new Map<number, number>();
    for (const [j, v] of A.w) w.set(j, v * (1 - t));
    for (const [j, v] of B.w) w.set(j, (w.get(j) ?? 0) + v * t);
    points.push({ p: A.p.clone().lerp(B.p, t), w, in: A.in + (B.in - A.in) * t, arm: A.arm + (B.arm - A.arm) * t });
    return points.length - 1;
  };
  const cut = (a: number, b: number): number => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let n = cuts.get(key);
    if (n === undefined) {
      n = between(a, b, points[a]!.in / (points[a]!.in - points[b]!.in));
      points[n]!.in = 0;
      cuts.set(key, n);
    }
    return n;
  };
  for (let i = 0; i < index.length; i += 3) {
    const t = [0, 1, 2].map((k) => welded[index[i + k]!]!);
    if (t[0] === t[1] || t[1] === t[2] || t[2] === t[0]) continue;
    const poly: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = t[k]!,
        b = t[(k + 1) % 3]!;
      const ia = points[a]!.in > 0,
        ib = points[b]!.in > 0;
      if (ia) poly.push(a);
      if (ia !== ib) poly.push(cut(a, b));
    }
    for (let k = 2; k < poly.length; k++) tris.push(poly[0]!, poly[k - 1]!, poly[k]!);
  }
  tris = biggest(tris, points.length, def.covers === 'hands' ? 2 : 1);

  // ---- finer, then smooth
  const hands = def.covers === 'hands';
  if (!hands) tris = finer(tris, between);
  if (!hands) {
    smooth(points, neighbours(tris, points.length), 14);
    const low = loopsOf(tris).find((l) => Math.abs(points[l[0]!]!.p.z - waist) < 0.5 && points[l[0]!]!.arm < 0.5);
    if (low) skirt(points, tris, low, hem, index, welded);
  }
  const near = neighbours(tris, points.length);
  if (!hands) {
    // the neck's opening goes over the shirt's collar: made one even ring, and the cloth round it follows
    const open = loopsOf(tris).find((l) => isNeck(points, l, J));
    if (open) {
      evenRing(points, open, neckUp);
      // a shirt's own collar would stick out through this one
      const mid = new THREE.Vector3();
      for (const i of open) mid.addScaledVector(points[i]!.p, 1 / open.length);
      const wide = Math.max(...open.map((i) => Math.abs(points[i]!.p.x - mid.x))),
        deep = Math.max(...open.map((i) => Math.hypot(points[i]!.p.y - mid.y, points[i]!.p.z - mid.z)));
      for (let i = 0; i < count; i++) {
        const d = tmp.copy(points[welded[i]!]!.p).sub(mid);
        const up = d.dot(neckUp);
        d.addScaledVector(neckUp, -up);
        if (up > -4 && up < 3.6 && Math.hypot(d.x / wide, Math.hypot(d.y, d.z) / deep) > 1.03 && points[welded[i]!]!.arm < 0.3) hides[i] = 1;
      }
      // the collar moves as one
      const whole = mixed(open.map((i) => points[i]!.w));
      for (const i of open) points[i]!.w = whole;
      const still = new Set(open);
      // laid flat between the ring and the cloth a hand's breadth away, so a shirt collar's folds are gone
      const round = new Set<number>();
      points.forEach((q, i) => near.all[i] && !still.has(i) && tmp.copy(q.p).sub(neckAt).dot(neckUp) > -7 && Math.abs(q.p.x) < 15 && round.add(i));
      relax(points, near, 40, round);
      evenWeights(points, near, 8, still);
    }
  }
  if (!hands) {
    // the skirt and the cloth above it are one
    const rest = new Set<number>();
    points.forEach((q, i) => (near.edge[i] || q.arm > 0.3 || Math.abs(q.p.z - waist) > 7) && rest.add(i));
    smooth(points, near, 12, rest);
  }
  if (def.covers === 'torso+arms') sleeves(points, armOf);
  // how far in from the edge each lies, now that it is smooth
  if (!hands) points.forEach((q, i) => near.all[i] && (q.in = near.edge[i] ? 0 : Math.max(0, depth(q))));

  // ---- out from the body
  const lying = points.map((q) => q.p.clone());
  let out = normalsOf(points, tris);
  if (!hands)
    for (let n = 0; n < 4; n++)
      out = out.map((v, i) => {
        const m = v.clone();
        for (const j of near.all[i] ?? []) m.add(out[j]!);
        return m.normalize();
      });
  points.forEach((q, i) => {
    if (!near.all[i]) return;
    const arm = armOf(q.p);
    const past = pastArmhole(arm, q.p, q.arm);
    const sleeve = past > 0;
    // it is drawn in at the wrists and the hem, and lies closer in the armpit's fold
    const edge = Math.min(1, Math.max(0, q.in) / 6);
    let off = def.puff * CM * (0.45 + 0.55 * Math.sqrt(edge));
    if (def.quilt) off += def.quilt.bulge * CM * bulge((sleeve ? along(arm, q.p) : q.p.z - hem) / (def.quilt.row * CM)) * edge;
    q.p.addScaledVector(out[i]!, off);
  });

  // ---- the edges: turned in, and the neck's with a collar standing on it
  const kind: number[] = points.map(() => 0);
  for (const loop of loopsOf(tris)) {
    const mid = new THREE.Vector3();
    for (const i of loop) mid.add(points[i]!.p);
    mid.divideScalar(loop.length);
    const neck = isNeck(points, loop, J);
    const wrist = !neck && Math.abs(mid.x) > 25;
    const armhole = !neck && def.covers === 'torso' && Math.abs(mid.x) > 10;
    const axis = neck ? neckUp : armhole ? new THREE.Vector3(armOf(mid).side, 0, 0).add(armOf(mid).upper).normalize() : wrist ? armOf(mid).lower : hands ? armOf(mid).lower : new THREE.Vector3(0, 0, -1);
    const ring = (from: number[], part: number, move: (p: THREE.Vector3, in_: THREE.Vector3, i: number) => void): number[] => {
      const to = from.map((i, k) => {
        const q = points[i]!;
        const inward = mid.clone().sub(q.p);
        inward.addScaledVector(axis, -inward.dot(axis)).normalize();
        const p = q.p.clone();
        move(p, inward, k);
        points.push({ p, w: q.w, in: -1, arm: q.arm });
        lying.push(p.clone());
        kind.push(part);
        return points.length - 1;
      });
      for (let k = 0; k < from.length; k++) {
        const n = (k + 1) % from.length;
        tris.push(from[k]!, from[n]!, to[k]!, from[n]!, to[n]!, to[k]!);
      }
      return to;
    };
    let last = loop;
    if (neck && def.collar) {
      const tall = def.collar * CM;
      last = ring(last, -1, (p, n) => p.addScaledVector(axis, tall * 0.35).addScaledVector(n, -0.5));
      last = ring(last, -1, (p, n) => p.addScaledVector(axis, tall * 0.35).addScaledVector(n, -0.2));
      last = ring(last, -1, (p, n) => p.addScaledVector(axis, tall * 0.3).addScaledVector(n, 0.2));
      last = ring(last, -1, (p, n) => p.addScaledVector(axis, 0.3).addScaledVector(n, 0.6));
      last = ring(last, 2, (p, n) => p.addScaledVector(axis, -tall * 0.5).addScaledVector(n, 0.3));
      ring(last, 2, (p, n) => p.addScaledVector(axis, -tall * 0.45).addScaledVector(n, 0.5));
    } else {
      const thick = hands ? 0.25 : 0.7;
      last = ring(last, 1, (p, n) => p.addScaledVector(axis, thick * 0.6).addScaledVector(n, thick * 0.5));
      last = ring(last, 2, (p, n) => p.addScaledVector(n, thick));
      ring(last, 2, (p, n) => p.addScaledVector(axis, hands ? -1 : -5).addScaledVector(n, thick * 0.6));
    }
  }

  return { ...build(points, lying, kind, tris, armOf, hem), hides };
}

/** The part of the body left to draw under these garments. */
export function under(body: THREE.BufferGeometry, garments: readonly Garment[]): THREE.BufferGeometry {
  const index = body.getIndex()!;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!garments.some((g) => t.every((v) => g.hides[v]))) kept.push(...t);
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(body.attributes)) geo.setAttribute(name, a);
  geo.setIndex(kept);
  return geo;
}

/** A quilted row's bulge, by how many rows up a point is: 0 at the stitches, 1 in the middle. */
const bulge = (rows: number): number => Math.sqrt(Math.abs(Math.sin(rows * Math.PI)));

/** The `n` biggest pieces of a mesh (scraps cut off elsewhere are dropped). */
function biggest(tris: number[], count: number, n: number): number[] {
  const up = Int32Array.from({ length: count }, (_, i) => i);
  const top = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (let i = 0; i < tris.length; i += 3) {
    up[top(tris[i]!)] = top(tris[i + 1]!);
    up[top(tris[i + 1]!)] = top(tris[i + 2]!);
  }
  const size = new Map<number, number>();
  for (let i = 0; i < tris.length; i += 3) size.set(top(tris[i]!), (size.get(top(tris[i]!)) ?? 0) + 1);
  const keep = new Set([...size].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k));
  return tris.filter((_, i) => keep.has(top(tris[i - (i % 3)]!)));
}

/** Every triangle in four. */
function finer(tris: number[], between: (a: number, b: number, t: number) => number): number[] {
  const mids = new Map<string, number>();
  const mid = (a: number, b: number): number => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let n = mids.get(key);
    if (n === undefined) mids.set(key, (n = between(a, b, 0.5)));
    return n;
  };
  const out: number[] = [];
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i]!,
      b = tris[i + 1]!,
      c = tris[i + 2]!;
    const ab = mid(a, b),
      bc = mid(b, c),
      ca = mid(c, a);
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  return out;
}

interface Near {
  /** Each point's neighbours, and those along the edge of the cloth (a point on it has two). */
  all: (Set<number> | undefined)[];
  edge: (Set<number> | undefined)[];
}
function neighbours(tris: number[], count: number): Near {
  const all: (Set<number> | undefined)[] = new Array<Set<number> | undefined>(count);
  const edge: (Set<number> | undefined)[] = new Array<Set<number> | undefined>(count);
  const add = (to: (Set<number> | undefined)[], a: number, b: number): void => {
    (to[a] ??= new Set()).add(b);
    (to[b] ??= new Set()).add(a);
  };
  for (const [a, b] of openEdges(tris)) add(edge, a, b);
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) add(all, tris[i + k]!, tris[i + ((k + 1) % 3)]!);
  return { all, edge };
}

/** The edges with a triangle on one side only, in that triangle's order. */
function openEdges(tris: number[]): [number, number][] {
  const seen = new Map<string, [number, number] | null>();
  for (let i = 0; i < tris.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = tris[i + k]!,
        b = tris[i + ((k + 1) % 3)]!;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      seen.set(key, seen.has(key) ? null : [a, b]);
    }
  return [...seen.values()].filter((e): e is [number, number] => !!e);
}

/** The edges of the cloth as closed rings of points. */
function loopsOf(tris: number[]): number[][] {
  const next = new Map(openEdges(tris).map(([a, b]) => [b, a]));
  const loops: number[][] = [];
  while (next.size) {
    const start = next.keys().next().value as number;
    const loop: number[] = [];
    let i: number | undefined = start;
    while (i !== undefined && next.has(i)) {
      loop.push(i);
      const n: number = next.get(i)!;
      next.delete(i);
      i = n;
    }
    if (loop.length > 6) loops.push(loop);
  }
  return loops;
}

/** Each point moved towards the middle of its neighbours and most of the way back (Taubin), so folds go and the size stays. */
function smooth(points: Point[], near: Near, times: number, still?: Set<number>): void {
  for (let n = 0; n < times * 2; n++) {
    const by = n % 2 ? -0.52 : 0.5;
    const to = points.map((q, i) => {
      const ring = near.edge[i] ?? near.all[i];
      if (!ring || still?.has(i)) return null;
      const m = new THREE.Vector3();
      for (const j of ring) m.add(points[j]!.p);
      return m.divideScalar(ring.size).sub(q.p).multiplyScalar(by).add(q.p);
    });
    to.forEach((p, i) => p && points[i]!.p.copy(p));
  }
}

/**
 * From the waist down: rings of points hung from the edge `from`, as far out as the outermost
 * thing the body wears there, moving mostly with the hips and a little with the legs.
 */
function skirt(points: Point[], tris: number[], from: number[], hem: number, index: Uint32Array, welded: Int32Array): void {
  const ROUND = 40;
  const mid = new THREE.Vector3();
  for (const i of from) mid.add(points[i]!.p);
  mid.divideScalar(from.length);
  const top = mid.z;
  const rows = Math.max(2, Math.round((top - hem) / 2.2));
  const far = Array.from({ length: rows + 1 }, () => new Float32Array(ROUND));
  const who = Array.from({ length: rows + 1 }, () => new Array<Map<number, number> | undefined>(ROUND));
  const N = 6;
  const p = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const t = [0, 1, 2].map((k) => points[welded[index[i + k]!]!]!) as [Point, Point, Point];
    if (t.some((q) => q.arm > 0.3) || t.every((q) => q.p.z > top + 3) || t.every((q) => q.p.z < hem - 3)) continue;
    for (let a = 0; a <= N; a++)
      for (let b = 0; a + b <= N; b++) {
        p.set(0, 0, 0).addScaledVector(t[0].p, a / N).addScaledVector(t[1].p, b / N).addScaledVector(t[2].p, (N - a - b) / N);
        const row = Math.round(((top - p.z) / (top - hem)) * rows);
        if (row < 0 || row > rows) continue;
        const d = Math.hypot(p.x - mid.x, p.y - mid.y);
        const at = Math.round(((Math.atan2(p.y - mid.y, p.x - mid.x) / (2 * Math.PI) + 1) % 1) * ROUND) % ROUND;
        if (d <= far[row]![at]!) continue;
        far[row]![at] = d;
        who[row]![at] = t[a > N / 2 ? 0 : b > N / 2 ? 1 : 2].w;
      }
  }
  const smoothAt = (row: number, at: number): number => {
    let sum = 0,
      n = 0;
    for (let r = Math.max(0, row - 1); r <= Math.min(rows, row + 1); r++)
      for (let a = -2; a <= 2; a++) {
        const d = far[r]![(at + a + ROUND) % ROUND]!;
        if (!d) continue;
        const w = 3 - Math.abs(a);
        sum += d * w;
        n += w;
      }
    return n ? sum / n : 0;
  };
  const round = from.map((i) => {
    const q = points[i]!.p;
    return { angle: Math.atan2(q.y - mid.y, q.x - mid.x), r: Math.hypot(q.x - mid.x, q.y - mid.y) };
  });
  let last = from;
  for (let row = 1; row <= rows; row++) {
    const next = round.map(({ angle, r }, k) => {
      const at = ((angle / (2 * Math.PI) + 1) % 1) * ROUND;
      const a = Math.floor(at) % ROUND,
        f = at - Math.floor(at);
      const want = smoothAt(row, a) * (1 - f) + smoothAt(row, (a + 1) % ROUND) * f || r;
      const t = Math.min(1, row / 3);
      const d = r + (want - r) * t;
      points.push({
        p: new THREE.Vector3(mid.x + Math.cos(angle) * d, mid.y + Math.sin(angle) * d, top - ((top - hem) * row) / rows),
        w: who[row]![Math.round(at) % ROUND] ?? points[last[k]!]!.w, in: 0, arm: 0,
      });
      return points.length - 1;
    });
    for (let k = 0; k < from.length; k++) {
      const n = (k + 1) % from.length;
      tris.push(last[k]!, last[n]!, next[k]!, last[n]!, next[n]!, next[k]!);
    }
    last = next;
  }
}

/** Only these points, each drawn to the middle of its neighbours: the shortest cloth between what stays. */
function relax(points: Point[], near: Near, times: number, which: Set<number>): void {
  for (let n = 0; n < times; n++)
    for (const i of which) {
      const m = new THREE.Vector3();
      for (const j of near.all[i]!) m.add(points[j]!.p);
      points[i]!.p.lerp(m.divideScalar(near.all[i]!.size), 0.7);
    }
}

/** The mean of what the bones carry. */
function mixed(all: Map<number, number>[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const w of all) for (const [j, v] of w) out.set(j, (out.get(j) ?? 0) + v / all.length);
  return out;
}

/** Cloth hangs together: what the bones carry changes evenly from point to point. */
function evenWeights(points: Point[], near: Near, times: number, still: Set<number>): void {
  for (let n = 0; n < times; n++) {
    const to = points.map((q, i) => {
      const ring = near.all[i];
      if (!ring || still.has(i)) return null;
      return mixed([q.w, mixed([...ring].map((j) => points[j]!.w))]);
    });
    to.forEach((w, i) => w && (points[i]!.w = w));
  }
}

/** Is this edge of the cloth the neck's? */
function isNeck(points: Point[], loop: number[], J: Joints): boolean {
  let x = 0,
    z = 0;
  for (const i of loop) {
    x += points[i]!.p.x / loop.length;
    z += points[i]!.p.z / loop.length;
  }
  return Math.abs(x) < 5 && z > J.neck.z - 12;
}

/** An edge laid out as one smooth oval, its points evenly round it, in the plane across `up`. */
function evenRing(points: Point[], loop: number[], up: THREE.Vector3): void {
  const mid = new THREE.Vector3();
  for (const i of loop) mid.add(points[i]!.p);
  mid.divideScalar(loop.length);
  const across = new THREE.Vector3(1, 0, 0),
    back = new THREE.Vector3().crossVectors(up, across).normalize();
  let wide = 0,
    deep = 0;
  const angles = loop.map((i) => {
    const d = points[i]!.p.clone().sub(mid);
    const x = d.dot(across),
      y = d.dot(back);
    wide = Math.max(wide, Math.abs(x));
    deep = Math.max(deep, Math.abs(y));
    return Math.atan2(y, x);
  });
  // the way round, and where on it the first point is best put
  let turn = 0;
  angles.forEach((a, k) => {
    const d = angles[(k + 1) % angles.length]! - a;
    turn += Math.atan2(Math.sin(d), Math.cos(d));
  });
  const step = (Math.sign(turn) * 2 * Math.PI) / loop.length;
  let sx = 0,
    sy = 0;
  angles.forEach((a, k) => {
    sx += Math.cos(a - k * step);
    sy += Math.sin(a - k * step);
  });
  const first = Math.atan2(sy, sx);
  loop.forEach((i, k) => {
    const a = first + k * step;
    points[i]!.p.copy(mid).addScaledVector(across, Math.cos(a) * wide).addScaledVector(back, Math.sin(a) * deep);
  });
}

/** The arms' part made a sleeve: near round, narrowing evenly, whatever lay under it (a short sleeve's end, an elbow). */
function sleeves(points: Point[], armOf: (p: THREE.Vector3) => Arm): void {
  const axis = new THREE.Vector3(),
    from = new THREE.Vector3();
  for (const q of points) {
    if (q.arm < 0.5) continue;
    const arm = armOf(q.p);
    const t = along(arm, q.p);
    const k = Math.min(1, Math.max(0, (t - 8) / 10)) * 0.75;
    if (!k) continue;
    if (t > arm.a) axis.copy(arm.elbow).addScaledVector(arm.lower, t - arm.a);
    else axis.copy(arm.shoulder).addScaledVector(arm.upper, t);
    from.copy(q.p).sub(axis);
    const r = from.length();
    const want = 5.6 - 1.9 * Math.min(1, t / (arm.a + arm.b));
    q.p.copy(axis).addScaledVector(from, (r + (want - r) * k) / r);
  }
}

function normalsOf(points: Point[], tris: number[]): THREE.Vector3[] {
  const out = points.map(() => new THREE.Vector3());
  const ab = new THREE.Vector3(),
    ac = new THREE.Vector3();
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i]!, tris[i + 1]!, tris[i + 2]!];
    ab.copy(points[b]!.p).sub(points[a]!.p);
    ac.copy(points[c]!.p).sub(points[a]!.p);
    ab.cross(ac);
    out[a]!.add(ab);
    out[b]!.add(ab);
    out[c]!.add(ab);
  }
  for (const n of out) n.normalize();
  return out;
}

/** The mesh: only the points used, their four heaviest bones, and what the look is worked out from. */
function build(points: Point[], lying: THREE.Vector3[], kind: number[], tris: number[], armOf: (p: THREE.Vector3) => Arm, hem: number): Omit<GarmentCut, 'hides'> {
  const normals = normalsOf(points, tris);
  const at = new Map<number, number>();
  const used: number[] = [];
  const idx = tris.map((i) => {
    let n = at.get(i);
    if (n === undefined) {
      at.set(i, (n = used.length));
      used.push(i);
    }
    return n;
  });
  const n = used.length;
  const position = new Float32Array(n * 3),
    normal = new Float32Array(n * 3),
    lay = new Float32Array(n * 3),
    part = new Float32Array(n * 4),
    si = new Uint16Array(n * 4),
    sw = new Float32Array(n * 4);
  used.forEach((i, k) => {
    const q = points[i]!,
      l = lying[i]!;
    q.p.toArray(position, k * 3);
    normals[i]!.toArray(normal, k * 3);
    l.toArray(lay, k * 3);
    lay[k * 3 + 2]! -= hem;
    const arm = armOf(l);
    part.set([along(arm, l), pastArmhole(arm, l, q.arm), Math.min(FAR, q.in), kind[i]!], k * 4);
    const top = [...q.w].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, [, v]) => s + v, 0);
    top.forEach(([j, v], m) => {
      si[k * 4 + m] = j;
      sw[k * 4 + m] = v / sum;
    });
  });
  return { position, normal, lay, part, skinIndex: si, skinWeight: sw, index: new Uint32Array(idx) };
}

/**
 * The cloth's look. `vLay`: where the point lay on the standing body (cm: across, front to
 * back, up from the hem). `vPart`: along the arm, past the armhole, in from the edge, and
 * what it is (0 the cloth, -1 the collar, above 0 the turned-in edge and the lining).
 */
export function clothOf(def: GarmentDef, color = def.color): THREE.MeshPhongMaterial {
  const mat = new THREE.MeshPhongMaterial({ color, specular: 0x222222, shininess: 18, side: THREE.DoubleSide });
  const uniforms = {
    trim: { value: new THREE.Color(def.trim) },
    row: { value: (def.quilt?.row ?? 0) * CM },
    bulge: { value: def.quilt?.bulge ?? 0 },
    zip: { value: def.covers === 'hands' ? 0 : 1 },
    cuff: { value: def.covers === 'hands' ? 4.6 : 3.2 },
  };
  mat.onBeforeCompile = (s): void => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 lay;\nattribute vec4 part;\nvarying vec3 vLay;\nvarying vec4 vPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLay = lay;\nvPart = part;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LOOK}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 look = clothLook(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = clothNormal(normal, -vViewPosition, look.x, faceDirection);');
  };
  mat.customProgramCacheKey = (): string => 'cloth';
  return mat;
}

const LOOK = /* glsl */ `
varying vec3 vLay;
varying vec4 vPart;
uniform vec3 trim;
uniform float row, bulge, zip, cuff;

float line(float d, float w) { float a = fwidth(d); return 1.0 - smoothstep(w - a, w + a, abs(d)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}

/** Colours the point; gives how far the cloth stands out there (m). */
vec2 clothLook(inout vec3 c) {
  float h = 0.0;
  bool sleeve = vPart.y > 0.0;
  bool front = vLay.y < 0.0;
  if (vPart.w > 0.05) { c = trim * mix(1.0, 0.55, clamp(vPart.w - 1.0, 0.0, 1.0)); return vec2(0.0); }
  bool body = vPart.w > -0.5;
  float edge = vPart.z;
  // the drawn-in band at the wrists and the hem: fine ribs
  bool band = body && edge < cuff && (sleeve || vLay.z < cuff + 1.0 || zip < 0.5);
  float q = sleeve ? vPart.x : vLay.z;
  if (band) {
    c = trim;
    float r = sleeve ? atan(vLay.y, vLay.z) * 40.0 : vLay.x * 2.6;
    h += 0.0006 * sin(r * 2.4) * (1.0 - smoothstep(0.5, 1.5, fwidth(r * 2.4)));
  } else if (row > 0.0 && body) {
    float s = q / row;
    float d = abs(fract(s + 0.5) - 0.5);
    float puffed = 1.0 - pow(1.0 - abs(sin(s * 3.14159)), 2.0);
    h += bulge * puffed * 0.8;
    // little creases running from the stitches, and the shade in the seam
    vec2 at = sleeve ? vec2(vLay.y * 0.9 + vLay.z * 0.5, q * 0.35) : vec2(vLay.x * 0.55 + vLay.y * 0.55, q * 0.22);
    float creases = noise(at * 1.6) + 0.5 * noise(at * 3.7 + 9.0);
    h += 0.0035 * creases * (1.0 - 0.6 * puffed);
    c *= mix(0.62, 1.0, smoothstep(0.0, 0.10, d));
  }
  if (zip > 0.5) {
    // the zip down the front, on the collar too
    if (front && !sleeve) {
      float x = vLay.x;
      c = mix(c, trim, line(x, 1.1));
      float teeth = step(0.5, fract(vLay.z * 1.6 + step(0.0, x) * 0.5));
      c = mix(c, mix(vec3(0.30), vec3(0.62), teeth), line(x, 0.32));
      h += 0.0015 * line(x, 0.4);
      // slanted pockets
      float px = abs(vLay.x) - 11.5 - (vLay.z - 14.0) * -0.22;
      float in_ = step(6.5, vLay.z) * step(vLay.z, 20.5);
      c = mix(c, trim, in_ * line(px, 0.45));
      h -= 0.0025 * in_ * line(px, 0.6);
    }
    // the armhole's seam
    c *= 1.0 - 0.35 * line(vPart.y, 0.25);
    h -= 0.003 * line(vPart.y, 0.5);
  }
  if (zip < 0.5) {
    // knitted wool: little stitches in rows, a light double stripe over the back of the hand
    vec2 k = vec2(vLay.y * 2.6, vPart.x * 2.2);
    k.x += 0.5 * step(0.5, fract(k.y * 0.5));
    float far = 1.0 - smoothstep(0.25, 0.7, max(fwidth(k.x), fwidth(k.y)));
    float stitch = abs(sin(k.y * 3.14159)) * (0.6 + 0.4 * abs(sin(k.x * 3.14159)));
    h += 0.0011 * stitch * far;
    if (!band) {
      float stripes = step(8.0, edge) * step(edge, 9.0) + step(9.8, edge) * step(edge, 10.8);
      c = mix(c, vec3(0.78, 0.76, 0.72), min(1.0, stripes));
    }
    c *= mix(0.88, 0.72 + 0.32 * stitch, far);
  }
  // the weave
  c *= 0.96 + 0.08 * noise(vec2(vLay.x + vLay.y, vLay.z) * 9.0);
  return vec2(h);
}

vec3 clothNormal(vec3 n, vec3 p, float h, float faces) {
  vec3 dx = dFdx(p), dy = dFdy(p);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1) * faces;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  // a jump from one part to another is no slope
  float slope = length(g) / max(abs(det), 1e-9);
  g *= (1.0 - smoothstep(2.0, 3.0, slope)) * min(1.0, 0.9 / max(slope, 1e-6));
  return normalize(abs(det) * n - g);
}
`;
