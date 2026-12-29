import * as THREE from 'three';
import { M } from '../../core/math';

/** World pixels → scene metres. The 3D scene is in metres: X east, Y up, Z south. */
export const S = 1 / M;

/** Height of the real ground (metres) at a scene point: x east, z south. */
export type Ground = (x: number, z: number) => number;

/**
 * The ground a car or a person stands on: a bridge's deck, or the street (under it too), by
 * the level the simulation has them on (`Entity.level`). Use what it gives at once: do not keep it.
 */
export type Stand = (on: { level: number; x: number; y: number }) => Ground;

/** The ground of a level (`Entity.level`): a bridge's deck, or the street; for what has a level and no body of its own (smoke, a tyre's mark, a ball of snow in the air). */
export type LevelGround = (level: number) => Ground;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const colorCache = new Map<string, THREE.Color>();
/** Parses '#rrggbb', 'r,g,b' and 'rgb(r,g,b)' (the three spellings the game data uses). */
export function parseColor(s: string): THREE.Color {
  let c = colorCache.get(s);
  if (c) return c;
  if (s.startsWith('#') || !s.includes(',')) c = new THREE.Color(s);
  else {
    const m = s.match(/[\d.]+/g) ?? ['255', '255', '255'];
    c = new THREE.Color().setRGB(Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255, THREE.SRGBColorSpace);
  }
  colorCache.set(s, c);
  return c;
}
