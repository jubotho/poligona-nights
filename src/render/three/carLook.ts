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
function darkInside<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tif ( ! gl_FrontFacing ) diffuseColor.rgb *= 0.07;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tif ( ! gl_FrontFacing ) { roughnessFactor = 1.0; metalnessFactor = 0.0; }')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\t#ifdef USE_CLEARCOAT\n\tif ( ! gl_FrontFacing ) material.clearcoat = 0.0;\n\t#endif');
  };
  return m;
}

/** Lacquered paint: a metallic base under a glossy clear coat. One per car (wrecks repaint it). */
export function paintMaterial(color: string): THREE.MeshPhysicalMaterial {
  return darkInside(
    new THREE.MeshPhysicalMaterial({ color: parseColor(color), metalness: 0.45, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.07 }),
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

/** Turns a car's paint into a burnt shell, or back. */
export function burnPaint(m: THREE.MeshPhysicalMaterial, wreck: boolean, color: string): void {
  m.color.copy(parseColor(wreck ? '#1c1a19' : color));
  m.metalness = wreck ? 0.1 : 0.45;
  m.roughness = wreck ? 0.95 : 0.4;
  m.clearcoat = wreck ? 0 : 1;
}

const cache = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = cache.get(key) as T | undefined;
  if (!m) cache.set(key, (m = make()));
  return m;
}

/**
 * Materials of one family differ only in colour: a car's parts in them merge into one
 * draw call (mergeStatic.ts), each keeping its colour.
 */
function family<T extends THREE.Material>(name: string, m: T): T {
  m.userData.family = name;
  return m;
}

/** Tinted glass that mirrors the sky. */
export const glassMaterial = (color: string): THREE.MeshPhysicalMaterial =>
  cached(`glass|${color}`, () => family('glass', new THREE.MeshPhysicalMaterial({ color: parseColor(color), metalness: 0.2, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.4 })));

/** Light, unsaturated trim colours are chrome; anything else is satin plastic or paint. */
export function trimMaterial(color: string): THREE.MeshPhysicalMaterial {
  const c = parseColor(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const chrome = hsl.l > 0.62 && hsl.s < 0.15;
  return cached(`trim|${color}`, () =>
    chrome
      ? family('chrome', new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: 0.14 }))
      : family('satin', new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.55 })),
  );
}

export const RUBBER = new THREE.MeshStandardMaterial({ color: '#141517', roughness: 0.92, metalness: 0 });
export const RIM = new THREE.MeshStandardMaterial({ color: '#a9aeb4', roughness: 0.3, metalness: 0.9 });

// ------------------------------------------------------------------ plates
/** Letters used on Bulgarian plates (the ones that look the same in Latin and Cyrillic). */
const LETTERS = 'АВЕКМНОРСТУХ';
const plates: THREE.MeshStandardMaterial[] = [];

/** One of a pool of made-up Sofia plates ("СА 1234 ВК"): white, blue EU strip with BG. */
export function plateMaterial(seed: number): THREE.MeshStandardMaterial {
  const i = Math.abs(seed) % 48;
  if (plates[i]) return plates[i]!;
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
  const r = (n: number): number => (i * 7919 + n * 104729) % 9973;
  const pick = (n: number): string => LETTERS[r(n) % LETTERS.length]!;
  const prefix = i % 3 === 0 ? 'С' : 'СА';
  const text = `${prefix} ${String(1000 + (r(1) % 9000))} ${pick(2)}${pick(3)}`;
  g.fillStyle = '#111';
  g.font = 'bold 34px monospace';
  g.fillText(text, 145, 41, 210);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return (plates[i] = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1 }));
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
