import { describe, expect, it } from 'vitest';
import { rollOf, steerOf } from '../src/core/Tilt';
import { TOUCH_TILT } from '../src/data/phone';

const RAD = Math.PI / 180;

/**
 * What the sensor says (beta, gamma, degrees) for a phone whose screen faces the player,
 * leaning back by `back` degrees, with the page turned `screen` degrees on it, turned like
 * a wheel by `wheel` degrees to the right. Worked out the other way round from `rollOf`:
 * "up" in the screen's frame, turned into the device's.
 */
function pose(wheel: number, screen: number, back = 30): { beta: number; gamma: number } {
  const k = Math.cos(back * RAD);
  // turning the phone to the right turns "up" to the left on its screen
  const right = -Math.sin(wheel * RAD) * k,
    up = Math.cos(wheel * RAD) * k;
  const a = screen * RAD;
  const ux = right * Math.cos(a) + up * Math.sin(a),
    uy = -right * Math.sin(a) + up * Math.cos(a);
  const beta = Math.asin(uy);
  return { beta: beta / RAD, gamma: Math.asin(Math.max(-1, Math.min(1, -ux / Math.cos(beta)))) / RAD };
}

describe('steering by tilting the phone (core/Tilt.ts)', () => {
  it('reads the poses the browsers document', () => {
    // upright in the hand, portrait: beta 90
    expect(rollOf(90, 0, 0)).toBeCloseTo(0, 5);
    // on its left edge, the top to the left (landscape, the page turned 90): gamma -90
    expect(rollOf(0, -90, 90)).toBeCloseTo(0, 5);
    // on its right edge (landscape the other way, the page turned 270): gamma 90
    expect(rollOf(0, 90, 270)).toBeCloseTo(0, 5);
    // flat on a table: no wheel to read
    expect(rollOf(0, 0, 90)).toBeNull();
    expect(rollOf(5, 3, 90)).toBeNull();
  });

  it('turned like a wheel, steers that way, however the page is turned', () => {
    for (const screen of [0, 90, 270]) {
      for (const wheel of [-25, -10, 10, 25]) {
        const { beta, gamma } = pose(wheel, screen);
        expect(rollOf(beta, gamma, screen)! / RAD).toBeCloseTo(wheel, 3);
      }
    }
    // landscape, the phone's right hand dipped: the sensor's own numbers, steering right
    expect(rollOf(20, -90, 90)! / RAD).toBeCloseTo(20, 3);
  });

  it('steers nothing round level and is at full lock at the set angle', () => {
    expect(steerOf(0)).toBe(0);
    expect(steerOf((TOUCH_TILT.dead / 2) * RAD)).toBe(0);
    expect(steerOf(TOUCH_TILT.lock * RAD)).toBeCloseTo(1, 5);
    expect(steerOf(-80 * RAD)).toBe(-1);
    const half = steerOf(((TOUCH_TILT.lock + TOUCH_TILT.dead) / 2) * RAD);
    expect(half).toBeCloseTo(0.5, 5);
  });
});
