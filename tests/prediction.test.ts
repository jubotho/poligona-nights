// A browser of the shared world moves the cars near it ahead of the game server with
// `PhysicsSystem.predictGroup`. That must be the server's own physics: the same cars, the
// same knocks, the same result, only nothing damaged.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { M } from '../src/core/math';
import { WORLD_CONFIG } from '../src/data/world';
import type { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../public/poligona_map.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

/** A car driven at full throttle into a parked one ahead of it, on the boulevard, nothing else about. */
function crash(): { g: Game; a: Vehicle; b: Vehicle } {
  const g = new Game(world, new AudioSynth(), 3);
  g.vehicles = [];
  g.npcs = [];
  const at = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
  const a = g.spawnVehicle('m5', at.x, at.y, at.angle);
  const b = g.spawnVehicle('m5', at.x + Math.cos(at.angle) * 14 * M, at.y + Math.sin(at.angle) * 14 * M, at.angle + 0.4);
  a.driver = 'player';
  a.input.throttle = 1;
  g.rebuildGrids();
  return { g, a, b };
}

describe('moving cars ahead of the server', () => {
  it('drives and knocks cars just as the server does, and damages nothing', () => {
    const server = crash(),
      browser = crash();
    let met = 0;
    for (let i = 0; i < 150; i++) {
      server.g.physics.step(1 / 60);
      browser.g.physics.predictGroup([browser.a, browser.b], null, 1 / 60, null);
      if (Math.hypot(server.a.x - server.b.x, server.a.y - server.b.y) < 6 * M) met++;
    }
    expect(met).toBeGreaterThan(0);
    for (const k of ['a', 'b'] as const) {
      const s = server[k],
        c = browser[k];
      expect(Math.hypot(s.x - c.x, s.y - c.y)).toBeLessThan(0.05 * M);
      expect(Math.abs(s.angle - c.angle)).toBeLessThan(0.01);
    }
    // the parked one was pushed: it is not where it stood
    const at = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
    const stood = { x: at.x + Math.cos(at.angle) * 14 * M, y: at.y + Math.sin(at.angle) * 14 * M };
    expect(Math.hypot(browser.b.x - stood.x, browser.b.y - stood.y)).toBeGreaterThan(1 * M);
    expect(browser.a.health).toBe(browser.a.def.health);
    expect(browser.b.health).toBe(browser.b.def.health);
    expect(server.b.health).toBeLessThan(server.b.def.health);
  });
});
