import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENGINE_BANKS, HORN_IDS, HORN_SOUNDS, hornOf } from '../src/data/sounds';
import { VEHICLES } from '../src/data/vehicles';

const pub = join(__dirname, '..', 'public');

describe('Recorded sounds', () => {
  it('gives every vehicle a horn and an engine the game has', () => {
    for (const v of Object.values(VEHICLES)) {
      if (v.towed) continue;
      expect(v.horn && HORN_SOUNDS[v.horn], `${v.id}'s horn ${v.horn}`).toBeTruthy();
      expect(v.engine.sound && ENGINE_BANKS[v.engine.sound], `${v.id}'s engine ${v.engine.sound}`).toBeTruthy();
    }
  });

  it('has every file it names in public/sounds', () => {
    for (const h of Object.values(HORN_SOUNDS)) expect(existsSync(join(pub, h.file)), h.file).toBe(true);
    for (const e of Object.values(ENGINE_BANKS)) expect(existsSync(join(pub, e.file)), e.file).toBe(true);
  });

  it('cuts each engine into an idle, at least one pull, and spans in order', () => {
    for (const [id, e] of Object.entries(ENGINE_BANKS)) {
      expect(e.idle[1], id).toBeGreaterThan(e.idle[0]);
      expect(e.on.length, id).toBeGreaterThan(0);
      for (const [a, b, h0, h1] of [...e.on, ...e.off]) {
        expect(b, id).toBeGreaterThan(a);
        expect(h0 > 0 && h1 > 0, id).toBe(true);
      }
      for (const [, , h0, h1] of e.on) expect(h1, `${id}: a pull rises`).toBeGreaterThanOrEqual(h0);
      for (const [, , h0, h1] of e.off) expect(h1, `${id}: a coast falls`).toBeLessThanOrEqual(h0);
    }
  });

  it('gives each car its own horn pitch, the same every time', () => {
    const [kind, pitch] = hornOf('car-1', 42);
    expect(HORN_IDS[kind]).toBe('car-1');
    expect(hornOf('car-1', 42)[1]).toBe(pitch);
    expect(Math.abs(pitch - 1)).toBeLessThanOrEqual(0.05);
    expect(hornOf(undefined, 1)[0]).toBe(-1);
  });
});
