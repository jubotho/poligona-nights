// Moving traffic round a player who drives down a long straight boulevard: the street
// ahead of them must carry cars, not only the one behind (where new cars may appear unseen).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { Game } from '../src/Game';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import type { NavEdge } from '../src/world/NavGraph';
import { WorldMap } from '../src/world/WorldMap';

function world(seed: number): Game {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  const map = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
  return new Game(map, new AudioSynth(), seed);
}

/** A way along the road of one name, edge after edge, keeping as straight as it goes. */
function along(start: NavEdge, name: string, length: number): NavEdge[] {
  const way = [start];
  let left = length - start.length;
  while (left > 0) {
    const e = way[way.length - 1]!;
    let next: NavEdge | null = null,
      best = 0.7;
    for (const o of e.to.edges) {
      const dot = o.dirX * e.dirX + o.dirY * e.dirY;
      if (o.to !== e.from && o.road.name.includes(name) && dot > best) {
        best = dot;
        next = o;
      }
    }
    if (!next) break;
    way.push(next);
    left -= next.length;
  }
  return way;
}

describe('moving traffic', () => {
  it('fills a boulevard ahead of a player who drives down it', () => {
    const g = world(5);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const car = me.player.vehicle!;
    const name = 'Брюксел';
    // the longest straight run of the boulevard there is
    let way: NavEdge[] = [];
    for (const e of g.world.nav.edges) {
      if (!e.traffic || !e.road.name.includes(name)) continue;
      const w = along(e, name, 1400 * M);
      if (w.reduce((s, x) => s + x.length, 0) > way.reduce((s, x) => s + x.length, 0)) way = w;
    }
    const total = way.reduce((s, x) => s + x.length, 0);
    expect(total).toBeGreaterThan(700 * M);

    // drive it at 50 km/h, looking ahead, and count the cars in sight ahead as we go
    const speed = (50 / 3.6) * M;
    let i = 0,
      t = 0,
      seen = 0,
      looks = 0;
    for (let step = 0; ; step++) {
      const e = way[i]!;
      if (t > e.length) {
        t -= e.length;
        if (++i >= way.length) break;
        continue;
      }
      const angle = Math.atan2(e.dirY, e.dirX);
      const x = e.from.x + e.dirX * t,
        y = e.from.y + e.dirY * t;
      car.place(x, y, angle);
      car.vx = e.dirX * speed;
      car.vy = e.dirY * speed;
      me.player.place(x, y, angle);
      me.player.lookYaw = angle;
      g.step(1 / 60);
      t += speed / 60;
      // after the first 15 s, once a second: cars on the road within 250 m ahead, in a narrow cone
      if (step > 15 * 60 && step % 60 === 0) {
        looks++;
        for (const v of g.vehicles) {
          if (!v.alive || v.brain?.kind !== 'traffic') continue;
          const dx = v.x - x,
            dy = v.y - y;
          const d = Math.hypot(dx, dy);
          if (d < 20 * M || d > 250 * M) continue;
          if ((dx * e.dirX + dy * e.dirY) / d > Math.cos((30 * Math.PI) / 180)) seen++;
        }
      }
    }
    expect(looks).toBeGreaterThan(20);
    // a boulevard of two carriageways, on a busy afternoon: many cars ahead at any moment (none before they could appear far ahead in sight)
    expect(seen / looks).toBeGreaterThan(8);
  }, 60_000);
});
