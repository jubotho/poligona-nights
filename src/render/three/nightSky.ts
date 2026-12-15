import * as THREE from 'three';
import { hash32 } from '../../core/math';
import { DAY_CYCLE } from '../../data/timeOfDay';

/**
 * What crosses the night sky: now and then a shooting star, and on some nights a
 * comet. Both follow from the game's seed and its clock (the simulation's time, the
 * day's number), never from `Math.random`: two players under one sky (multiplayer)
 * see the same shooting star at the same moment.
 */
export interface NightEvents {
  /** A shooting star: where its trail starts and where its head is now (unit directions), and how bright (0 = none). */
  meteorA: THREE.Vector3;
  meteorB: THREE.Vector3;
  meteor: number;
  /** The comet: its head, the ends of its blue gas tail and its pale dust tail; 0 = no comet tonight. */
  cometHead: THREE.Vector3;
  cometTail: THREE.Vector3;
  cometDust: THREE.Vector3;
  comet: boolean;
}

export function newNightEvents(): NightEvents {
  const v = (): THREE.Vector3 => new THREE.Vector3(0, 1, 0);
  return { meteorA: v(), meteorB: v(), meteor: 0, cometHead: v(), cometTail: v(), cometDust: v(), comet: false };
}

/** Four numbers in [0, 1) from one key. */
function rand(key: number, out: number[]): number[] {
  let h = hash32(key);
  for (let i = 0; i < out.length; i++) {
    h = hash32(h + 0x9e3779b9 + i);
    out[i] = h / 4294967296;
  }
  return out;
}

const r = [0, 0, 0, 0, 0, 0];
const tmp = new THREE.Vector3();

/** A direction in the sky: azimuth round the horizon, elevation above it (radians). */
function sky(out: THREE.Vector3, az: number, el: number): THREE.Vector3 {
  return out.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
}

/**
 * The night sky at simulation time `time` on day `day`, for the game seeded `seed`;
 * `sun` is where the sun is (the comet's tails point away from it).
 */
export function nightAt(time: number, day: number, seed: number, sun: THREE.Vector3, out: NightEvents): NightEvents {
  const { every, duration } = DAY_CYCLE.shootingStars;
  // time cut in slots of half the mean gap: each holds a shooting star or not, at a moment of its own
  const slot = every / 2;
  const n = Math.floor(time / slot);
  out.meteor = 0;
  for (const k of [n, n - 1]) {
    rand((k * 2654435761) ^ seed, r);
    if (r[0]! >= 0.5) continue;
    const len = duration[0] + (duration[1] - duration[0]) * r[1]!;
    const start = k * slot + r[2]! * Math.max(0, slot - len);
    const t = (time - start) / len;
    if (t < 0 || t > 1) continue;
    const az = r[3]! * Math.PI * 2,
      el = 0.6 + r[4]! * 0.6;
    // a long arc down and to one side
    const a = sky(out.meteorA, az, el);
    const side = r[5]! < 0.5 ? -1 : 1;
    const end = sky(tmp, az + side * (0.4 + r[1]! * 0.3), el - 0.25 - r[2]! * 0.2);
    const head = t;
    const tail = Math.max(0, t - 0.6);
    out.meteorB.copy(a).lerp(end, head).normalize();
    out.meteorA.copy(a).lerp(end, tail).normalize();
    // flares up, then burns out
    out.meteor = Math.sin(Math.PI * Math.min(1, t * 1.15)) * (t < 0.85 ? 1 : (1 - t) / 0.15);
    break;
  }

  const { chance, tail } = DAY_CYCLE.comet;
  rand((day * 0x85ebca6b) ^ seed ^ 0x27d4eb2d, r);
  out.comet = r[0]! < chance;
  if (out.comet) {
    sky(out.cometHead, r[1]! * Math.PI * 2, 0.35 + r[2]! * 0.45);
    // away from the sun, along the sky's surface
    const away = tmp.copy(out.cometHead).sub(sun);
    away.addScaledVector(out.cometHead, -away.dot(out.cometHead)).normalize();
    out.cometTail.copy(out.cometHead).addScaledVector(away, tail).normalize();
    // the dust tail curves off a little
    const bend = away.clone().cross(out.cometHead).multiplyScalar(r[3]! < 0.5 ? 0.35 : -0.35);
    out.cometDust.copy(out.cometHead).addScaledVector(away.add(bend).normalize(), tail * 0.8).normalize();
  }
  return out;
}
