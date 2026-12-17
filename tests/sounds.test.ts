import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hourWeight } from '../src/core/CitySound';
import { CITY_SOUND } from '../src/data/citySounds';
import { CLIP_SOUNDS, ENGINE_SOUNDS, HIT_SOUNDS, HORN_IDS, HORN_SOUNDS, hornOf } from '../src/data/sounds';
import { VEHICLES } from '../src/data/vehicles';

const pub = join(__dirname, '..', 'public');

describe('Recorded sounds', () => {
  it('gives every vehicle a horn the game has', () => {
    for (const v of Object.values(VEHICLES)) {
      if (v.towed) continue;
      expect(v.horn && HORN_SOUNDS[v.horn], `${v.id}'s horn ${v.horn}`).toBeTruthy();
    }
  });

  it('has every file it names in public/sounds', () => {
    for (const h of [...Object.values(HORN_SOUNDS), ...Object.values(CLIP_SOUNDS), ...Object.values(HIT_SOUNDS)]) expect(existsSync(join(pub, h.file)), h.file).toBe(true);
  });

  it('has every recorded engine a vehicle names, its loops from low to high', () => {
    for (const v of Object.values(VEHICLES)) if (v.engine.recorded) expect(ENGINE_SOUNDS[v.engine.recorded], `${v.id}'s engine ${v.engine.recorded}`).toBeTruthy();
    for (const [id, e] of Object.entries(ENGINE_SOUNDS)) {
      expect(e.loops.length, id).toBeGreaterThan(0);
      for (const l of e.loops) {
        expect(existsSync(join(pub, l.file)), l.file).toBe(true);
        expect(l.loop[1], l.file).toBeGreaterThan(l.loop[0]);
      }
      for (let i = 1; i < e.loops.length; i++) expect(e.loops[i]!.hz, id).toBeGreaterThan(e.loops[i - 1]!.hz);
      // the top is no further than the highest loop sped up two and a half times
      expect(e.idle, id).toBeLessThan(e.top);
      expect(e.top / e.loops[e.loops.length - 1]!.hz, id).toBeLessThanOrEqual(2.5);
      expect(e.loops[0]!.hz / e.idle, id).toBeLessThanOrEqual(2.5);
    }
  });

  it('gives each car its own horn pitch, the same every time', () => {
    const [kind, pitch] = hornOf('car-1', 42);
    expect(HORN_IDS[kind]).toBe('car-1');
    expect(hornOf('car-1', 42)[1]).toBe(pitch);
    expect(Math.abs(pitch - 1)).toBeLessThanOrEqual(0.05);
    expect(hornOf(undefined, 1)[0]).toBe(-1);
  });

  it('has every recording the city names', () => {
    const c = CITY_SOUND;
    for (const id of [...c.beds.map((b) => b.sound), ...c.calls.flatMap((k) => k.sounds), c.tyres, ...c.siren, ...c.sirens.map((s) => s.id)]) expect(CLIP_SOUNDS[id], `clip ${id}`).toBeTruthy();
    for (const id of [c.steps.walk, c.steps.run, c.door, c.crash, c.knock]) expect(HIT_SOUNDS[id]?.hits.length, `hits of ${id}`).toBeGreaterThan(0);
  });

  it('gives each sound of the city its hours in order', () => {
    for (const c of [...CITY_SOUND.beds, ...CITY_SOUND.calls]) {
      expect(c.hours.length, JSON.stringify(c)).toBeGreaterThan(0);
      for (let i = 1; i < c.hours.length; i++) expect(c.hours[i]![0], JSON.stringify(c.hours)).toBeGreaterThan(c.hours[i - 1]![0]);
    }
  });

  it('weighs a sound by the hour, round the clock', () => {
    const night: [number, number][] = [[5, 1], [7, 0], [19, 0], [21, 1]];
    expect(hourWeight(night, 6)).toBeCloseTo(0.5);
    expect(hourWeight(night, 12)).toBe(0);
    expect(hourWeight(night, 0)).toBe(1);
    expect(hourWeight(night, 20)).toBeCloseTo(0.5);
    expect(hourWeight([[0, 0.7]], 13)).toBe(0.7);
  });
});
