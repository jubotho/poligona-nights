import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { Game } from '../src/Game';
import { RUNAWAY } from '../src/data/npcs';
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

it('things a story scatters lie round the spot, out of walls, a few steps from each other, and only its player sees them as theirs', () => {
  const s = new Game(world, new AudioSynth(), 5).addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  const at: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'curb' };
  runAction(s, { do: 'spawnPickup', tag: 'letters', pickup: 'letter', at, count: 6, spread: 30 });
  const spot = world.resolveAnchor(at);
  const lie = s.g.pickups.filter((p) => p.tag === 'letters');
  expect(lie).toHaveLength(6);
  expect(lie.every((p) => p.owner === s.id && !world.isInsideBuilding(p.x, p.y) && Math.hypot(p.x - spot.x, p.y - spot.y) / 14 <= 30)).toBe(true);
  for (const a of lie) for (const b of lie) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y) / 14).toBeGreaterThanOrEqual(4);
  expect(s.story.everyTagged('letters')).toHaveLength(6);
  // one alone lies where it was put
  runAction(s, { do: 'spawnPickup', tag: 'one', pickup: 'parcel', at });
  expect(s.story.everyTagged('one')).toEqual([{ exists: true, alive: true, x: spot.x, y: spot.y }]);
});

it('someone told to run away runs from their player until far enough, and stands once out of breath; told to stay, they stand', () => {
  const g = new Game(world, new AudioSynth(), 5);
  const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  g.resetWorld();
  s.state = 'playing';
  const at: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'curb' };
  runAction(s, { do: 'spawnNpc', tag: 'kolyo', npc: 'civilian', at });
  const n = g.npcs.find((o) => o.tag === 'kolyo')!;
  const from = { x: n.x, y: n.y };
  const away = (): number => Math.hypot(n.x - s.player.x, n.y - s.player.y) / 14;
  s.player.place(n.x + 30 * 14, n.y, 0);
  runAction(s, { do: 'runAway', tag: 'kolyo' });
  for (let i = 0; i < 120; i++) g.step(1 / 60);
  expect(Math.hypot(n.x - from.x, n.y - from.y) / 14, 'nobody near: they wait').toBeLessThan(0.5);
  s.player.place(n.x + 4 * 14, n.y, 0);
  for (let i = 0; i < 60 * 4; i++) g.step(1 / 60);
  expect(away()).toBeGreaterThan(RUNAWAY.scare);
  expect(world.isInsideBuilding(n.x, n.y)).toBe(false);
  // far from where they began they are out of breath
  n.homeX = n.x + (RUNAWAY.leash + 5) * 14;
  const tired = { x: n.x, y: n.y };
  s.player.place(n.x + 3 * 14, n.y, 0);
  for (let i = 0; i < 120; i++) g.step(1 / 60);
  expect(Math.hypot(n.x - tired.x, n.y - tired.y) / 14).toBeLessThan(1);
  n.homeX = n.x;
  runAction(s, { do: 'stay', tag: 'kolyo' });
  const stood = { x: n.x, y: n.y };
  for (let i = 0; i < 120; i++) g.step(1 / 60);
  expect(Math.hypot(n.x - stood.x, n.y - stood.y) / 14).toBeLessThan(0.5);
});

it('someone told to walk goes by the pavements to where they were sent, and waits there', () => {
  const g = new Game(world, new AudioSynth(), 5);
  const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  g.resetWorld();
  s.state = 'playing';
  const at: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'curb' };
  const to: AnchorSpec = { kind: 'near', of: { kind: 'landmark', name: 'Gabco', snap: 'none' }, dist: 60, bearing: 90, snap: 'curb' };
  runAction(s, { do: 'spawnNpc', tag: 'gosho', npc: 'civilian', at });
  const n = g.npcs.find((o) => o.tag === 'gosho')!;
  const goal = world.resolveAnchor(to);
  const way = Math.hypot(goal.x - n.x, goal.y - n.y) / 14;
  expect(way).toBeGreaterThan(20);
  runAction(s, { do: 'walk', tag: 'gosho', to });
  s.player.place(n.x, n.y, 0);
  let t = 0;
  for (; t < 60 * 240 && Math.hypot(goal.x - n.x, goal.y - n.y) > 2.5 * 14; t++) g.step(1 / 60);
  expect(Math.hypot(goal.x - n.x, goal.y - n.y) / 14, `walked for ${Math.round(t / 60)} s of a way of ${Math.round(way)} m`).toBeLessThan(2.6);
  for (let i = 0; i < 60; i++) g.step(1 / 60);
  expect(Math.hypot(n.vx, n.vy)).toBeLessThan(1);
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
