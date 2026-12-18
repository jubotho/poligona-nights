import * as THREE from 'three';
import { M } from '../../core/math';

/** World pixels → scene metres. The 3D scene is in metres: X east, Y up, Z south. */
export const S = 1 / M;

/** Height of the real ground (metres) at a scene point: x east, z south. */
export type Ground = (x: number, z: number) => number;

/** The ground a thing stands on at a scene point: a bridge's deck or the street under it (Decks.ts). */
export type Stand = (key: object, x: number, z: number) => Ground;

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
