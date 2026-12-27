import * as THREE from 'three';
import { WORLD_CONFIG } from '../../data/world';
import { LIGHT_MAP_FRAGMENT, LIGHT_MAP_VERTEX, LightMap } from './LightMap';

const CFG = WORLD_CONFIG.headlights;
/** Cars whose headlights light the city at once, at most. */
const MOST = 64;

/**
 * GLSL: `beamLight(p)`, the light the cars' headlights throw on a point of the scene
 * (metres), read from the maps of their light. Each car is one pool ahead of its nose,
 * widening and fading with the distance: no light is drawn and no shadow cast, the city's
 * own colour is only raised where the pool falls. What is well above or below the lamps
 * stays dark, so a car on a bridge does not light the street under it: a map keeps, with
 * how strong the pools over a texel are, how high their cars' lamps are and how far behind,
 * and the light is weighed against the pools' common height. Pools of two heights in one
 * map would put each other out (their common height lies between, where neither lights),
 * so the cars on a bridge have a map of their own, apart from those on the street.
 */
export const BEAM_GLSL = /* glsl */ `
uniform sampler2D uBeamMap;
uniform vec4 uBeamMapBox;
uniform vec3 uBeamMapScale;
uniform float uBeamOn;
uniform sampler2D uBeamUpMap;
uniform vec4 uBeamUpMapBox;
uniform vec3 uBeamUpMapScale;
uniform float uBeamUpOn;
uniform vec3 uBeamColor;
uniform vec4 uBeamShape;
float beamPools(sampler2D map, vec4 box, vec3 scale, vec3 p) {
  vec2 uv = lightMapUv(box, p);
  float edge = lightMapEdge(uv);
  if (edge <= 0.0) return 0.0;
  vec3 t = texture2D(map, uv).rgb * scale;
  if (t.r < 1e-3) return 0.0;
  float y = p.y - box.w - t.g / t.r;
  float along = t.b / t.r;
  float level = smoothstep(-uBeamShape.z, -uBeamShape.z * 0.4, y) * (1.0 - smoothstep(0.6 + along * uBeamShape.w, 1.6 + along * uBeamShape.w * 2.0, y));
  return t.r * level * edge;
}
vec3 beamLight(vec3 p) {
  float sum = 0.0;
  if (uBeamOn > 0.0) sum += beamPools(uBeamMap, uBeamMapBox, uBeamMapScale, p);
  if (uBeamUpOn > 0.0) sum += beamPools(uBeamUpMap, uBeamUpMapBox, uBeamUpMapScale, p);
  return uBeamColor * sum;
}
`;

/** One car into the map: the pool ahead of its nose, as long as the light reaches and as wide as it gets. */
const POOL_VERTEX = /* glsl */ `
attribute vec4 beam;
attribute vec2 heading;
uniform vec4 uShape;
varying vec3 vAt;
varying float vUp;
${LIGHT_MAP_VERTEX}
void main() {
  float along = (position.x * 0.5 + 0.5) * uShape.x;
  float side = position.y * (beam.w + uShape.x * uShape.y);
  vAt = vec3(along, side, beam.w);
  vUp = beam.y - uBox.w;
  gl_Position = toLightMap(beam.xz + heading * along + vec2(-heading.y, heading.x) * side);
}
`;

const POOL_FRAGMENT = /* glsl */ `
uniform vec4 uShape;
varying vec3 vAt;
varying float vUp;
${LIGHT_MAP_FRAGMENT}
void main() {
  float along = vAt.x;
  float wide = vAt.z + along * uShape.y;
  float across = 1.0 - smoothstep(wide * 0.15, wide, abs(vAt.y));
  float far = 1.0 - along / uShape.x;
  float w = across * far * far * smoothstep(0.0, 1.5, along);
  gl_FragColor = lightMapSums(vec3(w, w * vUp, w * along));
}
`;

/** A car with its headlights on, as the view places it: the middle of its nose, where it points, how wide it is. */
export interface Beam {
  x: number;
  y: number;
  z: number;
  /** Heading, unit, on the ground (x east, z south). */
  dx: number;
  dz: number;
  halfWidth: number;
  /** Metres it stands over the street under it: on a bridge, well over. */
  over: number;
}

/**
 * The headlights of the cars round the camera, as light on Google's city (`beamLight`
 * in its shader, see `Sky3D.tint`): the cars `Actors3D` found lit this frame, drawn into
 * maps of their light round the camera (`LightMap`) in every frame that has any: one map
 * for the cars on the street, one for those on a bridge. The lamps on the cars themselves
 * are theirs (`vehicleModel.ts`).
 */
export class HeadLights3D {
  /** reach, how fast it widens, how far below the lamps it still lights, how fast it rises */
  private readonly shape = { value: new THREE.Vector4(CFG.reach, CFG.spread, CFG.below, CFG.rise) };
  private readonly street = this.map();
  private readonly raised = this.map();
  readonly uniforms = {
    uBeamMap: this.street.map,
    uBeamMapBox: this.street.box,
    uBeamMapScale: this.street.scale,
    uBeamOn: { value: 0 },
    uBeamUpMap: this.raised.map,
    uBeamUpMapBox: this.raised.box,
    uBeamUpMapScale: this.raised.scale,
    uBeamUpOn: { value: 0 },
    uBeamColor: { value: new THREE.Vector3() },
    uBeamShape: this.shape,
  };
  private readonly nearest: Beam[] = [];

  constructor() {
    // sRGB, like every colour the city's shader mixes
    const c = new THREE.Color(CFG.color).convertLinearToSRGB();
    this.uniforms.uBeamColor.value.set(c.r, c.g, c.b).multiplyScalar(CFG.strength);
  }

  private map(): LightMap {
    return new LightMap({
      reach: CFG.within, cell: CFG.cell, most: MOST, attributes: { beam: 4, heading: 2 },
      vertexShader: POOL_VERTEX, fragmentShader: POOL_FRAGMENT, uniforms: { uShape: this.shape },
      // bytes hold sums up to four and how far behind the cars are, not their heights: the cars then light as if all stood as high as the nearest
      bytes: [0.25, 0, 0.25 / CFG.reach],
    });
  }

  /** How many cars light the city now. */
  get count(): number {
    return this.street.count + this.raised.count;
  }

  /** Times the maps have been drawn. */
  get draws(): number {
    return this.street.draws + this.raised.draws;
  }

  /**
   * Per frame: the lit cars round the camera at (x, z), the first `count` of `beams`; those
   * whose light falls in the maps light the city, nearest first where there are more than
   * a map holds. The maps are drawn with `renderer`.
   */
  update(beams: Beam[], count: number, x: number, z: number, renderer: THREE.WebGLRenderer): void {
    const low = this.street,
      high = this.raised;
    let nl = 0,
      nh = 0,
      baseLow = 0,
      baseHigh = 0;
    if (count > 0) {
      const half = CFG.reach / 2,
        d2 = (b: Beam): number => (b.x - x) * (b.x - x) + (b.z - z) * (b.z - z);
      let list = beams;
      if (count > MOST) {
        // more lit cars than a map holds (a jam): the nearest are kept, the player's own among them
        list = this.nearest;
        list.length = 0;
        for (let i = 0; i < count; i++) list.push(beams[i]!);
        list.sort((a, b) => d2(a) - d2(b));
      }
      low.centre(x, z);
      high.centre(x, z);
      let nearLow = Infinity,
        nearHigh = Infinity;
      for (let i = 0; i < count; i++) {
        const b = list[i]!,
          up = b.over > CFG.raised,
          map = up ? high : low,
          n = up ? nh : nl;
        if (n >= map.most) continue;
        // the pool lies ahead of the nose: within half its reach round its middle, and half its width more
        if (!map.reaches(b.x + b.dx * half, b.z + b.dz * half, half + b.halfWidth + half * CFG.spread)) continue;
        map.array('beam').set([b.x, b.y + CFG.height, b.z, b.halfWidth], n * 4);
        map.array('heading').set([b.dx, b.dz], n * 2);
        // heights are told from the lamps of the car nearest the camera
        const d = d2(b);
        if (up) {
          nh++;
          if (d < nearHigh) (nearHigh = d), (baseHigh = b.y + CFG.height);
        } else {
          nl++;
          if (d < nearLow) (nearLow = d), (baseLow = b.y + CFG.height);
        }
      }
    }
    this.uniforms.uBeamOn.value = this.show(low, nl, baseLow, renderer);
    this.uniforms.uBeamUpOn.value = this.show(high, nh, baseHigh, renderer);
  }

  /** A map's cars of this frame, drawn; 1 if it has any, 0 if nothing is to read it. */
  private show(map: LightMap, n: number, base: number, renderer: THREE.WebGLRenderer): number {
    // with no car lit nothing reads the map: it is left as it was
    if (n === 0 && map.count === 0) return 0;
    map.show(n, base);
    if (n > 0) map.draw(renderer);
    return n > 0 ? 1 : 0;
  }
}
