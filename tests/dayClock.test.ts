import { describe, expect, it } from 'vitest';
import { DAY_CYCLE, PHASES, SKY } from '../src/data/timeOfDay';
import { DayClock, clockLabel, newSky, phaseAt, skyAt, sunDirection } from '../src/systems/DayClock';

const run = (clock: DayClock, seconds: number): void => {
  for (let i = 0; i < seconds * 60; i++) clock.update(1 / 60);
};

describe('The day', () => {
  it('lasts nine minutes from sunrise to sunset, and the night much less', () => {
    expect(DAY_CYCLE.sunset).toBe(22);
    expect(DAY_CYCLE.startHour).toBe(10);
    expect(DAY_CYCLE.dayLength).toBe(540);
    expect(DAY_CYCLE.nightLength).toBe(100);
    const clock = new DayClock(() => {});
    clock.set(DAY_CYCLE.sunrise, true);
    run(clock, DAY_CYCLE.dayLength);
    expect(clock.hour).toBeCloseTo(DAY_CYCLE.sunset, 1);
    run(clock, DAY_CYCLE.nightLength);
    expect(clock.hour).toBeCloseTo(DAY_CYCLE.sunrise, 1);
  });

  it('tells when the part of the day changes, and T walks through all of them in turn', () => {
    const seen: string[] = [];
    const clock = new DayClock((p) => seen.push(p.id));
    for (let i = 0; i < PHASES.length; i++) clock.next();
    expect(new Set(seen).size).toBe(PHASES.length);
    clock.jumpTo('night');
    expect(clock.phase.id).toBe('night');
    expect(clock.lights).toBeGreaterThan(0.5);
    clock.jumpTo('day');
    expect(clock.lights).toBeLessThan(0.05);
  });

  it('raises the sun in the east, puts it in the south at noon and sets it in the west', () => {
    const rise = sunDirection(DAY_CYCLE.sunrise),
      noon = sunDirection((DAY_CYCLE.sunrise + DAY_CYCLE.sunset) / 2),
      set = sunDirection(DAY_CYCLE.sunset),
      midnight = sunDirection(0);
    expect(rise.x).toBeCloseTo(1);
    expect(rise.y).toBeCloseTo(0);
    expect(set.x).toBeCloseTo(-1);
    expect(noon.z).toBeGreaterThan(0);
    expect(Math.asin(noon.y) * (180 / Math.PI)).toBeCloseTo(DAY_CYCLE.noonElevation);
    expect(midnight.y).toBeLessThan(0);
  });

  it('blends the sky without jumps, round midnight too', () => {
    const a = newSky(),
      b = newSky();
    for (let h = 0; h < 24; h += 0.05) {
      skyAt(h, a);
      skyAt(h + 0.05, b);
      for (const k of ['horizon', 'zenith', 'glow', 'city'] as const) for (let j = 0; j < 3; j++) expect(Math.abs(a[k][j]! - b[k][j]!)).toBeLessThan(0.12);
      expect(a.traffic).toBeGreaterThan(0);
    }
    for (const k of SKY) for (const c of [k.zenith, k.horizon, k.glow, k.sun, k.ambient, k.city, k.cloud, k.cloudShade]) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('keeps the look for the night: the day, the sunrise and the sunset are as they were', () => {
    // the owner, 2026-12-28: "Дневно - не пипай, раздай се само нощно"
    const grade = (k: (typeof SKY)[number]): number[] => [k.shade, k.warm, k.punch];
    for (const k of SKY) for (const v of grade(k)) expect(v >= 0 && v <= 1, `${k.hour} h`).toBe(true);
    const phase = (id: string): number => PHASES.find((p) => p.id === id)!.from;
    const light = SKY.filter((k) => k.hour >= phase('sunrise') && k.hour < phase('night'));
    expect(light.length).toBeGreaterThan(8);
    for (const k of light) expect(grade(k), `${k.hour} h`).toEqual([0, 0, 0]);
    // and what comes in with the stars (the neon, the wet road) is not there by day, nor when the sun rises or sets
    const s = newSky();
    for (const h of [5.75, 6.3, 9, 13, 17.5, 20.8, 21.5, 22]) expect(skyAt(h, s).night, `${h} h`).toBe(0);
    for (const h of [0, 2, 4.4, 23.6]) expect(skyAt(h, s).night, `${h} h`).toBeGreaterThan(0.95);
    // it comes and goes without a jump
    const t = newSky();
    for (let h = 0; h < 24; h += 0.05) expect(Math.abs(skyAt(h, s).night - skyAt(h + 0.05, t).night)).toBeLessThan(0.15);
  });

  it('reads the hour as a clock does', () => {
    expect(clockLabel(18.5)).toBe('18:30');
    expect(clockLabel(24.25)).toBe('00:15');
    expect(phaseAt(12).id).toBe('day');
    expect(phaseAt(18).id).toBe('day');
    expect(phaseAt(21.5).id).toBe('sunset');
    expect(phaseAt(23.5).id).toBe('night');
    expect(phaseAt(2).id).toBe('night');
  });
});
