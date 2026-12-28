import * as THREE from 'three';
import { LOOK } from '../../data/look';
import type { Tint } from '../../data/look';
import { WORLD_CONFIG } from '../../data/world';
import { LIGHT_MAP_FRAGMENT, LIGHT_MAP_VERTEX, LightMap } from './LightMap';

const CFG = WORLD_CONFIG.streetLights;
const TOP = LOOK.neonMap.top;

/**
 * GLSL: `neonLight(p)`, the coloured light at a point of the scene (metres): of the street
 * lamps that are not amber and of the neon signs, read from their map (`NeonMap`). The map
 * is flat, so the light is kept to the street's height (`LOOK.neonMap`).
 */
export const NEON_GLSL = /* glsl */ `
uniform sampler2D uNeonMap;
uniform vec4 uNeonMapBox;
uniform vec3 uNeonMapScale;
uniform float uNeonOn;
vec3 neonLight(vec3 p) {
  if (uNeonOn <= 0.0) return vec3(0.0);
  vec2 uv = lightMapUv(uNeonMapBox, p);
  float edge = lightMapEdge(uv);
  if (edge <= 0.0) return vec3(0.0);
  float low = 1.0 - smoothstep(${TOP[0].toFixed(1)}, ${TOP[1].toFixed(1)}, p.y - uNeonMapBox.w);
  return texture2D(uNeonMap, uv).rgb * uNeonMapScale * (uNeonOn * edge * low);
}
`;

/** One light into the map: a round pool of its colour, strongest in the middle. */
const POOL_VERTEX = /* glsl */ `
attribute vec3 light;
attribute vec3 tint;
varying vec2 vOff;
varying vec3 vTint;
${LIGHT_MAP_VERTEX}
void main() {
  vOff = position.xy;
  vTint = tint;
  gl_Position = toLightMap(light.xy + position.xy * light.z);
}
`;

const POOL_FRAGMENT = /* glsl */ `
varying vec2 vOff;
varying vec3 vTint;
${LIGHT_MAP_FRAGMENT}
void main() {
  float a = 1.0 - dot(vOff, vOff);
  if (a <= 0.0) discard;
  gl_FragColor = lightMapSums(vTint * (a * a));
}
`;

/** A colour of the palette as a light: as the screen is given it, its strongest part at one. */
export function tintLight(tint: Tint, out = new THREE.Vector3()): THREE.Vector3 {
  const c = new THREE.Color(LOOK.palette[tint]).convertLinearToSRGB();
  return out.set(c.r, c.g, c.b).divideScalar(Math.max(c.r, c.g, c.b));
}

/** The lights one kind of thing gives the map: `count` of them, each three numbers of `light` (x, z, how far it reaches: metres) and of `tint` (its colour, times its strength). */
export interface NeonLights {
  light: Float32Array;
  tint: Float32Array;
  count: number;
}

/**
 * The coloured lights of the night round the camera, as the city's shader reads them
 * (`neonLight`): the map of the amber street lamps keeps no colour, so every light of
 * another colour is drawn into this one, added up in red, green and blue. Whatever throws
 * such light asks for room (`lights`), writes its lights there and says when they changed
 * (`changed`); the map is drawn again then, and as the camera moves, only by night (`on`).
 */
export class NeonMap {
  private readonly parts: NeonLights[] = [];
  private map: LightMap | null = null;
  readonly uniforms = {
    uNeonMap: { value: null as THREE.Texture | null },
    uNeonMapBox: { value: new THREE.Vector4(0, 0, 1, 0) },
    uNeonMapScale: { value: new THREE.Vector3(1, 1, 1) },
    uNeonOn: { value: 0 },
  };
  private stale = true;
  private lastX = Infinity;
  private lastZ = Infinity;

  /** Room for `most` lights of one kind of thing. */
  lights(most: number): NeonLights {
    const part = { light: new Float32Array(most * 3), tint: new Float32Array(most * 3), count: 0 };
    this.parts.push(part);
    return part;
  }

  changed(): void {
    this.stale = true;
  }

  /** Lights in the map now. */
  get count(): number {
    return this.map?.count ?? 0;
  }

  /** Per frame, after the things that throw light: the camera at (x, z) over ground at `base` (metres), `on` 0–1 how much of the night it is. */
  update(x: number, z: number, base: number, on: number, renderer: THREE.WebGLRenderer): void {
    const u = this.uniforms;
    u.uNeonOn.value = on;
    // by day nothing reads the map
    if (on <= 0) return;
    const map = (this.map ??= this.make());
    if (this.stale || Math.hypot(x - this.lastX, z - this.lastZ) >= 4) {
      this.stale = false;
      this.lastX = x;
      this.lastZ = z;
      const light = map.array('light'),
        tint = map.array('tint');
      let n = 0;
      for (const p of this.parts) {
        const k = Math.min(p.count, map.most - n);
        light.set(p.light.subarray(0, k * 3), n * 3);
        tint.set(p.tint.subarray(0, k * 3), n * 3);
        n += k;
      }
      map.centre(x, z);
      map.show(n, base);
    }
    map.draw(renderer);
    u.uNeonMap.value = map.map.value;
    u.uNeonMapBox.value.copy(map.box.value);
    u.uNeonMapScale.value.copy(map.scale.value);
  }

  private make(): LightMap {
    return new LightMap({
      reach: CFG.drawn, cell: CFG.cell, most: this.parts.reduce((n, p) => n + p.light.length / 3, 0), attributes: { light: 3, tint: 3 },
      vertexShader: POOL_VERTEX, fragmentShader: POOL_FRAGMENT,
      // bytes hold sums up to four
      bytes: [0.25, 0.25, 0.25],
    });
  }
}
