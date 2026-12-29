import { TEXT } from '../../data/text';
import { getCharacter } from '../../data/characters';
import type { CardPicture } from '../../data/dialogs';
import { ITEM_BY_ID } from '../../data/items';
import { priceToday } from '../../systems/offers';
import { drawPortrait } from '../PortraitRenderer';
import type { Slot } from '../../game/Slot';
import { CYAN, DISPLAY, UI, MONO, TONE, fit, rr } from './kit';
import { drawPlacePhoto } from './placePhoto';
import type { HudKit } from './kit';
import { ShopShelf } from './ShopShelf';

/** A line's height for its letters' size; a long card's letters no smaller than this (×u). */
const LINE = 24 / 17;
const MIN_TEXT = 12;
/** A card's colour (a photographed monument): the red of its column. */
const CARD = '#ff5a66';

/** A phone booth, for the line's card: its lit band, its glass over a yellow panel, the receiver. */
function drawBooth(c: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  rr(c, x, y, size, size, 10);
  c.fillStyle = 'rgba(255,255,255,0.05)';
  c.fill();
  const bx = x + size * 0.27,
    by = y + size * 0.12,
    bw = size * 0.46,
    bh = size * 0.76;
  c.fillStyle = 'rgba(169,214,230,0.16)';
  c.fillRect(bx, by, bw, bh * 0.66);
  c.fillStyle = '#f2b61a';
  c.fillRect(bx, by + bh * 0.66, bw, bh * 0.3);
  c.fillStyle = '#22282e';
  c.fillRect(bx - size * 0.02, by, size * 0.04, bh);
  c.fillRect(bx + bw - size * 0.02, by, size * 0.04, bh);
  c.fillRect(bx - size * 0.03, by + bh * 0.96, bw + size * 0.06, bh * 0.04);
  c.fillStyle = color;
  c.fillRect(bx - size * 0.04, by, bw + size * 0.08, size * 0.1);
  // the receiver, off its hook
  c.strokeStyle = color;
  c.lineWidth = Math.max(2, size * 0.05);
  c.lineCap = 'round';
  c.beginPath();
  c.arc(bx + bw / 2, by + bh * 0.58, bw * 0.3, Math.PI * 1.15, Math.PI * 1.85);
  c.stroke();
}

/** A card's picture of a safe, in a square of `size` at (x, y): the steel box, its door, the dial and the handle in the card's colour. */
function drawSafe(c: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  rr(c, x, y, size, size, 10);
  c.fillStyle = 'rgba(255,255,255,0.05)';
  c.fill();
  const bx = x + size * 0.18,
    by = y + size * 0.16,
    bw = size * 0.64,
    bh = size * 0.66;
  rr(c, bx, by, bw, bh, size * 0.05);
  c.fillStyle = '#4a5560';
  c.fill();
  rr(c, bx + size * 0.05, by + size * 0.05, bw - size * 0.1, bh - size * 0.1, size * 0.03);
  c.fillStyle = '#2c333b';
  c.fill();
  // its feet
  c.fillRect(bx + size * 0.06, by + bh, size * 0.1, size * 0.04);
  c.fillRect(bx + bw - size * 0.16, by + bh, size * 0.1, size * 0.04);
  // the dial with its marks, the handle under it
  const cx = bx + bw / 2,
    cy = by + bh * 0.42,
    r = size * 0.11;
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = Math.max(1.5, size * 0.018);
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62);
    c.lineTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    c.stroke();
  }
  c.beginPath();
  c.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
  c.fill();
  rr(c, cx - size * 0.1, by + bh * 0.74, size * 0.2, size * 0.035, size * 0.015);
  c.fill();
}

/** The conversation box with portraits, typewriter text and choices; a card (`DialogNode.card`) has its heading in place of a speaker. */
export class DialogBox {
  private readonly shelf: ShopShelf;

  constructor(private readonly k: HudKit) {
    this.shelf = new ShopShelf(k);
  }

  dialog(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const d = me.dialog;
    const node = d.node;
    if (!node) return;
    if (node.shelf) {
      this.shelf.draw(c, me, node, w, h);
      return;
    }
    const u = this.k.u;
    const card = node.card;
    const ch = getCharacter(node.speaker);
    const color = card ? (card.color ?? CARD) : ch.color;
    const pw = Math.min(900 * u, w - 32);
    const portrait = 150 * u;
    const pad = 18 * u;
    const tx = portrait + pad * 2;
    const textW = pw - tx - pad;
    const choiceH = 34 * u;
    const nChoices = d.choices.length;
    const source = card?.from ? TEXT.sights.from(card.from) : '';
    const sourceH = source ? 20 * u : 0;
    // where the words begin: under a card's heading and what it is
    const top = (card ? 80 : 62) * u;
    // the words, a line break a paragraph; a long card's smaller, till the box fits the screen
    let size = 17 * u,
      lines: string[] = [];
    const height = (): number => Math.max(portrait + pad * 2, top + lines.length * size * LINE + sourceH + (nChoices ? nChoices * choiceH + 14 * u : 26 * u) + pad);
    for (;;) {
      c.font = `${size}px ${UI}`;
      lines = node.text.split('\n').flatMap((p) => this.k.wrap(c, p, textW));
      if (!card || size <= MIN_TEXT * u || height() <= h - 36) break;
      size = Math.max(MIN_TEXT * u, size - u);
    }
    const lineH = size * LINE;
    const ph = height();
    const x = w / 2 - pw / 2,
      y = h - ph - 18;
    me.ui.dialogRect = { x, y, w: pw, h: ph };

    // letterbox the world a little: this is a conversation
    c.fillStyle = 'rgba(5,4,14,0.42)';
    c.fillRect(0, 0, w, h);
    rr(c, x + 5, y + 6, pw, ph, 12);
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fill();
    this.k.panel(c, x, y, pw, ph, color, 12);
    if (node.photo) drawPlacePhoto(this.k, c, node.photo, x + pw, y);
    // pager chrome
    c.fillStyle = color;
    c.fillRect(x + 14, y, 46 * u, 3);
    if (!card) this.k.text(c, TEXT.hud.pager, x + pw - pad, y + 20 * u, `700 ${9.5 * u}px ${MONO}`, 'rgba(255,255,255,0.35)', 'right', false);

    if (card) {
      // its picture in place of a portrait (`DialogCard.picture`)
      const pictures: Record<CardPicture, () => void> = {
        monument: () => this.column(c, x + pad, y + pad, portrait),
        safe: () => drawSafe(c, x + pad, y + pad, portrait, color),
        booth: () => drawBooth(c, x + pad, y + pad, portrait, color),
      };
      pictures[card.picture ?? 'monument']();
      // the monument's name over the text, what it is and where under it
      c.font = `${25 * u}px ${DISPLAY}`;
      this.k.text(c, fit(c, card.title, textW), x + tx, y + 34 * u, `${25 * u}px ${DISPLAY}`, color, 'left', false);
      c.font = `700 ${11 * u}px ${UI}`;
      this.k.text(c, fit(c, card.kind.toUpperCase(), textW), x + tx, y + 54 * u, `700 ${11 * u}px ${UI}`, 'rgba(255,255,255,0.55)', 'left', false);
    } else {
      const talking = d.typing ? 0.5 + 0.5 * Math.sin(this.k.t * 24) : 0;
      drawPortrait(c, ch, x + pad, y + pad, portrait, this.k.t, talking);
      this.k.text(c, ch.name, x + tx, y + 32 * u, `${25 * u}px ${DISPLAY}`, ch.color, 'left', false);
      c.font = `${25 * u}px ${DISPLAY}`;
      const nameW = c.measureText(ch.name).width;
      this.k.text(c, ch.role.toUpperCase(), x + tx + nameW + 12, y + 31 * u, `700 ${10 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'left', false);
    }

    let left = Math.floor(d.shown);
    lines.forEach((l, i) => {
      if (left <= 0) return;
      this.k.text(c, l.slice(0, left), x + tx, y + top + i * lineH, `${size}px ${UI}`, '#f4f4fa', 'left', false);
      left -= l.length + 1;
    });

    if (source && !d.typing) c.font = `italic 600 ${12 * u}px ${UI}`;
    if (source && !d.typing) this.k.text(c, fit(c, source, textW), x + tx, y + top + lines.length * lineH + 4 * u, `italic 600 ${12 * u}px ${UI}`, 'rgba(255,255,255,0.45)', 'left', false);
    const cy0 = y + top + lines.length * lineH + sourceH + 2 * u;
    if (nChoices) {
      const ready = d.awaitingChoice;
      d.choices.forEach((ch2, i) => {
        const ry = cy0 + i * choiceH;
        const rect = { x: x + tx - 6, y: ry, w: textW + 12, h: choiceH - 5 * u };
        if (ready) me.ui.choiceRects.push(rect);
        // a thing to keep that is theirs already is not sold again: it says so in place of its price
        const have = !!ch2.item && me.inventory.full(ch2.item);
        const tone = have ? TONE.decline! : (TONE[ch2.tone] ?? '#ffffff');
        const hover = ready && d.hover === i;
        c.globalAlpha = ready ? 1 : 0.28;
        rr(c, rect.x, rect.y, rect.w, rect.h, 6);
        c.fillStyle = hover ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.045)';
        c.fill();
        c.strokeStyle = hover ? tone : 'rgba(255,255,255,0.1)';
        c.lineWidth = hover ? 1.6 : 1;
        c.stroke();
        // key cap
        rr(c, rect.x + 7, rect.y + 5 * u, 22 * u, rect.h - 10 * u, 4);
        c.fillStyle = tone;
        c.fill();
        this.k.text(c, String(i + 1), rect.x + 7 + 11 * u, rect.y + rect.h / 2 + 4.5 * u, `800 ${12 * u}px ${MONO}`, '#0a0916', 'center', false);
        this.k.text(c, ch2.label, rect.x + 38 * u, rect.y + rect.h / 2 + 5 * u, `600 ${14.5 * u}px ${UI}`, have ? 'rgba(220,220,230,0.5)' : hover ? '#ffffff' : '#dcdce6', 'left', false);
        if (have) this.k.text(c, ITEM_BY_ID.get(ch2.item!)?.many ? TEXT.shop.most : TEXT.shop.have, rect.x + rect.w - 12 * u, rect.y + rect.h / 2 + 5 * u, `800 ${12.5 * u}px ${MONO}`, CYAN, 'right', false);
        else if (ch2.price) {
          // what it costs, red when the money is short
          const price = priceToday(ch2, me.g.clock.day);
          const afford = me.player.cash >= price;
          this.k.text(c, price < ch2.price ? TEXT.shop.offer(TEXT.hud.price(price)) : TEXT.hud.price(price), rect.x + rect.w - 12 * u, rect.y + rect.h / 2 + 5 * u, `800 ${14.5 * u}px ${MONO}`, afford ? '#7ee081' : '#ff4d5e', 'right', false);
        }
        c.globalAlpha = 1;
      });
    } else if (!d.typing && Math.floor(this.k.t * 2.5) % 2 === 0) {
      this.k.text(c, this.k.touch ? TEXT.hud.dialogNextTouch : TEXT.hud.dialogNextKey, x + pw - pad, y + ph - 12 * u, `700 ${11 * u}px ${MONO}`, color, 'right', false);
    }
  }

  /** A card's picture in place of a portrait: the red column over a monument on its plinth. */
  private column(c: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    rr(c, x, y, size, size, 10);
    c.fillStyle = 'rgba(255,90,102,0.08)';
    c.fill();
    const mid = x + size / 2,
      foot = y + size * 0.84;
    const glow = c.createLinearGradient(0, y + size * 0.08, 0, foot);
    glow.addColorStop(0, 'rgba(255,42,58,0)');
    glow.addColorStop(1, 'rgba(255,42,58,0.75)');
    c.fillStyle = glow;
    c.fillRect(mid - size * 0.07, y + size * 0.08, size * 0.14, foot - y - size * 0.08);
    // the plinth and the bust on it
    c.fillStyle = '#e9e4dc';
    c.fillRect(mid - size * 0.2, foot - size * 0.2, size * 0.4, size * 0.2);
    c.fillRect(mid - size * 0.26, foot - size * 0.03, size * 0.52, size * 0.05);
    c.beginPath();
    c.arc(mid, foot - size * 0.32, size * 0.085, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(mid - size * 0.15, foot - size * 0.2);
    c.quadraticCurveTo(mid, foot - size * 0.3, mid + size * 0.15, foot - size * 0.2);
    c.fill();
  }
}
