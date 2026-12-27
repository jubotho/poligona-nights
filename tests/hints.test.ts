// What a player is doing, and what they are shown of their controls for it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { TOUCH_BUTTONS } from '../src/data/phone';
import { Game } from '../src/Game';
import { doing, has, shows } from '../src/game/Doing';
import type { Slot } from '../src/game/Slot';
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
