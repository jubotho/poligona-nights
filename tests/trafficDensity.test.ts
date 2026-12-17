import { describe, expect, it } from 'vitest';
import { insideCircle, LaneIndex, TrafficDensity } from '../src/systems/TrafficDensity';
import type { NavEdge } from '../src/world/NavGraph';

const edge = (x0: number, y0: number, x1: number, y1: number, lanes: number, cls: string): NavEdge =>
  ({
    from: { x: x0, y: y0 },
    to: { x: x1, y: y1 },
    length: Math.hypot(x1 - x0, y1 - y0),
    lanes,
    road: { cls },
  }) as unknown as NavEdge;

describe('TrafficDensity', () => {
  it('finds the stretch of a segment inside a circle', () => {
    const span = insideCircle({ x: -200, y: 0 }, { x: 200, y: 0 }, { x: 0, y: 0 }, 100)!;
    expect(span[0]).toBeCloseTo(0.25);
    expect(span[1]).toBeCloseTo(0.75);
    expect(insideCircle({ x: -200, y: 150 }, { x: 200, y: 150 }, { x: 0, y: 0 }, 100)).toBeNull();
  });

  it('wants cars in proportion to lane length inside the circle and its class', () => {
    const perPx = { primary: 0.01, residential: 0.002 } as Record<string, number>;
    const edges = [
      edge(-1000, 0, 1000, 0, 2, 'primary'), // 200 px inside, 2 lanes → 4 cars
      edge(0, -50, 0, 50, 1, 'residential'), // 100 px inside → 0.2 cars
      edge(0, 500, 100, 500, 3, 'primary'), // outside
      edge(-20, 20, 20, 20, 1, 'footway'), // no cars on this class
    ];
    const d = new TrafficDensity(new LaneIndex(edges, 50), (e) => perPx[e.road.cls] ?? 0);
    d.around({ x: 0, y: 0 }, 100, 1);
    expect(d.target).toBeCloseTo(4.2);
    expect(d.shares.length).toBe(2);
    d.around({ x: 0, y: 0 }, 100, 0.5);
    expect(d.target).toBeCloseTo(2.1);
    // picks the long boulevard far more often
    let n = 0;
    for (let i = 0; i < 100; i++) if (d.pick(() => i / 100)!.edge === edges[0]) n++;
    expect(n).toBeGreaterThan(90);
  });
});
