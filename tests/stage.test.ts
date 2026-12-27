// The stage the actors' models hang in: a model that rests is passed over when the
// scene's matrices are worked out, and what the camera sees is told from what it does not.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BuildPace, rest, Sight, Stage } from '../src/render/three/Stage';
import { BUILD } from '../src/data/quality';

/** A model of a body and a wheel on a pivot, as a car's is. */
function model(): { root: THREE.Group; wheel: THREE.Mesh } {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.set(1.3, 0.3, 0.8);
  const wheel = new THREE.Mesh();
  pivot.add(wheel);
  root.add(new THREE.Mesh(), pivot);
  return { root, wheel };
}
const worldX = (o: THREE.Object3D): number => o.matrixWorld.elements[12]!;

describe('the stage', () => {
  it('a model that rests keeps its matrices as they were; woken, all of it is worked out again', () => {
    const scene = new THREE.Scene();
    const stage = new Stage();
    scene.add(stage);
    const parked = model(),
      driven = model();
    stage.add(parked.root, driven.root);
    parked.root.position.x = 10;
    driven.root.position.x = 20;
    scene.updateMatrixWorld();
    expect(worldX(parked.wheel)).toBeCloseTo(11.3);
    expect(worldX(driven.wheel)).toBeCloseTo(21.3);

    // both are moved, one of them while it rests: only the other follows
    rest(parked.root, true);
    parked.root.position.x = 30;
    driven.root.position.x = 40;
    scene.updateMatrixWorld();
    expect(worldX(parked.root)).toBeCloseTo(10);
    expect(worldX(parked.wheel)).toBeCloseTo(11.3);
    expect(worldX(driven.wheel)).toBeCloseTo(41.3);

    // asked for itself, a resting model is still worked out (a part falling off it needs where it is)
    parked.root.updateMatrixWorld();
    expect(worldX(parked.wheel)).toBeCloseTo(31.3);

    parked.root.position.x = 50;
    rest(parked.root, false);
    scene.updateMatrixWorld();
    expect(worldX(parked.root)).toBeCloseTo(50);
    expect(worldX(parked.wheel)).toBeCloseTo(51.3);
  });

  it('passes over nothing by itself: a model nobody rested is worked out each frame', () => {
    const stage = new Stage();
    const m = model();
    stage.add(m.root);
    for (const x of [1, 2, 3]) {
      m.root.position.x = x;
      stage.updateMatrixWorld();
      expect(worldX(m.wheel)).toBeCloseTo(x + 1.3);
    }
  });
});

describe('what the camera sees', () => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 2, 0);
  camera.lookAt(0, 2, -10);
  camera.updateMatrixWorld();
  const sight = new Sight().from(camera);

  it('a car ahead is in sight, one behind or far to a side is not', () => {
    expect(sight.sees(0, 0.5, -30, 3.5)).toBe(true);
    expect(sight.sees(0, 0.5, 30, 3.5)).toBe(false);
    expect(sight.sees(200, 0.5, -30, 3.5)).toBe(false);
    // beyond where the view ends
    expect(sight.sees(0, 0.5, -600, 3.5)).toBe(false);
  });

  it('one half in the picture is in sight: nothing pops in at the edge', () => {
    // at 30 m the picture is 30.8 m to a side: a car's middle 2 m outside it still shows a wing
    const edge = Math.tan(THREE.MathUtils.degToRad(30)) * (16 / 9) * 30;
    expect(sight.sees(edge + 2, 0.5, -30, 3.5)).toBe(true);
    expect(sight.sees(edge + 8, 0.5, -30, 3.5)).toBe(false);
    // the camera stands inside it (its own car, seen from the driver's eyes)
    expect(sight.sees(0, 1.5, 1, 3.5)).toBe(true);
  });

  it('follows the camera when it turns', () => {
    camera.lookAt(0, 2, 10);
    camera.updateMatrixWorld();
    sight.from(camera);
    expect(sight.sees(0, 0.5, 30, 3.5)).toBe(true);
    expect(sight.sees(0, 0.5, -30, 3.5)).toBe(false);
  });
});

describe('what the fog has taken', () => {
  // the lens reaches 500 m; the fog has everything from 266 m on (a phone's coarsest step)
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 2, 0);
  camera.lookAt(0, 2, -10);
  camera.updateMatrixWorld();
  const sight = new Sight().from(camera, 266);

  it('is out of sight once all of it lies past the fog, though the lens reaches further', () => {
    expect(sight.sees(0, 0.5, -200, 3.5)).toBe(true);
    // half in: its nose still shows
    expect(sight.sees(0, 0.5, -268, 3.5)).toBe(true);
    expect(sight.sees(0, 0.5, -275, 3.5)).toBe(false);
    // with no fog told, as far as the lens
    expect(new Sight().from(camera).sees(0, 0.5, -275, 3.5)).toBe(true);
  });

  it('is measured as the fog is, along the way the camera looks: to the side of the picture things stay in sight further off', () => {
    // 300 m from the camera, 37° to the side: 240 m deep, in the fog but not taken by it
    const x = Math.sin(THREE.MathUtils.degToRad(37)) * 300,
      z = -Math.cos(THREE.MathUtils.degToRad(37)) * 300;
    expect(sight.sees(x, 0.5, z, 3.5)).toBe(true);
    // the camera turns to it: now 300 m deep, and gone
    camera.lookAt(x, 2, z);
    camera.updateMatrixWorld();
    sight.from(camera, 266);
    expect(sight.sees(x, 0.5, z, 3.5)).toBe(false);
    camera.lookAt(0, 2, -10);
    camera.updateMatrixWorld();
    sight.from(camera, 266);
  });

  it('leaves in sight what stands against the sky: the fog is the horizon\'s colour, not the sky\'s', () => {
    expect(sight.sees(0, 60, -400, 40)).toBe(false);
    expect(sight.sees(0, 60, -400, 40, true)).toBe(true);
    // out of the picture it is out of sight all the same
    expect(sight.sees(900, 60, -400, 40, true)).toBe(false);
  });
});

describe('the models a frame builds', () => {
  it('are as many as it has time for: the one that goes over the time is its last, the rest wait for the next frame', () => {
    const pace = new BuildPace(3);
    pace.frame();
    // six cars come near together, each 2 ms to build: two in this frame, two in each of the next
    let built = 0;
    const frames: number[] = [];
    while (built < 6) {
      pace.frame();
      let now = 0;
      for (let car = built; car < 6 && pace.may(); car++) {
        pace.took(2);
        now++;
      }
      built += now;
      frames.push(now);
    }
    expect(frames).toEqual([2, 2, 2]);
  });

  it('are one at least in a frame, however long it takes, and one more that cannot wait', () => {
    const pace = new BuildPace(3);
    pace.frame();
    expect(pace.may()).toBe(true);
    // a lorry
    pace.took(15);
    expect(pace.may()).toBe(false);
    // the car a player sits in
    expect(pace.may(true)).toBe(true);
    pace.frame();
    expect(pace.may()).toBe(true);
  });

  it('get a few milliseconds of a frame, not the frame', () => {
    expect(BUILD.ms).toBeGreaterThan(0);
    expect(BUILD.ms).toBeLessThanOrEqual(8);
  });
});
