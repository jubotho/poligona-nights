// Car parts: what a crash knocks loose and off a car, as one number on the car (the
// game), on the line with the dents (the shared world) and cut out of its body (the
// view). Looks only: nothing here changes how a car drives or the damage it takes.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { CAR_PARTS } from '../src/data/carParts';
import { VEHICLE_BY_ID, VEHICLES } from '../src/data/vehicles';
import { Vehicle } from '../src/entities/Vehicle';
import { readDents, writeDents } from '../src/net/dentRow';
import { carSurface, glassMaterial, paintMaterial, trimMaterial } from '../src/render/three/carLook';
import { PART_SHAPES } from '../src/render/three/carPartShapes';
import { cutSoup } from '../src/render/three/cut';
import type { Region } from '../src/render/three/cut';
import { DentedBody } from '../src/render/three/DentedBody';
import type { Shed } from '../src/render/three/DentedBody';
import type { Presser } from '../src/render/three/DentPresser';
import { press } from '../src/render/three/dentPress';
import { cutParts } from '../src/render/three/partCut';
import { mergeStatic } from '../src/render/three/mergeStatic';
import type { Soup } from '../src/render/three/refine';
import type { FeatureCtx } from '../src/render/three/vehicleModel';
import { blowParts, clearParts, knockParts, PART, partsOf, partState, shakeParts } from '../src/systems/CarParts';
import { hitDent } from '../src/systems/Dents';

const at = (id: string): number => CAR_PARTS.parts.findIndex((p) => p.id === id);
const car = (id = 'golf'): Vehicle => {
  const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#b1b6bb');
  v.place(1000, 1000, 0.4);
  return v;
};
/** A knock on `v` at a point of its own frame (m), pushing along a direction of its own frame. */
const knock = (v: Vehicle, lx: number, ly: number, dx: number, dy: number, speed: number): boolean => {
  const p = v.localToWorld(lx * M, ly * M);
  const c = Math.cos(v.angle),
    s = Math.sin(v.angle);
  return knockParts(v, p.x, p.y, dx * c - dy * s, dx * s + dy * c, speed);
};
const state = (v: Vehicle, id: string): number => partState(v.parts, at(id));
/** The total area of a soup's triangles. */
function area(soup: Soup): number {
  const p = soup.get('position')!.array;
  let sum = 0;
  for (let i = 0; i < p.length; i += 9) {
    const ux = p[i + 3]! - p[i]!, uy = p[i + 4]! - p[i + 1]!, uz = p[i + 5]! - p[i + 2]!;
    const vx = p[i + 6]! - p[i]!, vy = p[i + 7]! - p[i + 1]!, vz = p[i + 8]! - p[i + 2]!;
    sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return sum;
}
const soupOf = (g: THREE.BufferGeometry): Soup => new Map(Object.entries(g.attributes).map(([n, a]) => [n, { array: a.array as Float32Array, size: a.itemSize }]));

describe('car parts in the game', () => {
  it('every part has its place in the number and its shape in the view', () => {
    expect(CAR_PARTS.parts.length).toBeLessThanOrEqual(15);
    expect(new Set(CAR_PARTS.parts.map((p) => p.id)).size).toBe(CAR_PARTS.parts.length);
    for (const p of CAR_PARTS.parts) expect(PART_SHAPES[p.id], p.id).toBeTypeOf('function');
  });

  it('a knock on the nose loosens the bumper, a harder one takes it off; the bonnet holds longer', () => {
    const v = car();
    const hl = v.def.length / 2;
    const bumper = CAR_PARTS.parts[at('frontBumper')]!;
    expect(knock(v, hl, 0.2, -1, 0, bumper.min - 0.5)).toBe(false);
    expect(v.parts).toBe(0);
    expect(v.dentRev).toBe(0);
    expect(knock(v, hl, 0.2, -1, 0, bumper.min + bumper.span * 1.1)).toBe(true);
    expect(state(v, 'frontBumper')).toBe(PART.loose);
    expect(state(v, 'bonnet')).toBe(PART.whole);
    expect(state(v, 'rearBumper')).toBe(PART.whole);
    expect(v.dentRev).toBe(1);
    knock(v, hl, -0.3, -1, 0, bumper.min + bumper.span * 1.1);
    expect(state(v, 'frontBumper')).toBe(PART.gone);
    // gone is gone: more knocks change nothing, and tell nothing
    const rev = v.dentRev;
    expect(knock(v, hl, 0, -1, 0, bumper.min + 1)).toBe(false);
    expect(v.dentRev).toBe(rev);
    // one very hard knock takes the bonnet straight off
    const bonnet = CAR_PARTS.parts[at('bonnet')]!;
    knock(v, hl, 0, -1, 0, bonnet.min + bonnet.span * 2.5);
    expect(state(v, 'bonnet')).toBe(PART.gone);
    // plain numbers: they survive a trip through JSON
    expect(JSON.parse(JSON.stringify({ parts: v.parts, wear: v.partWear }))).toEqual({ parts: v.parts, wear: v.partWear });
  });

  it('a part is hit only on its own stretch of the outline', () => {
    const v = car();
    const hw = v.def.width / 2,
      L = v.def.length;
    // the right flank at the front door: the door and the mirror, nothing on the left
    knock(v, 0.1 * L, hw, 0, -1, 30);
    expect(state(v, 'doorRight')).toBe(PART.gone);
    expect(state(v, 'mirrorRight')).toBe(PART.gone);
    expect(state(v, 'doorLeft')).toBe(PART.whole);
    expect(state(v, 'frontBumper')).toBe(PART.whole);
    // the right flank by the rear wheel: no part there
    const w = car();
    expect(knock(w, -0.4 * L, hw, 0, -1, 30)).toBe(false);
    // a mirror is folded back by touches that leave no dent
    const m = car();
    const p = m.localToWorld(0.2 * L * M, -hw * M);
    expect(hitDent(m, p.x, p.y, -Math.sin(m.angle), Math.cos(m.angle), 4.5)).toBeNull();
    knock(m, 0.2 * L, -hw, 0, 1, 4.5);
    expect(state(m, 'mirrorLeft')).toBe(PART.whole);
    knock(m, 0.2 * L, -hw, 0, 1, 4.5);
    expect(state(m, 'mirrorLeft')).toBe(PART.loose);
    expect(state(m, 'doorLeft')).toBe(PART.whole);
  });

  it('the same knocks take the same parts (no randomness); a wreck loses nothing more', () => {
    const run = (): Vehicle => {
      const v = car('octavia');
      for (let i = 0; i < 12; i++) knock(v, Math.cos(i * 1.3) * 2.3, Math.sin(i * 1.3) * 0.9, -Math.cos(i * 1.3), -Math.sin(i * 1.3), 6 + i);
      return v;
    };
    const a = run(),
      b = run();
    expect(a.parts).toBeGreaterThan(0);
    expect(a.parts).toBe(b.parts);
    expect(a.partWear).toEqual(b.partWear);
    const w = car();
    w.wreck = true;
    expect(knock(w, w.def.length / 2, 0, -1, 0, 30)).toBe(false);
    expect(w.parts).toBe(0);
  });

  it('each kind of body has its own parts: a trailer none, a van no bonnet, mirrors only where they are built', () => {
    for (const def of VEHICLES) {
      const ids = partsOf(def).map((i) => CAR_PARTS.parts[i]!.id);
      const kind = def.style.shape?.kind;
      if (kind === 'trailer') expect(ids, def.id).toEqual([]);
      if (kind === 'van' || kind === 'truck') expect(ids, def.id).not.toContain('bonnet');
      expect(ids.includes('mirrorLeft'), def.id).toBe(def.features.includes('mirrors'));
      expect(ids.includes('wing'), def.id).toBe(['wing', 'lowWing', 'spoiler', 'ducktail'].some((f) => def.features.includes(f)));
    }
    expect(partsOf(VEHICLE_BY_ID.golf!).map((i) => CAR_PARTS.parts[i]!.id)).toEqual(expect.arrayContaining(['frontBumper', 'rearBumper', 'bonnet', 'doorLeft', 'doorRight']));
  });

  it('a loose part works itself off at speed, a car going up throws them all, a repair puts them back', () => {
    const v = car();
    const bonnet = CAR_PARTS.parts[at('bonnet')]!;
    knock(v, v.def.length / 2, 0, -1, 0, bonnet.min + bonnet.span * 1.05);
    expect(state(v, 'bonnet')).toBe(PART.loose);
    // slow: it stays, however long
    v.vx = (bonnet.flies! - 2) * M;
    for (let k = 0; k < 60 * 20; k++) expect(shakeParts(v, 1 / 60)).toBe(false);
    expect(state(v, 'bonnet')).toBe(PART.loose);
    // fast: off within the time it takes
    v.vx = (bonnet.flies! + 2) * M;
    let went = 0,
      steps = 0;
    for (; steps < 60 * 10 && state(v, 'bonnet') !== PART.gone; steps++) went += +shakeParts(v, 1 / 60);
    expect(state(v, 'bonnet')).toBe(PART.gone);
    expect(went).toBe(1);
    expect(steps / 60).toBeLessThanOrEqual(CAR_PARTS.flyAfter + 0.1);
    blowParts(v);
    for (const i of partsOf(v.def)) expect(partState(v.parts, i)).toBe(PART.gone);
    const rev = v.dentRev;
    clearParts(v);
    expect(v.parts).toBe(0);
    expect(v.partWear).toEqual([]);
    expect(v.dentRev).toBe(rev + 1);
    clearParts(v);
    expect(v.dentRev).toBe(rev + 1);
  });
});

describe('car parts on the line', () => {
  it('the parts go with the dents and come back as they were', () => {
    const v = car();
    blowParts(v);
    const p = v.localToWorld(0.3 * M, (v.def.width / 2) * M);
    v.wreck = false;
    hitDent(v, p.x, p.y, Math.sin(v.angle), -Math.cos(v.angle), 14);
    const row = JSON.parse(JSON.stringify(writeDents(v))) as number[];
    expect(row.slice(0, 3)).toEqual([v.id, v.dentRev, v.parts]);
    expect(Number.isInteger(row[2])).toBe(true);
    expect(readDents(row)).toEqual(v.dents);
    expect(v.dents.length).toBe(1);
  });
});

describe('cutting a part out of a body', () => {
  const box = new THREE.BoxGeometry(4, 1, 2, 3, 2, 2).toNonIndexed();
  const soup = soupOf(box);

  it('what a region holds is cut out along its faces: nothing lost, nothing made up', () => {
    // the front 30 cm, below the middle: no vertex of the box lies on the cut
    const region: Region = [
      [1, 0, 0, 1.7],
      [0, -1, 0, -0.1],
    ];
    const { rest, inside } = cutSoup(soup, [region]);
    const part = inside[0]!;
    expect(area(part)).toBeGreaterThan(0);
    expect(area(rest) + area(part)).toBeCloseTo(area(soup), 4);
    // the front face 2 × 0.6, the bottom 0.3 × 2, the two flanks 0.3 × 0.6
    expect(area(part)).toBeCloseTo(2 * 0.6 + 0.3 * 2 + 2 * 0.3 * 0.6, 4);
    const p = part.get('position')!.array;
    for (let i = 0; i < p.length; i += 3) {
      expect(p[i]!).toBeGreaterThanOrEqual(1.7 - 1e-5);
      expect(p[i + 1]!).toBeLessThanOrEqual(0.1 + 1e-5);
    }
    // every attribute came along, normals still unit
    expect([...part.keys()].sort()).toEqual([...soup.keys()].sort());
    const n = part.get('normal')!.array;
    for (let i = 0; i < n.length; i += 3) expect(Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!)).toBeCloseTo(1, 5);
  });

  it('a region that holds nothing leaves the soup as it was; two regions take their own', () => {
    const far: Region = [[1, 0, 0, 5]];
    const none = cutSoup(soup, [far]);
    expect(none.inside[0]!.get('position')!.array.length).toBe(0);
    expect(Array.from(none.rest.get('position')!.array)).toEqual(Array.from(soup.get('position')!.array));
    const front: Region = [[1, 0, 0, 1.5]],
      back: Region = [[-1, 0, 0, 1.5]];
    const two = cutSoup(soup, [front, back]);
    expect(area(two.inside[0]!)).toBeCloseTo(area(two.inside[1]!), 4);
    expect(area(two.rest) + area(two.inside[0]!) + area(two.inside[1]!)).toBeCloseTo(area(soup), 4);
  });

  it('two triangles of an edge are cut at the same point, also where only one reaches the region', () => {
    // one triangle wholly above the region, its neighbour below reaching in: their edge crosses the first plane
    const pair: Soup = new Map([['position', { array: Float32Array.from([0, 0.2, 0, 1, 0.2, 0, 0.5, 1, 0, 1, 0.2, 0, 0, 0.2, 0, 0.6, -1, 0]), size: 3 }]]);
    const { rest } = cutSoup(pair, [[[1, 0, 0, 0.5], [0, -1, 0, 0]]]);
    const p = rest.get('position')!.array;
    // every corner on the shared edge is a corner of a triangle on both sides of it
    const above = new Set<string>(),
      below = new Set<string>();
    for (let t = 0; t < p.length; t += 9) {
      const ys = [p[t + 1]!, p[t + 4]!, p[t + 7]!];
      const side = Math.max(...ys) > 0.2 + 1e-6 ? above : below;
      for (let c = 0; c < 9; c += 3) if (Math.abs(p[t + c + 1]! - 0.2) < 1e-6) side.add(p[t + c]!.toFixed(5));
    }
    expect([...above].sort()).toEqual([...below].sort());
    expect(above.has('0.50000')).toBe(true);
  });

  it('a named part goes whole, wherever the cut runs', () => {
    const region: Region = [[1, 0, 0, 0.3]];
    // the first four triangles are a part of their own: all to the region, cut or not
    const { rest, inside } = cutSoup(soup, [region], (t) => (t < 4 ? 0 : t < 8 ? -1 : undefined));
    const all = soup.get('position')!.array;
    expect(Array.from(inside[0]!.get('position')!.array).slice(0, 36)).toEqual(Array.from(all).slice(0, 36));
    expect(Array.from(rest.get('position')!.array).slice(0, 36)).toEqual(Array.from(all).slice(36, 72));
    expect(area(rest) + area(inside[0]!)).toBeCloseTo(area(soup), 4);
  });
});

describe('a body with parts loose and gone', () => {
  const PAINT = '#804020';
  /**
   * A body 4.2 m long and 1.8 wide from 0.25 to 0.95 m up, glass over it and a strip of trim along it, merged into
   * one mesh as a car's is; a plate on its nose, and what the part shapes ask of it.
   */
  function body(presser?: Presser, late?: (fell: Shed[]) => void): { group: THREE.Group; paint: THREE.Mesh; base: THREE.BufferGeometry; plate: THREE.Mesh; shown: DentedBody } {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.7, 1.8, 9, 2, 4).translate(0, 0.6, 0), paintMaterial(PAINT)));
    group.add(new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 1.6).translate(-0.3, 1.15, 0), glassMaterial('#101418')));
    group.add(new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.04, 0.02).translate(0, 0.6, 0.91), trimMaterial('#18181a')));
    mergeStatic(group, new Set());
    const paint = group.children[0] as THREE.Mesh;
    const base = paint.geometry;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.11), new THREE.MeshStandardMaterial());
    plate.position.set(2.11, 0.45, 0);
    plate.rotation.y = Math.PI / 2;
    plate.userData.batch = 'same';
    group.add(plate);
    const wheel = (x: number): FeatureCtx['wheels'][number] => {
      const pivot = new THREE.Object3D();
      pivot.position.set(x, 0.32, 0.8);
      return { pivot, side: 1, radius: 0.32 };
    };
    const fit = {
      L: 4.2, W: 1.8, floor: 0.25, frontY: 0.7, rearY: 0.75, lampH: { front: 0.14, rear: 0.13 }, cowlX: 0.9, deckX: -1.4, beltY: 0.95,
      doors: [-0.2, 0.8], noseX: () => 2.1, tailX: () => -2.1, topAt: () => 0.95, wheels: [wheel(1.3), wheel(-1.3)],
    } as unknown as FeatureCtx;
    const shown = new DentedBody(group, new Set(), [plate], { belt: 0.95, roof: 1.45, wheels: [] }, { fit, flip: 1 }, presser, late);
    return { group, paint, base, plate, shown };
  }
  /** A presser as the dents' worker is to the page: its cuts, or its pressed meshes, come when the test says. */
  class Later implements Presser {
    readonly cuts: (() => void)[] = [];
    readonly asks: (() => void)[] = [];
    readonly dropped: Soup[] = [];
    constructor(private readonly waits: 'cut' | 'press') {}
    press: Presser['press'] = (_mesh, soup, dents, fit, maxTris, then) => {
      const kept = dents.map((d) => ({ ...d }));
      if (this.waits === 'press') this.asks.push(() => then(press(soup, kept, fit, maxTris)));
      else then(press(soup, kept, fit, maxTris));
    };
    forget(): void {}
    cut: Presser['cut'] = (panels, regions, then) => {
      if (this.waits === 'cut') this.cuts.push(() => then(cutParts(panels, regions)));
      else then(cutParts(panels, regions));
    };
    drop(raw: Soup): void {
      this.dropped.push(raw);
    }
  }
  const mask = (states: Record<string, number>): number => Object.entries(states).reduce((m, [id, s]) => m | (s << (at(id) * 2)), 0);
  const geoArea = (g: THREE.BufferGeometry): number => area(soupOf(g));

  it('a part gone is cut out of the body and handed to the road; the body shows its inside', () => {
    const { group, paint, base, plate, shown } = body();
    const whole = geoArea(base);
    const shed = shown.show([], mask({ frontBumper: PART.gone }), true);
    expect(shed.length).toBe(1);
    expect(paint.geometry).not.toBe(base);
    expect(geoArea(paint.geometry) + geoArea(shed[0]!.geometry)).toBeCloseTo(whole, 3);
    expect(geoArea(shed[0]!.geometry)).toBeGreaterThan(0.5);
    // the piece is about its own middle, which was at the car's nose, and carries the paint's colour
    expect(shed[0]!.position.x).toBeGreaterThan(1.8);
    shed[0]!.geometry.computeBoundingBox();
    expect(shed[0]!.geometry.boundingBox!.getCenter(new THREE.Vector3()).length()).toBeLessThan(1e-4);
    const c = new THREE.Color(PAINT);
    expect(Array.from(shed[0]!.geometry.getAttribute('color').array.slice(0, 3))).toEqual([c.r, c.g, c.b].map((x) => Math.fround(x)));
    // the plate went with it; the body is seen from both sides, with what was behind the bumper
    expect(plate.userData.off).toBe(true);
    expect(paint.material).toBe(carSurface(true));
    expect((paint.material as THREE.Material).side).toBe(THREE.DoubleSide);
    expect(group.children.length).toBe(3);
    expect(shown.stats.gone).toBe(1);
    // shown again as it is: nothing more falls
    expect(shown.show([], mask({ frontBumper: PART.gone }), true)).toEqual([]);
    // a car first seen without its bumper drops nothing
    const other = body();
    expect(other.shown.show([], mask({ frontBumper: PART.gone }), false)).toEqual([]);
    expect(other.paint.geometry).not.toBe(other.base);
  });

  it('a loose part hangs on the car as one mesh, its plate with it; then falls; a repair shows the body as built', () => {
    const { group, paint, base, plate, shown } = body();
    expect(shown.show([], mask({ frontBumper: PART.loose, doorRight: PART.loose }), true)).toEqual([]);
    // the body, the plate, and one mesh more: both hanging parts and what is behind them
    expect(group.children.length).toBe(3);
    expect(shown.stats.loose).toBe(2);
    expect(plate.userData.off).toBe(false);
    expect(plate.position.y).not.toBeCloseTo(0.45, 3);
    const shed = shown.show([], mask({ frontBumper: PART.gone, doorRight: PART.loose }), true);
    expect(shed.length).toBe(1);
    expect(group.children.length).toBe(3);
    // dented as well: the body and the door that hangs on it are pressed together
    const v = car();
    const p = v.localToWorld(0.3 * M, (v.def.width / 2) * M);
    hitDent(v, p.x, p.y, Math.sin(v.angle), -Math.cos(v.angle), 18);
    shown.show(v.dents, mask({ frontBumper: PART.gone, doorRight: PART.loose }), true);
    expect(shown.stats.moved).toBeGreaterThan(10);
    expect(group.children.length).toBe(3);
    shown.show([], 0, true);
    expect(paint.geometry).toBe(base);
    expect(group.children.length).toBe(2);
    expect(plate.userData.off).toBe(false);
    expect(plate.position.toArray()).toEqual([2.11, 0.45, 0]);
    expect(paint.material).toBe(carSurface());
    expect((paint.material as THREE.Material).side).toBe(THREE.FrontSide);
  });

  it('where the cut comes later the body shows the part till then; then it is cut out, and the view is told what fell', () => {
    const later = new Later('cut');
    const fell: Shed[][] = [];
    const { paint, base, plate, shown } = body(later, (f) => fell.push(f));
    expect(shown.show([], mask({ frontBumper: PART.gone }), true)).toEqual([]);
    expect(shown.busy).toBe(true);
    expect(paint.geometry).toBe(base);
    expect(plate.userData.off).toBe(false);
    later.cuts[0]!();
    expect(shown.busy).toBe(false);
    expect(fell.map((f) => f.length)).toEqual([1]);
    expect(geoArea(paint.geometry) + geoArea(fell[0]![0]!.geometry)).toBeCloseTo(geoArea(base), 3);
    expect(plate.userData.off).toBe(true);
    expect(shown.stats.gone).toBe(1);
    // shown again as it is: nothing more is cut, nothing more falls
    expect(shown.show([], mask({ frontBumper: PART.gone }), true)).toEqual([]);
    expect(later.cuts.length).toBe(1);
    expect(fell.length).toBe(1);
  });

  it('one cut is asked at a time: an answer to what is no longer wanted is dropped, and all that went meanwhile falls with the newest', () => {
    const later = new Later('cut');
    const fell: Shed[][] = [];
    const { paint, base, shown } = body(later, (f) => fell.push(f));
    shown.show([], mask({ frontBumper: PART.gone }), true);
    shown.show([], mask({ frontBumper: PART.gone, doorRight: PART.gone }), true);
    expect(later.cuts.length).toBe(1);
    later.cuts[0]!();
    expect(fell).toEqual([]);
    expect(paint.geometry).toBe(base);
    expect(shown.busy).toBe(true);
    expect(later.cuts.length).toBe(2);
    later.cuts[1]!();
    expect(fell.map((f) => f.length)).toEqual([2]);
    expect(shown.stats.gone).toBe(2);
    expect(shown.busy).toBe(false);
  });

  it('repaired while its cut is on the way it is as built, and the cut that comes is too late; gone, it takes no answer and its meshes are dropped', () => {
    const later = new Later('cut');
    const fell: Shed[][] = [];
    const { group, paint, base, plate, shown } = body(later, (f) => fell.push(f));
    shown.show([], mask({ frontBumper: PART.gone }), true);
    shown.show([], 0, true);
    expect(paint.geometry).toBe(base);
    later.cuts[0]!();
    expect(paint.geometry).toBe(base);
    expect(plate.userData.off).toBe(false);
    expect(group.children.length).toBe(2);
    expect(fell.flat()).toEqual([]);
    expect(shown.busy).toBe(false);
    // hit again, and the car leaves before the cut comes
    shown.show([], mask({ doorRight: PART.gone }), true);
    shown.dispose();
    expect(later.dropped.length).toBe(1);
    later.cuts[1]!();
    expect(fell.flat()).toEqual([]);
  });

  it('dented while a cut it no longer wants is on the way, it is pressed finer when that comes: nothing is left rough', () => {
    const v = car();
    const p = v.localToWorld(0.3 * M, (v.def.width / 2) * M);
    hitDent(v, p.x, p.y, Math.sin(v.angle), -Math.cos(v.angle), 18);
    const count = (m: THREE.Mesh): number => m.geometry.getAttribute('position').count;
    const now = body();
    now.shown.show(v.dents, 0, true);
    const later = new Later('cut');
    const b = body(later);
    // its bumper goes, it is mended, and it is hit again, all before the cut of the bumper comes
    b.shown.show([], mask({ frontBumper: PART.gone }), true);
    b.shown.show([], 0, true);
    b.shown.show(v.dents, 0, true);
    expect(count(b.paint)).toBe(b.base.getAttribute('position').count);
    expect(count(b.paint)).toBeLessThan(count(now.paint));
    later.cuts[0]!();
    expect(b.shown.busy).toBe(false);
    expect(count(b.paint)).toBe(count(now.paint));
  });

  it('a hanging part that is dented hangs pressed roughly at once, then pressed finer, and the view is told of its new mesh', () => {
    const later = new Later('press');
    const told: Shed[][] = [];
    const { group, shown } = body(later, (f) => told.push(f));
    const v = car();
    const p = v.localToWorld(0.3 * M, (v.def.width / 2) * M);
    hitDent(v, p.x, p.y, Math.sin(v.angle), -Math.cos(v.angle), 18);
    shown.show(v.dents, mask({ doorRight: PART.loose }), true);
    const hung = (): THREE.Mesh => group.children[group.children.length - 1] as THREE.Mesh;
    const rough = hung();
    const count = rough.geometry.getAttribute('position').count;
    expect(group.children.length).toBe(3);
    expect(told).toEqual([]);
    for (const ask of later.asks.splice(0)) ask();
    expect(group.children.length).toBe(3);
    expect(hung()).not.toBe(rough);
    expect(hung().geometry.getAttribute('position').count).toBeGreaterThan(count);
    expect(told).toEqual([[]]);
    expect(shown.stats.vertices).toBe(hung().geometry.getAttribute('position').count + (group.children[0] as THREE.Mesh).geometry.getAttribute('position').count);
  });

  it('hanging parts hang where they hang, however often they are hung again: pressed one after the other, shown again while they wait', () => {
    const v = car();
    for (const side of [1, -1]) {
      const p = v.localToWorld(0.3 * M, side * (v.def.width / 2) * M);
      hitDent(v, p.x, p.y, side * Math.sin(v.angle), -side * Math.cos(v.angle), 18);
    }
    const parts = mask({ doorRight: PART.loose, doorLeft: PART.loose });
    const box = (group: THREE.Group): number[] => {
      const g = (group.children[group.children.length - 1] as THREE.Mesh).geometry;
      g.computeBoundingBox();
      return [...g.boundingBox!.min.toArray(), ...g.boundingBox!.max.toArray()];
    };
    const same = (a: number[], b: number[]): void => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 5));
    // as the page shows them when it presses at once
    const now = body();
    now.shown.show(v.dents, parts, true);
    const want = box(now.group);
    const later = new Later('press');
    const b = body(later);
    b.shown.show(v.dents, parts, true);
    expect(later.asks.length).toBeGreaterThan(2);
    // each answer hangs both doors again
    while (later.asks.length) later.asks.shift()!();
    same(box(b.group), want);
    for (let k = 0; k < 3; k++) b.shown.show(v.dents, parts, true);
    while (later.asks.length) later.asks.shift()!();
    same(box(b.group), want);
  });

  it('a door that goes takes none of the glass with it, though body and glass are one mesh', () => {
    const { paint, base, shown } = body();
    // the glass's triangles, as the body was merged: after the paint's
    const runs = base.userData.uncut as { start: number; count: number }[];
    expect(runs.length).toBe(1);
    const glassOf = (g: THREE.BufferGeometry): number => {
      const s = g.getAttribute('surface');
      let n = 0;
      // glass is the smoothest thing on a car
      for (let i = 0; i < s.count; i++) if (s.getY(i) < 0.05) n++;
      return n;
    };
    const glass = glassOf(base);
    expect(glass).toBe(runs[0]!.count * 3);
    const shed = shown.show([], mask({ doorRight: PART.gone, doorLeft: PART.gone, hood: PART.gone, trunk: PART.gone }), true);
    expect(shed.length).toBeGreaterThan(0);
    expect(paint.geometry).not.toBe(base);
    expect(glassOf(paint.geometry)).toBe(glass);
  });
});
