import { M, clamp, clamp01 } from '../core/math';
import type { DriftDef } from '../data/vehicles';
import type { VehicleDef } from '../data/vehicles';

/**
 * How a car built to drift moves, in place of the plain model every other car uses: a
 * single-track ("bicycle") car with a yaw rate of its own (`Vehicle.spin`, told to browsers),
 * tyres that give a force from their slip angle and let go past a peak (a Pacejka curve), the
 * rear axle's grip shared between pulling and holding sideways (the traction circle), weight
 * that moves to the front under braking and to the rear under power, and a locked rear on the
 * handbrake. What a driver does then does what it does in a real car: throttle makes the
 * angle, the wheel catches it, a flick the other way swings the whole car through its own
 * momentum. Only cars with `drift` come here; the rest never see it.
 */

const G = 9.81;
/** Below this speed (m/s) tyres cannot be worked out from slip angles: the plain model takes over. */
const LOW = 3,
  BLEND = 4;
/** Physics steps inside one game step: the tyres are stiff. */
const SUB = 3;
/** What the handbrake drags the car's speed with (× the rear's load). */
const HAND_DRAG = 0.6;

/** The tyre force (N) of one axle with `load` N on it, from its slip angle `a` (rad): a Pacejka curve. */
function tyre(a: number, load: number, mu: number, t: DriftDef): number {
  const B = 1.73 / t.peak, // the curve's top lands near `peak`
    C = 1.5,
    E = 0.25;
  const x = B * a;
  return mu * load * Math.sin(C * Math.atan(x - E * (x - Math.atan(x)))); // 1 at the top, ~0.7 far beyond
}

export interface DriftState {
  vf: number;
  vl: number;
  /** Yaw rate, rad/s. */
  r: number;
  /** How much of the rear's grip the engine and brakes ask for (0..1+): drawn as smoke. */
  spinning: number;
}

/** What the car's own steering helper (`DriftDef.assist`) puts on the wheels: the counter-steer. */
export function helperSteer(t: DriftDef, vf: number, vl: number): number {
  if (vf < LOW * M) return 0;
  const beta = Math.atan2(vl, vf);
  const over = Math.max(Math.abs(beta) - t.assistFrom, 0);
  return t.assist * Math.sign(beta) * over;
}

/**
 * One game step of `dt` s. `ax` is the pull (m/s², negative braking) the plain model worked out
 * this step; `steer` the front wheels' angle (rad); speeds in px/s in and out.
 */
export function driftStep(d: VehicleDef, t: DriftDef, s: DriftState, ax: number, steer: number, handbrake: boolean, throttle: number, dt: number): DriftState {
  const m = d.mass;
  const L = d.length * 0.568;
  const a = L * t.cg; // CG to the front axle
  const b = L - a;
  const Iz = m * L * L * t.inertia;
  let vf = s.vf / M,
    vl = s.vl / M,
    r = s.r;
  const h = dt / SUB;
  let spinning = 0;
  // pull and braking ask the tyres for force; weight moves with them
  const acc = clamp(ax, -9, 9);
  // the game pulls far harder than a real car: the weight moves as a real car's would, no more
  const dN = (m * clamp(acc, -5, 4) * t.height) / L;
  const Nf = Math.max(m * G * (b / L) - dN, m * G * 0.12),
    Nr = Math.max(m * G * (a / L) + dN, m * G * 0.12);
  // the rear wheels pull (a share of the engine's push) and brake (a share of the brakes)
  const Fx = acc >= 0 ? m * acc * t.drive : m * acc * t.brakeRear;
  for (let i = 0; i < SUB; i++) {
    const v = Math.max(vf, LOW);
    const af = Math.atan2(vl + a * r, v) - steer;
    const ar = Math.atan2(vl - b * r, v);
    const Fyf = -tyre(af, Nf, t.gripFront, t);
    let Fyr: number, Fxr: number;
    if (handbrake) {
      // the rear wheels held: little of their side grip is left, and they drag the car's speed down
      Fxr = -HAND_DRAG * Nr * Math.sign(vf);
      Fyr = -tyre(ar, Nr, t.gripRear, t) * t.slide;
      spinning = 1;
    } else {
      // the traction circle: what the engine takes of the rear's grip is not left for the corner
      const use = Math.abs(Fx) / (t.gripRear * Nr);
      spinning = Math.max(spinning, use);
      const left = Math.sqrt(Math.max(1 - Math.min(use, 1) ** 2, t.spun));
      Fyr = -tyre(ar, Nr, t.gripRear, t) * left;
      Fxr = Fx;
    }
    const sd = Math.sin(steer),
      cd = Math.cos(steer);
    const fy = Fyf * cd + Fyr;
    // the engine's pull is already in `vf`: only a locked wheel's drag and the front's side force are added
    const fx = (handbrake ? Fxr : 0) - Fyf * sd;
    // no `vl * r` terms: the car turning under its own speed is done by the world's transform each step
    vf += (fx / m) * h;
    vl += (fy / m) * h;
    r += ((a * Fyf * cd - b * Fyr) / Iz) * h;
    // the body's own twisting against the air and the frame
    r -= r * t.yawDamp * h;
  }
  return { vf: vf * M, vl: vl * M, r: clamp(r, -t.maxYaw, t.maxYaw), spinning };
}

/** How much of the dynamic model to believe at this speed (m/s in px): 0 crawling, 1 at speed. */
export const driftBlend = (vf: number): number => clamp01((vf / M - LOW) / BLEND);
