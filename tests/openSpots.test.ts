import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, Rng } from '../src/core/math';
import { DAILY_ISSUES } from '../src/data/daily';
import { QUESTS } from '../src/data/quests';
import { WORLD_CONFIG } from '../src/data/world';
import { Game } from '../src/Game';
import { runAction } from '../src/game/Actions';
import type { Slot } from '../src/game/Slot';
import { photoExtras } from '../src/world/Imagery';
import { easySpotNear, isEasy, isHidden, isRoomy, scatter, toBeFound } from '../src/world/OpenSpots';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import type { AnchorSpec } from '../src/world/WorldMap';

/** What a quest sends a player to find is in the open and easily come to: never in a tree, bushes or a wood. */
let world: WorldMap;
let spots: AnchorSpec[];
beforeAll(() => {
  const read = <T>(name: string): T => JSON.parse(readFileSync(fileURLToPath(new URL(`../data/map/${name}`, import.meta.url)), 'utf8')) as T;
  world = new WorldMap(parseOsm(read<OsmData>('osm.json')), 'baked', photoExtras(read('cars.json'), read('canopy.json')));
  const named = world.landmarks.filter((l) => l.name && world.inBounds(l.x, l.y, 60 * M));
  spots = named.filter((_, i) => i % 6 === 0).map((l) => ({ kind: 'landmark', name: l.name, id: l.id }));
});
const player = (): Slot => new Game(world, new AudioSynth(), 5).addSlot({ input: new InputManager(null), audio: new AudioSynth() });

describe('What a player is sent to find', () => {
  it('is scattered in the open, a step from a pavement or a path, within its ring and apart', () => {
    const rng = new Rng(11);
    let easy = 0,
      all = 0;
    for (const spec of spots) {
      const at = world.resolveAnchor({ ...spec, snap: 'curb' }, false);
      const lie = scatter(world, at.x, at.y, 30, 5, 4, rng);
      expect(lie).toHaveLength(5);
      for (const p of lie) {
        all++;
        if (isEasy(world, p.x, p.y)) easy++;
        expect(isHidden(world, p.x, p.y), `${at.label}: in a tree, bushes or a wall`).toBe(false);
        expect(Math.hypot(p.x - at.x, p.y - at.y)).toBeLessThanOrEqual(30 * M + 0.01);
      }
    }
    expect(all).toBeGreaterThan(1000);
    expect(easy / all).toBeGreaterThan(0.97);
  });

  it('stands on open pavement wherever a place is asked for by its kerb', () => {
    const hidden = spots.filter((spec) => {
      const a = world.resolveAnchor({ ...spec, snap: 'curb' }, false);
      return isHidden(world, a.x, a.y);
    });
    expect(hidden.map((s) => (s as { name: string }).name)).toEqual([]);
  });

  it('is brought out of the trees when its place is in them, a person as well as a thing, and else lies just there', () => {
    // a crown with open ground near by, and somewhere open
    const crown = world.crowns.find((c) => c.r > 2.5 && world.inBounds(c.x, c.y, 80 * M) && easySpotNear(world, c.x, c.y, 40))!;
    const real = world.resolveAnchor.bind(world);
    const s = player();
    world.resolveAnchor = () => ({ x: crown.x, y: crown.y, angle: 0, label: '' });
    try {
      runAction(s, { do: 'spawnPickup', tag: 'cat', pickup: 'lost_item', at: { kind: 'rel', u: 0, v: 0 } });
      runAction(s, { do: 'spawnNpc', tag: 'aunt', npc: 'civilian', at: { kind: 'rel', u: 0, v: 0 } });
    } finally {
      world.resolveAnchor = real;
    }
    const cat = s.story.tagged('cat'),
      aunt = s.story.tagged('aunt');
    expect(isEasy(world, cat.x, cat.y)).toBe(true);
    expect(isEasy(world, aunt.x, aunt.y)).toBe(true);
    expect(Math.hypot(cat.x - crown.x, cat.y - crown.y)).toBeLessThan(42 * M);
    // where there is room round it already, a thing lies just there
    const at = spots.map((spec): AnchorSpec => ({ ...spec, snap: 'curb' })).find((spec) => {
      const a = world.resolveAnchor(spec, false);
      return isRoomy(world, a.x, a.y);
    })!;
    const spot = world.resolveAnchor(at);
    runAction(s, { do: 'spawnPickup', tag: 'box', pickup: 'parcel', at });
    expect(s.story.tagged('box')).toMatchObject({ x: spot.x, y: spot.y });
  });

  it('a single thing lies with room round it, not in a narrow yard between a block and its trees', () => {
    let tight = 0,
      roomy = 0,
      all = 0;
    for (const spec of spots) {
      for (const bearing of [45, 200]) {
        const a = world.resolveAnchor({ kind: 'near', of: { ...spec, snap: 'none' }, dist: 9, bearing, snap: 'open' }, false);
        const p = toBeFound(world, a.x, a.y);
        all++;
        if (!isRoomy(world, a.x, a.y)) tight++;
        if (isRoomy(world, p.x, p.y)) roomy++;
        expect(isHidden(world, p.x, p.y), a.label).toBe(false);
        expect(isEasy(world, p.x, p.y) || !easySpotNear(world, a.x, a.y, 60), a.label).toBe(true);
      }
    }
    // the open spot by a place is often a tight one, what is put there to be found hardly ever
    expect(tight / all).toBeGreaterThan(0.2);
    expect(roomy / all).toBeGreaterThan(0.9);
  });

  it('is so for every person and thing the story, the paper and the city put out', () => {
    const s = player();
    for (const q of [...QUESTS.filter((x) => !x.needs), ...DAILY_ISSUES.flatMap((i) => i.missions.filter((m) => !m.needs).map((m) => m.quest))]) {
      for (const step of q.steps) {
        for (const a of [...(step.onStart ?? []), ...(step.onDone ?? [])]) if (a.do === 'spawnNpc' || a.do === 'spawnPickup') runAction(s, a);
      }
    }
    const put = [...s.g.npcs, ...s.g.pickups].filter((o) => o.owner === s.id);
    expect(put.length).toBeGreaterThan(5);
    for (const o of put) expect(isHidden(world, o.x, o.y), String(o.tag)).toBe(false);
    for (const p of WORLD_CONFIG.pickups) {
      const a = world.resolveAnchor(p.at);
      expect(isHidden(world, a.x, a.y), a.label).toBe(false);
    }
  });
});
