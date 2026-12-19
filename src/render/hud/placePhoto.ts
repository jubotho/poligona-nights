import { TEXT } from '../../data/text';
import type { DialogPhoto } from '../../data/dialogs';
import { UI, rr } from './kit';
import type { HudKit } from './kit';

/**
 * The largest a picture is drawn, in HUD units (`k.u`), never taller than the room
 * above the conversation box. A chain's logo is a badge, a photo a picture.
 */
const CARD = {
  photo: { w: 470, h: 340 },
  phone: { w: 330, h: 230 },
  logo: { w: 110, h: 70 },
};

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
 * right corner), like a picture pinned to it, with what it shows and who took it under
 * it. Drawn from the small file, and from the large one once it has come when the small
 * would be blown up; nothing is drawn until one has come, nor if neither ever does.
 */
export function drawPlacePhoto(k: HudKit, c: CanvasRenderingContext2D, p: DialogPhoto, right: number, bottom: number): void {
  const small = image(p.src);
  if (!small) return;
  const u = k.u;
  const card = p.logo ? CARD.logo : k.touch ? CARD.phone : CARD.photo;
  const pad = (p.logo ? 10 : 7) * u,
    capFont = `600 ${(p.logo ? 11.5 : 13) * u}px ${UI}`,
    byFont = `${10 * u}px ${UI}`,
    capH = (p.logo ? 14 : 16) * u,
    byH = p.logo ? 0 : 14 * u,
    gap = 10 * u;
  // the caption may take two lines; room for them is kept whatever the photo's shape
  const foot = 2 * capH + byH + 6 * u;
  const room = bottom - gap - pad - foot - (k.inset.t + 12 * u);
  const maxW = card.w * u,
    maxH = Math.max(40 * u, Math.min(card.h * u, room));
  const s = Math.min(maxW / small.naturalWidth, maxH / small.naturalHeight);
  const w = small.naturalWidth * s,
    h = small.naturalHeight * s;
  const blownUp = w * c.getTransform().a > small.naturalWidth * 1.1;
  const img = (blownUp && p.large !== p.src ? image(p.large) : null) ?? small;

  c.font = capFont;
  const wrapped = k.wrap(c, p.caption, w);
  const caption = wrapped.slice(0, 2);
  if (wrapped.length > 2) caption[1] += '…';
  const used = caption.length * capH + byH + 6 * u;
  const x = right - w - pad * 2 - 14 * u,
    y = bottom - gap - h - pad - used;
  c.save();
  rr(c, x, y, w + pad * 2, h + pad + used, 6);
  c.fillStyle = 'rgba(244,244,250,0.96)';
  c.shadowColor = 'rgba(0,0,0,0.45)';
  c.shadowBlur = 14;
  c.fill();
  c.shadowBlur = 0;
  c.drawImage(img, x + pad, y + pad, w, h);
  let ty = y + pad + h;
  for (const line of caption) {
    ty += capH;
    k.text(c, line, x + pad, ty - 3 * u, capFont, '#16151f', 'left', false);
  }
  if (!p.logo) {
    c.font = byFont;
    const by = k.wrap(c, TEXT.hud.photoBy(p.author), w)[0] ?? '';
    k.text(c, by, x + pad, ty + byH - 2 * u, byFont, 'rgba(22,21,31,0.6)', 'left', false);
  }
  c.restore();
}
