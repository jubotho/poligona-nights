import { M, approach, clamp, clamp01, damp, lerp } from '../core/math';
import { PLANES } from '../data/planes';
import type { Decks } from '../world/Decks';
import type { Vehicle } from './Vehicle';

/**
 * How an aeroplane flies (`VehicleDef.plane`, `src/data/planes.ts`), in one fixed step.
 *
 * Its state is the car's (where, which way, how fast over the ground) plus its height,
 * how fast it climbs, its bank and its throttle lever (`Flight`). The speed through the
 * air and the angle it climbs at are worked out of the forward and the upward speed, so
 * a knock that stops it in the street stops it in the air as well.
 *
 * - The engines pull `thrust` at full lever; the air holds it back as the square of the
 *   speed, so full lever level it settles at `top`. Climbing costs speed, diving gives it.
 * - The wings lift (V / Vs)² g at most, Vs the stall speed (`PLANES.stall` of `rotate`):
 *   below `rotate` they cannot hold it up, so it stays on its wheels. Stopped dead in the
 *   air (slower than `PLANES.still`) it has no path at all: its nose drops and it falls.
 * - The pilot asks for a load (g): what holds it level (the nose comes back to level by
 *   itself, as an autopilot would), plus a pull (Space) up to `pull`, or a push (Shift).
 *   The load bends its path up or down, and, banked, round: a turn of g n sin(bank) / V,
 *   made `PLANES.turn` times as tight.
 * - On its wheels the nose wheel steers it, as a car's front wheels do; a touchdown faster
 *   than its wheels take (`gear`), or with a wing down, is a crash (`landed`).
 */
export interface Flight {
  /** Height above the ground and how fast it climbs (px, px/s). */
  z: number;
  vz: number;
  /** Bank (radians, + the right wing down) and the throttle lever (0..1). */
  bank: number;
  lever: number;
  /** How hard its last touchdown was past what its wheels take (m/s); read and cleared where damage is worked out. */
  landed: number;
  /** At the start of the step, for the view. */
  pz: number;
  pbank: number;
}

const G = 9.81;

export const newFlight = (): Flight => ({ z: 0, vz: 0, bank: 0, lever: 0, landed: 0, pz: 0, pbank: 0 });

/** In the air (its wheels off the ground). */
export const airborne = (v: Vehicle): boolean => !!v.flight && v.flight.z > 0;

/** Its height above the ground (px); 0 for anything that does not fly. */
export const heightOf = (v: Vehicle): number => v.flight?.z ?? 0;

/**
 * Two vehicles that can touch: not one flying over the other, nor one on a bridge's deck
 * and one under it (at the deck's open end the two levels are one surface: `Decks.joined`).
 */
export const sameLevel = (a: Vehicle, b: Vehicle, decks: Decks): boolean =>
  (a.level === b.level || decks.joined(a, b)) && Math.abs(heightOf(a) - heightOf(b)) < 3 * M;

/** The stall speed (m/s). */
export const stallSpeed = (v: Vehicle): number => (v.def.plane!.rotate / 3.6) * PLANES.stall;

/** Its speed through the air (m/s). */
export const airspeed = (v: Vehicle): number => Math.hypot(v.speed, v.flight?.vz ?? 0) / M;

/**
 * Which way its nose points up (radians): the angle it climbs at, plus the wings' angle to
 * the air, the higher the slower it flies; a taildragger sits on its tail wheel. View only.
 */
export function noseUp(v: Vehicle): number {
  const f = v.flight!;
  const P = v.def.plane!;
  const vf = v.speed / M;
  if (f.z <= 0) return (P.sits ?? 0) * clamp01(1 - Math.abs(vf) / (P.rotate / 3.6 * 0.5));
  const V = Math.max(1, Math.hypot(vf, f.vz / M));
  const climb = Math.atan2(f.vz / M, Math.max(0.1, vf));
  return climb + 0.2 * clamp01((stallSpeed(v) / V) ** 2) + 0.05 * clamp(v.input.pitch, -1, 1);
}

/** Its height and bank between the last two steps, for the view. */
export const shownHeight = (v: Vehicle, alpha: number): number => lerp(v.flight!.pz, v.flight!.z, alpha);
export const shownBank = (v: Vehicle, alpha: number): number => lerp(v.flight!.pbank, v.flight!.bank, alpha);

/** One fixed step of a plane: its engines, its wings, its wheels. */
export function fly(v: Vehicle, dt: number): void {
  const d = v.def;
  const P = d.plane!;
  const f = v.flight!;
  const cos = Math.cos(v.angle),
    sin = Math.sin(v.angle);
  // in metres and seconds
  let vf = (v.vx * cos + v.vy * sin) / M;
  let vl = (-v.vx * sin + v.vy * cos) / M;
  let vz = f.vz / M;
  let z = f.z / M;
  const inp = v.input;
  const dead = v.wreck || v.onFire;
  // on fire it can still be flown down, on no engines
  const flown = v.driver !== 'none' && !v.wreck;
  const throttle = flown ? clamp(inp.throttle, -1, 1) : 0;
  // W pushes the lever forward, S pulls it back; a plane nobody flies, or burning, has its engines off
  f.lever = flown && !dead
    ? clamp01(f.lever + throttle * (throttle > 0 ? PLANES.lever.up : PLANES.lever.down) * dt)
    : approach(f.lever, 0, PLANES.lever.down * dt);

  const vs = (P.rotate / 3.6) * PLANES.stall;
  const top = P.top / 3.6;
  const onGround = z <= 0;
  // in the air a knock that threw it backwards leaves it without its speed, not flying tail first
  if (!onGround && vf < 0) vf = 0;
  const V = Math.hypot(vf, vz);
  // stopped dead in the air (a wall took its speed) it has no path to fly along: its nose drops and it falls
  const climb = onGround ? 0 : V < PLANES.still ? -1.35 : Math.atan2(vz, Math.max(0.1, vf));
  const thrust = P.thrust * f.lever * clamp01((PLANES.ceiling - z) / PLANES.thin);
  const drag = P.thrust * (V / top) ** 2;
  // the most the wings lift (g), and the load the pilot asks of them
  const lift = (V / vs) ** 2;
  const pitch = flown ? clamp(inp.pitch, -1, 1) : 0;
  // the path it holds by itself: level, or, nobody at the controls, a glide down (burning: a dive)
  const aim = flown ? 0 : dead ? -PLANES.dive : -PLANES.glide;
  const hold = (Math.cos(climb) - (PLANES.level * (climb - aim) * Math.max(V, 5)) / G) / Math.max(0.35, Math.cos(f.bank));
  const n = clamp(hold + (pitch > 0 ? pitch * (P.pull - 1) : pitch * PLANES.push), -Math.min(1, lift * 0.5), Math.min(P.pull, lift));
  const bend = (G * (n * Math.cos(f.bank) - Math.cos(climb))) / Math.max(V, 4);

  let omega: number;
  v.braking = false;
  v.reversing = false;
  if (onGround && bend <= 0) {
    // rolling on its wheels: the engines pull, the brakes (S) hold it, the nose wheel steers
    f.bank = approach(f.bank, 0, 2 * dt);
    if (inp.brake > 0) f.lever = approach(f.lever, 0, PLANES.lever.down * dt);
    vf += (thrust - Math.sign(vf) * drag) * dt;
    vf = approach(vf, 0, PLANES.rolling * dt);
    // S brakes; so does a plane nobody flies, and one whose pilot is out of the action (`brake`)
    if (!flown || throttle < 0 || inp.brake > 0) {
      if (vf > 0.3) {
        vf = approach(vf, 0, d.brake * (flown ? Math.max(-throttle, inp.brake) : 1) * dt);
        v.braking = flown;
      } else if (flown && f.lever === 0) {
        // too close to a wall: it backs away slowly, as if pushed back
        vf = approach(vf, -d.reverseSpeed, 1.2 * dt);
        v.reversing = true;
      } else vf = approach(vf, 0, d.brake * dt);
    }
    const lock = d.steer / (1 + (Math.abs(vf) / 8) ** 1.5);
    v.steerAngle = approach(v.steerAngle, (flown ? clamp(inp.steer, -1, 1) : 0) * lock, 2 * dt);
    omega = (vf * Math.tan(v.steerAngle)) / (d.style.wheelbase ?? d.length * 0.4);
    vl = approach(vl, 0, d.grip * dt);
    vz = 0;
    z = 0;
  } else {
    // flying: A / D bank it, and the bank turns it
    v.steerAngle = approach(v.steerAngle, 0, 2 * dt);
    const want = flown ? clamp(inp.steer, -1, 1) * P.bank : 0;
    f.bank = approach(f.bank, want, (want === 0 ? 0.6 : 1) * P.roll * dt);
    const Vn = clamp(V + (thrust - drag - G * Math.sin(climb) - 0.05 * G * (n - 1) ** 2) * dt, 0, top * 1.35);
    const cn = clamp(climb + bend * dt, -1.35, 1.35);
    omega = (PLANES.turn * G * n * Math.sin(f.bank)) / (Math.max(V, 4) * Math.max(0.2, Math.cos(climb)));
    vf = Vn * Math.cos(cn);
    vz = Vn * Math.sin(cn);
    // the air straightens out a sideways knock
    vl = approach(vl, 0, 6 * dt);
    z += vz * dt;
    if (z <= 0) {
      // touchdown: its wheels take `gear` m/s coming down, wings level
      const hard = -vz - P.gear + Math.max(0, Math.abs(f.bank) - 0.3) * 20;
      if (hard > 0) {
        f.landed = Math.max(f.landed, hard);
        vf *= clamp01(1 - hard * 0.08);
      }
      z = 0;
      vz = 0;
      f.bank = 0;
    } else if (z > PLANES.ceiling) {
      z = PLANES.ceiling;
      vz = Math.min(vz, 0);
    }
  }

  v.spin = clamp(damp(v.spin, 0, 3.2, dt), -7, 7);
  v.omega = omega + v.spin;
  v.angle += v.omega * dt;
  const c2 = Math.cos(v.angle),
    s2 = Math.sin(v.angle);
  v.vx = (c2 * vf - s2 * vl) * M;
  v.vy = (s2 * vf + c2 * vl) * M;
  v.x += v.vx * dt;
  v.y += v.vy * dt;
  v.speed = vf * M;
  v.slip = vl * M;
  v.skid = 0;
  f.z = z * M;
  f.vz = vz * M;
  // the engine note follows the lever
  v.gear = 0;
  v.rpm = damp(v.rpm, dead ? 0 : 0.18 + f.lever * 0.72 + clamp01(V / top) * 0.1, 2.5, dt);
}
