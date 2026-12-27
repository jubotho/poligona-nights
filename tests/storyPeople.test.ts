import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { Game } from '../src/Game';
import { runAction } from '../src/game/Actions';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import type { AnchorSpec } from '../src/world/WorldMap';

let world: WorldMap;
beforeAll(() => {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
});

it('people a story puts at one spot stand apart, each to be talked to; a group that comes together stays together', () => {
  const s = new Game(world, new AudioSynth(), 5).addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  const other = s.g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  const at: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'curb' };
  for (const tag of ['a', 'b', 'c']) runAction(s, { do: 'spawnNpc', tag, npc: 'civilian', at });
  const stood = s.g.npcs.filter((n) => ['a', 'b', 'c'].includes(n.tag));
  expect(stood).toHaveLength(3);
  for (const one of stood) for (const o of stood) if (one !== o) expect(Math.hypot(one.x - o.x, one.y - o.y) / 14).toBeGreaterThan(4.9);
  expect(stood.every((n) => !world.isInsideBuilding(n.x, n.y))).toBe(true);
  runAction(s, { do: 'spawnNpc', tag: 'crew', npc: 'civilian', at, count: 3 });
  const crew = s.g.npcs.filter((n) => n.tag === 'crew');
  const spot = world.resolveAnchor(at);
  expect(Math.max(...crew.map((n) => Math.hypot(n.x - spot.x, n.y - spot.y) / 14))).toBeLessThan(4);
  // another player's story is another story: its person stands where it was put
  runAction(other, { do: 'spawnNpc', tag: 'theirs', npc: 'civilian', at });
  const theirs = s.g.npcs.find((n) => n.tag === 'theirs')!;
  expect(Math.hypot(theirs.x - spot.x, theirs.y - spot.y) / 14).toBeLessThan(0.1);
});
