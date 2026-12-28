import * as THREE from 'three';
import { LOOK } from '../../data/look';
import { DAY_CYCLE } from '../../data/timeOfDay';
import type { SkyState } from '../../systems/DayClock';
import type { NightEvents } from './nightSky';
import { CITY_CUT, CITY_CUT_COMMON, CITY_CUT_FRAGMENT } from './cityCut';
import { BEAM_GLSL } from './HeadLights3D';
import { LIGHT_MAP_GLSL } from './LightMap';
import { NEON_GLSL } from './NeonMap';
import { LAMP_GLSL } from './StreetLights3D';

/**
 * The sky: a dome round the camera drawn by one shader: the gradient from the horizon
 * up, the sun and the glow it throws along the horizon at sunrise and sunset, drifting
 * clouds lit by it, the moon and the stars. Its colours come from the clock
 * (`skyAt`, keyframes in `src/data/timeOfDay.ts`). Google's photographed city is
 * tinted by the same light (`tint`) and fades in the distance into the sky behind it,
 * orange toward a setting sun and blue away from it. By night, before it fades, the city
 * takes the look (`CITY_LOOK`): neon by the way a wall faces, a wet road's mirror, violet in
 * its darks and amber under its lamps; and the same neon glows low over the horizon.
 *
 * Colours are passed as sRGB: the city's fog is mixed after its colours were turned
 * to sRGB, and the dome writes sRGB straight out, so the two meet without a seam.
 */

/** Uniforms and the sky's colour along a direction: shared by the dome and the city's fog. */
const SKY_COMMON = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform float uGlowSize;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCity;
uniform vec3 uGlowWest;
uniform vec3 uGlowEast;

vec3 skyBase(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.42));
  float sunLow = clamp(1.0 - abs(uSunDir.y) * 2.6, 0.0, 1.0);
  float sunUp = smoothstep(-0.28, 0.02, uSunDir.y);
  vec2 hz = normalize(d.xz + vec2(1e-5));
  vec2 sz = normalize(uSunDir.xz + vec2(1e-5));
  float toward = dot(hz, sz) * 0.5 + 0.5;
  // the burning band along the horizon on the sun's side: wider the lower the sun stands
  float low = exp(-h * mix(10.0, 2.6, uGlowSize * sunLow));
  float band = pow(toward, mix(7.0, 1.4, uGlowSize)) * low * uGlowSize * (0.25 + 0.75 * sunLow) * sunUp;
  col = mix(col, uGlow, clamp(band * 1.25, 0.0, 1.0));
  // opposite the sun, a pink belt low over the horizon (the earth's shadow rising under it)
  float belt = pow(1.0 - toward, 2.0) * exp(-abs(h - 0.08) * 14.0) * sunLow * sunUp * uGlowSize;
  col = mix(col, mix(uGlow, vec3(0.86, 0.5, 0.72), 0.55), clamp(belt * 0.45, 0.0, 1.0));
  // light scattered round the sun
  float mu = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(mu, 6.0) * 0.32 + pow(mu, 48.0) * 0.5) * sunUp * (0.45 + 0.55 * sunLow);
  // by night the city's neon in the haze, low over the horizon: magenta in the west, cyan in the east (X is east)
  float east = hz.x * 0.5 + 0.5;
  col += (uGlowWest * (1.0 - east) * (1.0 - east) + uGlowEast * east * east) * exp(-h * ${LOOK.neon.low.toFixed(2)});
  return col;
}
`;

/**
 * The look on the city (`LOOK`, `src/data/look.ts`; how much of it: the night's `shade`, `warm`
 * and `punch`, the neon and the wet road as the stars come out: by day every part of it is at
 * nothing and a pixel comes out as it always did). Light first, by the way a face is turned (`cityLit`),
 * then the wet ground's mirror (`cityWet`), then the grade (`cityGrade`), in the colours the
 * screen is given, as a photograph is graded. No pass of its own: a pixel of the city is
 * worked out once, here.
 */
const G = LOOK.grade,
  SD = LOOK.sides,
  W = LOOK.wet,
  CEL = LOOK.cel;
const n3 = (v: number): string => v.toFixed(3);
const CITY_LOOK = /* glsl */ `
uniform vec3 uShade;
uniform vec3 uWarm;
uniform vec3 uGrade;
uniform float uCel;
uniform vec3 uLightDir;
uniform vec3 uNear;
uniform vec3 uFar;
uniform vec3 uNeonWest;
uniform vec3 uNeonEast;
uniform float uWet;

// the face a pixel lies on, turned to the eye: Google's photographed city comes without normals
vec3 cityFace(vec3 dir) {
  vec3 n = normalize(cross(dFdx(dir), dFdy(dir)));
  return dot(n, dir) > 0.0 ? -n : n;
}
// how much of level ground a face is, times how wet the ground is
float cityLevel(vec3 n) {
  return smoothstep(${n3(W.level[0]!)}, ${n3(W.level[1]!)}, n.y) * uWet;
}
// the hour's light on a face: amber toward the sun, violet away from it, and the neon from west and east
vec3 cityLit(vec3 n) {
  vec3 side = mix(uFar, uNear, smoothstep(${n3(SD.soft[0]!)}, ${n3(SD.soft[1]!)}, dot(n, uLightDir)));
  // wet ground is darker than dry
  side *= 1.0 - (1.0 - ${n3(W.dim)}) * cityLevel(n);
  return uCity * side + uNeonWest * pow(max(-n.x, 0.0), ${n3(LOOK.neon.sharp)}) + uNeonEast * pow(max(n.x, 0.0), ${n3(LOOK.neon.sharp)});
}
// wet ground looked along mirrors the sky low over the horizon behind it
vec3 cityWet(vec3 c, vec3 v, float level) {
  float along = pow(1.0 - clamp(-v.y, 0.0, 1.0), 5.0);
  return mix(c, skyBase(normalize(vec3(v.x, max(-v.y, 0.0) + 0.02, v.z))), along * level * ${n3(W.mirror)});
}
vec3 cityGrade(vec3 c) {
  if (uGrade.x + uGrade.y + uGrade.z <= 0.0) return c;
  c = clamp(c, 0.0, 1.0);
  // brightness in steps, as a comic is shaded
  float l0 = dot(c, vec3(0.299, 0.587, 0.114));
  float step0 = l0 * ${n3(CEL.bands)};
  float stepped = (floor(step0) + smoothstep(${n3(0.5 - CEL.edge)}, ${n3(0.5 + CEL.edge)}, fract(step0))) / ${n3(CEL.bands)};
  c *= mix(1.0, stepped / max(l0, 1e-3), uCel);
  c = clamp(c, 0.0, 1.0);
  // lights and darks further apart, with nothing cut off at either end, and richer colours
  c = mix(c, c * c * (3.0 - 2.0 * c), uGrade.z);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.0 + uGrade.z * ${n3(G.rich)});
  // the darks lean to the violet, the darkest the most, and black is lifted into it
  float dark = 1.0 - smoothstep(0.0, ${n3(G.darkBelow)}, l);
  c = mix(c, uShade * (mix(vec3(l), c, ${n3(G.own)}) + ${n3(G.lift)} * dark), dark * uGrade.x);
  // the lights lean to the amber
  c = mix(c, uWarm * l, smoothstep(${n3(G.litAbove)}, 1.0, l) * uGrade.y);
  return c;
}
`;

const DOME_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DOME_FRAGMENT = /* glsl */ `
#include <common>
#include <dithering_pars_fragment>
${SKY_COMMON}
uniform vec3 uCloud;
uniform vec3 uCloudShade;
uniform float uCover;
uniform float uStars;
uniform float uTime;
uniform vec2 uWind;
uniform float uStarDensity;
uniform float uStarSize;
uniform float uStarBright;
uniform vec3 uStarColors[${DAY_CYCLE.stars.colors.length}];
uniform vec3 uMeteorA;
uniform vec3 uMeteorB;
uniform float uMeteor;
uniform vec3 uCometHead;
uniform vec3 uCometTail;
uniform vec3 uCometDust;
uniform float uComet;
varying vec3 vDir;

// hashes without sin(): cheaper on a phone's GPU and steady at large coordinates
float hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}
/** Distance from p to the segment a–b, and how far along it (0 at a) the nearest point is. */
float seg(vec3 p, vec3 a, vec3 b, out float t) {
  vec3 ab = b - a;
  t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-8), 0.0, 1.0);
  return length(p - a - ab * t);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyBase(d);
  float h = d.y;
  float mu = dot(d, uSunDir);
  float sunLow = clamp(1.0 - abs(uSunDir.y) * 2.6, 0.0, 1.0);
  float above = smoothstep(-0.01, 0.015, h);

  // stars: larger and brighter than life, in colours, twinkling; the brightest sparkle
  if (uStars > 0.0) {
    float fade = uStars * smoothstep(0.02, 0.2, h);
    // rows of cells by elevation, each row cut into as many cells as fit round it (about 1° each);
    // a star stays well inside its own cell, so no cell edge ever cuts it
    float v = asin(clamp(d.y, -1.0, 1.0));
    float row = floor(v * 55.0);
    float cells = max(1.0, floor(6.2831853 * cos((row + 0.5) / 55.0) * 55.0));
    float a = (atan(d.z, d.x) + 3.14159265) / 6.2831853 * cells;
    vec2 cell = vec2(floor(a), row);
    float s = hash2(cell + 17.0);
    float cut = 1.0 - uStarDensity;
    if (s > cut) {
      float k = (s - cut) / uStarDensity;
      vec2 q = vec2(fract(a), fract(v * 55.0)) - (vec2(hash2(cell + 3.1), hash2(cell + 7.7)) * 0.36 + 0.32);
      float r = length(q);
      float size = uStarSize * (0.03 + 0.05 * k * k);
      float edge = smoothstep(0.3, 0.16, r);
      float core = smoothstep(size, size * 0.2, r);
      float halo = exp(-r / (size * 1.3)) * 0.5 * edge;
      float spikes = step(0.78, k) * (exp(-abs(q.x) * 70.0) * exp(-abs(q.y) * 9.0) + exp(-abs(q.y) * 70.0) * exp(-abs(q.x) * 9.0)) * edge;
      float tw = 0.65 + 0.35 * sin(uTime * (1.3 + s * 5.0) + s * 80.0);
      vec3 sc = uStarColors[int(floor(hash2(cell + 11.0) * ${DAY_CYCLE.stars.colors.length}.0 - 1e-4))];
      col += sc * (core + halo + spikes * 0.7) * tw * uStarBright * (0.4 + k) * fade;
    }
    vec3 m = -uSunDir;
    float md = 1.0 - dot(d, m);
    float disc = smoothstep(0.00042, 0.00030, md);
    float craters = 0.82 + 0.18 * noise(d.xz * 900.0);
    col = mix(col, vec3(0.93, 0.94, 1.0) * craters, disc * clamp(uStars * 1.4, 0.0, 1.0) * above);
    col += vec3(0.5, 0.58, 0.85) * pow(max(dot(d, m), 0.0), 220.0) * 0.35 * uStars;
  }

  // a shooting star: a thin trail, brightest at its head
  if (uMeteor > 0.0) {
    float t;
    float dd = seg(d, uMeteorA, uMeteorB, t);
    float streak = smoothstep(0.0018 + 0.0032 * t, 0.0, dd) * t * t;
    float head = exp(-length(d - uMeteorB) * 300.0);
    col += vec3(0.86, 0.93, 1.0) * (streak * 3.0 + head * 3.2) * uMeteor * above;
  }

  // a comet: a bright head, a long blue gas tail and a paler, curving dust tail
  if (uComet > 0.0) {
    float t, t2;
    float gas = seg(d, uCometHead, uCometTail, t);
    float dust = seg(d, uCometHead, uCometDust, t2);
    float g = smoothstep(0.006 + 0.03 * t, 0.0, gas) * pow(1.0 - t, 1.1);
    float u = smoothstep(0.01 + 0.06 * t2, 0.0, dust) * pow(1.0 - t2, 1.5);
    float coma = exp(-length(d - uCometHead) * 110.0);
    float nucleus = exp(-length(d - uCometHead) * 600.0);
    col += (vec3(0.45, 0.8, 1.0) * g * 1.4 + vec3(1.0, 0.9, 0.75) * u * 0.8 + vec3(0.75, 1.0, 0.95) * coma * 1.1 + nucleus * 2.4) * uComet * above;
  }

  // rays fanning out of a low sun, slowly turning
  float sunUp = smoothstep(-0.2, 0.02, uSunDir.y);
  if (sunLow * sunUp > 0.0) {
    vec3 t1 = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
    vec3 t2 = cross(t1, uSunDir);
    vec3 v = d - uSunDir * mu;
    // the angle round the sun, its seam pointing down into the ground
    float ang = atan(dot(v, t1), dot(v, t2));
    float rays = noise(vec2(ang * 7.0, uTime * 0.04)) * noise(vec2(ang * 19.0 + 3.0, -uTime * 0.03));
    float fan = pow(max(mu, 0.0), 4.0) * smoothstep(0.06, 0.5, rays) * sunLow * sunUp * uGlowSize;
    col += uGlow * fan * 0.38 * above;
  }
  // a bright bloom hugging the disc
  col += mix(uSunColor, vec3(1.0, 0.96, 0.85), 0.5) * pow(max(mu, 0.0), 900.0) * 0.9 * sunUp * above;

  // the sun's disc, larger and redder near the horizon
  float r = 0.00095 * (1.0 + sunLow * 0.9);
  float disc = smoothstep(r, r * 0.72, 1.0 - mu);
  vec3 sunDisc = mix(uSunColor, vec3(1.0, 0.98, 0.92), 0.55 - sunLow * 0.35) * 1.6;
  col = mix(col, sunDisc, disc * above);

  // clouds: a layer high up, drifting with the wind, lit by the sun
  if (h > 0.0 && uCover > 0.0) {
    vec2 q = d.xz / (h + 0.09) * 1.15 + uWind * uTime * 0.0016;
    float n = fbm(q);
    float t0 = 0.76 - uCover * 0.4;
    float dens = smoothstep(t0, t0 + 0.2, n);
    if (dens > 0.0) {
      // brighter where the cloud is thin, darker in its belly
      float thick = smoothstep(t0 + 0.05, t0 + 0.32, n);
      float toward = pow(max(mu, 0.0), 5.0);
      vec3 lit = mix(uCloud, uCloudShade, thick * 0.75);
      // edges toward the sun shine (silver lining at noon, burning gold at sunset)
      lit += mix(uSunColor, uGlow, sunLow) * toward * (1.0 - thick) * (0.6 + sunLow);
      // far clouds melt into the haze over the horizon
      lit = mix(lit, skyBase(d), 0.55 * (1.0 - smoothstep(0.0, 0.32, h)));
      float a = dens * smoothstep(0.0, 0.1, h) * 0.95;
      col = mix(col, lit, a);
    }
  }

  // under the horizon (rarely seen past the city): the haze, darker down
  col = mix(skyBase(vec3(d.x, 0.0, d.z)) * mix(0.85, 0.55, clamp(-h * 4.0, 0.0, 1.0)), col, above);
  gl_FragColor = vec4(col, 1.0);
  #include <dithering_fragment>
}
`;

type U<T> = { value: T };
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * A colour as the screen is given it, as what a grey of any brightness is multiplied by to take
 * its hue. Its three parts average one: a grey turned blue so comes out darker to the eye, as
 * shade should, where one kept as bright as it was would come out milky.
 */
function hue(hex: string): THREE.Vector3 {
  const c = screen(hex);
  return c.divideScalar((c.x + c.y + c.z) / 3);
}

/** A colour as the screen is given it. */
function screen(hex: string): THREE.Vector3 {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return new THREE.Vector3(c.r, c.g, c.b);
}

export class Sky3D {
  readonly mesh: THREE.Mesh;
  readonly uniforms: {
    uZenith: U<THREE.Vector3>;
    uHorizon: U<THREE.Vector3>;
    uGlow: U<THREE.Vector3>;
    uGlowSize: U<number>;
    uSunDir: U<THREE.Vector3>;
    uSunColor: U<THREE.Vector3>;
    uCity: U<THREE.Vector3>;
    uCloud: U<THREE.Vector3>;
    uCloudShade: U<THREE.Vector3>;
    uCover: U<number>;
    uStars: U<number>;
    uTime: U<number>;
    uWind: U<THREE.Vector2>;
    uStarDensity: U<number>;
    uStarSize: U<number>;
    uStarBright: U<number>;
    uStarColors: U<THREE.Vector3[]>;
    uMeteorA: U<THREE.Vector3>;
    uMeteorB: U<THREE.Vector3>;
    uMeteor: U<number>;
    uCometHead: U<THREE.Vector3>;
    uCometTail: U<THREE.Vector3>;
    uCometDust: U<THREE.Vector3>;
    uComet: U<number>;
    uShade: U<THREE.Vector3>;
    uWarm: U<THREE.Vector3>;
    uGrade: U<THREE.Vector3>;
    uCel: U<number>;
    uLightDir: U<THREE.Vector3>;
    uNear: U<THREE.Vector3>;
    uFar: U<THREE.Vector3>;
    uNeonWest: U<THREE.Vector3>;
    uNeonEast: U<THREE.Vector3>;
    uWet: U<number>;
    uGlowWest: U<THREE.Vector3>;
    uGlowEast: U<THREE.Vector3>;
  };
  /** The look's colours as the screen is given them: the two hues a side takes, the two neons at full. */
  private readonly violet = hue(LOOK.palette.violet);
  private readonly amber = hue(LOOK.palette.amber);
  private readonly magenta = screen(LOOK.palette.magenta);
  private readonly cyan = screen(LOOK.palette.cyan);
  /** The haze colour things of ours fade to (Three's fog: one colour, the horizon's). */
  readonly haze = new THREE.Color();

  constructor(cover: number, wind: [number, number]) {
    const v3 = (): U<THREE.Vector3> => ({ value: new THREE.Vector3(1, 1, 1) });
    this.uniforms = {
      uZenith: v3(), uHorizon: v3(), uGlow: v3(), uGlowSize: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: v3(), uCity: v3(), uCloud: v3(), uCloudShade: v3(), uCover: { value: cover }, uStars: { value: 0 },
      uTime: { value: 0 }, uWind: { value: new THREE.Vector2(wind[0], wind[1]) },
      uStarDensity: { value: DAY_CYCLE.stars.density }, uStarSize: { value: DAY_CYCLE.stars.size }, uStarBright: { value: DAY_CYCLE.stars.brightness },
      uStarColors: {
        value: DAY_CYCLE.stars.colors.map((hex) => {
          const c = new THREE.Color(hex).convertLinearToSRGB();
          return new THREE.Vector3(c.r, c.g, c.b);
        }),
      },
      uMeteorA: v3(), uMeteorB: v3(), uMeteor: { value: 0 },
      uCometHead: v3(), uCometTail: v3(), uCometDust: v3(), uComet: { value: 0 },
      uShade: { value: hue(LOOK.palette.violet) }, uWarm: { value: hue(LOOK.palette.amber) }, uGrade: v3(), uCel: { value: 0 },
      uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uNear: v3(), uFar: v3(), uNeonWest: v3(), uNeonEast: v3(), uWet: { value: 0 },
      uGlowWest: v3(), uGlowEast: v3(),
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      dithering: true,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  /** The sky of this moment; `sun` is a unit vector (X east, Y up, Z south); `time` seconds for drift and twinkle. */
  sync(s: SkyState, sun: { x: number; y: number; z: number }, time: number, camera: THREE.Camera, night: NightEvents): void {
    const u = this.uniforms;
    u.uMeteorA.value.copy(night.meteorA);
    u.uMeteorB.value.copy(night.meteorB);
    u.uMeteor.value = night.meteor * s.stars;
    u.uCometHead.value.copy(night.cometHead);
    u.uCometTail.value.copy(night.cometTail);
    u.uCometDust.value.copy(night.cometDust);
    u.uComet.value = night.comet ? s.stars : 0;
    u.uZenith.value.fromArray(s.zenith);
    u.uHorizon.value.fromArray(s.horizon);
    u.uGlow.value.fromArray(s.glow);
    u.uGlowSize.value = s.glowSize;
    u.uSunDir.value.set(sun.x, sun.y, sun.z);
    u.uSunColor.value.fromArray(s.sun);
    u.uCity.value.fromArray(s.city);
    u.uCloud.value.fromArray(s.cloud);
    u.uCloudShade.value.fromArray(s.cloudShade);
    u.uStars.value = s.stars;
    u.uGrade.value.set(s.shade, s.warm, s.punch);
    // the comic's steps come in with the grade, never at one stroke
    u.uCel.value = LOOK.cel.amount * Math.min(1, (s.shade + s.warm + s.punch) * 1.5);
    // by day the sun lights a side, by night the moon, opposite it; only the sun warms the side it lights
    const up = sun.y >= 0 ? 1 : -1;
    u.uLightDir.value.set(sun.x * up, sun.y * up, sun.z * up);
    const day = Math.min(1, Math.max(0, sun.y * 5 + 0.5));
    u.uNear.value.copy(this.amber).multiplyScalar(LOOK.sides.near).lerp(ONE, 1 - s.warm * day);
    u.uFar.value.copy(this.violet).multiplyScalar(LOOK.sides.far).lerp(ONE, 1 - s.shade);
    // the neon and the wet road are the night's: the lamps come on at sunset, these only as the stars do
    u.uNeonWest.value.copy(this.magenta).multiplyScalar(LOOK.neon.city * s.night);
    u.uNeonEast.value.copy(this.cyan).multiplyScalar(LOOK.neon.city * s.night);
    u.uGlowWest.value.copy(this.magenta).multiplyScalar(LOOK.neon.sky * s.night);
    u.uGlowEast.value.copy(this.cyan).multiplyScalar(LOOK.neon.sky * s.night);
    u.uWet.value = s.night;
    u.uTime.value = time % 20000;
    // the haze: the horizon, warmed a little by the glow when the sun is low
    const low = Math.max(0, 1 - Math.abs(sun.y) * 2.6) * s.glowSize * 0.3;
    this.haze.setRGB(
      s.horizon[0] + (s.glow[0] - s.horizon[0]) * low,
      s.horizon[1] + (s.glow[1] - s.horizon[1]) * low,
      s.horizon[2] + (s.glow[2] - s.horizon[2]) * low,
      THREE.SRGBColorSpace,
    );
    this.mesh.position.copy(camera.position);
  }

  /**
   * Makes a material of Google's city take the light of the hour (multiplied by
   * `city`), of the street lamps and of the cars' headlights (`lights`: their uniforms), then the look of the hour (`CITY_LOOK`), and fade, far away, into the sky behind it rather than into one flat colour.
   */
  tint(material: THREE.Material, lights: Record<string, { value: unknown }>): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, lights, CITY_CUT.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCityDir;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvCityDir = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vCityDir;\n${SKY_COMMON}\n${CITY_LOOK}\n${LIGHT_MAP_GLSL}\n${LAMP_GLSL}\n${NEON_GLSL}\n${BEAM_GLSL}\n${CITY_CUT_COMMON}`)
        .replace(
          '#include <fog_fragment>',
          /* glsl */ `${CITY_CUT_FRAGMENT}
vec3 cityAt = vCityDir + cameraPosition;
vec3 cityN = cityFace(vCityDir);
vec3 cityV = normalize(vCityDir);
float cityFlat = cityLevel(cityN);
vec3 cityLamps = lampLight(cityAt) + neonLight(cityAt);
if (cityFlat > 0.0) {
  // a wet road draws a lamp's pool, and a sign's, out towards the eye
  vec3 on = vec3(normalize(cityV.xz + vec2(1e-5)), 0.0).xzy;
  cityLamps += (${W.streak.map((m) => `lampLight(cityAt + on * ${n3(m)}) + neonLight(cityAt + on * ${n3(m)})`).join(' + ')}) * (cityFlat * ${n3(W.shine)});
}
gl_FragColor.rgb = cityGrade(cityWet(gl_FragColor.rgb * (cityLit(cityN) + cityLamps + beamLight(cityAt)), cityV, cityFlat));
#ifdef USE_FOG
  vec3 cd = normalize(vCityDir);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, skyBase(normalize(vec3(cd.x, clamp(cd.y, 0.0, 0.08), cd.z))), smoothstep(fogNear, fogFar, vFogDepth));
#endif`,
        );
    };
    material.customProgramCacheKey = () => 'city-sky-look-5';
    material.needsUpdate = true;
  }
}
