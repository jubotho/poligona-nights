// A dented mesh is pressed off the page's thread: what the page shows while it waits, what
// it does with an answer that comes late, and what happens where there is no worker.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Dent } from '../src/entities/Vehicle';
import { DentedBody } from '../src/render/three/DentedBody';
import { DentPresser } from '../src/render/three/DentPresser';
import type { Presser } from '../src/render/three/DentPresser';
import { pack, press, pressRough, unpack } from '../src/render/three/dentPress';
import type { PressReply, PressRequest, Pressed } from '../src/render/three/dentPress';
import type { DentFit } from '../src/render/three/dentShape';
import { weld } from '../src/render/three/refine';
import type { Soup, Welded } from '../src/render/three/refine';

const FIT: DentFit = { belt: 0.95, roof: 1.45, floor: 0.25, wheels: [] };
const NOSE: Dent = { x: 2.1, y: 0.5, z: 0.6, a: Math.PI, depth: 0.16 };
const TAIL: Dent = { x: -2.1, y: -0.4, z: 0.6, a: 0, depth: 0.2 };

function box(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(4.2, 0.7, 1.8, 9, 2, 4).toNonIndexed().translate(0, 0.6, 0);
  g.deleteAttribute('uv');
  g.userData.merged = true;
  return g;
}

function soup(): Welded {
  const g = box();
  const raw: Soup = new Map(Object.entries(g.attributes).map(([name, a]) => [name, { array: (a as THREE.BufferAttribute).array, size: (a as THREE.BufferAttribute).itemSize }]));
  return weld(raw);
}

const numbers = (p: Pressed): number[][] => [...p.attrs!.values()].map((a) => Array.from(a));

/** A worker that keeps what it is sent and answers when the test says. */
class FakeWorker {
  onmessage: ((ev: MessageEvent<PressReply>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  readonly got: PressRequest[] = [];
  readonly soups = new Map<number, Welded>();
  /** The soup each press was asked of, as the worker held it then: it takes its messages in the order they were sent. */
  private readonly asked = new Map<number, Welded | undefined>();
  ended = false;
  postMessage(m: PressRequest): void {
    this.got.push(m);
    if (m.kind === 'keep') this.soups.set(m.soup, unpack(m.packed));
    if (m.kind === 'forget') this.soups.delete(m.soup);
    if (m.kind === 'press') this.asked.set(m.job, this.soups.get(m.soup));
  }
  terminate(): void {
    this.ended = true;
  }
  get asks(): Extract<PressRequest, { kind: 'press' }>[] {
    return this.got.filter((m) => m.kind === 'press');
  }
  /** Does the work of ask number `i` (as the worker would) and tells the page. */
  answer(i: number): void {
    const m = this.asks[i]!;
    const done = press(this.asked.get(m.job)!, m.dents, m.fit, m.maxTris);
    this.onmessage!({ data: { job: m.job, attrs: done.attrs && [...done.attrs], moved: done.moved, most: done.most } } as MessageEvent<PressReply>);
  }
}

describe('pressing in the worker', () => {
  it('a soup crosses to the worker in buffers and comes out the soup it was: pressed there as on the page', () => {
    const w = soup();
    const { soup: packed, buffers } = pack(w);
    expect(buffers.length).toBe(2 + w.attrs.size);
    // a copy: the page's own arrays are not handed over
    expect(packed.attrs[0]![1]).not.toBe(w.attrs.get(packed.attrs[0]![0])!.array);
    const back = unpack(packed);
    expect(back.points).toEqual(w.points);
    expect(back.corners).toEqual(w.corners);
    expect(numbers(press(back, [NOSE], FIT, 6000))).toEqual(numbers(press(w, [NOSE], FIT, 6000)));
  });

  it('where there is no worker the page presses at once', () => {
    const presser = new DentPresser(null);
    const w = soup();
    let told: Pressed | null = null;
    presser.press({}, w, [NOSE], FIT, 6000, (done) => (told = done));
    expect(numbers(told!)).toEqual(numbers(press(w, [NOSE], FIT, 6000)));
  });

  it('sends a soup once; a mesh has one ask with the worker, and of those that come meanwhile only the newest follows', () => {
    const worker = new FakeWorker();
    const presser = new DentPresser(() => worker as unknown as Worker);
    const w = soup(),
      mesh = {},
      other = {};
    const told: string[] = [];
    presser.press(mesh, w, [NOSE], FIT, 6000, () => told.push('first'));
    presser.press(mesh, w, [NOSE, TAIL], FIT, 6000, () => told.push('second'));
    presser.press(mesh, w, [TAIL], FIT, 6000, (done) => told.push(`third ${done.moved > 0}`));
    presser.press(other, w, [NOSE], FIT, 6000, () => told.push('other'));
    expect(worker.got.filter((m) => m.kind === 'keep').length).toBe(1);
    expect(worker.asks.length).toBe(2);
    expect(told).toEqual([]);
    worker.answer(0);
    // the first is told, the second was overtaken and is never pressed, the third is with the worker
    expect(told).toEqual(['first']);
    expect(worker.asks.length).toBe(3);
    expect(worker.asks[2]!.dents).toEqual([TAIL]);
    worker.answer(2);
    worker.answer(1);
    expect(told).toEqual(['first', 'third true', 'other']);
    presser.forget(w);
    expect(worker.got.at(-1)).toEqual({ kind: 'forget', soup: worker.asks[0]!.soup });
  });

  it('an ask of a forgotten soup that still waits its turn is never sent: the worker is not given the soup again', () => {
    const worker = new FakeWorker();
    const presser = new DentPresser(() => worker as unknown as Worker);
    const w = soup(),
      mesh = {};
    const told: string[] = [];
    presser.press(mesh, w, [NOSE], FIT, 6000, () => told.push('first'));
    presser.press(mesh, w, [NOSE, TAIL], FIT, 6000, () => told.push('second'));
    presser.forget(w);
    worker.answer(0);
    expect(told).toEqual(['first']);
    expect(worker.got.map((m) => m.kind)).toEqual(['keep', 'press', 'forget']);
    expect(worker.soups.size).toBe(0);
    // and the mesh can be pressed again later, from a soup sent anew
    presser.press(mesh, w, [TAIL], FIT, 6000, () => told.push('third'));
    expect(worker.got.map((m) => m.kind)).toEqual(['keep', 'press', 'forget', 'keep', 'press']);
  });

  it('a worker that fails: what it was asked is pressed on the page, and all that is asked after', () => {
    const worker = new FakeWorker();
    const presser = new DentPresser(() => worker as unknown as Worker);
    const w = soup();
    const told: number[] = [];
    presser.press({}, w, [NOSE], FIT, 6000, (done) => told.push(done.moved));
    worker.onerror!({ message: 'gone', preventDefault: () => {} } as unknown as ErrorEvent);
    expect(worker.ended).toBe(true);
    expect(told.length).toBe(1);
    expect(told[0]).toBeGreaterThan(0);
    presser.press({}, w, [TAIL], FIT, 6000, (done) => told.push(done.moved));
    expect(told.length).toBe(2);
    expect(worker.asks.length).toBe(1);
  });
});

/** A presser that answers when the test says, in the order it says. */
class Later implements Presser {
  readonly asks: (() => void)[] = [];
  readonly forgot: Welded[] = [];
  press(_mesh: object, w: Welded, dents: readonly Dent[], fit: DentFit, maxTris: number, then: (done: Pressed) => void): void {
    const kept = dents.map((d) => ({ ...d }));
    this.asks.push(() => then(press(w, kept, fit, maxTris)));
  }
  forget(w: Welded): void {
    this.forgot.push(w);
  }
}

describe('a dented body while its pressed mesh is on the way', () => {
  const make = (): { body: DentedBody; paint: THREE.Mesh; base: THREE.BufferGeometry; later: Later } => {
    const group = new THREE.Group();
    const base = box();
    const paint = new THREE.Mesh(base, new THREE.MeshStandardMaterial());
    group.add(paint);
    const later = new Later();
    return { body: new DentedBody(group, new Set(), [], FIT, null, later), paint, base, later };
  };
  const count = (m: THREE.Mesh): number => m.geometry.getAttribute('position').count;

  it('shows itself pressed roughly at once, no finer than it is, then the pressed mesh when it comes', () => {
    const { body, paint, base, later } = make();
    body.show([NOSE]);
    const rough = paint.geometry;
    expect(rough).not.toBe(base);
    expect(count(paint)).toBe(base.getAttribute('position').count);
    expect(Array.from(rough.getAttribute('position').array)).toEqual(Array.from(pressRough(soup(), [NOSE], FIT).attrs!.get('position')!));
    expect(body.stats.vertices).toBe(body.stats.base);
    later.asks[0]!();
    expect(count(paint)).toBeGreaterThan(base.getAttribute('position').count);
    expect(body.stats.vertices).toBe(count(paint));
    expect(body.stats.moved).toBeGreaterThan(20);
  });

  it('keeps what it shows when dented again, takes each answer that is newer than what it shows, drops one that is older', () => {
    const { body, paint, later } = make();
    body.show([NOSE]);
    later.asks[0]!();
    const first = paint.geometry;
    body.show([NOSE, TAIL]);
    body.show([NOSE, TAIL, { ...NOSE, y: -0.5 }]);
    // nothing rough in between: the dents it had stay as fine as they were
    expect(paint.geometry).toBe(first);
    later.asks[2]!();
    const newest = paint.geometry;
    expect(newest).not.toBe(first);
    later.asks[1]!();
    expect(paint.geometry).toBe(newest);
  });

  it('counts what moved once, however many of its answers come', () => {
    const { body, later } = make();
    body.show([NOSE]);
    body.show([NOSE]);
    later.asks[0]!();
    const once = body.stats.moved;
    expect(once).toBeGreaterThan(20);
    later.asks[1]!();
    expect(body.stats.moved).toBe(once);
    expect(body.stats.most).toBeGreaterThan(0);
  });

  it('repaired and hit again, it is pressed roughly at once, as at its first dent', () => {
    const { body, paint, base, later } = make();
    body.show([NOSE]);
    later.asks[0]!();
    body.show([]);
    expect(paint.geometry).toBe(base);
    body.show([TAIL]);
    expect(paint.geometry).not.toBe(base);
    expect(count(paint)).toBe(base.getAttribute('position').count);
  });

  it('repaired while it waits, it is as built, and the answer that comes is too late', () => {
    const { body, paint, base, later } = make();
    body.show([NOSE]);
    body.show([]);
    expect(paint.geometry).toBe(base);
    later.asks[0]!();
    expect(paint.geometry).toBe(base);
  });

  it('gone while it waits, it takes no answer, and its soups are forgotten', () => {
    const { body, paint, later } = make();
    body.show([NOSE]);
    const shown = paint.geometry;
    body.dispose();
    later.asks[0]!();
    expect(paint.geometry).toBe(shown);
    expect(later.forgot.length).toBe(1);
  });
});
