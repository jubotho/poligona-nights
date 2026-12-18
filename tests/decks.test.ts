import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { Decks } from '../src/render/three/Decks';
import { packBridges } from '../src/render/three/deckImage';
import { groundImage, packFootprints } from '../src/render/three/groundImage';
import type { GroundCfg } from '../src/render/three/groundImage';
import type { Road } from '../src/world/OsmParser';
import type { WorldMap } from '../src/world/WorldMap';

// a 128 m square image, 2 m a texel, round (0, 0)
const CFG: GroundCfg = { size: 128, texels: 64, bump: 4, smooth: 1, edge: 0, wallMargin: 1.5, crownMargin: 1 };
const N = CFG.texels;
const CELL = CFG.size / N;
/** A bridge running north-north-east across the image, 9 m wide (as a carriageway of бул. Брюксел), its deck 8 m over the ground. */
const DECK = 8;
const HALF = 4.5;
const along = (t: number): { x: number; z: number } => ({ x: -20 + 40 * t, z: 70 - 140 * t });

function bridge(): Road {
  const a = along(0),
    b = along(1);
  return { bridge: true, drivable: true, foot: false, width: HALF * 2 * M, pts: [{ x: a.x * M, y: a.z * M }, { x: b.x * M, y: b.z * M }] } as unknown as Road;
}

/** Distance (m) from the bridge's middle line. */
function off(x: number, z: number): number {
  const a = along(0),
    b = along(1);
  const dx = b.x - a.x,
    dz = b.z - a.z;
  return Math.abs((x - a.x) * dz - (z - a.z) * dx) / Math.hypot(dx, dz);
}

/** Google's city from above: the ground at 0, the deck (and its pavements) at 8, two cars on the deck. */
function image(): Float32Array {
  const px = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = -CFG.size / 2 + (i + 0.5) * CELL,
        z = CFG.size / 2 - (j + 0.5) * CELL;
      const car = (Math.hypot(x - along(0.4).x, z - along(0.4).z) < 2.2 || Math.hypot(x - along(0.6).x, z - along(0.6).z) < 2.2) && off(x, z) < HALF;
      const k = (j * N + i) * 4;
      px[k] = off(x, z) < HALF + 2 ? DECK + (car ? 1.5 : 0) : 0;
      px[k + 1] = 1;
      px[k + 2] = 0.5;
    }
  }
  return px;
}

/** Height at scene metres in an output (rows north to south). */
const at = (h: Float32Array, x: number, z: number): number => h[Math.floor((z + CFG.size / 2) / CELL) * N + Math.floor((x + CFG.size / 2) / CELL)]!;

describe('bridges', () => {
  const fp = packFootprints([], [], packBridges([bridge()]));
  const out = groundImage(image(), new Uint8ClampedArray(N * N * 4), CFG, fp, 0, 0)!;

  it('keep their deck, along all of it, cars and all: what drives on it never drops to the ground', () => {
    expect(out.deck).not.toBeNull();
    for (let t = 0.1; t <= 0.9; t += 0.02) {
      const p = along(t);
      for (const side of [-3, 0, 3]) expect(Math.abs(at(out.deck!.h, p.x + side, p.z) - DECK)).toBeLessThan(0.3);
    }
  });

  it('and the ground under them stays the ground', () => {
    for (let t = 0.1; t <= 0.9; t += 0.05) {
      const p = along(t);
      expect(Math.abs(at(out.h, p.x, p.z))).toBeLessThan(0.3);
    }
    expect(at(out.deck!.e, 50, -50)).toBe(Infinity);
  });
});

describe('who is on a bridge', () => {
  // a deck 9 m wide along z and its pavements, 8 m up in the middle, its ramps down to the street at z = ±100
  const deckAt = (x: number, z: number): number => (Math.abs(x) < HALF + 3 && Math.abs(z) < 100 ? DECK * Math.min(1, (100 - Math.abs(z)) / 40) : NaN);
  const world = { nearestRoad: (x: number) => ({ road: { bridge: true, width: HALF * 2 * M }, dist: Math.abs(x) }) } as unknown as WorldMap;
  const street = (): number => 0;

  it('a car driving onto it at its end rides up, over and down the far end', () => {
    const decks = new Decks(street, deckAt);
    const car = {};
    let top = 0;
    for (let z = -120; z <= 120; z += 1) {
      const h = decks.under(car, 1, z, world)(1, z);
      expect(Math.abs(h - (deckAt(1, z) || 0))).toBeLessThan(1e-6);
      top = Math.max(top, h);
    }
    expect(top).toBe(DECK);
  });

  it('a car crossing under it stays on the street', () => {
    const decks = new Decks(street, deckAt);
    const car = {};
    for (let x = -30; x <= 30; x += 0.5) expect(decks.under(car, x, 0, world)(x, 0)).toBe(0);
  });

  it('one first seen over a deck is on it if it stands on the bridge\'s road', () => {
    const decks = new Decks(street, deckAt);
    expect(decks.under({}, 1, 0, world)(1, 0)).toBe(DECK);
    const below = { nearestRoad: () => null } as unknown as WorldMap;
    expect(decks.under({}, 1, 0, below)(1, 0)).toBe(0);
  });
});
