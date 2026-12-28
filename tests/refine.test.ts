import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Dent } from '../src/entities/Vehicle';
import { DentField } from '../src/render/three/dentShape';
import type { DentFit } from '../src/render/three/dentShape';
import { refine, unrefined, weld } from '../src/render/three/refine';
import type { Fine, Soup } from '../src/render/three/refine';
import { refineReference } from './helpers/refineReference';

const FIT: DentFit = { belt: 0.95, roof: 1.45, floor: 0.05, wheels: [{ x: 1.3, y: 0.32, z: 0.8, r: 0.32, half: 0.125 }] };

/** A stream of numbers in [0, 1), the same every run. */
function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A shape as a soup: positions, normals and a colour and a strength of its own at every corner. */
function soupOf(g: THREE.BufferGeometry, rnd: () => number): Soup {
  const flat = g.index ? g.toNonIndexed() : g;
  const n = flat.getAttribute('position').count;
  const color = new Float32Array(n * 3).map(() => rnd());
  const glow = new Float32Array(n).map(() => rnd());
  return new Map([
    ['position', { array: flat.getAttribute('position').array, size: 3 }],
    ['normal', { array: flat.getAttribute('normal').array, size: 3 }],
    ['color', { array: color, size: 3 }],
    ['glow', { array: glow, size: 1 }],
  ]);
}

const SHAPES: [string, () => THREE.BufferGeometry][] = [
  ['a box, like a body', () => new THREE.BoxGeometry(4.2, 0.9, 1.8, 9, 3, 4).translate(0, 0.7, 0)],
  ['a ball', () => new THREE.IcosahedronGeometry(1, 3).translate(0, 1, 0)],
  ['a knot of uneven triangles', () => new THREE.TorusKnotGeometry(0.8, 0.3, 48, 7).translate(0, 1.1, 0)],
];

/** Dents on the shape: at corners of it, pushed in towards its middle. */
function dentsOn(soup: Soup, count: number, rnd: () => number): Dent[] {
  const p = soup.get('position')!.array;
  const out: Dent[] = [];
  for (let i = 0; i < count; i++) {
    const c = Math.floor(rnd() * (p.length / 3)) * 3;
    const x = p[c]!,
      height = p[c + 1]!,
      z = p[c + 2]!;
    out.push({ x, y: z, z: height, a: Math.atan2(-z, -x) + (rnd() - 0.5), depth: 0.05 + rnd() * 0.2 });
  }
  return out;
}

function same(a: Fine, b: Fine): void {
  expect(a.corners.length).toBe(b.corners.length);
  expect(a.points.length).toBe(b.points.length);
  expect(a.corners).toEqual(b.corners);
  expect(a.points).toEqual(b.points);
  expect([...a.attrs.keys()]).toEqual([...b.attrs.keys()]);
  for (const [name, array] of a.attrs) expect(Array.from(array), name).toEqual(Array.from(b.attrs.get(name)!));
}

describe('refine', () => {
  for (const [name, shape] of SHAPES) {
    it(`gives, for ${name}, the soup the first, slow way of doing it gave: every point, corner and number of it`, () => {
      const rnd = stream(name.length * 7919);
      const welded = weld(soupOf(shape(), rnd));
      const tris = welded.corners.length / 3;
      let finer = 0;
      for (const dents of [1, 2, 4, 7]) {
        const field = new DentField(dentsOn(soupOf(shape(), rnd), dents, rnd), FIT);
        const split = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => field.split(ax, ay, az, bx, by, bz);
        // without a budget, and with budgets that stop it part of the way
        for (const max of [1e9, tris * 4, Math.floor(tris * 1.7) + 3, tris]) {
          const quick = refine(welded, split, max);
          same(quick, refineReference(welded, split, max));
          if (quick.corners.length / 3 > tris) finer++;
        }
      }
      // the dents did ask for more: the test is of soups that were made finer
      expect(finer).toBeGreaterThan(4);
    });
  }

  it('leaves the soup it was given as it was', () => {
    const rnd = stream(5);
    const welded = weld(soupOf(SHAPES[0]![1](), rnd));
    const before = { points: welded.points.slice(), corners: welded.corners.slice(), color: Array.from(welded.attrs.get('color')!.array) };
    const field = new DentField([{ x: 2.1, y: 0.3, z: 0.7, a: Math.PI, depth: 0.2 }], FIT);
    refine(welded, (ax, ay, az, bx, by, bz) => field.split(ax, ay, az, bx, by, bz), 1e9);
    expect(welded.points).toEqual(before.points);
    expect(welded.corners).toEqual(before.corners);
    expect(Array.from(welded.attrs.get('color')!.array)).toEqual(before.color);
  });

  it('a soup taken as it is, no finer, is what refining it with nothing to cut gives', () => {
    const welded = weld(soupOf(SHAPES[1]![1](), stream(11)));
    same(unrefined(welded), refine(welded, () => false, 1e9));
  });
});

describe('weld', () => {
  it('corners at one place are one point, numbered as their first corners come; -0 is the place 0 is', () => {
    // many places, each met again and again in a mixed order, so the table has to find them among its neighbours
    const rnd = stream(5);
    const places: number[][] = [];
    for (let i = 0; i < 400; i++) places.push([Math.fround(rnd() * 4 - 2), Math.fround(rnd() * 2), Math.fround(rnd() * 2 - 1)]);
    places.push([0, 1, 2], [1e-30, 1, 2], [0, 1, 2.0000002]);
    const position: number[] = [];
    const first = new Map<string, number>();
    const want: number[] = [];
    for (let i = 0; i < 3000; i++) {
      const p = places[Math.floor(rnd() * places.length)]!;
      const key = p.join(',');
      if (!first.has(key)) first.set(key, first.size);
      want.push(first.get(key)!);
      position.push(...p);
    }
    position.push(-0, 1, 2);
    if (!first.has('0,1,2')) first.set('0,1,2', first.size);
    want.push(first.get('0,1,2')!);
    while (position.length % 9) position.push(...position.slice(0, 3)), want.push(want[0]!);
    const w = weld(new Map([['position', { array: Float32Array.from(position), size: 3 }], ['colour', { array: new Float32Array(position.length), size: 3 }]]));
    expect(w.corners).toEqual(want);
    expect(w.points.length).toBe(first.size * 3);
    for (let c = 0; c < w.corners.length; c++) for (let k = 0; k < 3; k++) expect(w.points[w.corners[c]! * 3 + k]).toBeCloseTo(Math.fround(position[c * 3 + k]!), 12);
    expect([...w.attrs.keys()]).toEqual(['colour']);
  });
});
