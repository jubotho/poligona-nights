import { TEXT } from '../../data/text';
import type { DialogPhoto } from '../../data/dialogs';
import { UI, rr } from './kit';
import type { HudKit } from './kit';

/** Photos asked for, by address: each is loaded once from our server and kept. */
const loaded = new Map<string, HTMLImageElement>();

function image(src: string): HTMLImageElement | null {
  let img = loaded.get(src);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = src;
    loaded.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/**
 * A real place's photo over the right end of the conversation box (`x`, `y`: its top
 * right corner), like a picture pinned to it, with who took it under it. Nothing is
 * drawn until it has come, nor if it never does.
 */
export function drawPlacePhoto(k: HudKit, c: CanvasRenderingContext2D, p: DialogPhoto, right: number, bottom: number): void {
  const img = image(p.src);
  if (!img) return;
  const u = k.u;
  const maxW = (k.touch ? 200 : 260) * u,
    maxH = (k.touch ? 140 : 180) * u;
  const s = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
  const w = img.naturalWidth * s,
    h = img.naturalHeight * s;
  const pad = 6 * u,
    foot = 30 * u;
  const x = right - w - pad * 2 - 14 * u,
    y = bottom - h - pad - foot - 10 * u;
  c.save();
  rr(c, x, y, w + pad * 2, h + pad + foot, 6);
  c.fillStyle = 'rgba(244,244,250,0.96)';
  c.shadowColor = 'rgba(0,0,0,0.45)';
  c.shadowBlur = 14;
  c.fill();
  c.shadowBlur = 0;
  c.drawImage(img, x + pad, y + pad, w, h);
  c.font = `600 ${11.5 * u}px ${UI}`;
  const caption = k.wrap(c, p.caption, w)[0] ?? '';
  k.text(c, caption, x + pad, y + pad + h + 14 * u, `600 ${11.5 * u}px ${UI}`, '#16151f', 'left', false);
  c.font = `${9 * u}px ${UI}`;
  const by = k.wrap(c, TEXT.hud.photoBy(p.author), w)[0] ?? '';
  k.text(c, by, x + pad, y + pad + h + 26 * u, `${9 * u}px ${UI}`, 'rgba(22,21,31,0.6)', 'left', false);
  c.restore();
}
