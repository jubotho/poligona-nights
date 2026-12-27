// What a player is doing, and what they are shown of their controls for it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager, KEY_BINDINGS } from '../src/core/InputManager';
import { PLAYING } from '../src/data/doing';
import { HINTS, HINT_LEVELS, KEY_HINTS, TIPS } from '../src/data/hints';
import { TOUCH_BUTTONS } from '../src/data/phone';
import { TEXT } from '../src/data/text';
import { Game } from '../src/Game';
import { doing, has, shows } from '../src/game/Doing';
import { Hints } from '../src/game/Hints';
import type { HintStore } from '../src/game/Hints';
import type { Slot } from '../src/game/Slot';
import { knownStat } from '../src/game/Tally';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

/** A player in a world of their own, playing: at the wheel of their car, as a new game starts. */
function player(): { g: Game; me: Slot } {
  const g = new Game(world, new AudioSynth(), 7);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.reset();
  me.state = 'playing';
  return { g, me };
}

describe('what a player is doing', () => {
  it('follows them from the wheel to the street, the map, a photo and the pause', () => {
    const { g, me } = player();
    expect(doing(me)).toBe('car');
    me.vehicleUse.leave();
    expect(me.player.vehicle).toBeNull();
    expect(doing(me)).toBe('foot');
    me.mapOpen = true;
    expect(doing(me)).toBe('map');
    me.mapOpen = false;
    me.state = 'paused';
    expect(doing(me)).toBe('none');
    me.state = 'playing';
    // beside the car they stepped out of: the interact key has something to do
    g.step(1 / 60);
    expect(has(me, 'prompt')).toBe(true);
    expect(has(me, 'aloft')).toBe(false);
  });

  it('knows what the car at hand has, and nothing of it on foot', () => {
    const { me } = player();
    const car = me.driving!;
    expect(has(me, 'radio')).toBe(!!car.def.radio);
    expect(has(me, 'hose')).toBe(false);
    expect(has(me, 'airborne')).toBe(false);
    expect(has(me, 'alone')).toBe(true);
    expect(has(me, 'shared')).toBe(false);
    me.vehicleUse.leave();
    expect(has(me, 'radio')).toBe(false);
  });

  it('shows a thing only in its modes, with all it needs and nothing it is kept from', () => {
    const { me } = player();
    expect(shows(me, 'car', { modes: ['car', 'plane'] })).toBe(true);
    expect(shows(me, 'car', { modes: ['foot'] })).toBe(false);
    expect(shows(me, 'car', { needs: ['hose'] })).toBe(false);
    expect(shows(me, 'car', { unless: ['hose', 'airborne'] })).toBe(true);
    expect(shows(me, 'car', { unless: ['alone'] })).toBe(false);
    expect(shows(me, 'car', {})).toBe(true);
  });

  it("picks a phone's buttons by the same words", () => {
    const { me } = player();
    const ids = (mode: ReturnType<typeof doing>): string[] =>
      TOUCH_BUTTONS.filter((b) => b.modes.includes(mode) && (!b.needs || has(me, b.needs))).map((b) => b.id);
    expect(ids(doing(me))).toContain('get_out');
    expect(ids(doing(me))).not.toContain('spray');
    me.vehicleUse.leave();
    expect(ids(doing(me))).toContain('jump');
    expect(ids(doing(me))).not.toContain('warm');
  });
});

/** What a browser would keep, in a variable. */
function memory(text: string | null = null): HintStore & { text: string | null } {
  const m = { text, read: (): string | null => m.text, write: (t: string): void => void (m.text = t) };
  return m;
}

/** A player with hints of their own to step: `touch`, on a phone. */
function hinted(touch = false, store = memory()): { g: Game; me: Slot; hints: Hints; store: ReturnType<typeof memory>; wait: (seconds: number) => void } {
  const g = new Game(world, new AudioSynth(), 7);
  const me = g.addSlot({ input: new InputManager(null, touch), audio: new AudioSynth() });
  me.reset();
  me.state = 'playing';
  const hints = new Hints(me, store);
  const wait = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 0.25) hints.frame(0.25);
  };
  return { g, me, hints, store, wait };
}

describe('the hints as data', () => {
  it('gives every key and tip a name of its own', () => {
    for (const list of [KEY_HINTS, TIPS]) expect(new Set(list.map((d) => d.id)).size).toBe(list.length);
  });

  it('lists a way out of every vehicle and the keys of every way of playing, also in the short list', () => {
    for (const mode of PLAYING) {
      expect(KEY_HINTS.some((k) => k.modes?.includes(mode)), mode).toBe(true);
      expect(KEY_HINTS.some((k) => k.main && k.modes?.includes(mode)), `${mode}: nothing in the short list`).toBe(true);
    }
    for (const mode of ['car', 'plane', 'ride'] as const) expect(KEY_HINTS.some((k) => k.main && k.modes?.includes(mode) && k.keys.includes('F')), mode).toBe(true);
    // what the interact key would do here stands first on foot, in the prompt's own words
    const act = KEY_HINTS.find((k) => k.context)!;
    expect(act).toMatchObject({ keys: ['F'], main: true, glow: true, needs: ['prompt'] });
  });

  it('never names a key to a phone, and keeps a tip to a few lines', () => {
    for (const t of TIPS) {
      const phone = t.touch ?? t.text;
      expect(phone, `${t.id}: a phone is told of a key`).not.toMatch(/\[/);
      expect(t.text.length, `${t.id} is long`).toBeLessThanOrEqual(125);
      expect(phone.length, `${t.id} is long on a phone`).toBeLessThanOrEqual(125);
      // a key's cap closes
      expect((t.text.match(/\[/g) ?? []).length).toBe((t.text.match(/\]/g) ?? []).length);
    }
  });

  it('ends a tip only by a count the game keeps', () => {
    for (const t of TIPS) {
      if (!t.until) continue;
      const { n, best, seen } = t.until;
      expect([n, best, seen].filter(Boolean).length, t.id).toBe(1);
      if (n) expect(knownStat('n', n), `${t.id}: ${n}`).toBe(true);
      if (best) expect(knownStat('best', best), `${t.id}: ${best}`).toBe(true);
      if (seen) expect(knownStat('seen', seen), `${t.id}: ${seen}`).toBe(true);
    }
  });

  it('has a word for every level, and steps through them by the key the list names', () => {
    for (const l of HINT_LEVELS) {
      expect(TEXT.pause.hints[l]).toBeTruthy();
      expect(TEXT.hints.level(l, HINTS.key)).toBeTruthy();
    }
    expect(KEY_BINDINGS.help).toContain(`Key${HINTS.key}`);
  });
});

describe('the list of keys', () => {
  it('follows the player from the wheel to the street', () => {
    const { g, me, hints } = hinted();
    const ids = (): string[] => hints.keys().map((k) => k.id);
    expect(ids()[0]).toBe('leave');
    expect(ids()).toEqual(expect.arrayContaining(['drive', 'handbrake', 'horn', 'map', 'pause']));
    expect(ids()).not.toContain('walk');
    me.vehicleUse.leave();
    g.step(1 / 60);
    // beside the car: what F would do here comes first
    expect(ids()[0]).toBe('act');
    expect(ids()).toEqual(expect.arrayContaining(['walk', 'run', 'jump', 'throw']));
    expect(ids()).not.toContain('leave');
    me.mapOpen = true;
    expect(ids()).toEqual([]);
  });

  it('shows every key to a new player, the main ones to an old hand, and what the player chose to both', () => {
    const { me, hints, store } = hinted();
    expect(hints.level).toBe('all');
    me.stats.n.time = HINTS.newFor + 1;
    expect(hints.level).toBe('main');
    expect(hints.keys().map((k) => k.id)).toEqual(['leave']);
    expect(hints.step()).toBe('off');
    expect(hints.keys()).toEqual([]);
    expect(hints.step()).toBe('all');
    expect(hints.keys().length).toBeGreaterThan(5);
    // the browser remembers the choice
    const again = hinted(false, memory(store.text));
    again.me.stats.n.time = HINTS.newFor + 1;
    expect(again.hints.level).toBe('all');
  });
});

describe('the tips', () => {
  const T = HINTS.tips;

  it('tell a new player at the wheel how to get out, then let the tip go', () => {
    const { hints, wait } = hinted();
    expect(hints.tip).toBeNull();
    wait(8);
    expect(hints.tip?.id).toBe('leave');
    expect(hints.words(hints.tip!)).toContain('[F]');
    wait(T.stay + 1);
    expect(hints.tip).toBeNull();
  });

  it('speak of buttons on a phone, and say nothing there of what only a keyboard does', () => {
    const { hints, wait } = hinted(true);
    wait(8);
    expect(hints.tip?.id).toBe('leave');
    expect(hints.words(hints.tip!)).toBe(TIPS.find((t) => t.id === 'leave')!.touch);
    const told = new Set<string>();
    for (let i = 0; i < 2400; i++) {
      hints.frame(0.5);
      if (hints.tip) told.add(hints.tip.id);
    }
    expect(told.size).toBeGreaterThan(8);
    for (const id of told) expect(TIPS.find((t) => t.id === id)!.touch, id).not.toBe('');
  });

  it('take a tip down at once when its moment has passed, and never tell what the player has done', () => {
    const { g, me, hints, wait } = hinted();
    wait(8);
    expect(hints.tip?.id).toBe('leave');
    me.vehicleUse.leave();
    g.step(1 / 60);
    wait(1);
    expect(hints.tip).toBeNull();
    // they have walked, and have taken a car before: neither is told again
    me.stats.n.walk = 12;
    me.stats.n.taken = 1;
    const told = new Set<string>();
    for (let i = 0; i < 1200; i++) {
      hints.frame(0.5);
      if (hints.tip) told.add(hints.tip.id);
    }
    expect(told.has('enter')).toBe(false);
    expect(told.has('leave')).toBe(false);
    expect(told.has('map')).toBe(true);
  });

  it('wait while a banner has the screen, and say nothing when switched off', () => {
    const { me, hints, wait } = hinted();
    me.messages.showBanner('Постижение', '', '#fff', 999);
    wait(30);
    expect(hints.tip).toBeNull();
    me.messages.clear();
    wait(4);
    expect(hints.tip).not.toBeNull();
    while (hints.level !== 'off') hints.step();
    expect(hints.tip).toBeNull();
    wait(600);
    expect(hints.tip).toBeNull();
  });

  it('bring a fact now and then, each in its turn, and tell a how at most twice', () => {
    const { hints, store } = hinted();
    const order: string[] = [];
    let last: string | null = null;
    for (let i = 0; i < 2 * 3600; i++) {
      hints.frame(0.5);
      const id = hints.tip?.id ?? null;
      if (id && id !== last) order.push(id);
      last = id;
    }
    const kind = (id: string): string => TIPS.find((t) => t.id === id)!.kind;
    const facts = order.filter((id) => kind(id) === 'fact');
    // an hour of play: a fact every `every` seconds or so, and a round of them holds no fact twice
    expect(facts.length).toBeGreaterThan(3600 / (T.every + T.stay + T.gap) - 2);
    const alone = TIPS.filter((t) => t.kind === 'fact' && !t.needs?.includes('shared')).length;
    expect(new Set(facts.slice(0, alone)).size).toBe(alone);
    for (const t of TIPS.filter((t) => t.kind === 'how')) expect(order.filter((id) => id === t.id).length, t.id).toBeLessThanOrEqual(t.until ? T.times : 1);
    // and what was told is the browser's to remember: nothing of it comes again
    const next = hinted(false, memory(store.text));
    const told = new Set<string>();
    for (let i = 0; i < 1200; i++) {
      next.hints.frame(0.5);
      if (next.hints.tip) told.add(next.hints.tip.id);
    }
    for (const id of told) expect(kind(id), id).toBe('fact');
  });

  it('keep a fact for a quiet moment, and tell at once what cannot wait', () => {
    const { me, hints, wait } = hinted();
    wait(8);
    expect(hints.tip?.id).toBe('leave');
    wait(T.stay);
    expect(hints.tip).toBeNull();
    // the police come: told with no gap after the tip before
    me.wanted.setLevel(2, 'set', 9999);
    wait(T.settle + 1);
    expect(hints.tip?.id).toBe('chase');
    const told = new Set<string>();
    for (let i = 0; i < 2400; i++) {
      hints.frame(0.5);
      if (hints.tip) told.add(hints.tip.id);
    }
    for (const id of told) expect(TIPS.find((t) => t.id === id)!.kind, `${id} during a chase`).toBe('how');
  });

  it('speak of an arrow only while it is there', () => {
    const { g, me } = hinted();
    expect(has(me, 'ringing')).toBe(false);
    g.step(1 / 60);
    // a new player: the first mission's phone rings, and the main arrow leads to it
    expect(me.gps.main()).not.toBeNull();
    expect(has(me, 'ringing')).toBe(true);
    // a point of their own on the map takes the arrow
    const f = me.focus();
    me.gps.waypoint = { x: f.x + 4000, y: f.y };
    expect(has(me, 'ringing')).toBe(false);
    expect(has(me, 'hailed')).toBe(me.gps.side() !== null);
  });

  it('are all or none on a phone, which has no list of keys', () => {
    const { hints } = hinted(true);
    expect(hints.level).toBe('all');
    expect(hints.step()).toBe('off');
    expect(hints.step()).toBe('all');
  });

  it('show a fact on the title and pause screens, another every few seconds', () => {
    const { hints } = hinted();
    const a = hints.fact(0),
      b = hints.fact(HINTS.menuEvery + 1);
    expect(a?.kind).toBe('fact');
    expect(b?.kind).toBe('fact');
    expect(b).not.toBe(a);
    expect(hints.fact(1)).toBe(a);
    // alone, nothing of the shared world
    for (let i = 0; i < TIPS.length; i++) expect(hints.fact(i * HINTS.menuEvery)?.needs ?? []).not.toContain('shared');
  });

  it('survive what is not theirs in the browser', () => {
    for (const junk of ['{', '[]', '"x"', '{"level":"loud","told":{"leave":"x"},"next":-4}']) {
      const { hints, wait } = hinted(false, memory(junk));
      expect(hints.level).toBe('all');
      wait(8);
      expect(hints.tip?.id).toBe('leave');
    }
  });
});
