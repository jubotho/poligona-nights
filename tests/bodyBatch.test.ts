// The bodies of all cars drawn together (render/three/BodyBatch.ts): one draw call a page,
// each body placed by its own car, and a car's body its own again the moment it is damaged.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BODIES } from '../src/data/quality';
import { BodyBatch } from '../src/render/three/BodyBatch';
import { carSurface, paintMaterial, trimMaterial } from '../src/render/three/carLook';
import { mergeStatic } from '../src/render/three/mergeStatic';
import { BOX } from '../src/render/three/parts';
import { rest } from '../src/render/three/Stage';

/** `boxes` painted boxes under a group, welded into one body as a car's are. */
function weld(into: THREE.Object3D, boxes: number): THREE.Mesh {
  for (let i = 0; i < boxes; i++) {
    const box = new THREE.Mesh(BOX, i ? trimMaterial('#18181a') : paintMaterial('#a01818'));
    box.position.set(i, 0.5, 0);
    into.add(box);
  }
  mergeStatic(into, new Set());
  return into.children[0] as THREE.Mesh;
}

/** A model of one body, standing at `x`. */
function car(scene: THREE.Scene, x: number, boxes = 2): { root: THREE.Group; body: THREE.Mesh } {
  const root = new THREE.Group();
  const body = weld(root, boxes);
  root.position.x = x;
  scene.add(root);
  return { root, body };
}

function camera(x = 0, z = 0): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(70, 1, 0.1, 500);
  c.position.set(x, 3, z);
  c.updateMatrixWorld();
  return c;
}

const pages = (b: BodyBatch): THREE.BatchedMesh[] => b.group.children as THREE.BatchedMesh[];
const numbers = (m: THREE.Mesh, name = 'position'): Float32Array => m.geometry.getAttribute(name).array as Float32Array;
const placed = (page: THREE.BatchedMesh, id: number): number[] => {
  const e = page.getMatrixAt(id, new THREE.Matrix4()).elements;
  return [e[12]!, e[13]!, e[14]!];
};

describe('the bodies of all cars are drawn together', () => {
  it('draws every body in sight in one draw call, each where its car is', () => {
    const scene = new THREE.Scene();
    const batch = new BodyBatch();
    scene.add(batch.group);
    const cars = [0, 4, 8].map((x) => car(scene, x));
    const before = Float32Array.from(numbers(cars[1]!.body, 'color'));
    for (const c of cars) batch.adopt(c.root);
    scene.updateMatrixWorld();
    batch.draw(camera());
    expect(batch.stats).toEqual({ bodies: 3, calls: 1, pages: 1 });
    const page = pages(batch)[0]!;
    expect(page.material).toBe(carSurface(false, true));
    for (const c of cars) {
      // the car's own mesh is on no layer: the page draws its body, not the mesh
      expect(c.body.layers.mask).toBe(0);
      // and its numbers are the page's own: the page's copy is the only one
      expect(numbers(c.body).buffer).toBe((page.geometry.getAttribute('position').array as Float32Array).buffer);
    }
    expect(Array.from(numbers(cars[1]!.body, 'color'))).toEqual(Array.from(before));
    expect(placed(page, 1)).toEqual([4, 0, 0]);

    // a car that moves is placed anew; one out of sight is not drawn
    cars[1]!.root.position.x = 5;
    cars[2]!.root.visible = false;
    scene.updateMatrixWorld();
    batch.draw(camera());
    expect(batch.stats).toMatchObject({ bodies: 2, calls: 1 });
    expect(placed(page, 1)).toEqual([5, 0, 0]);
    expect(page.getVisibleAt(2)).toBe(false);

    // nothing in sight: the page is not drawn at all
    for (const c of cars) c.root.visible = false;
    batch.draw(camera());
    expect(batch.stats).toMatchObject({ bodies: 0, calls: 0 });
    expect(page.visible).toBe(false);
  });

  it('leaves a model that rests as it was placed, and places it when it comes back into sight', () => {
    const scene = new THREE.Scene();
    const batch = new BodyBatch();
    const { root, body } = car(scene, 2);
    batch.adopt(root);
    scene.updateMatrixWorld();
    batch.draw(camera());
    const page = pages(batch)[0]!;
    // a model that rests has its matrices left alone by the stage: its place is not written again
    rest(root, true);
    body.matrixWorld.elements[12] = 7;
    batch.draw(camera());
    expect(placed(page, 0)).toEqual([2, 0, 0]);
    // hidden and shown again, it is placed as it is now
    root.visible = false;
    batch.draw(camera());
    root.visible = true;
    batch.draw(camera());
    expect(placed(page, 0)).toEqual([7, 0, 0]);
  });

  it('tells a body\'s place from near the camera, as finely at the edge of the city as in its middle', () => {
    const scene = new THREE.Scene();
    const batch = new BodyBatch();
    scene.add(batch.group);
    const { root } = car(scene, 13004.25);
    root.position.z = -11000.5;
    batch.adopt(root);
    scene.updateMatrixWorld();
    batch.draw(camera(13000.3, -11000.2));
    const page = pages(batch)[0]!;
    // the pages stand at the camera (whole metres), and the place is what is left: a few metres, exact in single precision
    expect(batch.group.position.toArray()).toEqual([13000, 0, -11000]);
    expect(page.matrixWorld.elements[12]).toBe(13000);
    expect(placed(page, 0)).toEqual([4.25, 0, -0.5]);
    // the camera a little further: the pages stay, nothing is written
    rest(root, true);
    batch.draw(camera(13400, -11000));
    expect(batch.group.position.x).toBe(13000);
    // far from them: they are stood anew, and a car that rests is placed again all the same
    batch.draw(camera(13600, -11000));
    expect(batch.group.position.toArray()).toEqual([13600, 0, -11000]);
    expect(page.matrixWorld.elements[12]).toBe(13600);
    expect(placed(page, 0)).toEqual([-595.75, 0, -0.5]);
  });

  it('draws a body that hangs deeper in its model only while everything above it is shown', () => {
    const scene = new THREE.Scene();
    const batch = new BodyBatch();
    // a body under the root and one in a part that folds away (a plane's wheels, a bike's stand)
    const root = new THREE.Group();
    weld(root, 2);
    const gear = new THREE.Group();
    gear.position.y = -1;
    const wheels = weld(gear, 1);
    root.add(gear);
    scene.add(root);
    batch.adopt(root);
    scene.updateMatrixWorld();
    batch.draw(camera());
    expect(batch.stats).toMatchObject({ bodies: 2, calls: 1 });
    const page = pages(batch)[0]!;
    expect(wheels.layers.mask).toBe(0);
    expect(placed(page, 1)).toEqual([0, -1, 0]);
    gear.visible = false;
    batch.draw(camera());
    expect(batch.stats.bodies).toBe(1);
    expect(page.getVisibleAt(1)).toBe(false);
    // down again, moved meanwhile: drawn where it is now
    gear.visible = true;
    gear.position.y = -2;
    scene.updateMatrixWorld();
    batch.draw(camera());
    expect(batch.stats.bodies).toBe(2);
    expect(placed(page, 1)).toEqual([0, -2, 0]);
  });

  it("gives a car its body back at its first damage: arrays of its own, drawn by its own mesh", () => {
    const scene = new THREE.Scene();
    const batch = new BodyBatch();
    const cars = [0, 4].map((x) => car(scene, x));
    const built = Float32Array.from(numbers(cars[0]!.body));
    for (const c of cars) batch.adopt(c.root);
    scene.updateMatrixWorld();
    batch.draw(camera());
    batch.release(cars[0]!.root, true);
    batch.draw(camera());
    expect(batch.stats).toMatchObject({ bodies: 1, calls: 1 });
    const body = cars[0]!.body;
    expect(body.layers.mask).toBe(1);
    const page = pages(batch)[0]!;
    for (const name of Object.keys(body.geometry.attributes)) {
      expect(numbers(body, name).buffer, name).not.toBe((page.geometry.getAttribute(name).array as Float32Array).buffer);
    }
    expect(Array.from(numbers(body))).toEqual(Array.from(built));
    // what is written into it now stays out of the page
    numbers(body)[0] = 99;
    expect(numbers(cars[1]!.body)[0]).not.toBe(99);
    // a second release is nothing
    batch.release(cars[0]!.root, true);
    expect(batch.stats.pages).toBe(1);
  });

  it('gives the stretch and the place of a car gone to the next one: of its size, or a little smaller', () => {
    const scene = new THREE.Scene();
    const batch = new BodyBatch();
    const gone = car(scene, 0, 9),
      stays = car(scene, 20, 2);
    batch.adopt(gone.root);
    batch.adopt(stays.root);
    scene.updateMatrixWorld();
    batch.draw(camera());
    const page = pages(batch)[0]!;
    const where = numbers(gone.body).byteOffset;
    batch.release(gone.root);
    // one box fewer, an eighth smaller: it lies where the other lay, and only its own corners are its arrays
    const next = car(scene, 40, 8);
    const shape = Float32Array.from(numbers(next.body));
    batch.adopt(next.root);
    expect(numbers(next.body).byteOffset).toBe(where);
    expect(numbers(next.body)).toHaveLength(8 * 36 * 3);
    expect(Array.from(numbers(next.body))).toEqual(Array.from(shape));
    // and has the other's place among the page's bodies: shown and placed as itself
    scene.updateMatrixWorld();
    batch.draw(camera());
    expect(batch.stats).toEqual({ bodies: 2, calls: 1, pages: 1 });
    expect(page.getVisibleAt(0)).toBe(true);
    expect(placed(page, 0)).toEqual([40, 0, 0]);
    // a much smaller body would waste the stretch: it is given a new one at the page's end
    batch.release(next.root);
    const small = car(scene, 60, 6);
    batch.adopt(small.root);
    expect(numbers(small.body).byteOffset).toBeGreaterThan(numbers(stays.body).byteOffset);
  });

  it('opens a page when one is full, and lets an empty one go', () => {
    const scene = new THREE.Scene();
    const batch = new BodyBatch();
    const cars = Array.from({ length: BODIES.most + 1 }, (_, i) => car(scene, i, 1));
    for (const c of cars) batch.adopt(c.root);
    scene.updateMatrixWorld();
    batch.draw(camera());
    expect(batch.stats).toEqual({ bodies: BODIES.most + 1, calls: 2, pages: 2 });
    // the one car of the second page goes: the page stands empty, and after a while its memory is given back
    batch.release(cars[BODIES.most]!.root);
    batch.draw(camera());
    expect(batch.stats).toEqual({ bodies: BODIES.most, calls: 1, pages: 2 });
    for (let i = 0; i <= BODIES.idle; i++) batch.draw(camera());
    expect(batch.stats.pages).toBe(1);
    expect(pages(batch)).toHaveLength(1);
    // every car gone (a new game): a body no stretch of the old page fits gets a page in its place, not beside it
    for (const c of cars) batch.release(c.root);
    const other = car(scene, 0, 3);
    batch.adopt(other.root);
    const more = Array.from({ length: BODIES.most }, (_, i) => car(scene, i, 1));
    for (const c of more) batch.adopt(c.root);
    batch.draw(camera());
    expect(batch.stats.pages).toBe(2);
  });

  it('takes only a body as it was built: one cut open, or a shape shared with other models, stays its car\'s own', () => {
    const scene = new THREE.Scene();
    const batch = new BodyBatch();
    const open = car(scene, 0);
    open.body.material = carSurface(true);
    const shared = new THREE.Group();
    const plain = new THREE.Mesh(BOX, carSurface());
    shared.add(plain);
    scene.add(shared);
    batch.adopt(open.root);
    batch.adopt(shared);
    scene.updateMatrixWorld();
    batch.draw(camera());
    expect(batch.stats).toEqual({ bodies: 0, calls: 0, pages: 0 });
    expect(open.body.layers.mask).toBe(1);
    expect(plain.layers.mask).toBe(1);
  });
});
