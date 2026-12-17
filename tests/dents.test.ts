// Dents: where a car was hit, as numbers on the car (the game), on the line (the shared
// world) and pressed into its body (the view). Looks only: nothing here changes how a car
// drives or the damage it takes.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { DENTS } from '../src/data/dents';
import { VEHICLE_BY_ID, VEHICLES } from '../src/data/vehicles';
import { Vehicle } from '../src/entities/Vehicle';
import type { Dent } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import { ACTIONS } from '../src/game/Actions';
import { readDents, writeDents } from '../src/net/dentRow';
import { DentedBody } from '../src/render/three/DentedBody';
import { DentField, dentNoise } from '../src/render/three/dentShape';
import type { DentFit } from '../src/render/three/dentShape';
import { refine, weld } from '../src/render/three/refine';
import type { Soup } from '../src/render/three/refine';
import { clearDents, dentKind, dentRadius, hitDent } from '../src/systems/Dents';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const car = (id = 'golf'): Vehicle => {
  const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#b1b6bb');
  v.place(1000, 1000, 0.4);
  return v;
};
/** A knock on `v` at a point of its own frame (m), pushing along a direction of its own frame. */
const knock = (v: Vehicle, lx: number, ly: number, dx: number, dy: number, speed: number): Dent | null => {
  const p = v.localToWorld(lx * M, ly * M);
  const c = Math.cos(v.angle),
    s = Math.sin(v.angle);
  return hitDent(v, p.x, p.y, dx * c - dy * s, dx * s + dy * c, speed);
};
const FIT: DentFit = { belt: 0.95, roof: 1.45, floor: 0.25, wheels: [{ x: 1.3, y: 0.32, z: 0.8, r: 0.32, half: 0.125 }] };

describe('dents in the game', () => {
  it('a hard knock leaves a dent where it hit, a weak one leaves nothing', () => {
    const v = car();
    expect(knock(v, 0.3, 0.9, 0, -1, DENTS.threshold - 0.5)).toBeNull();
    expect(knock(v, 0.3, 0.9, 0, -1, DENTS.threshold + 0.1)).toBeNull(); // shallower than a dent is worth
    expect(v.dents).toEqual([]);
    expect(v.dentRev).toBe(0);
    const d = knock(v, 0.3, 0.6, 0, -1, 15)!;
    expect(d).not.toBeNull();
    // on the right-hand side, where the push came in, as deep as the impact was hard
    expect(d.y).toBeCloseTo(v.halfW / M, 2);
    expect(d.x).toBeCloseTo(0.3, 2);
    expect(d.z).toBe(dentKind(v.def).height);
    expect(d.depth).toBeCloseTo(Math.min(DENTS.maxHit, (15 - DENTS.threshold) * DENTS.scale), 3);
    expect(Math.cos(d.a)).toBeCloseTo(0, 1);
    expect(Math.sin(d.a)).toBeCloseTo(-1, 1);
    expect(v.dentRev).toBe(1);
    // the hardest knock dents no deeper than the cap
    const hard = knock(v, -1.5, -0.9, 0, 1, 80)!;
    expect(hard.depth).toBeLessThanOrEqual(DENTS.maxHit);
  });

  it('a knock near a dent deepens it; a car keeps only its newest and deepest dents', () => {
    const v = car();
    const first = knock(v, 0.3, 0.9, 0, -1, 12)!;
    const was = first.depth;
    const again = knock(v, 0.35, 0.9, 0, -1, 12)!;
    expect(again).toBe(first);
    expect(v.dents.length).toBe(1);
    expect(first.depth).toBeGreaterThan(was);
    expect(first.depth).toBeLessThanOrEqual(DENTS.maxDepth);
    for (let i = 0; i < 12; i++) knock(v, 0.3, 0.9, 0, -1, 30);
    expect(first.depth).toBeLessThanOrEqual(DENTS.maxDepth);
    // as deep as it gets: the same knock again changes nothing, so nothing is told
    const rev = v.dentRev;
    knock(v, first.x, 0.9, 0, -1, 30);
    expect(v.dentRev).toBe(rev);
    // dents all round the car: never more than the cap, and the last one always stays
    let last: Dent | null = null;
    for (let i = 0; i < 12; i++) last = knock(v, -2 + i * 0.4, i % 2 ? 0.9 : -0.9, 0, i % 2 ? -1 : 1, 7 + i);
    expect(v.dents.length).toBe(DENTS.perCar);
    expect(v.dents).toContain(last);
    // what it keeps is plain numbers on the grid the line carries
    expect(JSON.parse(JSON.stringify(v.dents))).toEqual(v.dents);
    for (const d of v.dents) {
      expect(Math.round(d.x * 100) / 100).toBe(d.x);
      expect(Math.round(d.depth * 1000) / 1000).toBe(d.depth);
    }
  });

  it('the same knocks make the same dents (no randomness)', () => {
    const a = car(),
      b = car();
    for (const v of [a, b]) {
      knock(v, 2.1, 0.5, -0.8, -0.6, 14);
      knock(v, -2.1, 0, 1, 0, 11);
    }
    expect(a.dents).toEqual(b.dents);
  });

  it('a wreck takes no dents, and every kind of body dents (a lorry less than a car)', () => {
    const v = car();
    v.wreck = true;
    expect(knock(v, 0, 0.9, 0, -1, 20)).toBeNull();
    for (const def of VEHICLES) expect(dentKind(def).give, def.id).toBeGreaterThan(0);
    const lorry = VEHICLES.find((d) => d.style.shape?.kind === 'truck')!;
    expect(dentKind(lorry).give).toBeLessThan(dentKind(VEHICLE_BY_ID.golf!).give);
  });

  it('a repair takes the dents out', () => {
    const v = car();
    knock(v, 0.3, 0.9, 0, -1, 15);
    clearDents(v);
    expect(v.dents).toEqual([]);
    expect(v.dentRev).toBe(2);
    clearDents(v); // nothing to clear: nothing changes
    expect(v.dentRev).toBe(2);
  });
});

describe('dents on the line', () => {
  it('a car\'s dents go as whole numbers and come back exactly as they were', () => {
    const v = car();
    knock(v, 2.1, 0.5, -0.8, -0.6, 14);
    knock(v, -2.1, -0.3, 1, 0, 11);
    knock(v, 0.2, 0.9, 0, -1, 16);
    const row = writeDents(v);
    expect(row.every(Number.isInteger)).toBe(true);
    expect(row.slice(0, 2)).toEqual([v.id, v.dentRev]);
    expect(readDents(JSON.parse(JSON.stringify(row)))).toEqual(v.dents);
    // a few bytes a dent
    expect(JSON.stringify(row).length).toBeLessThan(12 + 24 * v.dents.length);
  });
});

describe('the shape of a dent', () => {
  const dent: Dent = { x: 0.3, y: 0.9, z: 0.55, a: -Math.PI / 2, depth: 0.15 };
  const R = dentRadius(dent.depth);

  it('is a bowl pushed in along the push, deepest at its middle, nothing far away', () => {
    const f = new DentField([dent], FIT);
    const m = { ...f.move(0.3, 0.55, 0.9) };
    expect(m.z).toBeLessThan(-dent.depth * (1 - DENTS.noise.amount));
    expect(m.z).toBeGreaterThan(-dent.depth * (1 + DENTS.noise.amount));
    expect(Math.abs(m.x)).toBeLessThan(1e-9);
    expect(m.y).toBe(0);
    // half way out less, and outside the ring nothing
    expect(Math.abs(f.move(0.3 + R * 0.5, 0.55, 0.9).z)).toBeLessThan(Math.abs(m.z));
    const far = f.move(0.3 + R * (1 + DENTS.buckle.width) + 0.01, 0.55, 0.9);
    expect(far.x === 0 && far.z === 0).toBe(true);
    // just outside the bowl the metal buckles a little outward
    const ring = f.move(0.3 + R * (1 + DENTS.buckle.width / 2), 0.55, 0.9);
    expect(ring.z).toBeGreaterThan(0);
    expect(ring.z).toBeLessThanOrEqual(DENTS.buckle.height * dent.depth + 1e-9);
  });

  it('the roof gives less than the sides, nothing moves more than the cap, nothing into a wheel', () => {
    const side = { ...new DentField([{ ...dent, z: 0.9 }], FIT).move(0.3, 0.9, 0.9) };
    const high = new DentField([{ ...dent, z: 1.4 }], FIT).move(0.3, 1.4, 0.9);
    expect(Math.abs(high.z)).toBeLessThan(Math.abs(side.z) * 0.6);
    const pile = new DentField(Array.from({ length: 5 }, () => ({ ...dent, depth: DENTS.maxDepth })), FIT);
    expect(Math.hypot(...Object.values(pile.move(0.3, 0.55, 0.9)))).toBeLessThanOrEqual(DENTS.maxMove + 1e-9);
    // a front corner pushed back toward the front wheel stops short of it
    const w = FIT.wheels[0]!;
    const nose = new DentField([{ x: 1.85, y: 0.8, z: 0.4, a: Math.PI, depth: DENTS.maxDepth }], FIT);
    for (let x = w.x + w.r + 0.05; x < 2.2; x += 0.02) {
      const m = nose.move(x, w.y, w.z);
      expect(Math.hypot(x + m.x - w.x, m.y)).toBeGreaterThanOrEqual(w.r + DENTS.wheelGap - 1e-3);
    }
  });

  it('the unevenness is a function of the place alone, the same every time', () => {
    expect(dentNoise(0.31, 0.52, 0.9)).toBe(dentNoise(0.31, 0.52, 0.9));
    const samples = Array.from({ length: 200 }, (_, i) => dentNoise(i * 0.037, 0.5 + i * 0.011, 0.9));
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...samples)).toBeLessThanOrEqual(1);
    expect(new Set(samples.map((s) => s.toFixed(3))).size).toBeGreaterThan(50);
  });
});

/** A closed box as a soup, its faces in a few pieces. */
function boxSoup(): Soup {
  const g = new THREE.BoxGeometry(4.2, 0.7, 1.8, 3, 1, 2).toNonIndexed();
  g.translate(0, 0.6, 0);
  return new Map(Object.entries(g.attributes).map(([n, a]) => [n, { array: (a as THREE.BufferAttribute).array, size: a.itemSize }]));
}

describe('making a body finer round a dent', () => {
  it('leaves no cracks: every edge of a closed body still has a triangle on each side', () => {
    const f = new DentField([{ x: 0.3, y: 0.9, z: 0.55, a: -Math.PI / 2, depth: 0.18 }, { x: 2.1, y: 0.5, z: 0.55, a: Math.PI, depth: 0.1 }], FIT);
    const fine = refine(weld(boxSoup()), (ax, ay, az, bx, by, bz) => f.split(ax, ay, az, bx, by, bz), 60000);
    const pos = fine.attrs.get('position')!;
    expect(pos.length / 9).toBeGreaterThan(200);
    expect(f.press(fine).moved).toBeGreaterThan(50);
    // weld by place: each edge one way must be met by the same edge the other way
    const id = new Map<string, number>();
    const at = (i: number): number => {
      const k = `${pos[i]},${pos[i + 1]},${pos[i + 2]}`;
      if (!id.has(k)) id.set(k, id.size);
      return id.get(k)!;
    };
    const edges = new Map<string, number>();
    for (let t = 0; t < pos.length; t += 9) {
      const c = [at(t), at(t + 3), at(t + 6)];
      for (let k = 0; k < 3; k++) {
        const key = `${c[k]}>${c[(k + 1) % 3]}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const [key, n] of edges) {
      const [a, b] = key.split('>');
      expect(n, key).toBe(1);
      expect(edges.get(`${b}>${a}`), `no twin for ${key}`).toBe(1);
    }
    // normals stay unit
    const nor = fine.attrs.get('normal')!;
    for (let i = 0; i < nor.length; i += 3) expect(Math.hypot(nor[i]!, nor[i + 1]!, nor[i + 2]!)).toBeCloseTo(1, 4);
  });

  it('stops before a round that would go past its budget, and is still whole', () => {
    const f = new DentField([{ x: 0.3, y: 0.9, z: 0.55, a: -Math.PI / 2, depth: 0.2 }], FIT);
    const all = refine(weld(boxSoup()), (ax, ay, az, bx, by, bz) => f.split(ax, ay, az, bx, by, bz), 1e6);
    const some = refine(weld(boxSoup()), (ax, ay, az, bx, by, bz) => f.split(ax, ay, az, bx, by, bz), 120);
    expect(some.corners.length / 3).toBeLessThanOrEqual(120);
    expect(some.corners.length).toBeLessThan(all.corners.length);
  });

  it('a dented body is the same meshes (draw calls), finer and pressed; a repair shows it as built', () => {
    const group = new THREE.Group();
    const base = new THREE.BoxGeometry(4.2, 0.7, 1.8, 9, 2, 4).toNonIndexed().translate(0, 0.6, 0);
    base.userData.merged = true;
    const paint = new THREE.Mesh(base, new THREE.MeshStandardMaterial());
    group.add(paint);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.4), new THREE.MeshStandardMaterial());
    lamp.position.set(2.1, 0.7, 0.6);
    lamp.userData.batch = 'same';
    group.add(lamp);
    const body = new DentedBody(group, new Set([lamp]), [lamp], FIT);
    const v = car();
    knock(v, 2.1, 0.6, -1, 0, 18);
    body.show(v.dents);
    expect(group.children.length).toBe(2);
    expect(paint.geometry).not.toBe(base);
    expect(body.stats.vertices).toBeGreaterThan(body.stats.base);
    expect(body.stats.moved).toBeGreaterThan(20);
    expect(body.stats.most).toBeLessThanOrEqual(DENTS.maxMove);
    // the lamp keeps its shape and goes back with the metal it sits on
    expect(lamp.geometry.getAttribute('position').count).toBe(24);
    expect(lamp.position.x).toBeLessThan(2.1);
    clearDents(v);
    body.show(v.dents);
    expect(paint.geometry).toBe(base);
    expect(lamp.position.x).toBe(2.1);
  });
});

describe('dents from crashes in the world', () => {
  const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
  const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

  /** A car standing `gap` m off a long wall, nose to it, the street round it cleared. */
  function facingWall(g: Game): { v: Vehicle; run: (speed: number) => void } {
    const p = g.slots[0]!.player;
    for (const b of [...world.buildings].sort((a, c) => Math.hypot(a.bbox.minX - p.x, a.bbox.minY - p.y) - Math.hypot(c.bbox.minX - p.x, c.bbox.minY - p.y))) {
      if (b.canopy) continue;
      for (let i = 0; i < b.pts.length; i++) {
        const a = b.pts[i]!,
          c = b.pts[(i + 1) % b.pts.length]!;
        const len = Math.hypot(c.x - a.x, c.y - a.y);
        if (len < 12 * M) continue;
        const mx = (a.x + c.x) / 2,
          my = (a.y + c.y) / 2;
        let nx = -(c.y - a.y) / len,
          ny = (c.x - a.x) / len;
        if (world.isInsideBuilding(mx + nx * M, my + ny * M)) [nx, ny] = [-nx, -ny];
        // clear ground for 10 m out from the wall
        let clear = true;
        for (let d = 1.5; d <= 10 && clear; d += 0.5) {
          const contact = { nx: 0, ny: 0, depth: 0, building: null };
          if (world.circleVsBuildings(mx + nx * d * M, my + ny * d * M, 1.2 * M, contact)) clear = false;
        }
        if (!clear) continue;
        const v = g.spawnVehicle('golf', mx + nx * 6 * M, my + ny * 6 * M, Math.atan2(-ny, -nx));
        const run = (speed: number): void => {
          v.place(mx + nx * 6 * M, my + ny * 6 * M, Math.atan2(-ny, -nx));
          v.vx = -nx * speed * M;
          v.vy = -ny * speed * M;
          for (let k = 0; k < 90; k++) {
            for (const o of g.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 20 * M) o.alive = false;
            g.step(1 / 60);
          }
        };
        return { v, run };
      }
    }
    throw new Error('no wall found');
  }

  it('a car thrown into a wall is dented at its nose; a gentle bump leaves nothing; a repair mends it', () => {
    const g = new Game(world, new AudioSynth(), 3);
    const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    s.state = 'playing';
    const { v, run } = facingWall(g);
    run(3.5);
    expect(v.dents).toEqual([]);
    const health = v.health;
    run(16);
    expect(v.dents.length).toBeGreaterThan(0);
    const d = v.dents[0]!;
    expect(d.x).toBeGreaterThan(v.def.length / 2 - 0.3); // at the front
    expect(Math.cos(d.a)).toBeLessThan(-0.8); // pushed back
    // looks only: the damage is what it always was
    expect(v.health).toBeLessThan(health);
    // the player's own car, repaired at the shop: whole again
    s.player.vehicle = v;
    ACTIONS.repairVehicle(s, { do: 'repairVehicle' });
    expect(v.dents).toEqual([]);
    expect(v.health).toBe(v.def.health);
  });

  it('two cars that meet are both dented, the lighter one more', () => {
    const g = new Game(world, new AudioSynth(), 5);
    const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    s.state = 'playing';
    // the player's car runs into a smaller one standing on the road ahead
    const a = s.player.vehicle!;
    const b = g.spawnVehicle('yaris', a.x + Math.cos(a.angle) * 14 * M, a.y + Math.sin(a.angle) * 14 * M, a.angle + Math.PI);
    a.vx = Math.cos(a.angle) * 15 * M;
    a.vy = Math.sin(a.angle) * 15 * M;
    for (let k = 0; k < 60; k++) {
      for (const o of g.vehicles) if (o !== a && o !== b && Math.hypot(o.x - a.x, o.y - a.y) < 40 * M) o.alive = false;
      g.step(1 / 60);
    }
    const deepest = (v: Vehicle): number => v.dents.reduce((m, d) => Math.max(m, d.depth), 0);
    expect(deepest(a)).toBeGreaterThan(0.03);
    expect(deepest(b)).toBeGreaterThan(deepest(a));
    // at the front of each
    expect(a.dents[0]!.x).toBeGreaterThan(a.def.length / 2 - 0.3);
    expect(b.dents[0]!.x).toBeGreaterThan(b.def.length / 2 - 0.3);
  });
});
