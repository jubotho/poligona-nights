import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { VEHICLE_BY_ID, VEHICLES } from '../src/data/vehicles';
import { Vehicle } from '../src/entities/Vehicle';

/** Flat out from a standstill: the time to 100 km/h and the speed after 30 s (km/h). */
function flatOut(id: string): { to100: number; top: number; gears: Set<number> } {
  const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#ffffff');
  v.driver = 'player';
  v.input.throttle = 1;
  let to100 = Infinity;
  const gears = new Set<number>();
  for (let i = 1; i <= 30 * 60; i++) {
    v.update(1 / 60);
    gears.add(v.gear);
    const kmh = (v.speed / M) * 3.6;
    if (kmh >= 100 && to100 === Infinity) to100 = i / 60;
  }
  return { to100, top: (v.speed / M) * 3.6, gears };
}

describe('how cars drive', () => {
  const sports = VEHICLES.filter((v) => v.style.shape?.kind === 'coupe');

  it('has real sports cars', () => {
    expect(sports.length).toBeGreaterThanOrEqual(5);
  });

  it('the supercars outrun the M5, and every sports car pulls like one', () => {
    const m5 = flatOut('m5');
    const supercars = sports.map((v) => ({ id: v.id, ...flatOut(v.id) }));
    for (const c of supercars) expect(c.to100, c.id).toBeLessThan(4);
    const fastest = Math.max(...supercars.map((c) => c.top));
    expect(fastest).toBeGreaterThan(m5.top + 25);
  });

  it('reverses briskly: an ordinary car above 45 km/h, a top car above 60, in a few seconds', () => {
    const back = (id: string): number => {
      const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#ffffff');
      v.driver = 'player';
      v.input.throttle = -1;
      for (let i = 0; i < 5 * 60; i++) v.update(1 / 60);
      return (-v.speed / M) * 3.6;
    };
    expect(back('octavia')).toBeGreaterThan(45);
    expect(back('m5')).toBeGreaterThan(60);
  });

  it('the engine climbs through every gear on the way up', () => {
    const run = flatOut('huracan');
    expect(run.gears.size).toBe(VEHICLE_BY_ID.huracan!.engine.gears);
  });
});
