// How often Google's tiles are gone through: never while nothing changed, a few times a
// second while the view goes straight on, at once when it turns or something forces it.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GOOGLE_3D } from '../src/data/google3d';
import { TilesPace } from '../src/render/three/tilesPace';
import type { PacedTiles } from '../src/render/three/tilesPace';

/** A tiles renderer as far as the pace knows it, a clock it can set, and the view's camera. */
function setup(passes = 20): { pace: TilesPace; camera: THREE.PerspectiveCamera; overhead: THREE.Camera; tell: (type: string) => void; clock: { ms: number }; frame: (ms?: number) => boolean } {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 600);
  camera.position.set(100, 2, 50);
  camera.lookAt(100, 2, -50);
  camera.updateMatrixWorld();
  const overhead = new THREE.PerspectiveCamera();
  overhead.position.set(100, 2000, 50);
  overhead.updateMatrixWorld();
  const listeners = new Map<string, (() => void)[]>();
  const tiles: PacedTiles = {
    cameras: [camera, overhead],
    addEventListener: (type, f) => void listeners.set(type, [...(listeners.get(type) ?? []), f]),
    removeEventListener: (type, f) => void listeners.set(type, (listeners.get(type) ?? []).filter((g) => g !== f)),
  };
  const clock = { ms: 1000 };
  const pace = new TilesPace({ passes, turn: GOOGLE_3D.pace.turn, aside: GOOGLE_3D.pace.aside }, () => clock.ms);
  pace.init(tiles);
  return {
    pace, camera, overhead, clock,
    tell: (type) => (listeners.get(type) ?? []).forEach((f) => f()),
    /** A frame `ms` later: whether the tiles are gone through in it. */
    frame: (ms = 1000 / 120) => {
      clock.ms += ms;
      camera.updateMatrixWorld();
      return pace.doTilesNeedUpdate();
    },
  };
}

describe('the pace of the tiles', () => {
  it('the first frame is a pass; a view that stands with nothing new is never gone through again', () => {
    const t = setup();
    expect(t.frame()).toBe(true);
    for (let k = 0; k < 600; k++) expect(t.frame()).toBe(false);
    expect(t.pace.stats).toEqual({ passes: 1, skipped: 600 });
  });

  it('a tile that came in is shown at the next pass the pace allows, not later', () => {
    const t = setup(20);
    t.frame();
    t.tell('needs-update');
    // 50 ms apart at 20 a second: the frames in between are passed over
    let frames = 0;
    while (!t.frame()) frames++;
    expect(frames).toBe(5);
    // and it is not gone through again for the same tile
    for (let k = 0; k < 30; k++) expect(t.frame()).toBe(false);
    // a tile's content read in its own time counts the same
    t.pace.preprocessNode();
    t.clock.ms += 100;
    expect(t.frame()).toBe(true);
  });

  it('going straight on is gone through a few times a second, however many frames there are', () => {
    const count = (fps: number, passes: number): number => {
      const t = setup(passes);
      let n = 0;
      // a car at 25 m/s down the way the camera looks, for two seconds
      for (let k = 0; k < fps * 2; k++) {
        t.camera.position.z -= 25 / fps;
        if (t.frame(1000 / fps)) n++;
      }
      return n;
    };
    // a pass falls on a frame: at 120 frames a second and 30 passes, every fourth
    expect(count(120, 30)).toBe(60);
    expect(count(60, 30)).toBe(60);
    // a phone at 30 frames: every other one
    expect(count(30, 20)).toBe(30);
  });

  it('a turn is gone through at once, each frame while it lasts', () => {
    const t = setup();
    t.frame();
    for (let k = 0; k < 20; k++) {
      // 60 degrees a second at 120 frames a second
      t.camera.rotation.y += THREE.MathUtils.degToRad(0.5);
      expect(t.frame()).toBe(true);
    }
    // a roll alone (a plane banking) turns the corners of the picture too
    t.camera.rotation.z += THREE.MathUtils.degToRad(2);
    expect(t.frame()).toBe(true);
    // a turn too slow to see waits for the pace
    t.camera.rotation.y += THREE.MathUtils.degToRad(0.01);
    expect(t.frame()).toBe(false);
  });

  it('backing or sliding to a side brings tiles into sight: gone through at once; so does another lens', () => {
    const t = setup();
    t.frame();
    // the camera looks to -z: back is +z
    t.camera.position.z += 0.5;
    expect(t.frame()).toBe(true);
    t.camera.position.x += 0.5;
    expect(t.frame()).toBe(true);
    // the same way forward is not
    t.camera.position.z -= 0.5;
    expect(t.frame()).toBe(false);
    t.camera.fov = 40;
    t.camera.updateProjectionMatrix();
    expect(t.frame()).toBe(true);
  });

  it('is hurried when the detail changes, and follows the camera that measures the ground', () => {
    const t = setup();
    t.frame();
    expect(t.frame()).toBe(false);
    t.pace.hurry();
    expect(t.frame()).toBe(true);
    // the overhead camera stepped on with the player: a pass when the pace allows
    t.overhead.position.x += 8;
    t.overhead.updateMatrixWorld();
    expect(t.frame()).toBe(false);
    expect(t.frame(60)).toBe(true);
    expect(t.frame(60)).toBe(false);
  });
});
