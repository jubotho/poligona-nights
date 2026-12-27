// A vehicle's own draw calls: its body is one mesh with the one material of every body,
// whatever it is built from; the rest of it is drawn in batches with every other car's.
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { VEHICLES } from '../src/data/vehicles';
import { Vehicle } from '../src/entities/Vehicle';

/** A canvas that takes every drawing call and draws nothing: plates and shadows are painted on one. */
function blankCanvas(): unknown {
  const ctx: unknown = new Proxy(function () {}, {
    get: (_t, k) => (k === 'canvas' ? null : ctx),
    set: () => true,
    apply: () => ctx,
  });
  return { width: 0, height: 0, getContext: () => ctx, style: {} };
}

describe('a vehicle is drawn in as few draw calls as it can be', () => {
  let buildVehicle: typeof import('../src/render/three/vehicleModel').buildVehicle;
  let isCarSurface: typeof import('../src/render/three/carLook').isCarSurface;
  beforeAll(async () => {
    (globalThis as { document?: unknown }).document ??= { createElement: () => blankCanvas() };
    ({ buildVehicle } = await import('../src/render/three/vehicleModel'));
    ({ isCarSurface } = await import('../src/render/three/carLook'));
  });

  /** The meshes a model draws itself: not those drawn in batches with other models' (`Batches.ts`). */
  const own = (root: THREE.Object3D): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.batch) out.push(m);
    });
    return out;
  };

  it('every vehicle is one body, and a handful of meshes at the most with what moves or flashes on it', () => {
    VEHICLES.forEach((def, i) => {
      const view = buildVehicle(new Vehicle(i + 1, def, '#a01818'));
      const meshes = own(view.group);
      const bodies = meshes.filter((m) => isCarSurface(m.material));
      // what moves is a body of its own: a bike's fork and stand, a plane's wheels, nose wheel and propeller (with
      // its see-through disc), a bumper car's wheel; a fire engine's cannon is aimed part by part; a roof's
      // beacons flash one by one
      // a plain car, van or lorry is its body, and a glass roof lit from inside at the most
      const most = def.plane ? 6 : def.bike ? 3 : def.bumper ? 2 : view.hose ? 8 : view.barRed ? 3 : 2;
      expect(bodies.length, `${def.id}: bodies`).toBeGreaterThanOrEqual(1);
      expect(meshes.length, `${def.id}: meshes of its own`).toBeLessThanOrEqual(most);
      // one material for every body of every vehicle: the renderer sets it once
      for (const b of bodies) expect(b.material).toBe(bodies[0]!.material);
    });
  });

  it('a car that has burnt is built as a burnt shell: its paint is in its body', () => {
    const def = VEHICLES.find((d) => !d.bike && !d.plane && !d.bumper)!;
    /** The corners of a car's body that are lacquered paint in its own colour. */
    const lacquered = (wreck: boolean): number => {
      const v = new Vehicle(1, def, '#a01818');
      v.wreck = wreck;
      const view = buildVehicle(v);
      expect(view.wreck).toBe(wreck);
      const body = own(view.group).find((m) => isCarSurface(m.material))!;
      const c = body.geometry.getAttribute('color'),
        s = body.geometry.getAttribute('surface');
      const red = new THREE.Color('#a01818');
      let n = 0;
      for (let k = 0; k < c.count; k++) if (Math.abs(c.getX(k) - red.r) < 1e-4 && Math.abs(c.getZ(k) - red.b) < 1e-4 && s.getZ(k) === 1) n++;
      return n;
    };
    expect(lacquered(false)).toBeGreaterThan(100);
    expect(lacquered(true)).toBe(0);
  });
});
