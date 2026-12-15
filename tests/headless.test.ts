// The simulation runs with no browser: the game server will run this same `Game` in
// Node, fed with commands from the network. Nothing here may need a window, a canvas,
// Web Audio or the 3D view.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { Game } from '../src/Game';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

function headlessGame(seed: number): Game {
  const file = fileURLToPath(new URL('../public/poligona_map.json', import.meta.url));
  const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
  return new Game(world, new InputManager(null), new AudioSynth(), seed);
}

/** Drive with the throttle held for `seconds` of simulation; where the player ends up. */
function drive(g: Game, seconds: number): { x: number; y: number; cars: number } {
  g.state = 'playing';
  g.input.hold('up');
  for (let i = 0; i < seconds * 60; i++) {
    g.step(1 / 60);
    g.input.endFrame();
  }
  return { x: g.player.x, y: g.player.y, cars: g.vehicles.length };
}

describe('the simulation without a browser', () => {
  it('runs in Node: the streets fill and the commands drive the car', () => {
    const g = headlessGame(7);
    const x0 = g.player.x;
    const y0 = g.player.y;
    expect(g.player.vehicle).not.toBeNull();
    const end = drive(g, 5);
    expect(end.cars).toBeGreaterThan(5);
    expect(Math.hypot(end.x - x0, end.y - y0)).toBeGreaterThan(50);
  });

  it('replays: the same seed and the same commands give the same game', () => {
    const a = drive(headlessGame(42), 4);
    const b = drive(headlessGame(42), 4);
    expect(b).toEqual(a);
  });
});
