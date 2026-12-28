import { TEXT } from '../../data/text';
import { getCharacter } from '../../data/characters';
import type { DialogChoice, DialogNode } from '../../data/dialogs';
import { ITEM_BY_ID } from '../../data/items';
import { VEHICLE_BY_ID } from '../../data/vehicles';
import { clamp } from '../../core/math';
import { priceToday } from '../../systems/offers';
import type { Slot } from '../../game/Slot';
import type { Rect } from '../../game/types';
import { drawPortrait } from '../PortraitRenderer';
import { AMBER, CYAN, DISPLAY, GREEN, MONO, TONE, UI, fit, rr } from './kit';
import type { HudKit } from './kit';
import { drawCarIcon, drawItemIcon } from './itemIcons';

/** The sheet and a thing on it (×u): how wide at most, a thing no narrower and no taller than this, and no lower than a finger. */
const SHEET = { width: 1080, cell: 178, tall: 74, finger: 44, gap: 7, head: 74, tab: 34, foot: 24 };

/**
 * A shop's shelf (`DialogNode.shelf`, built by `systems/shopDialog.ts`): the seller and their words
 * on top, under them everything there is to buy, each a card a finger can press, with its price
 * and how many of it are in the bag. The view only: a press is the choice of that number.
 */
export class ShopShelf {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, node: DialogNode, w: number, h: number): void {
    const k = this.k,
      u = k.u;
    const d = me.dialog;
    const goods = d.choices.filter((o) => o.price);
    const counters = d.choices.filter((o) => !o.price && o.tone === 'ask');
    const pad = 14 * u,
      gap = SHEET.gap * u;
    const pw = Math.min(SHEET.width * u, w - 20 - k.inset.l - k.inset.r);
    const inner = pw - pad * 2;
    const tabH = counters.length ? Math.max(SHEET.tab * u, k.touch ? 38 : 0) : 0;
    const around = pad * 2 + SHEET.head * u + (tabH ? tabH + gap : 0) + SHEET.foot * u;
    const room = h - 16 - k.inset.t - k.inset.b - around;
    // as many across as fit, more where the screen is too low for that many rows
    const least = (k.touch ? SHEET.finger : 40 * u) + gap;
    let cols = clamp(Math.floor((inner + gap) / (SHEET.cell * u + gap)), 2, 6);
    while (cols < 8 && Math.ceil(goods.length / cols) * least > room) cols++;
    const rows = Math.ceil(goods.length / cols);
    const ch = Math.min(SHEET.tall * u, room / rows - gap);
    const cw = (inner - gap * (cols - 1)) / cols;
    const ph = around + rows * (ch + gap);
    const x = k.inset.l + (w - k.inset.l - k.inset.r - pw) / 2,
      y = h - k.inset.b - ph - 8;
    me.ui.dialogRect = { x, y, w: pw, h: ph };

    c.fillStyle = 'rgba(5,4,14,0.42)';
    c.fillRect(0, 0, w, h);
    const seller = getCharacter(node.speaker);
    k.panel(c, x, y, pw, ph, seller.color, 12);

    // who sells, what they say, the money there is
    const face = (SHEET.head - 8) * u;
    drawPortrait(c, seller, x + pad, y + pad, face, k.t, 0);
    const tx = x + pad + face + 12 * u;
    const bye: Rect = { x: x + pw - pad - 128 * u, y: y + pad, w: 128 * u, h: Math.max(34 * u, k.touch ? 40 : 0) };
    const cash = TEXT.hud.price(Math.round(me.player.cash));
    c.font = `800 ${22 * u}px ${MONO}`;
    const cashW = c.measureText(cash).width;
    k.text(c, cash, bye.x - 14 * u, y + pad + 25 * u, c.font, GREEN, 'right', false);
    c.font = `${22 * u}px ${DISPLAY}`;
    k.text(c, fit(c, seller.name, bye.x - 28 * u - cashW - tx), tx, y + pad + 22 * u, c.font, seller.color, 'left', false);
    c.font = `${14 * u}px ${UI}`;
    const wordsW = bye.x - 14 * u - tx;
    const words = k.wrap(c, node.text, wordsW);
    words.slice(0, 2).forEach((line, i) => k.text(c, i === 1 && words.length > 2 ? fit(c, `${line} ${words[2]}`, wordsW) : line, tx, y + pad + (43 + i * 18) * u, c.font, '#f4f4fa', 'left', false));

    // every choice has its place, in the order they are numbered
    const top = y + pad + SHEET.head * u + (tabH ? tabH + gap : 0);
    const tabW = Math.min(170 * u, (inner - gap * (counters.length - 1)) / Math.max(1, counters.length));
    let good = 0,
      tab = 0;
    d.choices.forEach((o, i) => {
      const hover = d.hover === i;
      let rect = bye;
      if (o.price) {
        rect = { x: x + pad + (good % cols) * (cw + gap), y: top + Math.floor(good / cols) * (ch + gap), w: cw, h: ch };
        this.thing(c, me, o, rect, hover, good < 9 && !k.touch ? good + 1 : 0);
        good++;
      } else if (o.tone === 'ask') {
        rect = { x: x + pad + tab * (tabW + gap), y: y + pad + SHEET.head * u, w: tabW, h: tabH };
        this.button(c, o.label, rect, hover, TONE.ask!, !!o.here);
        tab++;
      } else this.button(c, o.label, rect, hover, TONE.decline!, false);
      me.ui.choiceRects.push(rect);
    });
    k.text(c, TEXT.shop.how(k.touch), x + pw / 2, y + ph - pad * 0.7, `600 ${11.5 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'center', false);
  }

  private button(c: CanvasRenderingContext2D, label: string, r: Rect, hover: boolean, color: string, on: boolean): void {
    const u = this.k.u;
    rr(c, r.x, r.y, r.w, r.h, 7 * u);
    c.fillStyle = on ? color : hover ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.08)';
    c.fill();
    c.strokeStyle = on || hover ? color : 'rgba(255,255,255,0.22)';
    c.lineWidth = 1.2;
    c.stroke();
    c.font = `700 ${14 * u}px ${UI}`;
    this.k.text(c, fit(c, label, r.w - 10 * u), r.x + r.w / 2, r.y + r.h / 2 + 5 * u, c.font, on ? '#0a0916' : '#ffffff', 'center', false);
  }

  /** A thing on the shelf: its picture, name and use, the price, how many they have. */
  private thing(c: CanvasRenderingContext2D, me: Slot, o: DialogChoice, r: Rect, hover: boolean, key: number): void {
    const k = this.k;
    const item = o.item ? ITEM_BY_ID.get(o.item) : undefined;
    const have = item ? me.inventory.count(item.id) : 0;
    const full = !!item && me.inventory.full(item.id);
    const price = priceToday(o, me.g.clock.day);
    const promo = price < o.price!;
    const u = Math.min(k.u, r.h / 62);
    const pad = 7 * u;
    rr(c, r.x, r.y, r.w, r.h, 8 * u);
    c.fillStyle = hover && !full ? 'rgba(255,255,255,0.17)' : promo ? 'rgba(255,194,51,0.13)' : 'rgba(255,255,255,0.07)';
    c.fill();
    c.strokeStyle = hover && !full ? GREEN : promo ? AMBER : 'rgba(255,255,255,0.16)';
    c.lineWidth = hover ? 1.8 : 1.2;
    c.stroke();

    const buys = o.effects?.find((e) => e.do === 'giveVehicle');
    const car = buys?.do === 'giveVehicle' ? VEHICLE_BY_ID[buys.vehicle] : undefined;
    const s = Math.min(r.h - pad * 2, 50 * u);
    let tx = r.x + pad + 2 * u;
    c.globalAlpha = full ? 0.45 : 1;
    if (item || car) {
      const iy = r.y + (r.h - s) / 2;
      if (item) drawItemIcon(c, item.icon, r.x + pad, iy, s);
      else drawCarIcon(c, buys?.do === 'giveVehicle' && buys.color ? buys.color : car!.colors[0]!, r.x + pad, iy, s);
      tx = r.x + pad + s + 7 * u;
    }
    const right = r.x + r.w - pad;
    const tw = right - tx;
    // the name (two lines where there is no use to tell), then what it does
    // (a long name in smaller letters, clear of its number)
    const nameW = tw - (key ? 11 * u : 0);
    c.font = `700 ${13.5 * u}px ${UI}`;
    c.font = `700 ${13.5 * u * clamp(o.note ? nameW / c.measureText(o.label).width : 1, 0.78, 1)}px ${UI}`;
    const name = k.wrap(c, o.label, nameW);
    const lines = o.note ? 1 : 2;
    name.slice(0, lines).forEach((line, i) => k.text(c, i === lines - 1 && name.length > lines ? fit(c, `${line} ${name[lines]}`, nameW) : line, tx, r.y + pad + (12 + i * 15) * u, c.font, '#ffffff', 'left', false));
    if (o.note) {
      c.font = `${11.5 * u}px ${UI}`;
      k.text(c, fit(c, o.note, tw), tx, r.y + pad + 27 * u, c.font, 'rgba(255,255,255,0.66)', 'left', false);
    }
    // at the foot the price, red when the money is short, and how many are in the bag
    const by = r.y + r.h - pad - 1 * u;
    const says = full ? (item!.many ? TEXT.shop.most : TEXT.shop.have) : promo ? TEXT.shop.offer(TEXT.hud.price(price)) : TEXT.hud.price(price);
    k.text(c, says, tx, by, `800 ${13.5 * u}px ${MONO}`, full ? CYAN : me.player.cash < price ? '#ff4d5e' : promo ? AMBER : GREEN, 'left', false);
    c.globalAlpha = 1;
    if (item?.many && have) k.text(c, TEXT.inventory.count(have), right, by, `800 ${14.5 * u}px ${MONO}`, AMBER, 'right', false);
    if (key) k.text(c, String(key), right, r.y + pad + 9 * u, `700 ${10 * u}px ${MONO}`, 'rgba(255,255,255,0.4)', 'right', false);
  }
}
