import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_PARTS } from '../../data/carParts';
import type { Dent } from '../../entities/Vehicle';
import { PART, partState } from '../../systems/CarParts';
import { carSurface, isCarSurface, pieceMaterial } from './carLook';
import { inRegion, PART_SHAPES } from './carPartShapes';
import type { PartShape } from './carPartShapes';
import type { Region } from './cut';
import { PRESS_NOW } from './DentPresser';
import type { Presser } from './DentPresser';
import { pressRough } from './dentPress';
import { DentField } from './dentShape';
import type { DentFit } from './dentShape';
import type { Run, Tagged } from './mergeStatic';
import { CUT } from './partCut';
import type { CutPanel, PartCut } from './partCut';
import { BOX } from './parts';
import { weld } from './refine';
import type { Soup, Welded } from './refine';
import { parseColor } from './util';
import type { FeatureCtx } from './vehicleModel';

/** A mesh is made no finer than this many times its triangles as built (at least `MIN_TRIS`): a badly dented car stays cheap. */
const BUDGET = 4;
const MIN_TRIS = 1500;
/** A region nothing is in: a part that is only the meshes built for it. */
const NOWHERE: Region = [[0, 0, 0, 1]];

/** A triangle soup ready to be dented: as it is, welded once a dent reaches it (`welded`), and the box it fills. */
interface Stock {
  raw: Soup;
  /** null: no dent has reached it yet. Most of what a crash cuts is never pressed, and welding it cost a third of the cut. */
  soup: Welded | null;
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
  /** What it shows while it hangs: itself pressed (null: as it is). */
  shown: Map<string, Float32Array> | null;
  /** Whether `shown` answers any ask yet: a piece just cut out shows nothing of its own. */
  told: boolean;
  /** Its asks to be pressed, as a panel's. */
  asked: number;
  settled: number;
  moved: number;
  most: number;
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
 * gone from it, itself pressed roughly as it is. The cutting is asked of the presser too
 * (`partCut.ts`): a blast cuts every part out of a body at once, and that held its frame
 * up several times longer than any dent. Until the cut comes the body shows the parts it
 * showed, so a part leaves the car a few frames after its knock (`late` is then told what
 * fell), and the body is `busy`. The loose parts hang on the car, all of them one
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
  /** The parts as they are cut out now (`Vehicle.parts`, only those this body has), and the state of each. */
  private cutMask = 0;
  private cutOut = new Map<number, number>();
  /** The parts as they were last asked to be shown: what the next cut is of. */
  private wanted = 0;
  private wantedOut = new Map<number, number>();
  /** The cut that is on its way (its parts; -1: none): one at a time, and the newest wanted is asked when it comes. */
  private cutting = -1;
  /** The parts that went while the car was near and are not the road's yet: their pieces are not cut out. */
  private readonly toShed = new Set<number>();
  /** The parts that hung before the last cut: one of them that goes falls from where it hung. */
  private hungBefore = new Set<number>();
  /** The dents last asked to be shown. */
  private dents: Dent[] = [];
  private readonly pieces = new Map<number, Piece>();
  /** What is seen behind the parts that hang or are gone, as one soup. */
  private decor: THREE.BufferGeometry | null = null;
  /** The loose parts as they hang, and `decor`: one mesh, and the vertices of it that `stats` counts. */
  private hung: THREE.Mesh | null = null;
  private hungCounted = 0;
  /** What the last damage cost: vertices drawn by the dented meshes (and as built), how many points moved, the most one moved (m), the time it took the page (ms), parts hanging and gone. */
  readonly stats = { vertices: 0, base: 0, moved: 0, most: 0, ms: 0, loose: 0, gone: 0 };
  /** The car is gone: a pressed mesh that comes now is nobody's. */
  private gone = false;
  /** The most a point of a part just gone moved, at the last `show` (the panels and the hanging parts keep their own). */
  private loosest = 0;

  /**
   * `skip`: meshes left as they are; `rigid`: ones that keep their shape and are moved whole; `parts`: without it
   * nothing is ever cut off; `late`: told whenever the body changes its meshes outside a `show` (a cut or a hanging
   * part's pressed shape that came later), with what fell then: the lamps and plates on a part have moved with it, and
   * a mesh may be new.
   */
  constructor(
    group: THREE.Object3D,
    skip: ReadonlySet<THREE.Object3D>,
    rigid: readonly THREE.Object3D[],
    fit: Omit<DentFit, 'floor'>,
    private readonly parts: PartsFit | null = null,
    /** Who presses the body's meshes and cuts its parts out; by default the page itself, at once. */
    private readonly presser: Presser = PRESS_NOW,
    private readonly late: (fell: Shed[]) => void = () => {},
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

  /** A cut is on its way: the body shows parts it no longer has, and what fell from it is not on the road yet. */
  get busy(): boolean {
    return this.cutting >= 0;
  }

  /**
   * Shows these dents and these parts loose or gone (`Vehicle.parts`; none of either: the
   * body as built). Returns the parts that have gone since it was last shown, for the
   * road, when `shed` (a car first seen with a part gone drops nothing); where the cut
   * comes later, `late` is told them then.
   */
  show(dents: readonly Dent[], parts = 0, shed = false): Shed[] {
    const t0 = performance.now();
    const active = this.active(parts);
    let mask = 0;
    for (const [i, state] of active) {
      mask |= state << (i * 2);
      if (shed && state === PART.gone && partState(this.wanted, i) !== PART.gone) this.toShed.add(i);
    }
    // one that is back on the car (a repair) falls no more
    for (const i of this.toShed) if (active.get(i) !== PART.gone) this.toShed.delete(i);
    this.wanted = mask;
    this.wantedOut = active;
    this.dents = dents.map((d) => ({ ...d }));
    if (mask !== this.cutMask) this.recut();
    const out = this.lay();
    this.stats.ms = performance.now() - t0;
    return out;
  }

  /**
   * The dents and the parts as they are cut out now, shown: the panels pressed, the loose
   * parts hung, the lamps and plates moved. Returns the parts that are the road's from now.
   */
  private lay(): Shed[] {
    const dents = this.dents;
    const field = dents.length ? new DentField(dents, this.fit) : null;
    const s = this.stats;
    s.vertices = s.base = s.moved = s.most = s.loose = s.gone = 0;
    this.loosest = 0;
    this.hungCounted = 0;
    const active = this.cutOut;
    // while a cut is on its way what is shown is about to be replaced: pressed roughly, and finer when the cut has come
    const wait = this.cutting >= 0;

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
      if (!wait) this.presser.press(p, welded(stock), dents, this.fit, Math.max(MIN_TRIS, (BUDGET * count) / 3), (done) => {
        told = true;
        // late: the car is gone, a part has gone from this mesh since, or it shows newer damage already
        if (this.gone || (p.cut ?? p) !== stock || job <= p.settled) return;
        p.settled = job;
        this.put(p, stock, done.attrs);
        // counted once, whichever of its answers this is
        s.moved += done.moved - p.moved;
        p.moved = done.moved;
        p.most = done.most;
        s.most = this.most();
      });
      if (told) continue;
      // the pressed mesh comes later. Till then: what it showed, if that is this stock pressed (its older dents);
      // else (the first dent, a part just gone) the stock pressed roughly as it is
      if (p.of === stock && p.shown) this.put(p, stock, undefined);
      else this.put(p, stock, pressRough(welded(stock), dents, this.fit).attrs);
    }

    // the parts themselves: one just gone is the road's, pressed roughly as it is (it is seen tumbling, then lying
    // flat); the loose ones hang on the car, pressed as the panels are
    const out: Shed[] = [];
    const q = new THREE.Quaternion();
    for (const [i, piece] of this.pieces) {
      const state = active.get(i)!;
      const shape = this.shapes![i]!;
      piece.moved = piece.most = 0;
      const job = ++piece.asked;
      const touched = !!field && field.touches(piece.min, piece.max);
      if (state === PART.gone) {
        s.gone++;
        piece.settled = job;
        if (!this.toShed.delete(i)) continue;
        const rough = touched ? pressRough(welded(piece), dents, this.fit) : null;
        if (rough?.moved) {
          s.moved += rough.moved;
          this.loosest = Math.max(this.loosest, rough.most);
          s.most = Math.max(s.most, rough.most);
        }
        const g = pieceGeo(piece, rough?.attrs ?? null);
        // as it hung: turned about its pivot (one knocked straight off was never turned)
        const l = shape.loose;
        const pivot = new THREE.Vector3(...l.pivot);
        q.setFromAxisAngle(new THREE.Vector3(...l.axis).normalize(), this.hungBefore.has(i) ? l.angle : 0);
        // about its own middle, for the road to turn it
        g.translate(-piece.centre.x, -piece.centre.y, -piece.centre.z);
        g.computeBoundingSphere();
        const position = piece.centre.clone().sub(pivot).applyQuaternion(q).add(pivot);
        out.push({ geometry: g, position, quaternion: q.clone(), out: new THREE.Vector3(...shape.out), half: piece.max.clone().sub(piece.min).multiplyScalar(0.5) });
        continue;
      }
      s.loose++;
      if (!touched) {
        piece.settled = job;
        piece.shown = null;
        piece.told = true;
        continue;
      }
      let told = false,
        waited = false;
      if (!wait) this.presser.press(piece, welded(piece), dents, this.fit, Math.max(MIN_TRIS, (BUDGET * piece.geo.getAttribute('position').count) / 3), (done) => {
        told = true;
        // late: the car is gone, the parts were cut again since, or it shows newer damage already
        if (this.gone || this.pieces.get(i) !== piece || job <= piece.settled) return;
        piece.settled = job;
        piece.shown = done.attrs;
        piece.told = true;
        s.moved += done.moved - piece.moved;
        piece.moved = done.moved;
        piece.most = done.most;
        s.most = this.most();
        // it hangs already, as it was: hung again as it is now, a mesh the view has not seen
        if (waited) {
          this.hang();
          this.late([]);
        }
      });
      waited = true;
      if (told) continue;
      // till its pressed shape comes: what it showed, or (just cut out) itself pressed roughly
      if (!piece.told) piece.shown = pressRough(welded(piece), dents, this.fit).attrs;
    }
    this.hang();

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
    return out;
  }

  /** The loose parts as they are shown now, hung on the car, all of them and what is seen behind a part one mesh (one draw call more for a damaged car). */
  private hang(): void {
    if (this.hung) {
      this.group.remove(this.hung);
      this.hung.geometry.dispose();
      this.hung = null;
    }
    const q = new THREE.Quaternion();
    const hung: THREE.BufferGeometry[] = [];
    for (const [i, piece] of this.pieces) {
      if (this.cutOut.get(i) !== PART.loose) continue;
      const l = this.shapes![i]!.loose;
      const pivot = new THREE.Vector3(...l.pivot);
      q.setFromAxisAngle(new THREE.Vector3(...l.axis).normalize(), l.angle);
      hung.push(pieceGeo(piece, piece.shown).translate(-pivot.x, -pivot.y, -pivot.z).applyQuaternion(q).translate(pivot.x, pivot.y, pivot.z));
    }
    let n = 0;
    if (hung.length || this.decor) {
      const all = this.decor ? [...hung, this.decor] : hung;
      this.hung = new THREE.Mesh(mergeGeometries(all, false), pieceMaterial());
      this.hung.geometry.computeBoundingSphere();
      this.group.add(this.hung);
      n = this.hung.geometry.getAttribute('position').count;
      for (const g of hung) g.dispose();
    }
    this.stats.vertices += n - this.hungCounted;
    this.hungCounted = n;
  }

  /** The most any point of the body moved, as it is shown now. */
  private most(): number {
    let most = this.loosest;
    for (const p of this.panels) most = Math.max(most, p.most);
    for (const piece of this.pieces.values()) most = Math.max(most, piece.most);
    return most;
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

  /**
   * Has the parts that are wanted loose or gone cut out of the meshes they are in: asked of
   * the presser, and taken (`fit`) at once where it answers at once, else when its answer
   * comes, with the body shown again and `late` told what fell. One cut is asked at a time.
   */
  private recut(): void {
    if (this.cutting >= 0) return;
    const mask = this.wanted,
      active = this.wantedOut;
    const idx = [...active.keys()];
    // nothing hangs or is gone (a repair): as built, and nothing to wait for
    if (!idx.length) return this.take(mask, active, idx, [], { rests: [], pieces: [] });
    const regions = idx.map((i) => this.shapes![i]!.region ?? NOWHERE);
    const panels = this.panels.filter((p) => !(p.fixed && !p.fixed.includes(0)));
    const asks = panels.map((p): CutPanel => {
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
      let whole: Int16Array | null = null;
      if (fixed || tagOf) {
        whole = new Int16Array(p.geo.getAttribute('position').count / 3).fill(CUT);
        for (let t = 0; t < whole.length; t++) {
          if (fixed?.[t]) whole[t] = -1;
          else if (tagOf && tagOf[t]! >= 0) whole[t] = routes[tagOf[t]!]!;
        }
      }
      const m = (p.mesh.material as THREE.MeshStandardMaterial).color;
      return { raw: p.raw, whole, tint: [m.r, m.g, m.b] };
    });
    this.cutting = mask;
    let waited = false;
    this.presser.cut(asks, regions, (done) => {
      this.cutting = -1;
      if (this.gone) return;
      // a cut that is no longer the one wanted is dropped, and the newest is asked
      if (mask === this.wanted) this.take(mask, active, idx, panels, done);
      else if (this.wanted !== this.cutMask) this.recut();
      // Shown again unless another cut is on its way now (its answer shows it): also when nothing was taken, for the
      // dents that came meanwhile were only pressed roughly
      if (waited && this.cutting < 0) this.late(this.lay());
    });
    waited = true;
  }

  /** Takes a cut: what is left of each panel, the pieces of the parts, what is seen behind them. */
  private take(mask: number, active: Map<number, number>, idx: number[], panels: Panel[], done: PartCut): void {
    for (const p of this.panels) {
      if (p.cut?.soup) this.presser.forget(p.cut.soup);
      p.cut?.geo.dispose();
      p.cut = null;
    }
    panels.forEach((p, k) => {
      const rest = done.rests[k];
      if (rest) p.cut = stockOf(rest, geoOf(rest));
    });
    this.hungBefore = new Set([...this.cutOut].filter(([, state]) => state === PART.loose).map(([i]) => i));
    for (const piece of this.pieces.values()) {
      if (piece.soup) this.presser.forget(piece.soup);
      piece.geo.dispose();
    }
    this.pieces.clear();
    idx.forEach((i, j) => {
      const raw = done.pieces[j];
      if (!raw) return;
      const stock = stockOf(raw, geoOf(raw));
      this.pieces.set(i, { ...stock, centre: stock.min.clone().add(stock.max).multiplyScalar(0.5), shown: null, told: false, asked: 0, settled: 0, moved: 0, most: 0 });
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
    this.cutOut = active;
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

  /** The car is gone: its shapes go with it. */
  dispose(): void {
    this.gone = true;
    for (const p of this.panels) {
      if (p.soup) this.presser.forget(p.soup);
      if (p.cut?.soup) this.presser.forget(p.cut.soup);
      this.presser.drop(p.raw);
      p.shown?.dispose();
      p.cut?.geo.dispose();
      p.geo.dispose();
    }
    for (const piece of this.pieces.values()) {
      if (piece.soup) this.presser.forget(piece.soup);
      piece.geo.dispose();
    }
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
  return { raw, soup: null, geo, min: box.min.clone(), max: box.max.clone() };
}

/** A piece's shape as a geometry of its own, to turn and move: a copy of `attrs` (itself pressed), or of it as it is. A piece is hung again and again, each time from what it is. */
function pieceGeo(piece: Piece, attrs: Map<string, Float32Array> | null): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of attrs ?? [...piece.raw].map(([name, a]) => [name, a.array] as const)) g.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(a), 3));
  return g;
}

/** A stock's welded soup, made when it is first pressed. */
function welded(stock: Stock): Welded {
  return (stock.soup ??= weld(stock.raw));
}
