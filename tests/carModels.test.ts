import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAR_MODELS } from '../src/data/carModels';
import { VEHICLE_BY_ID } from '../src/data/vehicles';

describe('ready-made car models', () => {
  it('belong to real vehicle ids and are served from our own site', () => {
    for (const [key, m] of Object.entries(CAR_MODELS)) {
      const id = key.split('@')[0]!;
      expect(VEHICLE_BY_ID[id], key).toBeTruthy();
      expect(m.url.startsWith('/models/'), m.url).toBe(true);
      // the heavier variants (`id@hi`) are kept only on the machine that measures them
      if (!key.includes('@')) expect(existsSync(`public${m.url}`), m.url).toBe(true);
    }
  });
});
