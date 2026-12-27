import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Batches, batchable } from '../src/render/three/Batches';
import { carSurface, glassMaterial, paintMaterial, surfaceOf, trimMaterial } from '../src/render/three/carLook';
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

  it('a body of paint, glass, chrome, plastic and a flat colour is one mesh with the one material of every body', () => {
    const car = (color: string): THREE.Mesh => {
      const g = new THREE.Group();
      const paint = paintMaterial(color);
      const strip = new THREE.MeshLambertMaterial({ color: '#f2f5ff', emissive: '#f2f5ff', emissiveIntensity: 1.4 });
      const parts = [paint, glassMaterial('#101418'), trimMaterial('#d8dadc'), trimMaterial('#18181a'), strip, new THREE.MeshLambertMaterial({ color: '#333' })];
      parts.forEach((m, i) => g.add(new THREE.Mesh(BOX, m)).position.set(i, 0, 0));
      // what glows in another colour than its own, and a see-through part, stay meshes of their own
      const glow = new THREE.Mesh(BOX, new THREE.MeshLambertMaterial({ color: '#0c1219', emissive: '#1b2836', emissiveIntensity: 0.35 }));
      const clear = new THREE.Mesh(BOX, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4 }));
      g.add(glow, clear);
      mergeStatic(g, new Set());
      expect(g.children).toHaveLength(3);
      expect(g.children).toContain(glow);
      expect(g.children).toContain(clear);
      const body = g.children.find((c) => c !== glow && c !== clear) as THREE.Mesh;
      // each corner keeps its part's colour and how it shines: the paint's lacquer first, the flat colour last
      const s = body.geometry.getAttribute('surface');
      expect([s.getX(0), s.getY(0), s.getZ(0), s.getW(0)].map((x) => +x.toFixed(3))).toEqual([paint.metalness, paint.roughness, paint.clearcoat, paint.clearcoatRoughness].map((x) => +x.toFixed(3)));
      expect([s.getX(s.count - 1), s.getY(s.count - 1), s.getZ(s.count - 1)]).toEqual([0, 1, 0]);
      // a strip of light glows in its own colour, the rest does not glow
      const glows = body.geometry.getAttribute('glow');
      expect(Array.from(glows.array).filter((x) => x > 0).length).toBe(36);
      expect(glows.getX(4 * 36)).toBeCloseTo(1.4);
      expect(body.geometry.getAttribute('color').getX(0)).toBeCloseTo(paint.color.r);
      // the glass is remembered: a crash cuts none of it
      expect(body.geometry.userData.uncut).toEqual([{ start: 12, count: 12 }]);
      return body;
    };
    const red = car('#a01818'),
      blue = car('#1838a0');
    expect(red.material).toBe(carSurface());
    expect(blue.material).toBe(red.material);
    expect(surfaceOf(new THREE.MeshBasicMaterial())).toBeNull();
    // a burnt shell is in the corners too: dull, with no lacquer
    expect(surfaceOf(paintMaterial('#a01818', true))).toMatchObject({ clearcoat: 0, roughness: 0.95 });
  });
});
