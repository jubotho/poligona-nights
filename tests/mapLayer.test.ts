// The flat map's streets (MapLayer): found once for a view and kept while the view slides
// within what was searched. Held here: what is drawn is what a fresh search would draw.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AABB } from '../src/core/math';
import { MapLayer } from '../src/render/hud/MapLayer';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

/** A path that remembers what was traced into it, so a stroke can be told from another. */
class Traced {
  readonly points: number[] = [];
  moveTo(x: number, y: number): void {
    this.points.push(x, y);
  }
  lineTo(x: number, y: number): void {
    this.points.push(x, y);
  }
  closePath(): void {}
}

/** A canvas that only notes which paths were stroked, in order. */
function canvas(): { ctx: CanvasRenderingContext2D; stroked: string[] } {
  const stroked: string[] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_, name) => (name === 'stroke' ? (p: Traced) => stroked.push(p.points.slice(0, 6).join(',')) : () => {}),
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, stroked };
}

let world: WorldMap;
let searches = 0;
beforeAll(() => {
  (globalThis as unknown as { Path2D: typeof Traced }).Path2D = Traced;
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
  const query = world.roadGrid.query.bind(world.roadGrid);
  world.roadGrid.query = ((...a: Parameters<typeof query>) => (searches++, query(...a))) as typeof query;
});

/** A view as wide as the minimap's (about 220 m), `dx` world units along from a street in the middle of the map. */
function view(dx: number): AABB {
  const road = world.roads[Math.floor(world.roads.length / 2)]!;
  const x = road.pts[0]!.x + dx,
    y = road.pts[0]!.y;
  return { minX: x - 1500, minY: y - 1500, maxX: x + 1500, maxY: y + 1500 };
}

describe("the flat map's streets", () => {
  it('are searched for once while the view slides within what was searched, and drawn as a fresh search would draw them', () => {
    const layer = new MapLayer(world, null);
    searches = 0;
    for (let dx = 0; dx <= 500; dx += 50) {
      const kept = canvas(),
        fresh = canvas();
      layer.draw(kept.ctx, view(dx), 0.06, false);
      new MapLayer(world, null).draw(fresh.ctx, view(dx), 0.06, false);
      expect(kept.stroked.length).toBeGreaterThan(5);
      // the same streets, in the same order (a street the grid hands over that does not reach the view is passed over by both)
      expect(kept.stroked).toEqual(fresh.stroked);
    }
    // eleven views by the layer that keeps, one search; eleven fresh layers, a search each
    expect(searches).toBe(1 + 11);
  });

  it('are searched for again once the view leaves what was searched, when the map holds other cells, and for a view much narrower', () => {
    const layer = new MapLayer(world, null);
    const draw = (v: AABB): number => {
      const before = searches;
      layer.draw(canvas().ctx, v, 0.06, false);
      return searches - before;
    };
    expect(draw(view(0))).toBe(1);
    expect(draw(view(300))).toBe(0);
    // a fifth of the view's width is searched past its edge: 600 here
    expect(draw(view(700))).toBe(1);
    expect(draw(view(700))).toBe(0);
    world.rev++;
    expect(draw(view(700))).toBe(1);
    world.rev--;
    // the whole map's view, then the minimap's inside it: not the whole map's streets again every frame
    const v = view(700);
    expect(draw({ minX: v.minX - 20000, minY: v.minY - 20000, maxX: v.maxX + 20000, maxY: v.maxY + 20000 })).toBe(1);
    const narrow = canvas();
    const before = searches;
    layer.draw(narrow.ctx, v, 0.06, false);
    expect(searches - before).toBe(1);
    const fresh = canvas();
    new MapLayer(world, null).draw(fresh.ctx, v, 0.06, false);
    expect(narrow.stroked).toEqual(fresh.stroked);
  });
});
