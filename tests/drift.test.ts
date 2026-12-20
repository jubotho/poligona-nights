import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { WORLD_CONFIG } from '../src/data/world';
import { Vehicle } from '../src/entities/Vehicle';

/**
 * Up to 60 km/h, then flat out into a hard turn for `turn` s (a flick of the handbrake
 * first when `flick`), then the wheel straight with the foot still down for `hold` s:
 * the sideways slide (m/s) at its most, on average while turning, and at the end.
 */
function slide(id: string, flick: boolean, turn = 2, hold = 1): { most: number; mean: number; after: number } {
  const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#ffffff');
  v.driver = 'player';
  v.input.throttle = 1;
  while (v.speed < (60 / 3.6) * M) v.update(1 / 60);
  let most = 0,
    sum = 0;
  const steps = turn * 60;
  for (let i = 0; i < steps; i++) {
    v.input.steer = 1;
    v.input.handbrake = flick && i < 20;
    v.update(1 / 60);
    const s = Math.abs(v.slip) / M;
    most = Math.max(most, s);
    sum += s;
  }
  v.input.steer = 0;
  v.input.handbrake = false;
  for (let i = 0; i < hold * 60; i++) v.update(1 / 60);
  return { most, mean: sum / steps, after: Math.abs(v.slip) / M };
}

describe('the drift car', () => {
  const id = WORLD_CONFIG.starterVehicle.beside;

  it('is a car built to drift, never in traffic', () => {
    const d = VEHICLE_BY_ID[id];
    expect(d?.drift).toBeDefined();
    expect(d!.trafficWeight + d!.parkedWeight).toBe(0);
  });

  it('slides on the throttle alone, where a top car grips', () => {
    const drift = slide(id, false);
    const m5 = slide('m5', false);
    expect(drift.mean).toBeGreaterThan(m5.mean * 2);
  });

  it('is caught again by counter-steering', () => {
    const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#ffffff');
    v.driver = 'player';
    v.input.throttle = 1;
    while (v.speed < (60 / 3.6) * M) v.update(1 / 60);
    v.input.steer = 0.6;
    for (let i = 0; i < 90; i++) v.update(1 / 60);
    expect(Math.abs(v.slip) / M).toBeGreaterThan(4);
    // the wheel against the slide, the foot still down
    for (let i = 0; i < 60; i++) {
      v.input.steer = Math.abs(v.slip) > 2 * M ? Math.sign(v.slip) * 0.5 : 0;
      v.update(1 / 60);
    }
    expect(Math.abs(v.slip) / M).toBeLessThan(1.5);
  });

  it('holds a handbrake slide for longer than a top car', () => {
    expect(slide(id, true).mean).toBeGreaterThan(slide('m5', true).mean * 1.5);
  });
});
