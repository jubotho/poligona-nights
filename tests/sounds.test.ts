import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HORN_IDS, HORN_SOUNDS, hornOf } from '../src/data/sounds';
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
    for (const h of Object.values(HORN_SOUNDS)) expect(existsSync(join(pub, h.file)), h.file).toBe(true);
  });

  it('gives each car its own horn pitch, the same every time', () => {
    const [kind, pitch] = hornOf('car-1', 42);
    expect(HORN_IDS[kind]).toBe('car-1');
    expect(hornOf('car-1', 42)[1]).toBe(pitch);
    expect(Math.abs(pitch - 1)).toBeLessThanOrEqual(0.05);
    expect(hornOf(undefined, 1)[0]).toBe(-1);
  });
});
