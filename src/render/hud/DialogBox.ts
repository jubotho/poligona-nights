import { TEXT } from '../../data/text';
import { getCharacter } from '../../data/characters';
import { drawPortrait } from '../PortraitRenderer';
import type { Slot } from '../../game/Slot';
import { DISPLAY, UI, MONO, TONE, rr } from './kit';
import { drawPlacePhoto } from './placePhoto';
import type { HudKit } from './kit';

/** The conversation box with portraits, typewriter text and choices. */
export class DialogBox {
  constructor(
    private readonly k: HudKit,
  ) {}

  dialog(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const d = me.dialog;
    const node = d.node;
    if (!node) return;
    const u = this.k.u;
    const ch = getCharacter(node.speaker);
    const pw = Math.min(900 * u, w - 32);
    const portrait = 150 * u;
    const pad = 18 * u;
    const tx = portrait + pad * 2;
    const textW = pw - tx - pad;
    c.font = `${17 * u}px ${UI}`;
    const lines = this.k.wrap(c, node.text, textW);
    const lineH = 24 * u,
      choiceH = 34 * u;
    const nChoices = d.choices.length;
    const ph = Math.max(portrait + pad * 2, 62 * u + lines.length * lineH + (nChoices ? nChoices * choiceH + 14 * u : 26 * u) + pad);
    const x = w / 2 - pw / 2,
      y = h - ph - 18;
    me.ui.dialogRect = { x, y, w: pw, h: ph };

    // letterbox the world a little: this is a conversation
    c.fillStyle = 'rgba(5,4,14,0.42)';
    c.fillRect(0, 0, w, h);
    rr(c, x + 5, y + 6, pw, ph, 12);
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fill();
    this.k.panel(c, x, y, pw, ph, ch.color, 12);
    if (node.photo) drawPlacePhoto(this.k, c, node.photo, x + pw, y);
    // pager chrome
    c.fillStyle = ch.color;
    c.fillRect(x + 14, y, 46 * u, 3);
    this.k.text(c, TEXT.hud.pager, x + pw - pad, y + 20 * u, `700 ${9.5 * u}px ${MONO}`, 'rgba(255,255,255,0.35)', 'right', false);

    const talking = d.typing ? 0.5 + 0.5 * Math.sin(this.k.t * 24) : 0;
    drawPortrait(c, ch, x + pad, y + pad, portrait, this.k.t, talking);
    this.k.text(c, ch.name, x + tx, y + 32 * u, `${25 * u}px ${DISPLAY}`, ch.color, 'left', false);
    c.font = `${25 * u}px ${DISPLAY}`;
    const nameW = c.measureText(ch.name).width;
    this.k.text(c, ch.role.toUpperCase(), x + tx + nameW + 12, y + 31 * u, `700 ${10 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'left', false);

    let left = Math.floor(d.shown);
    lines.forEach((l, i) => {
      if (left <= 0) return;
      this.k.text(c, l.slice(0, left), x + tx, y + 62 * u + i * lineH, `${17 * u}px ${UI}`, '#f4f4fa', 'left', false);
      left -= l.length + 1;
    });

    const cy0 = y + 62 * u + lines.length * lineH + 2 * u;
    if (nChoices) {
      const ready = d.awaitingChoice;
      d.choices.forEach((ch2, i) => {
        const ry = cy0 + i * choiceH;
        const rect = { x: x + tx - 6, y: ry, w: textW + 12, h: choiceH - 5 * u };
        if (ready) me.ui.choiceRects.push(rect);
        const tone = TONE[ch2.tone] ?? '#ffffff';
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
        this.k.text(c, ch2.label, rect.x + 38 * u, rect.y + rect.h / 2 + 5 * u, `600 ${14.5 * u}px ${UI}`, hover ? '#ffffff' : '#dcdce6', 'left', false);
        if (ch2.price) {
          // what it costs, red when the money is short
          const afford = me.player.cash >= ch2.price;
          this.k.text(c, TEXT.hud.price(ch2.price), rect.x + rect.w - 12 * u, rect.y + rect.h / 2 + 5 * u, `800 ${14.5 * u}px ${MONO}`, afford ? '#7ee081' : '#ff4d5e', 'right', false);
        }
        c.globalAlpha = 1;
      });
    } else if (!d.typing && Math.floor(this.k.t * 2.5) % 2 === 0) {
      this.k.text(c, this.k.touch ? TEXT.hud.dialogNextTouch : TEXT.hud.dialogNextKey, x + pw - pad, y + ph - 12 * u, `700 ${11 * u}px ${MONO}`, ch.color, 'right', false);
    }
  }
}
