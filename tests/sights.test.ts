import { describe, expect, it } from 'vitest';
import AREA from '../src/data/mapArea.json';
import { SIGHTS } from '../src/data/sights';
import type { LatLon, SightKind } from '../src/data/sights';

const B = AREA.city.bbox;
const inCity = ([lat, lon]: LatLon) => lat >= B.south && lat <= B.north && lon >= B.west && lon <= B.east;
const count = (k: SightKind) => SIGHTS.filter((s) => s.kind === k).length;

describe("Sofia's sights (what achievements send a player to find)", () => {
  it('has each sight once, named, of a known kind, with somewhere to be', () => {
    expect(new Set(SIGHTS.map((s) => s.id)).size).toBe(SIGHTS.length);
    for (const s of SIGHTS) {
      expect(s.name.trim(), s.id).not.toBe('');
      expect(s.at || s.rings?.length || s.lines?.length, s.id).toBeTruthy();
      for (const r of s.rings ?? []) expect(r.length, s.id).toBeGreaterThanOrEqual(4);
      for (const l of s.lines ?? []) expect(l.length, s.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('stands in the city: every point, every corner of a lake or a park', () => {
    for (const s of SIGHTS) {
      if (s.at) expect(inCity(s.at), s.id).toBe(true);
      if (s.kind === 'lake' || s.kind === 'park') expect(inCity(s.at!), s.id).toBe(true);
      for (const l of s.lines ?? []) for (const p of l) expect(inCity(p), s.id).toBe(true);
    }
  });

  it('knows enough of each kind to make a goal of it', () => {
    expect(count('region')).toBeGreaterThanOrEqual(20);
    expect(count('metro')).toBeGreaterThanOrEqual(40);
    expect(count('park')).toBeGreaterThanOrEqual(50);
    expect(count('monument')).toBeGreaterThanOrEqual(100);
    expect(count('lake')).toBeGreaterThanOrEqual(10);
    expect(count('river')).toBeGreaterThanOrEqual(10);
    // one park under one name, however many pieces OSM maps it in
    expect(SIGHTS.filter((s) => s.kind === 'park' && s.name === 'Южен парк')).toHaveLength(1);
    // a river is one sight, whatever word OSM puts before its name
    expect(SIGHTS.filter((s) => s.kind === 'river' && /Искър/.test(s.name)).map((s) => s.name)).toEqual(['Искър']);
  });
});
