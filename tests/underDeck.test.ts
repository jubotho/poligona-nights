// Under a bridge (render/three/underDeck.ts): the space taken out of Google's city under a
// deck, and the shape of what is drawn there instead.
import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { GOOGLE_3D } from '../src/data/google3d';
import { CITY_CUT_FRAGMENT } from '../src/render/three/cityCut';
import { DECK } from '../src/render/three/deckImage';
import { NO_DECK, UNDER_PART, spanShape, spansOf, underImage } from '../src/render/three/underDeck';
import type { Span, UnderCfg } from '../src/render/three/underDeck';
import type { Road } from '../src/world/OsmParser';

/** A small image: 128 m a side, two metres a texel. */
const CFG: UnderCfg = { ...GOOGLE_3D.under, size: 128, texels: 64 };
const CELL = CFG.size / CFG.texels;
/** A bridge 100 m long along x at z = 0, its deck 16 m wide. */
const SPAN: Span = { line: new Float32Array([-50, 0, 50, 0]), half: 8, joined: [false, false] };
const GROUND = 10;
const TOP = 17;
/** A height as the image holds it (32 bits). */
const f = Math.fround;
const ground = (_x: number, _z: number): number => GROUND;
/** The deck as the terrain has it: measured as far as its edge, and only over the span. */
const deck = (x: number, z: number): number => (Math.abs(z) <= 8 && Math.abs(x) <= 50 ? TOP : NaN);
const texel = (out: Float32Array, x: number, z: number): [number, number] => {
  const i = Math.floor((x + 64) / CELL),
    j = Math.floor((z + 64) / CELL);
  return [out[(j * CFG.texels + i) * 2]!, out[(j * CFG.texels + i) * 2 + 1]!];
};
const image = (
  spans: Span[],
  d: (x: number, z: number) => number = deck,
  g: (x: number, z: number) => number = ground,
  solid?: (x: number, z: number) => boolean,
): { out: Float32Array; open: number } => {
  const out = new Float32Array(CFG.texels * CFG.texels * 2);
  return { out, open: underImage(out, -64, -64, CFG, spans, g, d, solid) };
};

describe('the bridges a deck is measured for', () => {
  it('are the roads the terrain measures a deck for, in metres, as wide as the deck', () => {
    const road = (over: Partial<Road>): Road => ({ bridge: true, drivable: true, width: 10 * M, pts: [{ x: 0, y: 0 }, { x: 28 * M, y: 14 * M }], ...over }) as Road;
    const spans = spansOf([road({}), road({ bridge: false }), road({ drivable: false }), road({ pts: [{ x: 0, y: 0 }] })], DECK.out);
    expect(spans).toHaveLength(1);
    expect([...spans[0]!.line]).toEqual([0, 0, 28, 14]);
    expect(spans[0]!.half).toBe(5 + DECK.out);
    expect(spans[0]!.joined).toEqual([false, false]);
  });

  it('a bridge mapped as two roads end to end is one bridge going on: neither has an end there', () => {
    const road = (pts: [number, number][]): Road => ({ bridge: true, drivable: true, width: 10 * M, pts: pts.map(([x, y]) => ({ x: x * M, y: y * M })) }) as Road;
    const [a, b, c] = spansOf([road([[0, 0], [50, 0]]), road([[50.5, 0], [90, 10]]), road([[0, 40], [50, 40]])], DECK.out);
    expect(a!.joined).toEqual([false, true]);
    expect(b!.joined).toEqual([true, false]);
    expect(c!.joined).toEqual([false, false]);
  });
});

describe('the space taken out of the city under a deck', () => {
  it('is from a little over the ground to a deck’s thickness under its top, and nowhere else', () => {
    const { out, open } = image([SPAN]);
    expect(open).toBeGreaterThan(0);
    expect(texel(out, 0, 0)).toEqual([f(GROUND + CFG.lift), f(TOP - CFG.slab)]);
    expect(texel(out, 30, -5)).toEqual([f(GROUND + CFG.lift), f(TOP - CFG.slab)]);
    // well beside the deck, and past its ends (the bank the span rests on): the city stays
    expect(texel(out, 0, 30)[0]).toBe(NO_DECK);
    expect(texel(out, 55, 0)[0]).toBe(NO_DECK);
    expect(texel(out, -55, 3)[0]).toBe(NO_DECK);
  });

  it('reaches a little past the deck’s edge, where a coarse tile hangs its wall', () => {
    const { out } = image([SPAN]);
    const past = SPAN.half + CFG.widen * CELL;
    expect(texel(out, 0, past - CELL)[1]).toBe(f(TOP - CFG.slab));
    expect(texel(out, 0, past + CELL)[0]).toBe(NO_DECK);
  });

  it('follows the ground: a street that falls under the bridge keeps its own floor', () => {
    const slope = (x: number): number => GROUND - x * 0.05;
    const { out } = image([SPAN], deck, slope);
    expect(texel(out, -31, 0)[0]).toBeCloseTo(slope(-31) + CFG.lift, 5);
    expect(texel(out, 31, 0)[0]).toBeCloseTo(slope(31) + CFG.lift, 5);
  });

  it('leaves alone a deck that lies on the ground, one too low to pass under, and one not measured yet', () => {
    expect(image([SPAN], () => GROUND + 0.3).open).toBe(0);
    expect(image([SPAN], () => GROUND + CFG.slab + CFG.least - 0.2).open).toBe(0);
    expect(image([SPAN], () => NaN).open).toBe(0);
    expect(image([]).open).toBe(0);
    // a bridge's ends: open in its middle, closed where it comes down to the street
    const ramp = (x: number, z: number): number => (Math.abs(z) <= 8 && Math.abs(x) <= 50 ? GROUND + Math.min(7, (50 - Math.abs(x)) * 0.35) : NaN);
    const { out } = image([SPAN], ramp);
    expect(texel(out, 0, 0)[0]).toBe(f(GROUND + CFG.lift));
    expect(texel(out, 47, 0)[0]).toBe(NO_DECK);
  });

  it('is open round a bend of the bridge’s line', () => {
    // a right angle at (0, 0): the outer corner belongs to neither piece's own length
    const bent: Span = { line: new Float32Array([-40, 0, 0, 0, 0, 40]), half: 8, joined: [false, false] };
    const { out } = image([bent], () => TOP);
    expect(texel(out, 5, -5)[1]).toBe(f(TOP - CFG.slab));
    expect(texel(out, -45, 0)[0]).toBe(NO_DECK);
  });

  it('stops at the span’s end even when its last piece is a short one; goes on where the bridge does', () => {
    const short: Span = { line: new Float32Array([-50, 0, 49, 0, 50, 0]), half: 8, joined: [false, false] };
    const all = (): number => TOP;
    expect(texel(image([short], all).out, 53, 0)[0]).toBe(NO_DECK);
    expect(texel(image([short], all).out, 45, 0)[0]).toBe(f(GROUND + CFG.lift));
    expect(texel(image([{ ...short, joined: [false, true] }], all).out, 53, 0)[0]).toBe(f(GROUND + CFG.lift));
  });

  it('two bridges over one spot: nothing is taken out where their decks are apart, the lower one’s road is there', () => {
    // a bridge at 24 m along x, over a lower one at 17 m along z
    const upper: Span = { line: new Float32Array([-50, 0, 50, 0]), half: 8, joined: [false, false] };
    const lower: Span = { line: new Float32Array([0, -50, 0, 50]), half: 8, joined: [false, false] };
    // seen from above: the upper deck where it is, the lower one beside it
    const decks = (x: number, z: number): number => (Math.abs(z) <= 8 && Math.abs(x) <= 50 ? 24 : Math.abs(x) <= 8 && Math.abs(z) <= 50 ? 17 : NaN);
    for (const spans of [[upper, lower], [lower, upper]]) {
      const { out } = image(spans, decks);
      // just outside the upper deck's edge, on the lower bridge's road: kept (its surface is at 17)
      expect(texel(out, 0, 10)[0]).toBe(NO_DECK);
      expect(texel(out, 3, -11)[0]).toBe(NO_DECK);
      // away from the crossing each is open under its own deck
      expect(texel(out, 30, 0)).toEqual([f(GROUND + CFG.lift), f(24 - CFG.slab)]);
      expect(texel(out, 0, 30)).toEqual([f(GROUND + CFG.lift), f(17 - CFG.slab)]);
    }
  });

  it('two carriageways side by side at one height are open right across', () => {
    const left: Span = { line: new Float32Array([-50, -9, 50, -9]), half: 8, joined: [false, false] };
    const right: Span = { line: new Float32Array([-50, 9, 50, 9]), half: 8, joined: [false, false] };
    const twin = (x: number, z: number): number => (Math.abs(x) <= 50 && Math.abs(Math.abs(z) - 9) <= 8 ? TOP + (z > 0 ? 0.3 : 0) : NaN);
    const { out } = image([left, right], twin);
    for (const z of [-15, -9, -1, 1, 9, 15]) expect(texel(out, 0, z)[0]).toBe(f(GROUND + CFG.lift));
    // under the lower of the two where both reach
    expect(texel(out, 0, 1)[1]).toBe(f(TOP - CFG.slab));
  });

  it('a building beside the bridge keeps its walls: only past the deck’s edge, never under the deck', () => {
    const solid = (x: number): boolean => x > 0;
    const { out } = image([SPAN], deck, ground, solid);
    const past = SPAN.half + CELL;
    expect(texel(out, 20, past)[0]).toBe(NO_DECK);
    expect(texel(out, -20, past)[0]).toBe(f(GROUND + CFG.lift));
    expect(texel(out, 20, 0)[0]).toBe(f(GROUND + CFG.lift));
  });

  it('is read by the city’s own shader', () => {
    expect(CITY_CUT_FRAGMENT).toContain('texture2D(uUnder, uv)');
  });
});

describe('what is drawn under a span', () => {
  const everywhere = (): boolean => true;
  const ys = (s: ReturnType<typeof spanShape>, part: number): number[] => s.parts.flatMap((p, i) => (p === part ? [s.positions[i * 3 + 1]!] : []));
  const count = (s: ReturnType<typeof spanShape>, part: number): number => s.parts.filter((p) => p === part).length;

  it('is the underside, the ground, a wall across each end, and piers in rows', () => {
    const s = spanShape(SPAN, CFG, ground, deck, everywhere);
    expect(new Set(ys(s, UNDER_PART.soffit))).toEqual(new Set([TOP - CFG.slab]));
    for (const y of ys(s, UNDER_PART.ground)) expect(y).toBeCloseTo(GROUND + 0.04, 5);
    // two walls of four corners, each from under the ground to the underside
    expect(count(s, UNDER_PART.wall)).toBe(8);
    expect(Math.max(...ys(s, UNDER_PART.wall))).toBe(TOP - CFG.slab);
    expect(Math.min(...ys(s, UNDER_PART.wall))).toBeLessThan(GROUND);
    // 100 m of span: rows 25 m apart, three of them between the ends, a pair each, four sides a pier
    expect(count(s, UNDER_PART.pier)).toBe(3 * 2 * 4 * 4);
    expect(Math.max(...ys(s, UNDER_PART.pier))).toBe(TOP - CFG.slab);
    expect(s.indices.length % 3).toBe(0);
    expect(Math.max(...s.indices)).toBe(s.positions.length / 3 - 1);
  });

  it('no pier where a street passes; no wall where the bridge goes on as another road', () => {
    const street = (x: number): boolean => Math.abs(x) > 10;
    expect(count(spanShape(SPAN, CFG, ground, deck, street), UNDER_PART.pier)).toBe(2 * 2 * 4 * 4);
    expect(count(spanShape({ ...SPAN, joined: [false, true] }, CFG, ground, deck, everywhere), UNDER_PART.wall)).toBe(4);
    expect(count(spanShape({ ...SPAN, joined: [true, true] }, CFG, ground, deck, everywhere), UNDER_PART.wall)).toBe(0);
  });

  it('has its walls whatever the terrain holds past the span’s ends (a deck is measured a little past them)', () => {
    const past = (x: number, z: number): number => (Math.abs(z) <= 11 && Math.abs(x) <= 61 ? TOP : NaN);
    expect(count(spanShape(SPAN, CFG, ground, past, everywhere), UNDER_PART.wall)).toBe(8);
  });

  it('a wall too where the deck comes down too low to pass under, in the middle of a span', () => {
    // high over x < 0, on the ground from there on
    const down = (x: number, z: number): number => (Math.abs(z) <= 8 && Math.abs(x) <= 50 ? (x < 0 ? TOP : GROUND + 1) : NaN);
    const s = spanShape(SPAN, CFG, ground, down, everywhere);
    expect(count(s, UNDER_PART.wall)).toBe(8);
  });

  it('every face is wound to face the way it is lit from', () => {
    const s = spanShape(SPAN, CFG, ground, deck, everywhere);
    for (let t = 0; t < s.indices.length; t += 3) {
      const [a, b, c] = [s.indices[t]!, s.indices[t + 1]!, s.indices[t + 2]!].map((i) => [s.positions[i * 3]!, s.positions[i * 3 + 1]!, s.positions[i * 3 + 2]!]) as [number[], number[], number[]];
      const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!],
        v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const i = s.indices[t]!;
      expect(n[0]! * s.normals[i * 3]! + n[1]! * s.normals[i * 3 + 1]! + n[2]! * s.normals[i * 3 + 2]!).toBeGreaterThan(0);
    }
  });

  it('the ground under the deck follows the ground in its middle too', () => {
    const dip = (_x: number, z: number): number => GROUND - (Math.abs(z) < 2 ? 1 : 0);
    const s = spanShape(SPAN, CFG, dip, deck, everywhere);
    expect(Math.min(...ys(s, UNDER_PART.ground))).toBeCloseTo(GROUND - 1 + 0.04, 5);
  });

  it('nothing under a deck not measured yet, or on the ground', () => {
    expect(spanShape(SPAN, CFG, ground, () => NaN, everywhere).indices).toHaveLength(0);
    expect(spanShape(SPAN, CFG, ground, () => GROUND + 1, everywhere).indices).toHaveLength(0);
  });

  it('of a long viaduct only the near part is measured and drawn, with its piers where they stand in all of it', () => {
    const long: Span = { line: new Float32Array([-1000, 0, 1000, 0]), half: 8, joined: [false, false] };
    const everywhereDeck = (_x: number, z: number): number => (Math.abs(z) <= 8 ? TOP : NaN);
    let asked = 0;
    const counted = (x: number, z: number): number => (asked++, everywhereDeck(x, z));
    const near = (x: number): boolean => Math.abs(x) <= 100;
    const part = spanShape(long, CFG, ground, counted, everywhere, near);
    expect(asked).toBeLessThan(200);
    expect(asked).toBeGreaterThan(0);
    const xs = (s: ReturnType<typeof spanShape>): number[] => s.parts.flatMap((p, i) => (p === UNDER_PART.pier ? [Math.round(s.positions[i * 3]!)] : []));
    const all = new Set(xs(spanShape(long, CFG, ground, everywhereDeck, everywhere)));
    const some = xs(part);
    expect(some.length).toBeGreaterThan(0);
    for (const x of some) expect(all.has(x)).toBe(true);
    // cut off where the fog has it, not walled: the span goes on
    expect(part.parts.filter((p) => p === UNDER_PART.wall)).toHaveLength(0);
  });
});
