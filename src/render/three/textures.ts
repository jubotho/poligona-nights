import * as THREE from 'three';
import { TEXTURE_TILE_PX, textureCanvas } from '../TextureCache';
import type { TextureName } from '../TextureCache';
import { M, Rng, hashStr, mixHex, shade } from '../../core/math';
import { makeCanvas } from './util';

/** How one kind of building is glazed. Sizes in metres; a facade texture holds GRID × GRID cells. */
export interface FacadeStyle {
  /** Width of one window bay and height of one storey. */
  bay: number;
  storey: number;
  /** Window size as a fraction of the cell. */
  winW: number;
  winH: number;
  /** Share of bays that carry a balcony. */
  balconies: number;
  /** Continuous ribbon glazing (offices). */
  ribbon: boolean;
}

export const FACADE_GRID = 8;
const CELL = 64;

export const FACADE_STYLES: Record<string, FacadeStyle> = {
  residential: { bay: 3.0, storey: 2.9, winW: 0.46, winH: 0.5, balconies: 0.5, ribbon: false },
  house: { bay: 3.2, storey: 3.0, winW: 0.4, winH: 0.46, balconies: 0.12, ribbon: false },
  office: { bay: 2.6, storey: 3.4, winW: 0.84, winH: 0.58, balconies: 0, ribbon: true },
  retail: { bay: 5.0, storey: 4.2, winW: 0.8, winH: 0.5, balconies: 0, ribbon: false },
  industrial: { bay: 6.0, storey: 4.5, winW: 0.5, winH: 0.2, balconies: 0, ribbon: false },
  civic: { bay: 3.2, storey: 3.4, winW: 0.46, winH: 0.56, balconies: 0, ribbon: false },
  utility: { bay: 4.0, storey: 3.0, winW: 0.2, winH: 0.14, balconies: 0, ribbon: false },
  generic: { bay: 3.2, storey: 3.1, winW: 0.46, winH: 0.48, balconies: 0.2, ribbon: false },
};

export const facadeStyle = (kind: string): FacadeStyle => FACADE_STYLES[kind] ?? FACADE_STYLES.generic!;

export interface Facade {
  map: THREE.CanvasTexture;
  /** Lit windows for dusk and night (shared layout with `map`). */
  glow: THREE.CanvasTexture;
  style: FacadeStyle;
}

function finish(tex: THREE.CanvasTexture, anisotropy: number, repeat = true): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const surfaces = new Map<TextureName, THREE.CanvasTexture>();
/** Metres one shared ground texture tile covers: the UV scale for it is 1 / this. */
export const SURFACE_TILE_M = TEXTURE_TILE_PX / M;

/** A ground texture the 2D view uses too (grass, paving, parking lot...), as a repeating 3D texture. */
export function surfaceTexture(name: TextureName, anisotropy: number): THREE.CanvasTexture {
  let t = surfaces.get(name);
  if (!t) surfaces.set(name, (t = finish(new THREE.CanvasTexture(textureCanvas(name)), anisotropy)));
  return t;
}

const facades = new Map<string, Facade>();

/**
 * Tileable facade for one building kind and colour scheme: storeys with slab
 * edges, windows with frames, balconies in the trim colour, the odd air conditioner.
 * The bay layout only depends on the kind, so the night-time glow lines up.
 */
export function facade(kind: string, wall: string, trim: string | undefined, anisotropy: number): Facade {
  const key = `${kind}|${wall}|${trim ?? ''}`;
  let f = facades.get(key);
  if (f) return f;
  const style = facadeStyle(kind);
  const size = CELL * FACADE_GRID;
  const cv = makeCanvas(size, size),
    gv = makeCanvas(size, size);
  const c = cv.getContext('2d')!,
    g = gv.getContext('2d')!;
  const layout = new Rng(hashStr(kind) + 77); // same for every colour of this kind
  const paint = new Rng(hashStr(key) + 3);
  const band = trim ?? shade(wall, 0.14);
  const frame = trim ? shade(trim, 0.2) : shade(wall, 0.3);
  c.fillStyle = wall;
  c.fillRect(0, 0, size, size);
  g.fillStyle = '#000000';
  g.fillRect(0, 0, size, size);
  // faint weathering so big walls are not a flat colour
  for (let i = 0; i < 260; i++) {
    c.fillStyle = paint.chance(0.5) ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    c.fillRect(paint.range(0, size), paint.range(0, size), paint.range(6, 40), paint.range(3, 26));
  }
  const balconyCol: boolean[] = [];
  for (let col = 0; col < FACADE_GRID; col++) balconyCol.push(layout.chance(style.balconies));
  const glassTop = kind === 'office' ? '#27425c' : '#1d2836',
    glassBot = kind === 'office' ? '#4d7391' : '#38495c';
  const warm = ['#ffd27a', '#ffe6b0', '#ffc35a', '#bfe3ff'];
  for (let row = 0; row < FACADE_GRID; row++) {
    const y0 = row * CELL;
    for (let col = 0; col < FACADE_GRID; col++) {
      const x0 = col * CELL;
      const ww = style.ribbon ? CELL : CELL * style.winW,
        wh = CELL * style.winH;
      const wx = x0 + (CELL - ww) / 2,
        wy = y0 + CELL * 0.2;
      const balcony = balconyCol[col]!;
      if (balcony) {
        // recessed loggia: dark opening, door-height glazing, solid parapet in the trim colour
        c.fillStyle = shade(wall, -0.42);
        c.fillRect(x0 + 5, y0 + CELL * 0.14, CELL - 10, CELL * 0.8);
        const gg = c.createLinearGradient(0, wy, 0, wy + CELL * 0.6);
        gg.addColorStop(0, glassTop);
        gg.addColorStop(1, glassBot);
        c.fillStyle = gg;
        c.fillRect(x0 + 12, y0 + CELL * 0.2, CELL - 24, CELL * 0.62);
        c.fillStyle = frame;
        c.fillRect(x0 + CELL / 2 - 1, y0 + CELL * 0.2, 2, CELL * 0.62);
        c.fillStyle = band;
        c.fillRect(x0 + 3, y0 + CELL * 0.62, CELL - 6, CELL * 0.32);
        c.fillStyle = 'rgba(0,0,0,0.22)';
        c.fillRect(x0 + 3, y0 + CELL * 0.92, CELL - 6, 2);
        c.fillStyle = 'rgba(255,255,255,0.16)';
        c.fillRect(x0 + 3, y0 + CELL * 0.62, CELL - 6, 2);
        if (layout.chance(0.42)) {
          g.fillStyle = warm[layout.int(0, warm.length - 1)]!;
          g.fillRect(x0 + 12, y0 + CELL * 0.2, CELL - 24, CELL * 0.42);
        }
        continue;
      }
      if (style.winH <= 0.22 && layout.chance(0.45)) continue; // sheds: mostly blank wall
      c.fillStyle = frame;
      c.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      const gg = c.createLinearGradient(0, wy, 0, wy + wh);
      gg.addColorStop(0, glassTop);
      gg.addColorStop(1, glassBot);
      c.fillStyle = gg;
      c.fillRect(wx, wy, ww, wh);
      // mullion and a sky glint
      c.fillStyle = frame;
      if (!style.ribbon) c.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      else c.fillRect(x0 + CELL - 2, wy, 2, wh);
      c.fillStyle = 'rgba(255,255,255,0.1)';
      c.fillRect(wx, wy, ww, wh * 0.28);
      if (!style.ribbon && paint.chance(0.3)) {
        c.fillStyle = 'rgba(238,232,214,0.5)'; // drawn curtain
        c.fillRect(wx, wy, ww * paint.range(0.3, 0.5), wh);
      }
      // sill and the occasional air conditioner
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(wx - 2, wy + wh + 2, ww + 4, 2);
      if (kind === 'residential' && paint.chance(0.16)) {
        c.fillStyle = '#d9dcde';
        c.fillRect(wx + ww + 3, wy + wh - 4, 9, 7);
        c.fillStyle = '#8a8f94';
        c.fillRect(wx + ww + 5, wy + wh - 2, 5, 3);
      }
      if (layout.chance(kind === 'office' ? 0.5 : 0.36)) {
        g.fillStyle = warm[layout.int(0, warm.length - 1)]!;
        g.fillRect(wx, wy, ww, wh);
      }
    }
    // floor slab showing on the facade
    c.fillStyle = mixHex(wall, band, 0.6);
    c.fillRect(0, y0 + CELL - 3, size, 3);
    c.fillStyle = 'rgba(0,0,0,0.12)';
    c.fillRect(0, y0, size, 1.5);
  }
  f = { map: finish(new THREE.CanvasTexture(cv), anisotropy), glow: finish(new THREE.CanvasTexture(gv), anisotropy), style };
  facades.set(key, f);
  return f;
}

/** Tileable tarmac. `tone` is the mid grey (0–255). */
export function asphaltTexture(tone: number, seed: number, anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const cv = makeCanvas(size, size);
  const c = cv.getContext('2d')!;
  const rng = new Rng(seed);
  c.fillStyle = `rgb(${tone},${tone},${tone + 3})`;
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 5200; i++) {
    const v = rng.chance(0.5) ? 255 : 0;
    c.fillStyle = `rgba(${v},${v},${v},${rng.range(0.03, 0.14)})`;
    const s = rng.range(0.6, 2);
    c.fillRect(rng.range(0, size), rng.range(0, size), s, s);
  }
  for (let i = 0; i < 14; i++) {
    c.fillStyle = `rgba(0,0,0,${rng.range(0.03, 0.08)})`;
    c.fillRect(rng.range(0, size), rng.range(0, size), rng.range(20, 70), rng.range(8, 26));
  }
  return finish(new THREE.CanvasTexture(cv), anisotropy);
}

/** Plain ground for maps without aerial photos. */
export function earthTexture(base: string, seed: number, anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const cv = makeCanvas(size, size);
  const c = cv.getContext('2d')!;
  const rng = new Rng(seed);
  c.fillStyle = base;
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 4200; i++) {
    const v = rng.chance(0.5) ? 255 : 0;
    c.fillStyle = `rgba(${v},${v},${v},${rng.range(0.02, 0.1)})`;
    const s = rng.range(0.8, 3);
    c.fillRect(rng.range(0, size), rng.range(0, size), s, s);
  }
  return finish(new THREE.CanvasTexture(cv), anisotropy);
}

let glow: THREE.CanvasTexture | null = null;
/** Soft white radial falloff, tinted through material / vertex colour. */
export function glowTexture(): THREE.CanvasTexture {
  if (glow) return glow;
  const cv = makeCanvas(128, 128);
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  glow = new THREE.CanvasTexture(cv);
  glow.colorSpace = THREE.SRGBColorSpace;
  return glow;
}

/** Text on a transparent plate (street names, block numbers). Returns the texture and its aspect ratio. */
export function textTexture(text: string, color: string, outline: string, anisotropy: number): { tex: THREE.CanvasTexture; aspect: number } {
  const font = '800 96px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  const probe = makeCanvas(8, 8).getContext('2d')!;
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width) + 40;
  const cv = makeCanvas(Math.min(2048, w), 128);
  const c = cv.getContext('2d')!;
  if (w > 2048) c.scale(2048 / w, 1);
  c.font = font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.strokeStyle = outline;
  c.lineWidth = 18;
  c.strokeText(text, w / 2, 68);
  c.fillStyle = color;
  c.fillText(text, w / 2, 68);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return { tex, aspect: w / 128 };
}
