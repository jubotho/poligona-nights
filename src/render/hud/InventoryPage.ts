import { VEHICLES } from '../../data/vehicles';
import { M, dist } from '../../core/math';
import { getCharacter } from '../../data/characters';
import { GARMENT_BY_ID } from '../../data/clothes';
import { INVENTORY_TABS, ITEMS } from '../../data/items';
import type { ItemDef, ItemKind } from '../../data/items';
import { SHOPS } from '../../data/shops';
import { TEXT } from '../../data/text';
import { VEHICLE_BY_ID } from '../../data/vehicles';
import { CAR_CHOICE, COLOUR_CHOICE, ITEM_CHOICE } from '../../game/PausePage';
import type { Slot } from '../../game/Slot';
import { drawCarIcon, drawItemIcon } from './itemIcons';
import { AMBER, CYAN, DISPLAY, GREEN, MONO, PINK, UI, fit, rr } from './kit';
import type { HudKit } from './kit';

/** Sizes before the HUD's scale (and before shrinking to fit a small screen). */
const TOP = 58;
const TAB_H = 36;
const CARD_H = 104;
const CARD_W = 250;
const GAP = 10;
const FOOT = 62;
const WIDTH = 900;
/** Rows of cards on a page at most: the buttons under them stay where they are from tab to tab. */
const ROWS = 3;
/** A finger's button is never lower than this (px), nor a card it presses. */
const FINGER = 44;
const FINGER_CARD = 72;

/** What a card says at its foot: in a filled plate when it is on (in hand, the GPS leading), else as words. */
interface Mark {
  text: string;
  color: string;
  on?: boolean;
  big?: boolean;
}

interface Card {
  name: string;
  blurb: string;
  mark: Mark;
  /** Theirs: drawn bright (what is not theirs yet is dimmed). */
  mine: boolean;
  /** Pressing it does this (`PausePage.choose`); none: it is no button. */
  choice?: string;
  icon: (c: CanvasRenderingContext2D, x: number, y: number, s: number) => void;
  /** Its picture is a button of its own: the colours it comes in, the one it is in, and what a press does. */
  colours?: { all: readonly string[]; now: string; choice: string };
}

/** A colour of the kit (`#rrggbb`) at so much of its strength. */
function tint(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Who sells each thing, or where: by the item's id, from the shops' counters. */
function sellers(): Map<string, string> {
  const by = new Map<string, string>();
  for (const shop of SHOPS) for (const it of shop.items) if (it.action.do === 'giveItem' && !by.has(it.action.id)) by.set(it.action.id, shop.where ?? TEXT.inventory.at(getCharacter(shop.seller).name));
  for (const v of VEHICLES) if (v.vendor) by.set(v.vendor.food, TEXT.vendor.at(v.name));
  return by;
}

/**
 * The inventory over the pause screen (pause → ИНВЕНТАР, I, a phone's bag): what the player
 * has and keeps. A tab for each kind of item (`INVENTORY_TABS`), then the cars they bought;
 * each thing a card a finger can press, theirs first and bright, what they have not got yet
 * dimmed with its price and who sells it. A card of a thrower takes it in hand, one of a piece of clothing puts it on or off (its picture: the next colour), a card of a
 * car puts the GPS's point on it. The view only: its buttons' choices go to `slot.page`.
 */
export class InventoryPage {
  private readonly sellers = sellers();

  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k;
    const page = me.page;
    c.fillStyle = 'rgba(6,5,16,0.9)';
    c.fillRect(0, 0, w, h);
    const left = 20 + k.inset.l,
      right = w - 20 - k.inset.r;
    const u = Math.min(k.u, (right - left) / (CARD_W * 2 + GAP), (h - 20 - k.inset.t - k.inset.b) / (TOP + TAB_H + CARD_H * 2 + GAP * 3 + FOOT));
    const pw = Math.min(WIDTH * u, right - left);
    const x0 = (left + right) / 2 - pw / 2;
    const y0 = 10 + k.inset.t;

    // the title, and the money there is to spend
    c.font = `${46 * u}px ${DISPLAY}`;
    c.textAlign = 'left';
    for (const [dx, dy, color] of [[-3, 2, CYAN], [3, -2, PINK], [0, 0, '#ffffff']] as const) {
      c.fillStyle = color;
      c.fillText(TEXT.inventory.title, x0 + dx, y0 + 44 * u + dy);
    }
    k.text(c, TEXT.hud.price(Math.round(me.player.cash)), x0 + pw, y0 + 42 * u, `800 ${22 * u}px ${MONO}`, GREEN, 'right', false);

    // the tabs, in as many lines as they need
    const tabH = Math.max(TAB_H * u, k.touch ? FINGER : 0);
    let tx = x0,
      ty = y0 + TOP * u;
    INVENTORY_TABS.forEach((t, i) => {
      const label = this.tabLabel(me, t.id, t.label);
      c.font = `700 ${16 * u}px ${UI}`;
      const tw = Math.max(c.measureText(label).width + 28 * u, 96 * u);
      if (tx + tw > x0 + pw && tx > x0) {
        tx = x0;
        ty += tabH + 6 * u;
      }
      k.button(c, me, `bag_tab_${i}`, label, tx, ty, tw, tabH, i === page.bag);
      tx += tw + 6 * u;
    });

    // the cards of the tab, as many as fit: in rows, a page of them at a time
    const tab = INVENTORY_TABS[page.bag] ?? INVENTORY_TABS[0]!;
    const cards = tab.id === 'cars' ? this.cars(me) : this.items(me, tab.id);
    const gap = GAP * u;
    const top = ty + tabH + gap * 1.4;
    const bh = Math.max(44 * u, k.touch ? FINGER : 0);
    // (a hair more than the width asked: where the width sets the scale, two columns are exactly two)
    const cols = Math.max(1, Math.min(3, Math.floor((pw + gap) / (CARD_W * u + gap) + 0.001)));
    const cw = (pw - gap * (cols - 1)) / cols;
    const ch = Math.max(CARD_H * u, k.touch ? FINGER_CARD : 0);
    const rows = Math.max(1, Math.min(ROWS, Math.floor((h - k.inset.b - 10 - bh - top) / (ch + gap))));
    // the buttons right under the rows, on a screen of any height
    const foot = Math.min(h - k.inset.b - 10 - bh, top + rows * (ch + gap) + gap * 0.6);
    page.rows = rows * cols;
    const first = Math.min(page.first, Math.max(0, Math.ceil(cards.length / page.rows) - 1) * page.rows);
    cards.slice(first, first + page.rows).forEach((card, i) => this.card(c, me, card, x0 + (i % cols) * (cw + gap), top + Math.floor(i / cols) * (ch + gap), cw, ch, u));
    if (!cards.length) k.text(c, TEXT.inventory.noCars, x0 + pw / 2, top + ch * 0.6, `${15 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'center', false);

    // a page back and on, what the cards do, and back
    const pages = Math.max(1, Math.ceil(cards.length / page.rows));
    let hx = x0;
    if (pages > 1) {
      const pb = Math.max(64 * u, k.touch ? FINGER : 0);
      k.button(c, me, 'page_prev', TEXT.achievements.prev, x0, foot, pb, bh, false);
      k.text(c, TEXT.achievements.page(Math.floor(first / page.rows) + 1, pages), x0 + pb + 40 * u, foot + bh / 2 + 6 * u, `700 ${15 * u}px ${MONO}`, '#ffffff', 'center', false);
      k.button(c, me, 'page_next', TEXT.achievements.next, x0 + pb + 80 * u, foot, pb, bh, false);
      hx = x0 + pb * 2 + 96 * u;
    }
    const back = 180 * u;
    c.font = `${13 * u}px ${UI}`;
    k.text(c, fit(c, TEXT.inventory.hint[tab.id](k.touch), x0 + pw - back - 14 * u - hx), hx, foot + bh / 2 + 5 * u, c.font, 'rgba(255,255,255,0.6)', 'left', false);
    k.button(c, me, 'page_back', TEXT.stats.back, x0 + pw - back, foot, back, bh, true);
  }

  /** A tab's name with how many of its things are theirs. */
  private tabLabel(me: Slot, id: ItemKind | 'cars', label: string): string {
    if (id === 'cars') return TEXT.inventory.tab(label, me.garage.snapshot().length, 0);
    const mine = me.inventory.of(id);
    // of what is counted there is no "all": how many they carry
    const counted = ITEMS.some((d) => d.kind === id && d.many);
    return counted ? TEXT.inventory.tab(label, mine.reduce((n, d) => n + me.inventory.count(d.id), 0), 0) : TEXT.inventory.tab(label, mine.length, ITEMS.filter((d) => d.kind === id).length);
  }

  /** The cards of a kind of item: theirs first, then what they have not got yet. */
  private items(me: Slot, kind: ItemKind): Card[] {
    const inv = me.inventory;
    return inv.all(kind).map((d): Card => {
      const n = inv.count(d.id);
      const held = d.kind === 'thrower' && me.arsenal.held === d.id;
      const dressed = d.kind === 'wear' && me.wardrobe.has(d.id);
      const cloth = n > 0 ? GARMENT_BY_ID.get(d.id) : undefined;
      const now = cloth && me.wardrobe.colourOf(d.id)!;
      return {
        name: d.name, blurb: d.blurb, mine: n > 0, mark: this.mark(d, n, held || dressed),
        ...(n > 0 && (d.kind === 'wear' || d.kind === 'food' || (d.kind === 'thrower' && !held)) ? { choice: `${ITEM_CHOICE}${d.id}` } : {}),
        ...(cloth && now ? { colours: { all: cloth.colors, now, choice: `${COLOUR_CHOICE}${d.id}` } } : {}),
        // (in its own colour as the picture has it: brighter than the cloth)
        icon: (c, x, y, s) => drawItemIcon(c, now && now !== cloth?.color ? { ...d.icon, color: now } : d.icon, x, y, s),
      };
    });
  }

  private mark(d: ItemDef, n: number, on: boolean): Mark {
    const t = TEXT.inventory;
    if (n < 1) return { text: d.price > 0 ? t.sold(TEXT.hud.price(d.price), this.sellers.get(d.id) ?? '') : t.prize, color: AMBER };
    if (d.many) return { text: t.count(n), color: AMBER, big: true };
    if (d.kind === 'thrower') return on ? { text: t.held, color: CYAN, on: true } : { text: t.take, color: CYAN };
    return on ? { text: t.worn, color: GREEN, on: true } : { text: t.wear, color: GREEN };
  }

  /** The cards of the cars they bought, where each was left. */
  private cars(me: Slot): Card[] {
    const f = me.focus();
    return me.garage.snapshot().map((car, i): Card => {
      const leads = me.page.leadsTo(car.x, car.y);
      // one they stand by needs no GPS: its card is no button
      const here = me.page.beside(car.x, car.y);
      return {
        name: VEHICLE_BY_ID[car.vehicle]?.name ?? car.vehicle, blurb: TEXT.inventory.away(dist(f.x, f.y, car.x, car.y) / M), mine: true,
        mark: here ? { text: TEXT.inventory.here, color: GREEN } : leads ? { text: TEXT.inventory.gpsOn, color: PINK, on: true } : { text: TEXT.inventory.gps, color: PINK },
        ...(here ? {} : { choice: `${CAR_CHOICE}${i}` }),
        icon: (c, x, y, s) => drawCarIcon(c, car.color, x, y, s),
      };
    });
  }

  /** The colours it comes in, in a row of dots under its picture, the one it is in ringed. */
  private colours(c: CanvasRenderingContext2D, dye: NonNullable<Card['colours']>, cx: number, cy: number, s: number): void {
    const step = Math.min(s * 0.15, (s * 0.92) / dye.all.length);
    dye.all.forEach((color, i) => {
      const at = cx + (i - (dye.all.length - 1) / 2) * step;
      const now = color === dye.now;
      c.beginPath();
      c.arc(at, cy, step * (now ? 0.46 : 0.32), 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
      c.lineWidth = Math.max(1, s * (now ? 0.03 : 0.012));
      c.strokeStyle = now ? '#ffffff' : 'rgba(10,9,22,0.7)';
      c.stroke();
    });
  }

  private card(c: CanvasRenderingContext2D, me: Slot, card: Card, x: number, y: number, w: number, h: number, u: number): void {
    const k = this.k;
    const m = me.input.mouse;
    const pad = 9 * u;
    const s = h - pad * 2;
    const over = (bx: number, by: number, bw: number, bh: number): boolean => m.x >= bx && m.x <= bx + bw && m.y >= by && m.y <= by + bh;
    const dye = card.colours;
    // (the picture's button reaches the card's edges: easier for a finger)
    const overDye = !!dye && over(x, y, s + pad * 1.5, h);
    const hover = !!card.choice && !overDye && over(x, y, w, h);
    const on = !!card.mark.on;
    rr(c, x, y, w, h, 10 * u);
    c.fillStyle = on ? tint(card.mark.color, 0.14) : hover ? 'rgba(255,255,255,0.15)' : card.mine ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)';
    c.fill();
    c.strokeStyle = on ? card.mark.color : card.choice ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.1)';
    c.lineWidth = on ? 2 : 1.2;
    c.stroke();
    // (the first button under a press is the one pressed)
    if (dye) me.ui.buttons.push({ id: dye.choice, rect: { x, y, w: s + pad * 1.5, h } });
    if (card.choice) me.ui.buttons.push({ id: card.choice, rect: { x, y, w, h } });

    // its picture, in a square on the left
    rr(c, x + pad, y + pad, s, s, 8 * u);
    // (lighter under clothes: some are dark)
    c.fillStyle = dye ? `rgba(255,255,255,${overDye ? 0.34 : 0.22})` : 'rgba(10,9,22,0.5)';
    c.fill();
    c.globalAlpha = card.mine ? 1 : 0.35;
    const small = dye ? s * 0.86 : s;
    card.icon(c, x + pad + (s - small) / 2, y + pad - (s - small) * 0.3, small);
    c.globalAlpha = 1;
    if (dye) this.colours(c, dye, x + pad + s / 2, y + pad + s * 0.88, s);

    // its name, what it does (two lines at most), and at the foot what it is to the player
    const tx = x + s + pad * 2;
    const tw = x + w - pad - tx;
    c.font = `700 ${15.5 * u}px ${UI}`;
    k.text(c, fit(c, card.name, tw), tx, y + pad + 15 * u, c.font, card.mine ? '#ffffff' : 'rgba(255,255,255,0.6)', 'left', false);
    c.font = `${12.5 * u}px ${UI}`;
    const lines = k.wrap(c, card.blurb, tw);
    lines.slice(0, 2).forEach((line, i) => k.text(c, i === 1 && lines.length > 2 ? fit(c, `${line} ${lines[2]}`, tw) : line, tx, y + pad + (33 + i * 15.5) * u, c.font, card.mine ? 'rgba(255,255,255,0.68)' : 'rgba(255,255,255,0.42)', 'left', false));

    const mk = card.mark;
    c.font = `800 ${(mk.big ? 19 : 11.5) * u}px ${MONO}`;
    const by = y + h - pad;
    if (mk.on) {
      const mw = c.measureText(mk.text).width + 14 * u,
        mh = 19 * u;
      rr(c, x + w - pad - mw, by - mh, mw, mh, 5 * u);
      c.fillStyle = mk.color;
      c.fill();
      k.text(c, mk.text, x + w - pad - mw / 2, by - 5.5 * u, c.font, '#0a0916', 'center', false);
    } else {
      c.globalAlpha = card.mine ? 1 : 0.75;
      k.text(c, fit(c, mk.text, tw), x + w - pad, by - (mk.big ? 2 : 5) * u, c.font, mk.color, 'right', false);
      c.globalAlpha = 1;
    }
  }
}
