import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WORLD_CONFIG } from '../src/data/world';
import { BEAM_GLSL, HeadLights3D } from '../src/render/three/HeadLights3D';
import type { Beam } from '../src/render/three/HeadLights3D';
import { LIGHT_MAP_FRAGMENT, LIGHT_MAP_VERTEX, LightMap } from '../src/render/three/LightMap';
import { LAMP_GLSL } from '../src/render/three/StreetLights3D';

const spec = {
  reach: 50,
  cell: 2,
  most: 4,
  attributes: { light: 3 },
  vertexShader: `attribute vec3 light;${LIGHT_MAP_VERTEX} void main() { gl_Position = toLightMap(light.xz + position.xy); }`,
  fragmentShader: `${LIGHT_MAP_FRAGMENT} void main() { gl_FragColor = lightMapSums(vec3(1.0)); }`,
  bytes: [0.25, 0.25, 0] as [number, number, number],
};

/** A renderer that only remembers what it was asked: where each picture was drawn, and how it was left. */
function renderer(halfFloats = true) {
  const state = { target: null as THREE.WebGLRenderTarget | null, color: new THREE.Color(0x123456), alpha: 0.5 };
  const drawn: { into: THREE.WebGLRenderTarget | null; cleared: boolean; lights: number }[] = [];
  const r = {
    autoClear: false,
    extensions: { has: (name: string) => halfFloats && name === 'EXT_color_buffer_half_float' },
    getRenderTarget: () => state.target,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => void (state.target = t),
    getClearColor: (c: THREE.Color) => c.copy(state.color),
    getClearAlpha: () => state.alpha,
    setClearColor: (c: THREE.ColorRepresentation, a: number) => {
      state.color.set(c);
      state.alpha = a;
    },
    render: (scene: THREE.Scene) => {
      const geometry = (scene.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry;
      drawn.push({ into: state.target, cleared: r.autoClear && state.color.getHex() === 0 && state.alpha === 0, lights: geometry.instanceCount });
    },
  };
  return { r: r as unknown as THREE.WebGLRenderer, state, drawn, raw: r };
}

describe('a light map', () => {
  it('lies round the camera, moved by whole texels', () => {
    const map = new LightMap(spec);
    map.centre(103.3, -57.9);
    const b = map.box.value;
    expect(Math.abs(b.x % spec.cell)).toBe(0);
    expect(Math.abs(b.y % spec.cell)).toBe(0);
    expect(Math.abs(b.x - (103.3 - spec.reach))).toBeLessThanOrEqual(spec.cell / 2);
    expect(Math.abs(b.y - (-57.9 - spec.reach))).toBeLessThanOrEqual(spec.cell / 2);
    expect(b.z).toBeCloseTo(1 / (spec.reach * 2));
    // a step of the camera smaller than half a texel leaves it where it is
    map.centre(103.9, -57.5);
    expect([map.box.value.x, map.box.value.y]).toEqual([b.x, b.y]);
  });

  it('tells which lights fall in it', () => {
    const map = new LightMap(spec);
    map.centre(0, 0);
    expect(map.reaches(0, 0, 1)).toBe(true);
    expect(map.reaches(49, -49, 1)).toBe(true);
    expect(map.reaches(60, 0, 5)).toBe(false);
    // a light outside whose pool reaches in
    expect(map.reaches(60, 0, 12)).toBe(true);
    expect(map.reaches(0, -75, 12)).toBe(false);
  });

  it('is drawn when its lights changed, not again while they stay, and leaves the renderer as it was', () => {
    const map = new LightMap(spec);
    const { r, state, drawn, raw } = renderer();
    map.draw(r);
    expect(drawn.length).toBe(0);
    expect(map.map.value).toBeNull();
    map.array('light').set([1, 2, 3, 4, 5, 6]);
    map.centre(0, 0);
    map.show(2, 2);
    map.draw(r);
    map.draw(r);
    expect(drawn.length).toBe(1);
    expect(drawn[0]!.lights).toBe(2);
    expect(drawn[0]!.cleared).toBe(true);
    expect(drawn[0]!.into!.texture).toBe(map.map.value);
    expect(map.box.value.w).toBe(2);
    expect(state.target).toBeNull();
    expect(state.color.getHex()).toBe(0x123456);
    expect(state.alpha).toBe(0.5);
    expect(raw.autoClear).toBe(false);
    // no light left: drawn once more, empty, so none of the old light stays
    map.show(0, 0);
    map.draw(r);
    expect(drawn.length).toBe(2);
    expect(drawn[1]!.lights).toBe(0);
  });

  it('holds no more lights than it was made for', () => {
    const map = new LightMap(spec);
    map.show(99, 0);
    expect(map.count).toBe(spec.most);
    expect(map.array('light').length).toBe(spec.most * 3);
  });

  it('keeps its sums in half floats, and in bytes, scaled, where a device cannot draw into those', () => {
    const fine = new LightMap(spec);
    fine.show(1, 0);
    fine.draw(renderer().r);
    expect(fine.map.value!.type).toBe(THREE.HalfFloatType);
    expect(fine.scale.value.toArray()).toEqual([1, 1, 1]);
    const poor = new LightMap(spec);
    poor.show(1, 0);
    poor.draw(renderer(false).r);
    expect(poor.map.value!.type).toBe(THREE.UnsignedByteType);
    // what was scaled down to fit is scaled back up by the reader; what was left out reads as nothing
    expect(poor.scale.value.toArray()).toEqual([4, 4, 0]);
  });
});

describe('the headlights', () => {
  const lamps = WORLD_CONFIG.headlights.height;
  const car = (x: number, z: number, y = 0, over = 0): Beam => ({ x, y, z, dx: 1, dz: 0, halfWidth: 0.9, over });

  it('draw nothing while no car is lit, their map in every frame one is, and are not read once none is', () => {
    const lights = new HeadLights3D();
    const { r, drawn } = renderer();
    lights.update([], 0, 0, 0, r);
    expect(drawn.length).toBe(0);
    expect(lights.uniforms.uBeamOn.value).toBe(0);
    const cars = [car(5, 0), car(-20, 10)];
    lights.update(cars, 2, 0, 0, r);
    lights.update(cars, 2, 0.2, 0, r);
    expect(drawn.map((d) => d.lights)).toEqual([2, 2]);
    expect(lights.count).toBe(2);
    expect(lights.uniforms.uBeamOn.value).toBe(1);
    expect(lights.uniforms.uBeamUpOn.value).toBe(0);
    // day: nothing is drawn and nothing read, whatever the map still holds
    lights.update(cars, 0, 0, 0, r);
    lights.update(cars, 0, 0, 0, r);
    expect(drawn.length).toBe(2);
    expect(lights.count).toBe(0);
    expect(lights.uniforms.uBeamOn.value).toBe(0);
  });

  it('leave out a car whose light does not reach the map', () => {
    const lights = new HeadLights3D();
    const { r } = renderer();
    const far = WORLD_CONFIG.headlights.within + 200;
    lights.update([car(0, 0), car(far, 0), car(0, -far)], 3, 0, 0, r);
    expect(lights.count).toBe(1);
  });

  it('keep a car on a bridge apart from the cars of the street under it: each lights by its own height', () => {
    const lights = new HeadLights3D();
    const { r, drawn } = renderer();
    // one on the street, one on a deck six metres over it, their pools one over the other
    lights.update([car(0, 0, 2, 0), car(3, 0, 8, 6)], 2, 0, 0, r);
    expect(drawn.map((d) => d.lights)).toEqual([1, 1]);
    expect(drawn[0]!.into).not.toBe(drawn[1]!.into);
    expect(lights.uniforms.uBeamOn.value).toBe(1);
    expect(lights.uniforms.uBeamUpOn.value).toBe(1);
    expect(lights.uniforms.uBeamMapBox.value.w).toBeCloseTo(2 + lamps);
    expect(lights.uniforms.uBeamUpMapBox.value.w).toBeCloseTo(8 + lamps);
    // the one on the deck drives off it: only the street's map is read
    lights.update([car(0, 0, 2, 0)], 1, 0, 0, r);
    expect(lights.uniforms.uBeamUpOn.value).toBe(0);
    expect(lights.count).toBe(1);
  });

  it('keep the nearest cars where more are lit than a map holds', () => {
    const lights = new HeadLights3D();
    const { r, drawn } = renderer();
    // a jam: the car at the camera comes last in the list, and stands a little higher than the rest
    const cars = Array.from({ length: 80 }, (_, i) => car(-60 + i * 0.5, 30));
    cars.push(car(0, 0, 3));
    lights.update(cars, cars.length, 0, 0, r);
    expect(drawn[0]!.lights).toBe(64);
    expect(lights.uniforms.uBeamMapBox.value.w).toBeCloseTo(3 + lamps);
  });
});

describe("the city's shader", () => {
  it('reads the light of the lamps and of the headlights from their maps: it walks through no lights', () => {
    for (const glsl of [LAMP_GLSL, BEAM_GLSL]) {
      expect(glsl).not.toMatch(/\b(for|while)\s*\(/);
      expect(glsl).toMatch(/texture2D\(/);
    }
  });
});
