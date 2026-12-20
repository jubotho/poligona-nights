import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { VEHICLE_BY_ID, VEHICLES } from '../src/data/vehicles';
import { Vehicle } from '../src/entities/Vehicle';
import { vehicleRow } from '../src/net/snapshot';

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

describe('each way of moving', () => {
  /**
   * Two seconds flat out with a little wheel: [x, y, angle, vx, vy, steerAngle, spin] and the
   * row sent. Recorded numbers: change them only together with a wanted change to the physics.
   */
  const RECORDED: [id: string, state: number[], row: number[]][] = [
    ['taxi', [214.64941502869675, 32.084035842070385, 0.25631414107637873, 202.55275024303796, 52.49479428845848, 0.02955358697105476, 0],
      [123, 214.6, 32.1, 0.256, 202.6, 52.5, 0.03, 4096, 110, 0, 7, 0, 1, 0.16, 0]],
    ['firetruck', [131.5501377678889, 7.336983243008011, 0.10166907686350928, 127.11085839557276, 12.806802730560273, 0.03958518398011527, 0],
      [123, 131.6, 7.3, 0.102, 127.1, 12.8, 0.04, 4096, 340, 0, 7, 0, 1, 0.16, 0, 0, 285.6]],
    ['r1', [276.27738387671064, 200.90126609605753, 0.8172000581361537, 236.3339662851023, 250.32758743711918, 0.010474423901697026, 0],
      [123, 276.3, 200.9, 0.817, 236.3, 250.3, 0.01047, 4096, 70, 0, 7, 0, 1, 0.16, 0]],
    ['c172', [14.694140718991777, 0.44271097383883273, 0.058313418965213124, 24.376229950560816, 1.4230747094448524, 0.08713046165441801, 0],
      [123, 14.7, 0.4, 0.058, 24.4, 1.4, 0.087, 4096, 90, 0, 7, 0, 1, 0.16, 0, 0, 0, 0, 1, 1]],
  ];

  it.each(RECORDED)('%s goes where it always went', (id, state, row) => {
    const d = VEHICLE_BY_ID[id]!;
    const v = new Vehicle(123, d, d.colors[0]!);
    v.driver = 'player';
    v.driverSlot = 7;
    Object.assign(v.input, { throttle: 1, pitch: 1, steer: 0.16 });
    for (let i = 0; i < 120; i++) {
      v.beginStep();
      v.update(1 / 60);
    }
    const now = [v.x, v.y, v.angle, v.vx, v.vy, v.steerAngle, v.spin];
    now.forEach((n, i) => expect(n, `state ${i}`).toBeCloseTo(state[i]!, 8));
    expect(JSON.stringify(vehicleRow(v))).toBe(JSON.stringify(row));
  });

  it.each(RECORDED)('%s keeps its timers and turns its hose, whatever it moves by', (id) => {
    const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#ffffff');
    v.hornTimer = v.impactCooldown = 1;
    if (v.hose) v.hose.wantYaw = 1;
    v.update(1 / 60);
    expect(v.hornTimer).toBeCloseTo(1 - 1 / 60, 9);
    expect(v.impactCooldown).toBeCloseTo(1 - 1 / 60, 9);
    if (v.hose) expect(v.hose.yaw).toBeGreaterThan(0);
  });
});
