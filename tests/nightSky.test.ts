import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DAY_CYCLE } from '../src/data/timeOfDay';
import { newNightEvents, nightAt } from '../src/render/three/nightSky';

const sun = new THREE.Vector3(0, -1, 0);

describe('The night sky', () => {
  it('has a shooting star now and then: about every `every` seconds, never two at once', () => {
    const ev = newNightEvents();
    let count = 0,
      lit = false;
    const span = 6000;
    for (let t = 0; t < span; t += 0.05) {
      nightAt(t, 0, 1234, sun, ev);
      if (ev.meteor > 0 && !lit) count++;
      lit = ev.meteor > 0;
      if (ev.meteor > 0) {
        expect(ev.meteorB.y).toBeGreaterThan(0.1);
        expect(Math.abs(ev.meteorB.length() - 1)).toBeLessThan(1e-6);
      }
    }
    const every = span / count;
    expect(every).toBeGreaterThan(DAY_CYCLE.shootingStars.every * 0.6);
    expect(every).toBeLessThan(DAY_CYCLE.shootingStars.every * 1.6);
  });

  it('shows the same sky to everyone with the same seed and clock', () => {
    const a = newNightEvents(),
      b = newNightEvents();
    for (let t = 0; t < 600; t += 0.37) {
      nightAt(t, 3, 99, sun, a);
      nightAt(t, 3, 99, sun, b);
      expect(a.meteor).toBe(b.meteor);
      expect(a.meteorB.toArray()).toEqual(b.meteorB.toArray());
      expect(a.comet).toBe(b.comet);
    }
  });

  it('has a comet on some nights, its tail away from the sun', () => {
    const ev = newNightEvents();
    let nights = 0;
    for (let day = 0; day < 400; day++) {
      nightAt(0, day, 7, sun, ev);
      if (!ev.comet) continue;
      nights++;
      expect(ev.cometHead.y).toBeGreaterThan(0.3);
      // the sun is under the ground: the tail rises from the head
      expect(ev.cometTail.y).toBeGreaterThan(ev.cometHead.y);
    }
    expect(nights / 400).toBeGreaterThan(DAY_CYCLE.comet.chance * 0.7);
    expect(nights / 400).toBeLessThan(DAY_CYCLE.comet.chance * 1.3);
  });
});
