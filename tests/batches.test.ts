import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Batches, batchable } from '../src/render/three/Batches';
import { trimMaterial } from '../src/render/three/carLook';
import { mergeStatic } from '../src/render/three/mergeStatic';
import { BOX } from '../src/render/three/parts';
import { buildPerson } from '../src/render/three/personModel';

const LOOK = { shirt: '#c33', pants: '#223', skin: '#e0b090', hair: '#321', hat: '', hatColor: '#000', build: 1 };

function camera(): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(70, 1, 0.1, 500);
  c.position.set(0, 3, 12);
  c.lookAt(0, 1, 0);
  c.updateMatrixWorld();
  return c;
}

describe('drawing many people and cars cheaply', () => {
  it('draws every person, whatever their colours, in one draw call', () => {
    const scene = new THREE.Scene();
    const batches = new Batches();
    scene.add(batches.group);
    const people = [0, 1, 2].map((i) => {
      const p = buildPerson({ ...LOOK, shirt: ['#c33', '#3c3', '#33c'][i]! });
      p.group.position.x = i * 2;
      scene.add(p.group);
      batches.adopt(p.group, 2.6);
      return p;
    });
    let parts = 0;
    people[0]!.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) parts++;
    });
    scene.updateMatrixWorld();
    batches.draw(camera());
    expect(batches.stats).toEqual({ parts: parts * 3, calls: 1 });
    // a person out of sight, or gone, is not drawn
    people[1]!.group.visible = false;
    batches.release(people[2]!.group);
    batches.draw(camera());
    expect(batches.stats).toEqual({ parts, calls: 1 });
  });

  it('follows a part whose material is swapped (lamps lit and unlit)', () => {
    const scene = new THREE.Scene();
    const batches = new Batches();
    const off = new THREE.MeshLambertMaterial({ color: '#700' }),
      on = new THREE.MeshLambertMaterial({ color: '#f00', emissive: '#f00' });
    const cars = [0, 1].map(() => {
      const g = new THREE.Group();
      g.add(batchable(new THREE.Mesh(BOX, off), 'same'));
      scene.add(g);
      batches.adopt(g, 3);
      return g;
    });
    scene.updateMatrixWorld();
    batches.draw(camera());
    expect(batches.stats).toEqual({ parts: 2, calls: 1 });
    (cars[0]!.children[0] as THREE.Mesh).material = on;
    batches.draw(camera());
    expect(batches.stats).toEqual({ parts: 2, calls: 2 });
  });

  it('merges trims of different colours into one mesh, each keeping its colour', () => {
    const g = new THREE.Group();
    const red = new THREE.Mesh(BOX, trimMaterial('#802020')),
      blue = new THREE.Mesh(BOX, trimMaterial('#202080'));
    blue.position.x = 2;
    g.add(red, blue);
    mergeStatic(g, new Set());
    expect(g.children).toHaveLength(1);
    const merged = g.children[0] as THREE.Mesh;
    const colors = merged.geometry.getAttribute('color');
    expect((merged.material as THREE.Material).vertexColors).toBe(true);
    expect(colors.getX(0)).toBeCloseTo((red.material as THREE.MeshStandardMaterial).color.r);
    expect(colors.getZ(colors.count - 1)).toBeCloseTo((blue.material as THREE.MeshStandardMaterial).color.b);
  });
});
