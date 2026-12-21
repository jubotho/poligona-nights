import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { WORLD_CONFIG } from '../src/data/world';
import { Vehicle } from '../src/entities/Vehicle';

function ready(id: string, kmh = 70): Vehicle {
  const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#ffffff');
  v.driver = 'player';
  v.input.throttle = 1;
  while (v.speed < (kmh / 3.6) * M) v.update(1 / 60);
  return v;
}
/** Body angle against where it goes (rad, + = nose left of the way it travels... as `slip` sign: + slides right). */
const angle = (v: Vehicle): number => Math.atan2(v.slip, v.speed);
function run(v: Vehicle, secs: number, steer: number, handbrake = false, throttle = 1): void {
  for (let i = 0; i < secs * 60; i++) {
    v.input.steer = steer;
    v.input.throttle = throttle;
    v.input.handbrake = handbrake;
    v.update(1 / 60);
  }
}

describe('the drift car', () => {
  const id = WORLD_CONFIG.starterVehicle.beside;

  it('is a car built to drift, never in traffic', () => {
    const d = VEHICLE_BY_ID[id];
    expect(d?.drift).toBeDefined();
    expect(d!.trafficWeight + d!.parkedWeight).toBe(0);
    // no other car has the drift model
    expect(VEHICLE_BY_ID.m5?.drift).toBeUndefined();
  });

  it('slides on the throttle alone, where a top car grips', () => {
    const a = ready(id),
      b = ready('m5');
    let ma = 0,
      mb = 0;
    for (let i = 0; i < 120; i++) {
      run(a, 1 / 60, -1);
      run(b, 1 / 60, -1);
      ma += Math.abs(a.slip);
      mb += Math.abs(b.slip);
    }
    expect(ma).toBeGreaterThan(mb * 2);
  });

  it('is caught again by counter-steering, and by letting the wheel go', () => {
    const v = ready(id);
    run(v, 0.4, -1, true, 0.5);
    let most = 0;
    for (let i = 0; i < 72; i++) {
      run(v, 1 / 60, -1);
      most = Math.max(most, Math.abs(angle(v)));
    }
    expect(most).toBeGreaterThan(0.3);
    run(v, 3, 0);
    expect(Math.abs(angle(v))).toBeLessThan(0.1);
  });

  it('swings through to the other side when the wheel is flicked the other way', () => {
    const v = ready(id);
    run(v, 0.4, -1, true, 0.5);
    run(v, 1.5, -1);
    const first = Math.sign(v.slip);
    run(v, 1.2, 1);
    // its yaw momentum carries it over: it slides the other way, never a spin
    expect(Math.sign(v.slip)).toBe(-first);
    expect(Math.abs(angle(v))).toBeLessThan(1.4);
  });

  it('turns briskly on grip at 70 km/h, with no handbrake', () => {
    const v = ready(id);
    run(v, 0.5, -1);
    const h0 = Math.atan2(v.vy, v.vx);
    run(v, 0.5, -1);
    let dh = Math.atan2(v.vy, v.vx) - h0;
    if (dh > Math.PI) dh -= 2 * Math.PI;
    if (dh < -Math.PI) dh += 2 * Math.PI;
    expect(Math.abs(dh) / 0.5).toBeGreaterThan(0.8);
  });

  it('turns by its tyres at speed, and by its wheels at a crawl', () => {
    const v = ready(id, 5);
    run(v, 1, 1, false, 0.2);
    expect(v.omega).toBeGreaterThan(0);
  });

  it('holds a handbrake slide for longer than a top car', () => {
    const a = ready(id),
      b = ready('m5');
    run(a, 0.4, -1, true, 0.5);
    run(b, 0.4, -1, true, 0.5);
    run(a, 1, -1);
    run(b, 1, -1);
    expect(Math.abs(a.slip)).toBeGreaterThan(Math.abs(b.slip));
  });
});
