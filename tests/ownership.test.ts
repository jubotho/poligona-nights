// Two players in one world: neither can use, pick up or clear what is only the other's,
// and what is let go of is the world's again (src/entities/ownership.ts).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { QUESTS } from '../src/data/quests';
import type { StoryQuestDef } from '../src/data/quests';
import { TEXT } from '../src/data/text';
import { letGo, openTo, ownedBy } from '../src/entities/ownership';
import { makeBrain } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import { runAction } from '../src/game/Actions';
import type { Slot } from '../src/game/Slot';
import { Snapshots } from '../src/net/snapshot';
import type { Job } from '../src/systems/JobGenerator';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

/** Two players on foot side by side on an empty street: no cars, people, pickups, phones or doors. */
function twoPlayers(): { g: Game; a: Slot; b: Slot; x: number; y: number } {
  const g = new Game(world, new AudioSynth(), 7);
  g.shared = true;
  const join = (): Slot => g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  const a = join();
  const b = join();
  for (const s of [a, b]) {
    s.state = 'playing';
    s.vehicleUse.leave(true);
  }
  g.vehicles = [];
  g.npcs = [];
  g.pickups = [];
  g.payphones = [];
  g.rooms.list.length = 0;
  g.rebuildGrids();
  const { x, y } = a.player;
  b.player.place(x, y);
  return { g, a, b, x, y };
}

/** The same job for both: its car, person and thing carry the same tags. */
const JOB: StoryQuestDef = {
  id: 'test_owned', title: 'owned', tagline: '', giver: QUESTS[0]!.giver, payphone: { kind: 'rel', u: 0.5, v: 0.5 }, requires: [], reward: 0, offer: '',
  steps: [{
    type: 'GO_TO_LOCATION', at: { kind: 'rel', u: 0.9, v: 0.9 }, text: 'go',
    onStart: [
      { do: 'spawnVehicle', tag: 'job_car', vehicle: 'golf', at: { kind: 'rel', u: 0.5, v: 0.5 } },
      { do: 'spawnNpc', tag: 'job_man', npc: 'civilian', at: { kind: 'rel', u: 0.5, v: 0.5 } },
      { do: 'spawnPickup', tag: 'job_bag', pickup: 'stash', at: { kind: 'rel', u: 0.5, v: 0.5 } },
    ],
  }],
  completeText: '', failText: '',
};
const TAGS = ['job_car', 'job_man', 'job_bag'];

function bothOnTheJob(): { g: Game; a: Slot; b: Slot } {
  const two = twoPlayers();
  for (const s of [two.a, two.b]) {
    s.quests.offer(JOB);
    expect(s.quests.start(JOB.id)).toBe(true);
  }
  return two;
}
/** Which of the job's things this player's quest still finds. */
const finds = (s: Slot): boolean[] => TAGS.map((t) => s.story.tagged(t).exists);

describe('ownership', () => {
  it('is one slot id, 0 for the world\'s', () => {
    const a = { id: 1 };
    const b = { id: 2 };
    const mine = { owner: 1, tag: 'x' };
    const everyones = { owner: 0, tag: '' };
    expect([ownedBy(mine, a), ownedBy(mine, b), ownedBy(everyones, a)]).toEqual([true, false, false]);
    expect([openTo(mine, a), openTo(mine, b), openTo(everyones, a), openTo(everyones, b)]).toEqual([true, false, true, true]);
    letGo(mine);
    expect(mine).toEqual({ owner: 0, tag: '' });
    expect(openTo(mine, b)).toBe(true);
  });

  it('a snapshot hides another player\'s pickup, and still shows their car and person', () => {
    const { g, a, b, x, y } = twoPlayers();
    const bag = g.spawnPickup('stash', x, y, { owner: a.id })!;
    const kit = g.spawnPickup('medkit', x, y)!;
    const car = g.spawnVehicle('golf', x, y, 0, { owner: a.id, tag: 'job_car' });
    const man = g.spawnNpc('civilian', x, y, { owner: a.id, tag: 'job_man' });
    const told = (s: Slot) => new Snapshots().build(g, s, 0, null, { cues: [], booms: [], pops: [] }, []);
    const toA = told(a);
    const toB = told(b);
    expect(toA.k.map((r) => r[0])).toEqual([bag.id, kit.id]);
    expect(toB.k.map((r) => r[0])).toEqual([kit.id]);
    for (const snap of [toA, toB]) {
      // on the wire the owner is the same one id
      expect(snap.vNew.find((r) => r[0] === car.id)?.[4]).toBe(a.id);
      expect(snap.nNew.find((r) => r[0] === man.id)?.[5]).toBe(a.id);
    }
  });

  it('protects an empty persistent car from the other player until released', () => {
    const { g, a, b, x, y } = twoPlayers();
    const car = g.spawnVehicle('golf', x, y, 0, { owner: a.id, tag: 'job_car' });
    car.persistent = true;
    g.rebuildGrids();
    expect(a.vehicleUse.nearest(3 * M)).toBe(car);
    expect(b.vehicleUse.nearest(3 * M)).toBeNull();
    car.persistent = false;
    expect(b.vehicleUse.nearest(3 * M)).toBe(car);
    car.persistent = true;
    letGo(car);
    expect(b.vehicleUse.nearest(3 * M)).toBe(car);
  });

  it('only its player picks a pickup up, anyone the world\'s', () => {
    const { g, a, b, x, y } = twoPlayers();
    const bag = g.spawnPickup('stash', x, y, { owner: a.id })!;
    b.interaction.collectPickups();
    expect(bag.active).toBe(true);
    a.interaction.collectPickups();
    expect(bag.active).toBe(false);
    const open = g.spawnPickup('stash', x, y)!;
    b.interaction.collectPickups();
    expect(open.active).toBe(false);
  });

  it('only their player talks to a person, until they are let go', () => {
    const { g, a, b } = twoPlayers();
    const n = g.spawnNpc('contact', a.player.x, a.player.y, { owner: a.id });
    n.talk = QUESTS[0]!.offer;
    for (const s of [a, b]) s.player.place(n.x, n.y);
    const talk = TEXT.prompt.talk(n.type.name);
    a.interaction.updatePrompt();
    b.interaction.updatePrompt();
    expect(a.interaction.prompt).toBe(talk);
    expect(b.interaction.prompt).toBe('');
    b.interaction.interact();
    expect(b.dialog.active).toBe(false);
    a.interaction.interact();
    expect(a.dialog.active).toBe(true);
    letGo(n);
    b.interaction.updatePrompt();
    expect(b.interaction.prompt).toBe(talk);
  });

  it('a quest finds and clears only its own player\'s things of the same tags', () => {
    const { g, a, b } = bothOnTheJob();
    expect(finds(a)).toEqual([true, true, true]);
    expect(finds(b)).toEqual([true, true, true]);
    const person = g.npcs.find((n) => n.owner === a.id)!;
    runAction(a, { do: 'dismiss', tag: 'job_man' });
    expect(person).toMatchObject({ owner: 0, tag: '', brain: 'civilian', state: 'walk', fading: true, alive: true });
    for (const tag of TAGS) runAction(a, { do: 'despawn', tag });
    expect(finds(a)).toEqual([false, false, false]);
    expect(finds(b)).toEqual([true, true, true]);
  });

  it('a quest that ends lets go of its own player\'s things only, and its car stays theirs', () => {
    const { g, a, b } = bothOnTheJob();
    const car = g.vehicles.find((v) => v.owner === a.id)!;
    const person = g.npcs.find((n) => n.owner === a.id)!;
    a.quests.fail('');
    expect(car).toMatchObject({ owner: a.id, tag: '', persistent: false, alive: true });
    expect(person).toMatchObject({ owner: 0, tag: '', brain: 'civilian', fading: true, alive: true });
    expect(g.pickups.map((pk) => pk.owner)).toEqual([b.id]);
    expect(finds(b)).toEqual([true, true, true]);
    expect(b.quests.active?.def.id).toBe(JOB.id);
  });

  it('a player who leaves takes only what is theirs', () => {
    const { g, a, b } = bothOnTheJob();
    const { x, y } = a.player;
    const car = g.vehicles.find((v) => v.owner === a.id)!;
    const person = g.npcs.find((n) => n.owner === a.id)!;
    const unit = g.spawnVehicle('golf', x, y, 0, { owner: a.id });
    unit.driver = 'ai';
    unit.brain = makeBrain('pursuit', 'police');
    const worldCar = g.spawnVehicle('golf', x, y, 0, { tag: 'world_car' });
    worldCar.persistent = true;
    const worldMan = g.spawnNpc('contact', x, y, { tag: 'world_man' });
    worldMan.hails = a.id;
    const kit = g.spawnPickup('medkit', x, y)!;

    g.removeSlot(a);
    expect(car).toMatchObject({ owner: 0, tag: '', persistent: false, alive: false });
    expect(person).toMatchObject({ owner: 0, tag: '', talk: '', brain: 'civilian', state: 'walk', fading: true, alive: true });
    // the police after them drive off
    expect(unit).toMatchObject({ owner: 0, alive: true });
    expect(unit.brain?.state).toBe('leaving');
    // what nobody owns is left as it was, but no longer calls the one who left
    expect(worldCar).toMatchObject({ owner: 0, tag: 'world_car', persistent: true, alive: true });
    expect(worldMan).toMatchObject({ owner: 0, tag: 'world_man', hails: 0, brain: 'contact', fading: false });
    expect(g.pickups).toContain(kit);
    expect(g.pickups.some((pk) => pk.owner === a.id)).toBe(false);
    expect(finds(b)).toEqual([true, true, true]);
  });

  it('someone with a job waits for one player, and goes on their way when that player starts anew', () => {
    const { g, a, b } = twoPlayers();
    g.clock.set(12, true);
    let job: Job | null = null;
    for (let i = 0; i < 20 && !job; i++) job = a.encounters.meet(8, 60, false, 'lost_cat');
    expect(job).not.toBeNull();
    const n = g.npcs.find((o) => o.tag === job!.giver.tag)!;
    expect(n).toMatchObject({ owner: a.id, hails: a.id });
    b.player.place(n.x + 0.5 * M, n.y);
    b.interaction.updatePrompt();
    expect(b.interaction.prompt).toBe('');
    b.encounters.reset();
    expect(n).toMatchObject({ owner: a.id, hails: a.id });
    a.encounters.reset();
    expect(n).toMatchObject({ owner: 0, tag: '', talk: '', hails: 0, brain: 'civilian', state: 'walk', fading: true });
  });
});
