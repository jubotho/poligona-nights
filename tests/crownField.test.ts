import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { CrownField } from '../src/world/CrownField';
import { WorldMap } from '../src/world/WorldMap';
import { readMap } from '../server/mapFiles';

const M = 14;

describe('Tree crowns on the game server', () => {
  it('finds a crown near a spot, packed, as the objects do', () => {
    const f = new CrownField([0, 0, 5, 100 * M, 0, 2, -3000 * M, 500 * M, 8]);
    expect(f.count).toBe(3);
    expect(f.near(0, 4 * M, 0)).toBe(true); // under the first
    expect(f.near(0, 6 * M, 0)).toBe(false);
    expect(f.near(0, 6 * M, 2 * M)).toBe(true); // within the gap of its edge
    expect(f.near(100 * M, 1.5 * M, 0)).toBe(true);
    expect(f.near(-3000 * M, 507 * M, 0)).toBe(true);
    expect(f.near(50 * M, 50 * M, 1 * M)).toBe(false);
    expect(new CrownField([]).near(0, 0, 100)).toBe(false);
  });

  it('keeps the city\'s crowns for the simulation where the view\'s are left out, and agrees with them', () => {
    const dir = fileURLToPath(new URL('../public/map', import.meta.url));
    const full = readMap(dir)!;
    const sim = readMap(dir, { noView: true })!;
    expect(sim.data.crowns.length).toBe(0);
    expect(sim.data.crownsPacked!.length).toBe(full.data.crowns.length * 3);
    expect(full.data.crowns.length).toBeGreaterThan(1000);
    const a = WorldMap.fromData(full.data),
      b = WorldMap.fromData(sim.data);
    expect(b.crownField?.count).toBe(full.data.crowns.length);
    const rng = new Rng(7);
    let under = 0;
    for (let i = 0; i < 4000; i++) {
      const c = full.data.crowns[Math.floor(rng.next() * full.data.crowns.length)]!;
      // round a crown, inside and out of it
      const x = c.x + (rng.next() - 0.5) * 40 * M,
        y = c.y + (rng.next() - 0.5) * 40 * M;
      const want = a.nearCrown(x, y, 1.5 * M);
      expect(b.nearCrown(x, y, 1.5 * M)).toBe(want);
      if (want) under++;
    }
    expect(under).toBeGreaterThan(500);
  });
});
