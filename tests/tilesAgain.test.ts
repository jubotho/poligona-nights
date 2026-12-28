// When Google's tiles that did not come are asked for again (render/three/tilesAgain.ts).
import { describe, expect, it } from 'vitest';
import { GOOGLE_3D } from '../src/data/google3d';
import { TilesAgain } from '../src/render/three/tilesAgain';

describe('tiles that did not come', () => {
  it('are asked for again a while after they are seen missing, not before', () => {
    const again = new TilesAgain({ after: 20, most: 300 });
    expect(again.due(false, 0)).toBe(false);
    expect(again.due(true, 1000)).toBe(false);
    expect(again.due(true, 20_000)).toBe(false);
    expect(again.due(true, 21_000)).toBe(true);
    // asked for: none is missing until they fail again
    expect(again.due(false, 21_250)).toBe(false);
  });

  it('while they still do not come, twice as long is waited each time, up to the most', () => {
    const again = new TilesAgain({ after: 20, most: 300 });
    const asked: number[] = [];
    // a tile that never comes: missing again a moment after each asking
    for (let now = 0; now <= 1_500_000; now += 250) if (again.due(true, now)) asked.push(now / 1000);
    expect(asked.slice(0, 6)).toEqual([20, 60, 140, 300, 600, 900]);
    const gaps = asked.slice(1).map((t, i) => t - asked[i]!);
    expect(Math.max(...gaps)).toBe(300);
  });

  it('once they have come, the next that go missing wait only the first while again', () => {
    const again = new TilesAgain({ after: 20, most: 300 });
    again.due(true, 0);
    expect(again.due(true, 20_000)).toBe(true);
    expect(again.due(true, 21_000)).toBe(false);
    expect(again.due(true, 60_000)).toBe(true);
    // they came: nothing missing when the next asking was due
    for (let now = 60_250; now <= 150_000; now += 250) expect(again.due(false, now)).toBe(false);
    expect(again.due(true, 200_000)).toBe(false);
    expect(again.due(true, 219_000)).toBe(false);
    expect(again.due(true, 220_000)).toBe(true);
  });

  it('the game’s own waits are a player’s patience, never a flood', () => {
    expect(GOOGLE_3D.again.after).toBeGreaterThanOrEqual(10);
    expect(GOOGLE_3D.again.most).toBeGreaterThanOrEqual(GOOGLE_3D.again.after * 4);
  });
});
