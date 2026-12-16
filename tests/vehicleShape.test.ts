import { describe, expect, it } from 'vitest';
import { VEHICLES } from '../src/data/vehicles';
import { cutArches } from '../src/render/three/bodyProfile';
import { sideProfile } from '../src/render/three/vehicleShape';

describe('vehicle body shapes', () => {
  const shaped = VEHICLES.filter((v) => v.style.shape);

  it('the family car has a real body shape', () => {
    expect(shaped.map((v) => v.id)).toContain('xtrail');
  });

  it.each(shaped.map((v) => [v.id, v] as const))('%s: silhouette fits the real size and reads front to back', (_id, def) => {
    const p = sideProfile(def)!;
    const H = def.style.height ?? 1.45;
    for (const part of [p.body, p.glass, p.roof, ...p.sides.map((s) => s.pts)]) {
      for (const [f, y] of part) {
        expect(f).toBeGreaterThanOrEqual(-0.001);
        expect(f).toBeLessThanOrEqual(1.001);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThanOrEqual(H + 0.001);
      }
    }
    const kind = def.style.shape!.kind;
    if (kind !== 'truck' && kind !== 'trailer') {
      const m = p.marks;
      // rear window foot < roof back < windscreen top < windscreen foot
      expect(m.glassRear).toBeLessThan(m.roofRear);
      expect(m.roofRear).toBeLessThan(m.roofFront);
      expect(m.roofFront).toBeLessThan(m.cowl);
    }
    if (p.glass.length) {
      // the glass sits on the window line, the roof (or a van's high roof) on the glass
      expect(Math.min(...p.glass.map(([, y]) => y))).toBeGreaterThanOrEqual(def.style.shape!.belt - 0.001);
      const lid = p.roof.length ? p.roof : (p.parts ?? []).flatMap((q) => q.pts);
      expect(Math.max(...lid.map(([, y]) => y))).toBeGreaterThan(Math.max(...p.glass.map(([, y]) => y)));
    }
    // every wheel sits under the body
    for (const a of def.style.axles ?? []) expect(Math.abs(a)).toBeLessThan(def.length / 2);
    // the wheels fit under the body: the wheelbase is shorter than the car
    expect(def.style.wheelbase ?? def.length * 0.6).toBeLessThan(def.length * 0.75);
  });

  it('cuts a round arch over each wheel from the flat bottom', () => {
    const box: [number, number][] = [[0, 0.3], [1, 0.3], [1, 1], [0, 1]];
    const L = 4;
    const out = cutArches(box, L, [{ f: 0.25, y: 0.35, r: 0.4 }, { f: 0.75, y: 0.35, r: 0.4 }]);
    const arch = out.filter(([, y]) => y > 0.31 && y < 0.99);
    expect(arch.length).toBeGreaterThan(10);
    // every arch point is on its circle, and the highest is right above the axle
    for (const [f, y] of arch) {
      const c = f < 0.5 ? 0.25 : 0.75;
      expect(Math.hypot((f - c) * L, y - 0.35)).toBeCloseTo(0.4, 5);
    }
    expect(Math.max(...arch.map(([, y]) => y))).toBeCloseTo(0.75, 5);
  });
});
