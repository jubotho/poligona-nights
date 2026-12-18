import { describe, expect, it } from 'vitest';
import { DISTRICTS } from '../src/data/districts';
import { Districts } from '../src/world/Districts';
import { project } from '../src/world/GeoProjection';

const at = (d: Districts, lat: number, lon: number): string | undefined => {
  const p = project(lat, lon);
  return d.at(p.x, p.y)?.name;
};

describe('Sofia\'s neighbourhoods', () => {
  const d = new Districts();

  it('are the real ones, with their borders', () => {
    expect(DISTRICTS.length).toBeGreaterThan(100);
    for (const name of ['кв. Полигона', 'ж.к. Младост 1', 'ж.к. Младост 4', 'ж.к. Дружба', 'ж.к. Люлин 5', 'Център']) expect(d.named(name), name).not.toBeNull();
    expect(d.named('Младост 1')?.name).toBe('ж.к. Младост 1');
  });

  it('say where a spot is: the smallest that holds it', () => {
    // a corner of each, a little inside: its own name, or one smaller inside it
    for (const one of d.list) {
      const r = one.rings[0]!;
      const cx = r.reduce((s, p) => s + p.x, 0) / r.length,
        cy = r.reduce((s, p) => s + p.y, 0) / r.length;
      // only where the middle is inside it (not in a bay of a bent one)
      const alone = new Districts(DISTRICTS.filter((x) => x.id === one.id));
      if (!alone.at(cx, cy)) continue;
      const found = d.at(cx, cy);
      expect(found, one.name).not.toBeNull();
      expect(found!.area, one.name).toBeLessThanOrEqual(one.area + 1);
    }
    // the middle of ж.к. Люлин 5 is in Люлин 5, not in the whole of Люлин around it
    const l5 = d.named('ж.к. Люлин 5')!;
    const big = d.named('ж.к. Люлин');
    if (big) expect(l5.area).toBeLessThan(big.area);
    // Poligona, with м. Къро, a smaller one, inside it
    expect(['кв. Полигона', 'м. Къро']).toContain(at(d, 42.66, 23.3825));
    expect(at(d, 43.5, 25)).toBeUndefined();
  });
});
