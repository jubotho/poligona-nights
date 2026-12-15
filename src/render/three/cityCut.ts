import * as THREE from 'three';
import { GOOGLE_3D } from '../../data/google3d';

/**
 * Where the photographed city steps aside, in its own shader (added to the sky's tint):
 * what comes right up to the lens fades out (up close the city is a skin seen from
 * the air: smeared under eaves, see-through from inside), and the pocket in front of
 * the nearest entrance of ours is kept clear, so the porch and its sign are never
 * swallowed by a coarse tile. Dithered, so nothing needs sorting.
 */
export const CITY_CUT = {
  uniforms: {
    /** The entrance: the middle of its door on the mapped wall (scene metres), its way out (x, z). */
    uCutPos: { value: new THREE.Vector3() },
    uCutOut: { value: new THREE.Vector2(0, 1) },
    /** 0: no entrance near. */
    uCutOn: { value: 0 },
  },
};

const f = (n: number): string => n.toFixed(2);
const fade = GOOGLE_3D.nearFade;
const pocket = GOOGLE_3D.entrancePocket;

/** GLSL declarations and the discard, for a fragment shader that has `vCityDir` (fragment − camera). */
export const CITY_CUT_COMMON = /* glsl */ `
uniform vec3 uCutPos;
uniform vec2 uCutOut;
uniform float uCutOn;
`;

export const CITY_CUT_FRAGMENT = /* glsl */ `{
  vec2 q = mod(floor(gl_FragCoord.xy), 4.0);
  float bayer = (mod(q.x + 2.0 * q.y, 4.0) * 4.0 + mod(q.x * 2.0 + q.y, 4.0)) / 16.0 + 1.0 / 32.0;
  // the ground well below the lens stays: only what stands up to it (walls, eaves, hedges) goes
  float lens = vCityDir.y < -${f(fade.below)} ? 1e3 : length(vCityDir);
  float keep = smoothstep(${f(fade.from)}, ${f(fade.to)}, lens);
  if (uCutOn > 0.5) {
    vec3 p = vCityDir + cameraPosition - uCutPos;
    float along = dot(p.xz, uCutOut);
    float across = abs(p.x * uCutOut.y - p.z * uCutOut.x);
    // a box in front of the wall: out from it, either side of the door, up to over the sign
    float inside = (1.0 - smoothstep(${f(pocket.out - 0.4)}, ${f(pocket.out)}, along)) * smoothstep(${f(-pocket.into)}, ${f(-pocket.into + 0.2)}, along)
      * (1.0 - smoothstep(${f(pocket.half - 0.4)}, ${f(pocket.half)}, across))
      * (1.0 - smoothstep(${f(pocket.up - 0.4)}, ${f(pocket.up)}, p.y)) * step(${f(-pocket.below)}, p.y);
    keep = min(keep, 1.0 - inside);
  }
  if (keep < bayer) discard;
}
`;
