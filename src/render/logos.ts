import { CHAIN_BY_ID } from '../data/chains';
import type { ChainLogo } from '../data/chains';

/** Emblems asked for, by address: each is loaded once from our server and kept. */
const loaded = new Map<string, HTMLImageElement>();
/** Who waits for one that has not come yet. */
const waiting = new Map<string, (() => void)[]>();

/**
 * A chain's own emblem (`logo` in data/chains.ts) as a picture, once it has come; null
 * until then, and where there are no pictures (the game server). `then` is called when
 * it comes, for what is drawn once and kept (a sign's texture).
 */
export function logoImage(src: string, then?: () => void): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = loaded.get(src);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      for (const f of waiting.get(src) ?? []) f();
      waiting.delete(src);
    };
    img.src = src;
    loaded.set(src, img);
  }
  if (img.complete && img.naturalWidth > 0) return img;
  if (then) waiting.set(src, [...(waiting.get(src) ?? []), then]);
  return null;
}

/** The emblem of the chain a place is a branch of; undefined for a place of its own. */
export const logoOf = (def: { chain?: string }): ChainLogo | undefined => (def.chain ? CHAIN_BY_ID.get(def.chain)?.logo : undefined);

/**
 * A chain's emblem in the middle of a plate `w` by `h` of its own colour, as its shops
 * carry it; false while the picture has not come (`then` is called when it does).
 */
export function paintLogoPlate(c: CanvasRenderingContext2D, logo: ChainLogo, w: number, h: number, then?: () => void): boolean {
  const img = logoImage(logo.src, then);
  if (!img) return false;
  c.fillStyle = logo.back;
  c.fillRect(0, 0, w, h);
  const ih = h * 0.84,
    iw = Math.min(w * 0.9, ih * logo.wide);
  c.drawImage(img, (w - iw) / 2, (h - iw / logo.wide) / 2, iw, iw / logo.wide);
  return true;
}
