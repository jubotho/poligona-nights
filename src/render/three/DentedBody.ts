import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_PARTS } from '../../data/carParts';
import type { Dent } from '../../entities/Vehicle';
import { PART, partState } from '../../systems/CarParts';
import { carSurface, isCarSurface, pieceMaterial } from './carLook';
import { inRegion, PART_SHAPES } from './carPartShapes';
import type { PartShape } from './carPartShapes';
import { cutSoup } from './cut';
import type { Region } from './cut';
import { PRESS_NOW } from './DentPresser';
import type { Presser } from './DentPresser';
import { pressRough } from './dentPress';
import { DentField } from './dentShape';
import type { DentFit } from './dentShape';
import type { Run, Tagged } from './mergeStatic';
import { BOX } from './parts';
import { refine, weld } from './refine';
import type { Soup, Welded } from './refine';
import { parseColor } from './util';
import type { FeatureCtx } from './vehicleModel';

/** A mesh is made no finer than this many times its triangles as built (at least `MIN_TRIS`): a badly dented car stays cheap. */
const BUDGET = 4;
const MIN_TRIS = 1500;
/** A region nothing is in: a part that is only the meshes built for it. */
const NOWHERE: Region = [[0, 0, 0, 1]];

/** A triangle soup ready to be dented: as it is, welded, and the box it fills. */
interface Stock {
  raw: Soup;
  soup: Welded;
  geo: THREE.BufferGeometry;
  min: THREE.Vector3;
  max: THREE.Vector3;
}

/** One static mesh of the car: its body (paint, trim, chrome and glass in one), or a part drawn on its own. */
interface Panel extends Stock {
  mesh: THREE.Mesh;
  /** How many numbers a corner has, by attribute. */
  sizes: Map<string, number>;
  /** The triangles never cut (1; glass: a door takes none of the windows with it); null: none of them. */
  fixed: Uint8Array | null;
  /** The named parts merged into it, which of them each triangle is (-1: none) and where each one's middle is. */
  tags: Tagged[];
  tagOf: Int16Array | null;
  middles: THREE.Vector3[];
  /** What is left of it with the parts that hang or are gone cut out (null: all of it). */
  cut: Stock | null;
  /** What it shows now, when dented. */
  shown: THREE.BufferGeometry | null;
  /** The stock that is shown (itself or its `cut`), pressed or not; null: nothing yet. */
  of: Stock | null;
  /** Its asks to be pressed, counted, and the last of them that what is shown answers. */
  asked: number;
  settled: number;
  /** What it adds to `stats`: its vertices, the points of it that moved, the most one did. */
  counted: number;
  moved: number;
  most: number;
}

/** A part cut out of the body: its own soup (position, normal, colour), in the car's frame. */
interface Piece extends Stock {
  centre: THREE.Vector3;
}

/** A part that has just come off, for the road to take (`Debris3D`): its shape about its own middle, and where that was on the car. */
export interface Shed {
  geometry: THREE.BufferGeometry;
  /** In the car's frame (model metres), as it hung. */
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** Which way it is thrown, in the car's frame. */
  out: THREE.Vector3;
  /** Half its size along its own axes. */
  half: THREE.Vector3;
}

/** What the parts of a body need: where things are on it, which way its bumpers let go. */
export interface PartsFit {
  fit: FeatureCtx;
  flip: number;
}

/**
 * The damage of one car, shown on its body: the dents pressed in, the parts a crash
 * knocked loose or off cut out. Made at the car's first damage: until then a car costs
 * nothing more. Every static mesh of the car (the merged meshes of `mergeStatic`) keeps
 * its shape as built; whenever the car's damage changes (`Vehicle.dentRev`, never every
 * frame) the parts that hang or are gone are cut out of the meshes they are in (`cut.ts`,
 * `carPartShapes.ts`: only when the parts changed), and what a dent reaches is made finer
 * round it (`refine.ts`), pressed (`dentShape.ts`) and shown in its place, the same mesh,
 * so the draw calls stay as they were. That pressing is most of what a crash costs, and
 * it is asked of a `Presser`: in the game the dents' worker, so the page does not wait for
 * it. Until the pressed mesh comes the body shows what it showed, or, when a part has just
 * gone from it, itself pressed roughly as it is. The loose parts hang on the car, all of them one
 * mesh with a few boxes of what was behind a part (one draw call more for a damaged car);
 * a part just gone is handed to the road (`Shed`); the body is then drawn from both
 * sides, dark inside (`carSurface`'s other side). Parts drawn in
 * batches (wheels, lamps, plates) keep their shape: lamps and plates are moved with the
 * metal they sit on, and go with the part they are on.
 */
export class DentedBody {
  private readonly panels: Panel[] = [];
  /** Parts moved whole: where they were built, how they were turned, and the corners of their box there. */
  private readonly rigid: { o: THREE.Object3D; at: THREE.Vector3; turn: THREE.Quaternion; corners: THREE.Vector3[] }[] = [];
  private readonly fit: DentFit;
  private readonly group: THREE.Object3D;
  /** The shape of each part of `CAR_PARTS` on this body (null: it has none), worked out when first needed. */
  private shapes: (PartShape | null)[] | null = null;
  /** The parts as they were last cut out (`Vehicle.parts`, only those this body has). */
  private cutMask = 0;
  private readonly pieces = new Map<number, Piece>();
  /** What is seen behind the parts that hang or are gone, as one soup. */
  private decor: THREE.BufferGeometry | null = null;
  /** The loose parts as they hang, and `decor`: one mesh. */
  private hung: THREE.Mesh | null = null;
  /** What the last damage cost: vertices drawn by the dented meshes (and as built), how many points moved, the most one moved (m), the time it took the page (ms), parts hanging and gone. */
  readonly stats = { vertices: 0, base: 0, moved: 0, most: 0, ms: 0, loose: 0, gone: 0 };
  /** The car is gone: a pressed mesh that comes now is nobody's. */
  private gone = false;
  /** The most a point of a loose part moved, at the last `show` (the panels keep their own). */
  private loosest = 0;

  /** `skip`: meshes left as they are; `rigid`: ones that keep their shape and are moved whole; `parts`: without it nothing is ever cut off. */
  constructor(
    group: THREE.Object3D,
    skip: ReadonlySet<THREE.Object3D>,
    rigid: readonly THREE.Object3D[],
    fit: Omit<DentFit, 'floor'>,
    private readonly parts: PartsFit | null = null,
    /** Who presses the body's meshes; by default the page itself, at once. */
    private readonly presser: Presser = PRESS_NOW,
  ) {
    this.group = group;
    let floor = Infinity;
    for (const child of group.children) {
      const m = child as THREE.Mesh;
      if (!m.isMesh || skip.has(m) || m.userData.batch || Array.isArray(m.material) || m.children.length > 0) continue;
      let base = m.geometry;
      if (!base.userData.merged) {
        // a mesh drawn on its own shares its shape with other cars: this car gets its own copy
        m.updateMatrix();
        base = (base.index ? base.toNonIndexed() : base.clone()).applyMatrix4(m.matrix);
        base.userData.merged = true;
        if (typeof m.userData.part === 'string') base.userData.tagged = [{ part: m.userData.part, start: 0, count: base.getAttribute('position').count / 3 }];
        m.position.set(0, 0, 0);
        m.rotation.set(0, 0, 0);
        m.scale.set(1, 1, 1);
        m.geometry = base;
      }
      if (base.index) continue;
      const raw: Soup = new Map();
      const attrs = Object.entries(base.attributes) as [string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute][];
      // only plain numbers can be cut in between: a mesh with anything else keeps its shape
      if (attrs.some(([, a]) => 'isInterleavedBufferAttribute' in a || a.normalized || !(a.array instanceof Float32Array))) continue;
      for (const [name, a] of attrs) raw.set(name, { array: a.array, size: a.itemSize });
      if (raw.get('position')?.size !== 3) continue;
      const stock = stockOf(raw, base);
      floor = Math.min(floor, stock.min.y);
      const tags = (base.userData.tagged as Tagged[] | undefined) ?? [];
      const pos = raw.get('position')!.array;
      // what is never cut: the glass merged into a body, or all of a mesh of glass
      const runs: Run[] = (m.material as THREE.Material).userData.uncut ? [{ start: 0, count: pos.length / 9 }] : ((base.userData.uncut as Run[] | undefined) ?? []);
      let fixed: Uint8Array | null = null;
      if (runs.length) {
        fixed = new Uint8Array(pos.length / 9);
        for (const r of runs) fixed.fill(1, r.start, r.start + r.count);
      }
      let tagOf: Int16Array | null = null;
      const middles: THREE.Vector3[] = [];
      if (tags.length) {
        tagOf = new Int16Array(pos.length / 9).fill(-1);
        tags.forEach((t, k) => {
          const box = new THREE.Box3();
          const p = new THREE.Vector3();
          for (let i = t.start; i < t.start + t.count; i++) {
            tagOf![i] = k;
            for (let c = 0; c < 3; c++) box.expandByPoint(p.set(pos[(i * 3 + c) * 3]!, pos[(i * 3 + c) * 3 + 1]!, pos[(i * 3 + c) * 3 + 2]!));
          }
          middles.push(box.getCenter(new THREE.Vector3()));
        });
      }
      this.panels.push({
        ...stock, mesh: m, sizes: new Map([...raw].map(([name, a]) => [name, a.size])),
        fixed, tags, tagOf, middles, cut: null, shown: null, of: null, asked: 0, settled: 0, counted: 0, moved: 0, most: 0,
      });
    }
    for (const o of rigid) {
      const g = (o as THREE.Mesh).geometry;
      g.computeBoundingBox();
      const b = g.boundingBox!;
      o.updateMatrix();
      const corners: THREE.Vector3[] = [];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) corners.push(new THREE.Vector3(x, y, z).applyMatrix4(o.matrix));
      this.rigid.push({ o, at: o.position.clone(), turn: o.quaternion.clone(), corners });
    }
    this.fit = { ...fit, floor: Number.isFinite(floor) ? floor : 0 };
  }

  /**
   * Shows these dents and these parts loose or gone (`Vehicle.parts`; none of either: the
   * body as built). Returns the parts that have gone since it was last shown, for the
   * road, when `shed` (a car first seen with a part gone drops nothing).
   */
  show(dents: readonly Dent[], parts = 0, shed = false): Shed[] {
    const t0 = performance.now();
    const field = dents.length ? new DentField(dents, this.fit) : null;
    const s = this.stats;
    s.vertices = s.base = s.moved = s.most = s.loose = s.gone = 0;
    this.loosest = 0;
    const active = this.active(parts);
    let mask = 0;
    for (const [i, state] of active) mask |= state << (i * 2);
    const was = this.cutMask;
    if (mask !== was) this.recut(active, mask);

    for (const p of this.panels) {
      const stock = p.cut ?? p;
      const count = stock.geo.getAttribute('position').count;
      p.mesh.visible = count > 0;
      p.counted = p.moved = p.most = 0;
      s.base += p.geo.getAttribute('position').count;
      const job = ++p.asked;
      if (!field || !count || !field.touches(stock.min, stock.max)) {
        // no dent reaches it: as it is, and an answer still on its way is too late
        p.settled = job;
        this.put(p, stock, null);
        continue;
      }
      let told = false;
      this.presser.press(p, stock.soup, dents, this.fit, Math.max(MIN_TRIS, (BUDGET * count) / 3), (done) => {
        told = true;
        // late: the car is gone, a part has gone from this mesh since, or it shows newer damage already
        if (this.gone || (p.cut ?? p) !== stock || job <= p.settled) return;
        p.settled = job;
        this.put(p, stock, done.attrs);
        // counted once, whichever of its answers this is
        s.moved += done.moved - p.moved;
        p.moved = done.moved;
        p.most = done.most;
        s.most = this.panels.reduce((most, q) => Math.max(most, q.most), this.loosest);
      });
      if (told) continue;
      // the pressed mesh comes later. Till then: what it showed, if that is this stock pressed (its older dents);
      // else (the first dent, a part just gone) the stock pressed roughly as it is
      if (p.of === stock && p.shown) this.put(p, stock, undefined);
      else this.put(p, stock, pressRough(stock.soup, dents, this.fit).attrs);
    }

    // the parts themselves: the loose ones hang on the car, all of them and what is seen
    // behind a part one mesh (one draw call more for a damaged car); one just gone is the road's
    const out: Shed[] = [];
    const q = new THREE.Quaternion();
    const hung: THREE.BufferGeometry[] = [];
    if (this.hung) {
      this.group.remove(this.hung);
      this.hung.geometry.dispose();
      this.hung = null;
    }
    for (const [i, piece] of this.pieces) {
      const state = active.get(i)!;
      const shape = this.shapes![i]!;
      const gone = state === PART.gone;
      if (gone) s.gone++;
      else s.loose++;
      const loose = partState(was, i) === PART.loose;
      if (gone && !(shed && partState(was, i) !== PART.gone)) continue;
      const fine = field ? this.pressed(piece, field) : null;
      const g = new THREE.BufferGeometry();
      for (const [name, a] of fine ?? [...piece.raw].map(([name, a]) => [name, Float32Array.from(a.array)] as const)) g.setAttribute(name, new THREE.BufferAttribute(a, 3));
      // as it hangs: turned about its pivot (one knocked straight off was never turned)
      const l = shape.loose;
      const pivot = new THREE.Vector3(...l.pivot);
      q.setFromAxisAngle(new THREE.Vector3(...l.axis).normalize(), gone && !loose ? 0 : l.angle);
      if (gone) {
        // about its own middle, for the road to turn it
        g.translate(-piece.centre.x, -piece.centre.y, -piece.centre.z);
        g.computeBoundingSphere();
        const position = piece.centre.clone().sub(pivot).applyQuaternion(q).add(pivot);
        out.push({ geometry: g, position, quaternion: q.clone(), out: new THREE.Vector3(...shape.out), half: piece.max.clone().sub(piece.min).multiplyScalar(0.5) });
        continue;
      }
      hung.push(g.translate(-pivot.x, -pivot.y, -pivot.z).applyQuaternion(q).translate(pivot.x, pivot.y, pivot.z));
    }
    if (hung.length || this.decor) {
      const all = this.decor ? [...hung, this.decor] : hung;
      this.hung = new THREE.Mesh(mergeGeometries(all, false), pieceMaterial());
      this.hung.geometry.computeBoundingSphere();
      this.group.add(this.hung);
      s.vertices += this.hung.geometry.getAttribute('position').count;
      for (const g of hung) g.dispose();
    }

    // lamps and plates keep their shape and go with the metal under them, as far as the
    // least pushed of their corners went: never into the dent, at worst a little proud of
    // it; one on a part hangs with it and is gone with it
    for (const r of this.rigid) {
      r.o.position.copy(r.at);
      r.o.quaternion.copy(r.turn);
      r.o.userData.off = false;
      if (field) {
        let best: { x: number; y: number; z: number } | null = null,
          least = Infinity;
        for (const c of [r.at, ...r.corners]) {
          const m = field.move(c.x, c.y, c.z);
          const len = Math.hypot(m.x, m.y, m.z);
          if (len < least) {
            least = len;
            best = { x: m.x, y: m.y, z: m.z };
          }
        }
        r.o.position.x += best!.x;
        r.o.position.y += best!.y;
        r.o.position.z += best!.z;
      }
      for (const [i, state] of active) {
        const shape = this.shapes![i]!;
        if (!shape.region || !inRegion(shape.region, r.at.x, r.at.y, r.at.z)) continue;
        if (state === PART.gone) r.o.userData.off = true;
        else {
          const pivot = new THREE.Vector3(...shape.loose.pivot);
          q.setFromAxisAngle(new THREE.Vector3(...shape.loose.axis).normalize(), shape.loose.angle);
          r.o.position.sub(pivot).applyQuaternion(q).add(pivot);
          r.o.quaternion.premultiply(q);
        }
        break;
      }
    }
    s.ms = performance.now() - t0;
    return out;
  }

  /** The parts of this body that hang or are gone: their place in `CAR_PARTS.parts` and their state. */
  private active(parts: number): Map<number, number> {
    const out = new Map<number, number>();
    if (!parts || !this.parts) return out;
    const { fit, flip } = this.parts;
    this.shapes ??= CAR_PARTS.parts.map((p) => PART_SHAPES[p.id]?.(fit, flip) ?? null);
    this.shapes.forEach((shape, i) => {
      const state = partState(parts, i);
      if (shape && (state === PART.loose || state === PART.gone)) out.set(i, state);
    });
    return out;
  }

  /** Cuts the parts that hang or are gone out of the meshes they are in, and makes the pieces of them. */
  private recut(active: Map<number, number>, mask: number): void {
    const idx = [...active.keys()];
    const regions = idx.map((i) => this.shapes![i]!.region ?? NOWHERE);
    const rows: { position: number[]; normal: number[]; color: number[] }[] = idx.map(() => ({ position: [], normal: [], color: [] }));
    for (const p of this.panels) {
      if (p.cut) this.presser.forget(p.cut.soup);
      p.cut?.geo.dispose();
      p.cut = null;
      if (!idx.length || (p.fixed && !p.fixed.includes(0))) continue;
      // a named part goes whole: with a part that is gone if its middle is on it (it left
      // with that one, and never comes back), else as its own part when that hangs or is
      // gone, else with the hanging part its middle is on
      const routes = p.tags.map((tag, k) => {
        const c = p.middles[k]!;
        const on = regions.findIndex((r) => inRegion(r, c.x, c.y, c.z));
        if (on >= 0 && active.get(idx[on]!) === PART.gone) return on;
        const own = idx.findIndex((i) => CAR_PARTS.parts[i]!.id === tag.part);
        return own >= 0 ? own : on;
      });
      const { fixed, tagOf } = p;
      const whole =
        fixed || tagOf ? (t: number): number | undefined => (fixed?.[t] ? -1 : tagOf && tagOf[t]! >= 0 ? routes[tagOf[t]!] : undefined) : undefined;
      const { rest, inside } = cutSoup(p.raw, regions, whole);
      if (inside.every((part) => !part.get('position')!.array.length)) continue;
      p.cut = stockOf(rest, geoOf(rest));
      const m = (p.mesh.material as THREE.MeshStandardMaterial).color;
      inside.forEach((part, j) => {
        const pos = part.get('position')!.array,
          nor = part.get('normal')?.array,
          col = part.get('color')?.array;
        const row = rows[j]!;
        for (let i = 0; i < pos.length; i += 3) {
          row.position.push(pos[i]!, pos[i + 1]!, pos[i + 2]!);
          if (nor) row.normal.push(nor[i]!, nor[i + 1]!, nor[i + 2]!);
          else row.normal.push(0, 1, 0);
          if (col) row.color.push(col[i]!, col[i + 1]!, col[i + 2]!);
          else row.color.push(m.r, m.g, m.b);
        }
      });
    }
    for (const piece of this.pieces.values()) piece.geo.dispose();
    this.pieces.clear();
    idx.forEach((i, j) => {
      const row = rows[j]!;
      if (!row.position.length) return;
      const raw: Soup = new Map([
        ['position', { array: Float32Array.from(row.position), size: 3 }],
        ['normal', { array: Float32Array.from(row.normal), size: 3 }],
        ['color', { array: Float32Array.from(row.color), size: 3 }],
      ]);
      const stock = stockOf(raw, geoOf(raw));
      this.pieces.set(i, { ...stock, centre: stock.min.clone().add(stock.max).multiplyScalar(0.5) });
    });
    // what was behind them (boxes, each its own colour), and the body drawn from both
    // sides: its inside is seen now
    this.decor?.dispose();
    this.decor = null;
    const boxes: THREE.BufferGeometry[] = [];
    for (const i of this.pieces.keys()) {
      for (const d of this.shapes![i]!.decor) {
        const g = BOX.toNonIndexed().scale(...d.size).translate(...d.at);
        g.deleteAttribute('uv');
        const c = parseColor(d.color);
        const n = g.getAttribute('position').count;
        const rgb = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) rgb.set([c.r, c.g, c.b], k * 3);
        g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
        boxes.push(g);
      }
    }
    if (boxes.length) {
      this.decor = mergeGeometries(boxes, false);
      for (const g of boxes) g.dispose();
    }
    for (const p of this.panels) if (isCarSurface(p.mesh.material)) p.mesh.material = carSurface(this.pieces.size > 0);
    this.cutMask = mask;
  }

  /**
   * Shows a panel's stock: pressed (`attrs`), as it is (null), or what it shows already
   * (undefined: only counted).
   */
  private put(p: Panel, stock: Stock, attrs: Map<string, Float32Array> | null | undefined): void {
    if (attrs !== undefined) {
      p.shown?.dispose();
      p.shown = null;
      p.of = stock;
      if (attrs) {
        const g = new THREE.BufferGeometry();
        for (const [name, array] of attrs) g.setAttribute(name, new THREE.BufferAttribute(array, p.sizes.get(name)!));
        g.userData.merged = true;
        g.computeBoundingSphere();
        p.shown = g;
      }
      p.mesh.geometry = p.shown ?? stock.geo;
    }
    const n = p.mesh.geometry.getAttribute('position').count;
    this.stats.vertices += n - p.counted;
    p.counted = n;
  }

  /** A stock made finer round the dents and pressed: its attributes, or null when no dent reaches it. */
  private pressed(stock: Stock, field: DentField): Map<string, Float32Array> | null {
    if (!field.touches(stock.min, stock.max)) return null;
    const count = stock.geo.getAttribute('position').count;
    const fine = refine(stock.soup, (ax, ay, az, bx, by, bz) => field.split(ax, ay, az, bx, by, bz), Math.max(MIN_TRIS, (BUDGET * count) / 3));
    const done = field.press(fine);
    if (!done.moved) return null;
    this.stats.moved += done.moved;
    this.loosest = Math.max(this.loosest, done.most);
    this.stats.most = Math.max(this.stats.most, done.most);
    return fine.attrs;
  }

  /** The car is gone: its shapes go with it. */
  dispose(): void {
    this.gone = true;
    for (const p of this.panels) {
      this.presser.forget(p.soup);
      if (p.cut) this.presser.forget(p.cut.soup);
      p.shown?.dispose();
      p.cut?.geo.dispose();
      p.geo.dispose();
    }
    for (const piece of this.pieces.values()) piece.geo.dispose();
    this.decor?.dispose();
    this.hung?.geometry.dispose();
  }
}

/** A geometry of a soup's attributes (its own: free it). */
function geoOf(soup: Soup): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of soup) g.setAttribute(name, new THREE.BufferAttribute(a.array as Float32Array, a.size));
  g.userData.merged = true;
  return g;
}

function stockOf(raw: Soup, geo: THREE.BufferGeometry): Stock {
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const box = geo.boundingBox!;
  return { raw, soup: weld(raw), geo, min: box.min.clone(), max: box.max.clone() };
}
