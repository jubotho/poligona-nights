import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import { AIRPORTS } from '../src/data/airports';
import { SOFIA_PLANES } from '../src/data/planes';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { airspeed } from '../src/entities/flight';
import { Vehicle } from '../src/entities/Vehicle';
import { project } from '../src/world/GeoProjection';

const DT = 1 / 60;

function flown(id: string): Vehicle {
  const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#fff');
  v.driver = 'player';
  v.driverSlot = 1;
  return v;
}

/** Full throttle down the runway, pulling up all the way: where and how fast its wheels leave the ground. */
function takeOff(id: string): { kmh: number; metres: number } {
  const v = flown(id);
  v.input.throttle = 1;
  v.input.pitch = 1;
  for (let i = 0; i < 60 * 180; i++) {
    v.update(DT);
    if (v.flight!.z > 0) return { kmh: airspeed(v) * 3.6, metres: v.x / M };
  }
  return { kmh: Infinity, metres: Infinity };
}

/** A plane flying level `z` metres up at `kmh`, lever at `lever`. */
function inFlight(id: string, z: number, kmh: number, lever = 0.8): Vehicle {
  const v = flown(id);
  v.flight!.z = z * M;
  v.flight!.lever = lever;
  v.vx = (kmh / 3.6) * M;
  v.speed = v.vx;
  return v;
}

describe('planes', () => {
  it('every plane is a plane, never in traffic or parked in the street', () => {
    for (const d of SOFIA_PLANES) {
      expect(d.plane, d.id).toBeTruthy();
      expect(d.trafficWeight + d.parkedWeight, d.id).toBe(0);
      expect(d.plane!.span, d.id).toBeGreaterThan(d.width);
    }
  });

  it('lifts off only near its lift-off speed', () => {
    for (const d of SOFIA_PLANES) {
      const t = takeOff(d.id);
      expect(t.kmh, d.id).toBeGreaterThan(d.plane!.rotate * 0.85);
      expect(t.kmh, d.id).toBeLessThan(d.plane!.rotate * 1.05);
    }
  });

  it('a 747 needs most of the runway, a Cessna very little', () => {
    const jumbo = takeOff('b744');
    expect(jumbo.metres).toBeGreaterThan(1500);
    expect(jumbo.metres).toBeLessThan(3400);
    expect(takeOff('c172').metres).toBeLessThan(400);
  });

  it('does not leave the ground without pulling up, however fast', () => {
    const v = flown('a320');
    v.input.throttle = 1;
    for (let i = 0; i < 60 * 60; i++) v.update(DT);
    expect(airspeed(v) * 3.6).toBeGreaterThan(VEHICLE_BY_ID.a320!.plane!.rotate);
    expect(v.flight!.z).toBe(0);
  });

  it('flies level by itself, settling near its top speed at full throttle', () => {
    const v = inFlight('a320', 500, 500, 1);
    for (let i = 0; i < 60 * 120; i++) v.update(DT);
    expect(v.flight!.z / M).toBeGreaterThan(380);
    expect(v.flight!.z / M).toBeLessThan(700);
    expect(airspeed(v) * 3.6).toBeGreaterThan(VEHICLE_BY_ID.a320!.plane!.top * 0.85);
  });

  it('goes round, banked all the way, in well under a minute, and holds its height', () => {
    const round = (id: string, kmh: number): { s: number; drop: number } => {
      const v = inFlight(id, 600, kmh);
      v.input.steer = 1;
      let k = 0;
      for (; k < 60 * 120 && v.angle < 2 * Math.PI; k++) v.update(DT);
      return { s: k / 60, drop: 600 - v.flight!.z / M };
    };
    const jumbo = round('b744', 550);
    expect(jumbo.s).toBeLessThan(35);
    expect(Math.abs(jumbo.drop)).toBeLessThan(60);
    expect(round('a320', 500).s).toBeLessThan(30);
    // a small one is quick, not twitchy
    const cessna = round('c172', 180);
    expect(cessna.s).toBeGreaterThan(4);
    expect(cessna.s).toBeLessThan(12);
  });

  it('climbs when pulled up, dives when pushed, and banks into a turn', () => {
    const up = inFlight('c172', 300, 180);
    up.input.pitch = 1;
    for (let i = 0; i < 60 * 3; i++) up.update(DT);
    expect(up.flight!.z / M).toBeGreaterThan(310);
    const down = inFlight('c172', 300, 180);
    down.input.pitch = -1;
    for (let i = 0; i < 60 * 3; i++) down.update(DT);
    expect(down.flight!.z / M).toBeLessThan(290);
    const turn = inFlight('c172', 300, 180);
    turn.input.steer = 1;
    for (let i = 0; i < 60 * 5; i++) turn.update(DT);
    expect(turn.flight!.bank).toBeGreaterThan(0.8);
    expect(turn.angle).toBeGreaterThan(0.5);
  });

  it('too slow, it stalls and comes down', () => {
    const v = inFlight('a320', 400, 200, 0);
    v.input.pitch = 1;
    for (let i = 0; i < 60 * 10; i++) v.update(DT);
    expect(v.flight!.z / M).toBeLessThan(400);
  });

  it('stopped dead in the air (by a wall), it falls rather than hang there', () => {
    for (const lever of [0, 0.5]) {
      const v = inFlight('a320', 41, 0, lever);
      for (let i = 0; i < 60 * 6; i++) v.update(DT);
      expect(v.flight!.z, `lever ${lever}`).toBe(0);
    }
  });

  it('lands gently on its wheels, and crashes when it comes down hard', () => {
    const gentle = inFlight('c172', 0.5, 110, 0.2);
    gentle.flight!.vz = -1.5 * M;
    for (let i = 0; i < 60 && gentle.flight!.z > 0; i++) gentle.update(DT);
    expect(gentle.flight!.z).toBe(0);
    expect(gentle.flight!.landed).toBe(0);
    const hard = inFlight('c172', 0.5, 110, 0.2);
    hard.flight!.vz = -12 * M;
    hard.input.pitch = -1;
    for (let i = 0; i < 60 && hard.flight!.z > 0; i++) hard.update(DT);
    expect(hard.flight!.landed).toBeGreaterThan(3);
  });

  it('a plane nobody flies stands where it is', () => {
    const v = new Vehicle(1, VEHICLE_BY_ID.b738!, '#fff');
    for (let i = 0; i < 600; i++) v.update(DT);
    expect(v.x).toBe(0);
    expect(v.flight!.z).toBe(0);
  });

  it('Sofia airport: every stand keeps a plane, and the lined-up ones stand on the runway', () => {
    for (const a of AIRPORTS) {
      const [e0, e1] = a.runway.ends.map(([lat, lon]) => project(lat, lon));
      const len = Math.hypot(e1!.x - e0!.x, e1!.y - e0!.y);
      const ux = (e1!.x - e0!.x) / len,
        uy = (e1!.y - e0!.y) / len;
      expect(len / M).toBeGreaterThan(3500);
      for (const s of a.stands) {
        expect(VEHICLE_BY_ID[s.plane]?.plane, s.plane).toBeTruthy();
        const p = project(s.at[0], s.at[1]);
        const off = Math.abs(-(p.x - e0!.x) * uy + (p.y - e0!.y) * ux) / M;
        const heading = ((Math.atan2(uy, ux) * 180) / Math.PI + 90 + 360) % 360;
        const along = Math.abs(((s.heading - heading + 540) % 360) - 180);
        // on the runway's centre line, facing along it
        if (off < a.runway.width / 2) expect(Math.min(along, 180 - along)).toBeLessThan(3);
      }
      const lined = a.stands.filter((s) => {
        const p = project(s.at[0], s.at[1]);
        return Math.abs(-(p.x - e0!.x) * uy + (p.y - e0!.y) * ux) / M < a.runway.width / 2;
      });
      expect(lined.length).toBe(2);
    }
  });
});
