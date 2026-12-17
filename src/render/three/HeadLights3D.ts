import * as THREE from 'three';
import { WORLD_CONFIG } from '../../data/world';

const CFG = WORLD_CONFIG.headlights;
/** The most cars a shader lights the city with (the computer's count; a phone uses fewer of them). */
export const BEAM_SLOTS = Math.max(CFG.nearest.computer, CFG.nearest.phone);

/**
 * GLSL: `beamLight(p)`, the light the nearest cars' headlights throw on a point of the
 * scene (metres). Each car is one pool ahead of its nose, widening and fading with the
 * distance: no light is drawn and no shadow cast, the city's own colour is only raised
 * where the pool falls. What is well above or below the lamps stays dark, so a car on a
 * bridge does not light the street under it.
 */
export const BEAM_GLSL = /* glsl */ `
#define BEAM_SLOTS ${BEAM_SLOTS}
uniform vec4 uBeams[BEAM_SLOTS];
uniform vec2 uBeamDirs[BEAM_SLOTS];
uniform int uBeamCount;
uniform vec3 uBeamColor;
uniform vec4 uBeamShape;
vec3 beamLight(vec3 p) {
  float sum = 0.0;
  for (int i = 0; i < BEAM_SLOTS; i++) {
    if (i >= uBeamCount) break;
    vec3 v = p - uBeams[i].xyz;
    vec2 d = uBeamDirs[i];
    float along = dot(v.xz, d);
    if (along <= 0.0 || along >= uBeamShape.x) continue;
    float side = abs(v.x * d.y - v.z * d.x);
    float wide = uBeams[i].w + along * uBeamShape.y;
    float across = 1.0 - smoothstep(wide * 0.15, wide, side);
    float far = 1.0 - along / uBeamShape.x;
    float level = smoothstep(-uBeamShape.z, -uBeamShape.z * 0.4, v.y) * (1.0 - smoothstep(0.6 + along * uBeamShape.w, 1.6 + along * uBeamShape.w * 2.0, v.y));
    sum += across * far * far * smoothstep(0.0, 1.5, along) * level;
  }
  return uBeamColor * sum;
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
  /** Metres from the player. */
  d: number;
}

/**
 * The headlights of the cars round the camera, as light on Google's city (`beamLight`
 * in its shader, see `Sky3D.tint`): the nearest `slots` of the cars `Actors3D` found
 * lit this frame. The lamps on the cars themselves are theirs (`vehicleModel.ts`).
 */
export class HeadLights3D {
  readonly uniforms = {
    uBeams: { value: Array.from({ length: BEAM_SLOTS }, () => new THREE.Vector4()) },
    uBeamDirs: { value: Array.from({ length: BEAM_SLOTS }, () => new THREE.Vector2(1, 0)) },
    uBeamCount: { value: 0 },
    uBeamColor: { value: new THREE.Vector3() },
    /** reach, how fast it widens, how far below the lamps it still lights, how fast it rises */
    uBeamShape: { value: new THREE.Vector4(CFG.reach, CFG.spread, CFG.below, CFG.rise) },
  };

  constructor(private readonly slots: number) {
    // sRGB, like every colour the city's shader mixes
    const c = new THREE.Color(CFG.color).convertLinearToSRGB();
    this.uniforms.uBeamColor.value.set(c.r, c.g, c.b).multiplyScalar(CFG.strength);
  }

  /** How many cars light the city now. */
  get count(): number {
    return this.uniforms.uBeamCount.value;
  }

  /** Per frame: the lit cars in sight (their order is not kept), nearest first into the slots. */
  update(beams: Beam[], count: number): void {
    const u = this.uniforms;
    let n = 0;
    if (count > 0) {
      const near = beams.slice(0, count).sort((a, b) => a.d - b.d);
      for (const b of near) {
        if (n >= this.slots || b.d > CFG.within) break;
        u.uBeams.value[n]!.set(b.x, b.y + CFG.height, b.z, b.halfWidth);
        u.uBeamDirs.value[n]!.set(b.dx, b.dz);
        n++;
      }
    }
    u.uBeamCount.value = n;
  }
}
