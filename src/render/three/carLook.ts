import * as THREE from 'three';
import { makeCanvas, parseColor } from './util';

/**
 * How car surfaces look: lacquered paint, glass, chrome, rubber, number plates and
 * the soft shadow a car sits in. Paint and glass reflect a procedural surrounding
 * (sky, horizon of blocks, the sun) set as the scene's environment; only physical
 * materials use it, so buildings and ground keep their own lighting.
 */

// ------------------------------------------------------------------ environment
/** A reflection map painted from code: sky gradient, a ring of block silhouettes, the sun. */
export function carEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const sky = new THREE.SphereGeometry(60, 48, 24);
  const pos = sky.getAttribute('position');
  const colors: number[] = [];
  const zenith = new THREE.Color('#5d8fd0'),
    horizon = new THREE.Color('#dfe7ef'),
    ground = new THREE.Color('#3b3c3e'),
    c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 60;
    if (y >= 0) c.lerpColors(horizon, zenith, Math.pow(y, 0.55));
    else c.lerpColors(horizon, ground, Math.min(1, -y * 6));
    colors.push(c.r, c.g, c.b);
  }
  sky.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // panel blocks on the horizon break the reflections up the way a street does
  const block = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.07;
    const h = 6 + ((i * 7) % 11) * 1.6;
    const m = new THREE.Mesh(block, new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(0.6, 0.06, 0.32 + (i % 4) * 0.07) }));
    m.scale.set(7 + (i % 5) * 2, h, 4);
    m.position.set(Math.cos(a) * 45, h / 2 - 1, Math.sin(a) * 45);
    m.lookAt(0, h / 2 - 1, 0);
    scene.add(m);
  }
  // the sun: far brighter than white so it leaves a sharp highlight on lacquer and glass
  const sun = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 13, 11) }));
  sun.position.set(-26, 38, 20);
  scene.add(sun);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.015).texture;
  pmrem.dispose();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return env;
}

// -------------------------------------------------------------------- materials
/**
 * The inside of a panel: where a material is drawn from both sides (a body with a part
 * knocked off, the part itself), its back is bare dark metal, not lacquer. Costs nothing
 * while only the front is drawn.
 */
function darkInsideOf(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <color_fragment>', '#include <color_fragment>\n\tif ( ! gl_FrontFacing ) diffuseColor.rgb *= 0.07;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tif ( ! gl_FrontFacing ) { roughnessFactor = 1.0; metalnessFactor = 0.0; }')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\t#ifdef USE_CLEARCOAT\n\tif ( ! gl_FrontFacing ) material.clearcoat = 0.0;\n\t#endif');
}

function darkInside<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = darkInsideOf;
  // read off it as any other when it becomes part of a body (`surfaceOf`): the body's material is dark inside by itself
  m.userData.plain = true;
  return m;
}

/**
 * Lacquered paint: a metallic base under a glossy clear coat; `wreck`: a burnt shell.
 * A car's own colour: read off it, with every other part's, when the car's body is made
 * one mesh (`mergeStatic.ts`), so a car that burns or is repainted is built again.
 */
export function paintMaterial(color: string, wreck = false): THREE.MeshPhysicalMaterial {
  return darkInside(
    wreck
      ? new THREE.MeshPhysicalMaterial({ color: parseColor('#1c1a19'), metalness: 0.1, roughness: 0.95, clearcoat: 0 })
      : new THREE.MeshPhysicalMaterial({ color: parseColor(color), metalness: 0.45, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.07 }),
  );
}

/**
 * The one material of every part knocked loose or lying on the road, and of what is seen
 * behind it: lacquer in each corner's own colour, seen from both sides.
 */
export const pieceMaterial = (): THREE.MeshPhysicalMaterial =>
  cached('piece', () =>
    darkInside(
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.1 }),
    ),
  );

const cache = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = cache.get(key) as T | undefined;
  if (!m) cache.set(key, (m = make()));
  return m;
}

/** Tinted glass that mirrors the sky. */
export const glassMaterial = (color: string): THREE.MeshPhysicalMaterial =>
  cached(`glass|${color}`, () => {
    const m = new THREE.MeshPhysicalMaterial({ color: parseColor(color), metalness: 0.2, roughness: 0.04, clearcoat: 1 });
    // a crash cuts no glass: a door takes none of the windows with it (`DentedBody`)
    m.userData.uncut = true;
    return m;
  });

/** Light, unsaturated trim colours are chrome; anything else is satin plastic or paint. */
export function trimMaterial(color: string): THREE.MeshPhysicalMaterial {
  const c = parseColor(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const chrome = hsl.l > 0.62 && hsl.s < 0.15;
  return cached(`trim|${color}`, () =>
    chrome ? new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: 0.14 }) : new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.55 }),
  );
}

// ---------------------------------------------------------- one body, one draw call
/**
 * How a surface shines. Read off a part's own material when a model's parts become one
 * body (`mergeStatic.ts`): the numbers go into the body's corners (`surface`, `glow`)
 * beside each part's colour, and the one material of every body (`carSurface`) draws
 * paint, glass, chrome, plastic and a strip of light alike, in one draw call.
 */
export interface Surface {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  /** How strongly it glows in its own colour (0: not at all). */
  glow: number;
}

/**
 * The surface of a material the body's one material can stand in for; null for any other
 * (see-through, glowing in another colour than its own, with a picture on it, seen from
 * both sides, coloured by corner, with a shader of its own): a part in one of those
 * stays a mesh of its own.
 */
export function surfaceOf(m: THREE.Material): Surface | null {
  const s = m as THREE.MeshPhysicalMaterial;
  if (m.transparent || m.side !== THREE.FrontSide || m.alphaTest > 0 || m.vertexColors || s.wireframe) return null;
  if (s.map || s.alphaMap || s.normalMap || s.emissiveMap) return null;
  if (Object.hasOwn(m, 'onBeforeCompile') && !m.userData.plain) return null;
  const lit = !!s.emissive && s.emissiveIntensity > 0 && s.emissive.r + s.emissive.g + s.emissive.b > 0;
  if (lit && !s.emissive.equals(s.color)) return null;
  const glow = lit ? s.emissiveIntensity : 0;
  if (s.isMeshPhysicalMaterial) return { metalness: s.metalness, roughness: s.roughness, clearcoat: s.clearcoat, clearcoatRoughness: s.clearcoatRoughness, glow };
  if (s.isMeshStandardMaterial) return { metalness: s.metalness, roughness: s.roughness, clearcoat: 0, clearcoatRoughness: 0, glow };
  // a flat colour: dull, with no lacquer
  return (m as THREE.MeshLambertMaterial).isMeshLambertMaterial ? { metalness: 0, roughness: 1, clearcoat: 0, clearcoatRoughness: 0, glow } : null;
}

/** A surface as the numbers of one corner of a body (`surface`: four of them; `glow` is one more). */
export const surfaceRow = (s: Surface): [number, number, number, number] => [s.metalness, s.roughness, s.clearcoat, s.clearcoatRoughness];

const surfaces: (THREE.MeshPhysicalMaterial | undefined)[] = [];
/**
 * The one material of every body: white, each corner bringing its own colour (`color`),
 * how it shines (`surface`: metalness, roughness, clear coat and the coat's roughness)
 * and how it glows (`glow`). Every car, van, lorry, bike and plane is drawn with it, so the renderer
 * sets it once and then only moves from body to body. `open`: seen from both sides, dark
 * inside (a body with a part knocked off). `batch`: its twin for the bodies drawn together
 * (`BodyBatch.ts`), the same in every number: the renderer keeps another program for those,
 * and one material would be taken from the one program to the other and back within a frame.
 */
export function carSurface(open = false, batch = false): THREE.MeshPhysicalMaterial {
  const at = (open ? 1 : 0) + (batch ? 2 : 0);
  let m = surfaces[at];
  if (m) return m;
  m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, metalness: 1, roughness: 1, clearcoat: 1, side: open ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (shader) => {
    // first, so that in the shader it comes after the corner's own numbers
    if (open) darkInsideOf(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 surface;\nattribute float glow;\nvarying vec4 vSurface;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSurface = surface;\n\tvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSurface;\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * vGlow;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = vSurface.y;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = vSurface.x;')
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\n\t#ifdef USE_CLEARCOAT\n\tmaterial.clearcoat = saturate( vSurface.z );\n\tmaterial.clearcoatRoughness = min( max( vSurface.w, 0.045 ) + geometryRoughness, 1.0 );\n\t#endif',
      );
  };
  m.customProgramCacheKey = () => `car-surface|${at}`;
  m.userData.carSurface = true;
  surfaces[at] = m;
  return m;
}

/** A mesh is a body drawn with the one material (either side of it). */
export const isCarSurface = (m: THREE.Material | THREE.Material[]): boolean => !Array.isArray(m) && m.userData.carSurface === true;

export const RUBBER = new THREE.MeshStandardMaterial({ color: '#141517', roughness: 0.92, metalness: 0 });
export const RIM = new THREE.MeshStandardMaterial({ color: '#a9aeb4', roughness: 0.3, metalness: 0.9 });

// ------------------------------------------------------------------ plates
/** Letters used on Bulgarian plates (the ones that look the same in Latin and Cyrillic). */
const LETTERS = 'АВЕКМНОРСТУХ';
const plates: THREE.MeshStandardMaterial[] = [];

let farPlate: THREE.MeshStandardMaterial | null = null;
/**
 * The plate of a car too far off for its number to be read: the white, the frame and the
 * blue strip, and a grey smear where the number is, as any number looks from there. One
 * for all of them: every number is a material, and so a draw call, of its own.
 */
export function plateFar(): THREE.MeshStandardMaterial {
  return (farPlate ??= plateFace(null));
}

/** One of a pool of made-up Sofia plates ("СА 1234 ВК"): white, blue EU strip with BG. */
export function plateMaterial(seed: number): THREE.MeshStandardMaterial {
  const i = Math.abs(seed) % 48;
  if (plates[i]) return plates[i]!;
  const r = (n: number): number => (i * 7919 + n * 104729) % 9973;
  const pick = (n: number): string => LETTERS[r(n) % LETTERS.length]!;
  const prefix = i % 3 === 0 ? 'С' : 'СА';
  return (plates[i] = plateFace(`${prefix} ${String(1000 + (r(1) % 9000))} ${pick(2)}${pick(3)}`));
}

/** A plate with `number` on it, or with none to read (`plateFar`). */
function plateFace(number: string | null): THREE.MeshStandardMaterial {
  const cv = makeCanvas(256, 56);
  const g = cv.getContext('2d')!;
  g.fillStyle = '#f4f4f0';
  g.fillRect(0, 0, 256, 56);
  g.strokeStyle = '#111';
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, 253, 53);
  g.fillStyle = '#1f47a8';
  g.fillRect(3, 3, 30, 50);
  g.fillStyle = '#ffd400';
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.fillRect(18 + Math.cos(a) * 9 - 1, 20 + Math.sin(a) * 9 - 1, 2, 2);
  }
  g.fillStyle = '#fff';
  g.font = 'bold 15px sans-serif';
  g.textAlign = 'center';
  g.fillText('BG', 18, 48);
  if (number === null) {
    // what the letters and the gaps between them come to from afar
    g.fillStyle = '#8f8f8c';
    g.fillRect(44, 17, 200, 24);
  } else {
    g.fillStyle = '#111';
    g.font = 'bold 34px monospace';
    g.fillText(number, 145, 41, 210);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1 });
}

// ------------------------------------------------------------- contact shadow
let blob: THREE.CanvasTexture | null = null;
const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** The soft dark patch right under a car, where neither sun nor sky reaches. */
export function contactShadow(L: number, W: number): THREE.Mesh {
  if (!blob) {
    const cv = makeCanvas(64, 64);
    const g = cv.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.6)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    blob = new THREE.CanvasTexture(cv);
  }
  const m = new THREE.Mesh(
    shadowGeo,
    cached('contact', () => new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20 })),
  );
  m.scale.set(L * 1.12, 1, W * 1.25);
  m.position.y = 0.09;
  // under the skid marks (8): drawn in one batch for all cars, it is not sorted against them
  m.renderOrder = 7;
  return m;
}
