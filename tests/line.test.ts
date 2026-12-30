// The line: from a phone booth of one's own to another of one's own (game/Line.ts, `LINE`).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { LINE, LINE_LOOK } from '../src/data/booths';
import type { StoryQuestDef } from '../src/data/quests';
import { TEXT } from '../src/data/text';
import type { Booth } from '../src/entities/Entity';
import { Game } from '../src/Game';
import { playIntent } from '../src/game/Intents';
import type { Intent } from '../src/game/Intents';
import { LINE_CARD, lineLevels } from '../src/game/Line';
import type { Slot } from '../src/game/Slot';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');

/**
 * These tests are about the district's first booth and the booths they add themselves: the
 * others the story has on this map (Дружба's), and their missions, are taken out of the game.
 */
function onlyHome(g: Game): Booth {
  const home = g.booths[0]!;
  g.booths.length = 1;
  for (let i = g.story.length - 1; i >= 0; i--) if (g.story[i]!.booth !== home.id) g.story.splice(i, 1);
  return home;
}

/**
 * A game with one player on foot, the district's booth and two more a way off, each with a
 * mission of its own; the player owns the first `own` of the three.
 */
function play(own = 2): { g: Game; me: Slot; home: Booth; far: Booth; third: Booth } {
  const g = new Game(world, new AudioSynth(), 7);
  const home = onlyHome(g);
  const spot = (u: number, v: number): { x: number; y: number; angle: number } => world.resolveAnchor({ kind: 'rel', u, v, snap: 'curb' });
  const a = spot(0.7, 0.3),
    b = spot(0.6, 0.8);
  const far: Booth = { id: 'far', name: 'Далече', x: a.x, y: a.y, angle: a.angle, label: '' };
  const third: Booth = { id: 'third', name: 'Трета', x: b.x, y: b.y, angle: b.angle, label: '' };
  g.booths.push(far, third);
  const quest = (id: string, booth: string): StoryQuestDef => ({
    id, title: id, tagline: '', giver: g.story[0]!.giver, booth, requires: [], reward: 0, offer: g.story[0]!.offer,
    steps: [{ type: 'SURVIVE_TIMER', seconds: 600, text: 'wait' }], completeText: '', failText: '',
  });
  g.story.push(quest('at_far', 'far'), quest('at_third', 'third'));
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  me.vehicleUse.leave(true);
  // the district's own missions are done: its booth is theirs and has nothing left to ring with
  for (const q of g.story) if (q.booth === home.id) me.quests.completed.add(q.id);
  if (own > 1) me.quests.completed.add('at_far');
  if (own > 2) me.quests.completed.add('at_third');
  me.player.cash = 1000;
  stand(me, home);
  g.step(1 / 60);
  return { g, me, home, far, third };
}

const stand = (me: Slot, b: Booth): void => me.player.place(b.x + 1.2 * M, b.y, 0);
const run = (g: Game, seconds: number): void => {
  for (let i = 0; i < seconds * 60; i++) g.step(1 / 60);
};
/** The interact key, then the card's answer `i`. */
const pick = (g: Game, me: Slot, i: number): void => {
  playIntent(me, { do: 'interact' });
  expect(me.dialog.tree?.id).toBe(LINE_CARD);
  playIntent(me, { do: 'choose', i });
  g.step(1 / 60);
};

describe('the line between phone booths', () => {
  it('is not there with one booth of one\'s own: the key answers the phone as before', () => {
    const { me, home } = play(1);
    expect(me.line.here(home)).toBe(false);
    expect(me.interaction.prompt).toContain(TEXT.prompt.answer);
    playIntent(me, { do: 'interact' });
    expect(me.dialog.tree?.id).not.toBe(LINE_CARD);
  });

  it('a booth that rings is answered, however many are one\'s own', () => {
    const { g, me, far } = play(2);
    // the third booth's mission is the next: standing at it, it rings; standing at one's own, the line
    expect(me.quests.nextStoryQuest()?.id).toBe('at_third');
    expect(me.line.here(far)).toBe(true);
    stand(me, g.booths[2]!);
    g.step(1 / 60);
    expect(me.interaction.prompt).toBe(TEXT.prompt.answer);
    playIntent(me, { do: 'interact' });
    expect(me.dialog.tree?.id).toBe(g.story[0]!.offer);
  });

  it('the card lists the other booths of one\'s own; picked, the line dials, takes the fare and puts the player before that booth', () => {
    const { g, me, home, far } = play(3);
    expect(me.interaction.prompt).toBe(TEXT.line.prompt);
    playIntent(me, { do: 'interact' });
    expect(me.line.open).toBe(true);
    expect(me.line.rows().map((r) => [r.booth.id, r.i])).toEqual([['far', 0], ['third', 1]]);
    // the card: the two booths, the booth's own missions, close
    expect(me.dialog.choices.map((c) => c.label)).toEqual([
      TEXT.line.to('Далече', (dist(far.x, far.y, home.x, home.y) / M / 1000).toFixed(1).replace('.', ','), LINE.fare),
      expect.stringContaining('Трета'),
      TEXT.line.missions,
      TEXT.line.close,
    ]);
    playIntent(me, { do: 'choose', i: 0 });
    g.step(1 / 60);
    expect(me.dialog.active).toBe(false);
    expect(me.line.jump).toMatchObject({ from: home.id, to: 'far' });
    // it says so while it dials, counting down, and nothing is paid yet
    expect(me.interaction.prompt).toBe(TEXT.line.dialling('Далече', LINE.seconds));
    run(g, LINE.seconds - 1);
    expect(me.line.jump).not.toBeNull();
    expect(me.player.cash).toBeGreaterThanOrEqual(1000);
    expect(dist(me.player.x, me.player.y, home.x, home.y) / M).toBeLessThan(LINE.reach);
    const held = me.player.cash;
    run(g, 1.2);
    expect(me.line.jump).toBeNull();
    expect(dist(me.player.x, me.player.y, far.x, far.y) / M).toBeLessThan(LINE.out + 2);
    expect(world.isInsideBuilding(me.player.x, me.player.y)).toBe(false);
    expect(me.player.cash).toBeLessThanOrEqual(held - LINE.fare + 10);
    expect(me.player.cash).toBeGreaterThan(held - LINE.fare - 1);
    expect(me.messages.banner?.title).toBe(TEXT.line.arrived);
    // and back again from there: the line is at every booth of theirs
    expect(me.interaction.prompt).toBe(TEXT.line.prompt);
  });

  it('hangs up, with nothing paid: the key again, a step away, a car, ice, an arrest', () => {
    for (const how of ['key', 'away', 'car', 'ice', 'arrest'] as const) {
      const { g, me, home } = play(2);
      pick(g, me, 0);
      run(g, 1);
      expect(me.line.jump, how).not.toBeNull();
      if (how === 'key') playIntent(me, { do: 'interact' });
      else if (how === 'away') me.player.place(home.x + (LINE.reach + 1) * M, home.y, 0);
      else if (how === 'car') {
        const car = g.spawnVehicle(g.vehicles[0]!.def.id, home.x + 2 * M, home.y, 0)!;
        me.vehicleUse.enter(car);
        expect(me.player.vehicle, how).toBe(car);
      } else if (how === 'ice') me.player.frost.frozen = 5;
      else me.life.busted();
      g.step(1 / 60);
      expect(me.line.jump, how).toBeNull();
      const cash = me.player.cash;
      run(g, 1);
      // (an arrest's own fine is another matter: there are no stars here, so it is nothing)
      expect(me.player.cash, how).toBeGreaterThanOrEqual(cash);
      if (how !== 'arrest') expect(dist(me.player.x, me.player.y, home.x, home.y) / M, how).toBeLessThan(LINE.reach + 4);
    }
  });

  it('is busy while a mission is played, wants its fare, and goes only to a booth of one\'s own', () => {
    const { g, me, home, third } = play(2);
    // not to a booth that is not theirs, whatever is asked
    expect(me.line.dial(third.id)).toBe(false);
    expect(me.line.dial('nowhere')).toBe(false);
    expect(me.line.dial(home.id)).toBe(false);
    // short of the fare: the row is there, greyed, and does nothing
    me.player.cash = LINE.fare - 50;
    playIntent(me, { do: 'interact' });
    expect(me.line.rows()).toEqual([]);
    expect(me.dialog.choices[0]!.label).toBe(TEXT.line.poor('Далече', LINE.fare));
    playIntent(me, { do: 'choose', i: 0 });
    g.step(1 / 60);
    expect(me.line.open).toBe(true);
    expect(me.line.jump).toBeNull();
    // the money comes: the card is laid out anew
    me.player.cash = 1000;
    g.step(1 / 60);
    expect(me.line.rows().length).toBe(1);
    playIntent(me, { do: 'choose', i: me.dialog.choices.length - 1 });
    g.step(1 / 60);
    expect(me.dialog.active).toBe(false);
    // a mission begun: the line is busy, and one that dials hangs up
    pick(g, me, 0);
    expect(me.line.jump).not.toBeNull();
    expect(me.quests.start('at_third')).toBe(true);
    g.step(1 / 60);
    expect(me.line.jump).toBeNull();
    expect(me.interaction.prompt).toBe(TEXT.prompt.lineBusy);
    playIntent(me, { do: 'interact' });
    expect(me.dialog.active).toBe(false);
  });

  it('the booth\'s own missions are a row of the card: its phone is answered once the card is shut', () => {
    const { g, me } = play(2);
    // (the third booth's mission rings elsewhere: this booth offers the ones it gave, to be played again)
    playIntent(me, { do: 'interact' });
    const i = me.dialog.choices.findIndex((c) => c.label === TEXT.line.missions);
    expect(i).toBeGreaterThan(0);
    playIntent(me, { do: 'choose', i });
    g.step(1 / 60);
    g.step(1 / 60);
    expect(me.dialog.tree?.id).toBe(g.story[0]!.offer);
  });

  it('tells of a booth that becomes one\'s own, and that the line is open with the second', () => {
    const { g, me } = play(1);
    const said = (): string[] => me.messages.toasts.map((t) => t.text);
    expect(said()).not.toContain(TEXT.line.yours('Далече'));
    me.quests.completed.add('at_far');
    g.step(1 / 60);
    expect(said()).toContain(TEXT.line.yours('Далече'));
    expect(said()).toContain(TEXT.line.opened(LINE.fare));
  });

  it('a booth of one\'s own that rings has both on its card: the mission that waits first, then the line', () => {
    const { g, me, home, far } = play(2);
    // a mission of the district's booth is to be done yet: it rings there, and the booth stays theirs by the others
    const waits = g.story.filter((q) => q.booth === home.id).at(-1)!;
    me.quests.completed.delete(waits.id);
    g.step(1 / 60);
    g.step(1 / 60);
    expect(me.interaction.rings.has(home.id)).toBe(true);
    expect(me.quests.owns(home.id)).toBe(true);
    expect(me.interaction.prompt).toBe(TEXT.line.promptRings);
    playIntent(me, { do: 'interact' });
    expect(me.line.open).toBe(true);
    expect(me.dialog.choices[0]!.label).toBe(TEXT.line.rings(waits.title));
    expect(me.line.rows().map((r) => [r.booth.id, r.i])).toEqual([['far', 1]]);
    // the line from a booth that rings
    playIntent(me, { do: 'choose', i: 1 });
    g.step(1 / 60);
    expect(me.line.jump).toMatchObject({ to: 'far' });
    run(g, LINE.seconds + 0.2);
    expect(dist(me.player.x, me.player.y, far.x, far.y) / M).toBeLessThan(LINE.out + 2);
    // and its phone: back at it, the first row is the mission
    stand(me, home);
    g.step(1 / 60);
    playIntent(me, { do: 'interact' });
    playIntent(me, { do: 'choose', i: 0 });
    g.step(1 / 60);
    g.step(1 / 60);
    expect(me.dialog.tree?.id).toBe(waits.offer);
  });

  it('a mission that gives way does not hold the line; the card shuts when its player walks off; the fare is wanted when the time is up', () => {
    const { g, me, home } = play(2);
    const paper: StoryQuestDef = { ...g.story.find((q) => q.id === 'at_third')!, id: 'paper', yields: true };
    me.quests.offer(paper);
    expect(me.quests.start('paper')).toBe(true);
    g.step(1 / 60);
    expect(me.line.busy).toBe(false);
    expect(me.interaction.prompt).toBe(TEXT.line.prompt);
    // the card, and a walk away from it
    playIntent(me, { do: 'interact' });
    expect(me.line.open).toBe(true);
    me.player.place(home.x + (LINE.reach + 1) * M, home.y, 0);
    g.step(1 / 60);
    expect(me.dialog.active).toBe(false);
    // the money goes while the line dials: nothing is taken, nobody moves
    stand(me, home);
    g.step(1 / 60);
    pick(g, me, 0);
    expect(me.line.jump).not.toBeNull();
    me.player.cash = LINE.fare - 150;
    run(g, LINE.seconds + 0.2);
    expect(me.line.jump).toBeNull();
    expect(me.player.cash).toBeGreaterThanOrEqual(LINE.fare - 150);
    expect(dist(me.player.x, me.player.y, home.x, home.y) / M).toBeLessThan(LINE.reach);
  });

  it('a booth of one\'s own whose line is busy does not hide someone to talk to beside it', () => {
    const { g, me, home } = play(2);
    expect(me.quests.start('at_third')).toBe(true);
    const n = g.spawnNpc('contact', home.x + 2.2 * M, home.y, { owner: me.id });
    n.talk = g.story[0]!.offer;
    // nearer to the phone than to them, both in reach
    me.player.place(home.x + 1 * M, home.y, 0);
    g.rebuildGrids();
    me.interaction.updatePrompt();
    expect(me.interaction.prompt).toBe(TEXT.prompt.talk(n.type.name));
  });

  it('whoever was after them is left looking where the phone is', () => {
    const { g, me, home, far } = play(2);
    me.wanted.setLevel(2, 'set', 60);
    g.step(1 / 60);
    expect(me.wanted.level).toBeGreaterThan(0);
    pick(g, me, 0);
    // seen at the phone until the last moment
    me.wanted.seen = true;
    me.wanted.lastKnownX = home.x;
    me.wanted.lastKnownY = home.y;
    for (let i = 0; i < (LINE.seconds + 1) * 60 && dist(me.player.x, me.player.y, far.x, far.y) > 5 * M; i++) {
      if (me.line.jump) me.wanted.seen = true;
      g.step(1 / 60);
    }
    expect(dist(me.player.x, me.player.y, far.x, far.y) / M).toBeLessThan(LINE.out + 2);
    run(g, 1);
    expect(me.wanted.level).toBeGreaterThan(0);
    expect(me.wanted.seen).toBe(false);
    expect(dist(me.wanted.lastKnownX, me.wanted.lastKnownY, home.x, home.y) / M).toBeLessThan(40);
  });

  it('says once when the story\'s next mission rings at another booth', () => {
    const { g, me, home } = play(1);
    const said = (): number => me.messages.toasts.filter((t) => t.text === TEXT.line.ringsAt(home.name)).length;
    // (the next one rings at the booth far off: so it stood as they came in, and nothing was said)
    expect(me.interaction.rings.has('far')).toBe(true);
    expect(me.messages.toasts.map((t) => t.text)).not.toContain(TEXT.line.ringsAt('Далече'));
    // that one done, the story is back at the district's booth with a mission left there
    me.quests.completed.add('at_far');
    me.quests.completed.add('at_third');
    me.quests.completed.delete(g.story.filter((q) => q.booth === home.id).at(-1)!.id);
    run(g, 0.5);
    expect(said()).toBe(1);
  });
});

describe('how the jump looks', () => {
  it('its parts come in their order within the line\'s five seconds, and the letters are our own', () => {
    const L = LINE_LOOK;
    expect(L.rain).toBeGreaterThan(0);
    expect(L.apart[0]).toBeLessThan(L.apart[1]);
    expect(L.apart[1]).toBeLessThanOrEqual(L.flight);
    expect(L.flight).toBeLessThan(LINE.seconds - 1);
    // Bulgarian capitals and the digits of a dial, each once
    expect(L.glyphs).toMatch(/^[А-ЪЬЮЯ0-9]+$/);
    expect(new Set(L.glyphs).size).toBe(L.glyphs.length);
    const at = (t: number) => lineLevels({ from: 'a', to: 'b', t, out: -1, drop: -1, heard: t });
    expect(at(0)).toMatchObject({ rain: 0, apart: 0, flying: false, flash: 0 });
    expect(at(L.rain).rain).toBe(1);
    expect(at(L.apart[1])).toMatchObject({ apart: 1, flying: false });
    expect(at(L.flight)).toMatchObject({ flying: true, along: 0 });
    expect(at(LINE.seconds)).toMatchObject({ flying: true, along: 1 });
    // (a browser waits for the server's word a moment longer: the flight holds at its end)
    expect(at(LINE.seconds + 1)).toMatchObject({ flying: true, along: 1 });
    for (let t = 0, was = at(0); t <= LINE.seconds; t += 0.05) {
      const now = at(t);
      expect(now.rain).toBeGreaterThanOrEqual(was.rain);
      expect(now.apart).toBeGreaterThanOrEqual(was.apart);
      expect(now.along).toBeGreaterThanOrEqual(was.along);
      was = now;
    }
    // coming out: a flash, the player put together, the rain gone by the end
    const out = (o: number) => lineLevels({ from: 'a', to: 'b', t: LINE.seconds, out: o, drop: -1, heard: 0 });
    expect(out(0)).toMatchObject({ flying: false, apart: 1, flash: 1, rain: 1 });
    expect(out(L.out)).toMatchObject({ flying: false, apart: 0, flash: 0, rain: 0 });
    // hung up: all of it goes, the flight at once
    const drop = lineLevels({ from: 'a', to: 'b', t: L.flight + 0.5, out: -1, drop: L.drop, heard: 0 });
    expect(drop).toMatchObject({ flying: false, rain: 0, apart: 0 });
  });

  it('its clock runs with the dial, turns to coming out at the other booth, and ends; a line hung up fades', () => {
    const { g, me, far } = play(2);
    expect(me.line.look).toBeNull();
    expect(me.line.unseen(0)).toBe(false);
    pick(g, me, 0);
    run(g, 1);
    expect(me.line.look).toMatchObject({ to: 'far', out: -1, drop: -1 });
    expect(me.line.look!.t).toBeCloseTo(me.line.jump!.t, 5);
    run(g, LINE_LOOK.flight - 1 + 0.2);
    // nothing of them is drawn while the screen is the flight
    expect(lineLevels(me.line.look!).flying).toBe(true);
    for (const time of [0, 0.31, 0.77]) expect(me.line.unseen(time)).toBe(true);
    run(g, LINE.seconds - LINE_LOOK.flight);
    expect(me.line.jump).toBeNull();
    expect(dist(me.player.x, me.player.y, far.x, far.y) / M).toBeLessThan(LINE.out + 2);
    expect(me.line.look!.out).toBeGreaterThanOrEqual(0);
    run(g, LINE_LOOK.out + 0.2);
    expect(me.line.look).toBeNull();
    expect(me.line.unseen(0.5)).toBe(false);
    // hung up half way: no coming out, gone in a moment
    pick(g, me, 0);
    run(g, 2);
    playIntent(me, { do: 'interact' });
    g.step(1 / 60);
    g.step(1 / 60);
    expect(me.line.look).toMatchObject({ out: -1 });
    expect(me.line.look!.drop).toBeGreaterThanOrEqual(0);
    run(g, LINE_LOOK.drop + 0.2);
    expect(me.line.look).toBeNull();
  });

  it('its clock never runs back while a card slows the game, and a step or two from the other booth is still coming out', () => {
    const { g, me, home, far } = play(2);
    pick(g, me, 0);
    run(g, 0.5);
    // a card opens by itself (a sight's): alone, the game goes a tenth as fast under it
    me.dialog.start(g.story[0]!.offer);
    for (let i = 0, was = me.line.look!.t; i < 240; i++) {
      g.step(1 / 60);
      expect(me.line.look!.t).toBeGreaterThanOrEqual(was);
      was = me.line.look!.t;
    }
    expect(me.line.jump!.t).toBeLessThan(1.2);
    expect(me.line.look!.t - me.line.jump!.t).toBeLessThan(0.35);
    me.dialog.end();
    // what a browser sees when its player was put down a few metres off the booth: out, not a line dropped
    me.line.jump = null;
    me.line.look = { from: home.id, to: far.id, t: LINE.seconds, out: -1, drop: -1, heard: LINE.seconds };
    me.player.place(far.x + 6 * M, far.y, 0);
    me.line.present(1 / 60);
    expect(me.line.look).toMatchObject({ out: 0, drop: -1 });
    // and back where they dialled from: the line dropped
    me.line.look = { from: home.id, to: far.id, t: LINE.seconds, out: -1, drop: -1, heard: LINE.seconds };
    me.player.place(home.x + 2 * M, home.y, 0);
    me.line.present(1 / 60);
    expect(me.line.look).toMatchObject({ out: -1, drop: 0 });
  });
});

describe('the line in the shared world', () => {
  it('the server dials and moves the player; their browser is told the card, the countdown and where they came out', () => {
    const g = new Game(world, new AudioSynth(), 9);
    g.shared = true;
    g.resetWorld();
    const home = onlyHome(g);
    const at = world.resolveAnchor({ kind: 'rel', u: 0.7, v: 0.3, snap: 'curb' });
    const far: Booth = { id: 'far', name: 'Далече', x: at.x, y: at.y, angle: at.angle, label: '' };
    g.booths.push(far);
    g.story.push({
      id: 'at_far', title: 'far', tagline: '', giver: g.story[0]!.giver, booth: 'far', requires: [], reward: 0, offer: g.story[0]!.offer,
      steps: [{ type: 'SURVIVE_TIMER', seconds: 600, text: 'wait' }], completeText: '', failText: '',
    });
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    const her = seat.slot!;
    her.state = 'playing';
    her.vehicleUse.leave(true);
    for (const q of g.story) her.quests.completed.add(q.id);
    her.player.cash = 1000;
    stand(her, home);

    // her browser: the same booths (the server's welcome tells them), its own copy of her
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    onlyHome(c);
    c.booths.push({ ...far });
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), id: her.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
    const client = new SharedClient(c, me, net, () => 0);
    let seq = 1;
    /** A step of the server with what she asked, then her browser hears of it and steps too. */
    const turn = (intents: Intent[] = []): void => {
      seat.receive(g, { t: 'cmd', seq: seq++, steps: [{ held: [], stick: [0, 0], look: [0, 0, 0, 0] }], intents: intents.map((it) => [0, it]) });
      seat.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      const snap = seat.snapshot(g, { cues: [], booms: [], pops: [] });
      if (snap) for (const h of handlers) h(snap);
      client.step(1 / 60);
    };
    turn();
    expect(me.interaction.prompt).toBe(TEXT.line.prompt);
    turn([{ do: 'interact' }]);
    turn();
    // the card, and the booth it goes to with its answer: read from what the server told
    expect(me.line.open).toBe(true);
    expect(me.line.rows().map((r) => [r.booth.id, r.i])).toEqual([['far', 0]]);
    turn([{ do: 'choose', i: 0 }]);
    turn();
    expect(me.line.open).toBe(false);
    expect(me.line.jump).toMatchObject({ from: home.id, to: 'far' });
    expect(me.interaction.prompt).toBe(TEXT.line.dialling('Далече', LINE.seconds));
    // the look is this page's own, from what it was told
    expect(me.line.look).toMatchObject({ from: home.id, to: 'far', out: -1 });
    // the server says nothing for a second: the look runs on, and never back
    for (let i = 0, was = me.line.look!.t; i < 60; i++) {
      client.step(1 / 60);
      expect(me.line.look!.t).toBeGreaterThan(was);
      was = me.line.look!.t;
    }
    expect(me.line.look!.t).toBeGreaterThan(me.line.jump!.t + 0.9);
    // its words again: held where it is until the line's own time comes up, not turned back
    for (let i = 0, was = me.line.look!.t; i < 30; i++) {
      turn();
      expect(me.line.look!.t).toBeGreaterThanOrEqual(was);
      was = me.line.look!.t;
    }
    // (what she earns meanwhile by being in the city is not the line's: the fare is told by the step it is taken in)
    let held = her.player.cash,
      paid = 0;
    for (let i = 0; i < (LINE.seconds + 0.5) * 60; i++) {
      turn();
      if (her.player.cash < held) paid += held - her.player.cash;
      held = her.player.cash;
    }
    expect(her.line.jump).toBeNull();
    expect(dist(her.player.x, her.player.y, far.x, far.y) / M).toBeLessThan(LINE.out + 2);
    expect(paid).toBe(LINE.fare);
    // (coming out lasts longer than the half second run past the jump: it is still on, and it is not a line dropped)
    expect(me.line.look?.out).toBeGreaterThanOrEqual(0);
    // and so in her browser: put there at once, not glided across the district
    expect(me.line.jump).toBeNull();
    expect(dist(me.player.x, me.player.y, far.x, far.y) / M).toBeLessThan(LINE.out + 2);
    expect(me.messages.banner?.title).toBe(TEXT.line.arrived);
    expect(me.player.cash).toBe(her.player.cash);
  });
});
