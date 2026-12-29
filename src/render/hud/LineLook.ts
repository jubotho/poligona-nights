import { M, Rng, TAU, clamp01, dist, hash32 } from '../../core/math';
import type { AABB } from '../../core/math';
import { BOOTH, LINE_LOOK } from '../../data/booths';
import { TEXT } from '../../data/text';
import type { Booth } from '../../entities/Entity';
import { lineLevels } from '../../game/Line';
import type { Slot } from '../../game/Slot';
import type { MapLayer } from './MapLayer';
import { MONO } from './kit';
import type { HudKit } from './kit';

/** A column of letters as it falls: which of the drawn ones, how fast (cells a second), where in its fall it began, and how thick the rain must be for it to fall (0..1). */
interface Column {
  strip: number;
  speed: number;
  phase: number;
  rank: number;
}

/** How many columns of letters are drawn ahead (each falls in many places) and how many letters long one is. */
const STRIPS = 12;
const TAIL = 18;
/** Metres of streets kept behind the booth the flight leaves. */
const BEHIND = 40;
/** The nearest metres of street the flight shows, at the bottom of the screen. */
const NEAR = 55;
/** Where the flight's horizon is, down the screen (0..1), and the height of a band of ground drawn at once (px). */
const HORIZON = 0.4;
const BAND = 3;
/** From when on the line's clock the flight's streets are drawn ahead, while the rain still covers the frame it takes (s). */
const AHEAD_OF_FLIGHT = 1;

/** A number in 0..1 for a whole number, the same each time. */
const rnd = (n: number): number => (hash32(n) % 4096) / 4096;

/**
 * How a jump down the line looks (game/Line.ts, `Line.look`; the times and sizes are `LINE_LOOK`):
 * green letters of our own alphabet fall over the picture, the player is taken apart into
 * them, then the whole screen is a flight low over the real streets between the two booths,
 * drawn as wire, and a flash as they come out. Only drawn: the game goes on under it.
 */
export class LineLook {
  private strips: HTMLCanvasElement[] = [];
  private cols: Column[] = [];
  /** What the letters were drawn for: the screen's width and the size of its text. */
  private drawnFor = '';
  private cw = 0;
  private ch = 0;
  /** The streets from one booth to the other, drawn once for a jump: the way runs up the picture, `scale` pixels to a metre. */
  private way: { key: string; canvas: HTMLCanvasElement; scale: number; metres: number } | null = null;
  /** Which letters fall where: the view's own, the same on every page. */
  private readonly rng = new Rng(1977);

  constructor(
    private readonly k: HudKit,
    private readonly map: MapLayer,
  ) {}

  /** The letters, drawn once for a screen: each column a tail of them, the brightest at its lower end. */
  private letters(w: number): void {
    const u = this.k.u;
    const key = `${Math.round(w)}|${u.toFixed(2)}`;
    if (key === this.drawnFor) return;
    this.drawnFor = key;
    const rng = this.rng;
    const cw = (this.cw = Math.round(15 * u)),
      ch = (this.ch = Math.round(19 * u));
    const glyphs = LINE_LOOK.glyphs;
    this.strips = [];
    for (let i = 0; i < STRIPS; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = cw * 2;
      canvas.height = TAIL * ch * 2;
      const c = canvas.getContext('2d')!;
      c.scale(2, 2);
      c.font = `700 ${Math.round(ch * 0.86)}px ${MONO}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let r = 0; r < TAIL; r++) {
        const head = r === TAIL - 1;
        c.globalAlpha = head ? 1 : Math.pow((r + 1) / TAIL, 1.7) * 0.9;
        c.fillStyle = head ? '#eafff1' : r >= TAIL - 3 ? '#8dffbb' : BOOTH.green;
        c.fillText(glyphs[rng.int(0, glyphs.length - 1)]!, cw / 2, r * ch + ch / 2);
      }
      this.strips.push(canvas);
    }
    this.cols = [];
    for (let x = 0; x < w; x += cw) this.cols.push({ strip: rng.int(0, STRIPS - 1), speed: rng.range(9, 24), phase: rng.next(), rank: rng.next() });
  }

  /** The rain over a part of the screen: as thick as `rain` (0..1). */
  private rain(c: CanvasRenderingContext2D, w: number, h: number, rain: number, alpha: number): void {
    const { cw, ch } = this;
    const tail = TAIL * ch;
    const span = Math.ceil(h / ch) + TAIL;
    c.globalAlpha = alpha;
    this.cols.forEach((col, i) => {
      if (col.rank >= rain) return;
      // by whole cells: a letter stands where it is while the column's bright end passes down
      const head = Math.floor((this.k.t * col.speed + col.phase * span) % span);
      c.drawImage(this.strips[col.strip]!, i * cw, head * ch - tail, cw, tail);
    });
    c.globalAlpha = 1;
  }

  /** Under the HUD: the picture going green, the rain, and the player as letters that scatter (or gather). */
  under(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const look = me.line.look;
    if (!look) {
      // the next jump draws its streets anew (more of the city may be held by then)
      if (this.way) this.way.key = '';
      return;
    }
    const lv = lineLevels(look);
    if (lv.flying || lv.rain <= 0.001) return;
    this.letters(w);
    if (look.t >= AHEAD_OF_FLIGHT && look.drop < 0 && look.out < 0) this.ways(me);
    c.save();
    c.fillStyle = `rgba(0,20,9,${0.42 * lv.rain})`;
    c.fillRect(0, 0, w, h);
    this.rain(c, w, h, lv.rain * (0.55 + 0.45 * lv.apart), 0.35 + 0.5 * lv.rain);
    if (lv.apart > 0) this.body(c, me, lv.apart);
    c.restore();
  }

  /** The player where they stand on the screen, as letters: all of them at first, then rising and thinning away. */
  private body(c: CanvasRenderingContext2D, me: Slot, apart: number): void {
    const p = me.player;
    const feet = me.camera.worldToScreen(p.x, p.y, 0),
      top = me.camera.worldToScreen(p.x, p.y, 1.85);
    const tall = feet.y - top.y;
    // (through their own eyes there is no body on the screen)
    if (!(tall > 24 * this.k.u) || tall > 4000) return;
    // (never more letters than a body some thirty high takes, however near the camera is)
    const grow = Math.max(0.8, tall / (30 * this.ch));
    const cw = this.cw * grow,
      ch = this.ch * grow;
    const wide = tall * 0.13;
    const glyphs = LINE_LOOK.glyphs;
    const tick = Math.floor(this.k.t * 11);
    const there = clamp01(apart * 3.5);
    const gone = clamp01((apart - 0.4) / 0.6);
    c.font = `700 ${Math.round(ch * 0.9)}px ${MONO}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let r = 0, y = top.y; y < feet.y; r++, y += ch) {
      // a body's width down its height: head, shoulders, legs
      const v = (y - top.y) / tall;
      const half = wide * (v < 0.14 ? 0.55 : v < 0.5 ? 1.15 : 0.8);
      for (let q = 0, x = feet.x - half; x <= feet.x + half; q++, x += cw) {
        const id = r * 31 + q;
        const a = rnd(id * 3 + 1),
          b = rnd(id * 7 + 2);
        const alpha = there * (1 - gone * (0.4 + 0.6 * a)) * (1 - gone * gone);
        if (alpha <= 0.02) continue;
        c.globalAlpha = alpha;
        c.fillStyle = b > 0.82 ? '#eafff1' : BOOTH.green;
        c.fillText(glyphs[(hash32(id * 13 + (b > 0.5 ? tick : tick >> 2)) >>> 0) % glyphs.length]!, x + (b - 0.5) * gone * tall * 0.7, y - gone * gone * (0.25 + a) * tall * 1.3);
      }
    }
    c.globalAlpha = 1;
  }

  /** The streets between two booths, drawn once as wire along a strip that runs up from the first to the second. */
  private strip(from: Booth, to: Booth): NonNullable<LineLook['way']> {
    const key = `${from.id}>${to.id}`;
    if (this.way?.key === key) return this.way;
    const L = LINE_LOOK;
    const metres = dist(from.x, from.y, to.x, to.y) / M;
    const long = BEHIND + metres + L.ahead;
    const scale = Math.min(L.scale, L.most / long);
    const canvas = this.way?.canvas ?? document.createElement('canvas');
    canvas.width = Math.ceil(L.wide * scale);
    canvas.height = Math.ceil(long * scale);
    const c = canvas.getContext('2d')!;
    const ux = (to.x - from.x) / (metres * M || 1),
      uy = (to.y - from.y) / (metres * M || 1);
    // the world turned so that the way points up the strip, the first booth near its lower end
    c.translate(canvas.width / 2, canvas.height - BEHIND * scale);
    c.scale(scale / M, scale / M);
    c.rotate(-Math.PI / 2 - Math.atan2(uy, ux));
    c.translate(-from.x, -from.y);
    const half = (L.wide / 2) * M;
    const ends = [-BEHIND * M, (metres + L.ahead) * M];
    const xs = ends.flatMap((d) => [from.x + ux * d - uy * half, from.x + ux * d + uy * half]),
      ys = ends.flatMap((d) => [from.y + uy * d + ux * half, from.y + uy * d - ux * half]);
    const view: AABB = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    // each street twice: a wide faint light, a thin bright wire in it
    // (only what lies beside the way, as far out as the strip is wide: the view is a box along the axes)
    const beside = (b: AABB): boolean => {
      const round = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2;
      return Math.abs(((b.minX + b.maxX) / 2 - from.x) * -uy + ((b.minY + b.maxY) / 2 - from.y) * ux) < half + round;
    };
    this.map.wire(c, view, scale / M, 'rgba(61,255,138,0.2)', 5, beside, 'rgba(61,255,138,0.5)');
    this.map.wire(c, view, scale / M, '#7dffb0', 1.3, beside);
    // the line itself, straight down the middle, and the booth it ends at
    c.strokeStyle = 'rgba(234,255,241,0.55)';
    c.lineWidth = (1.5 * M) / scale;
    c.setLineDash([(14 * M) / scale, (10 * M) / scale]);
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.lineTo(to.x, to.y);
    c.stroke();
    c.setLineDash([]);
    for (const r of [7, 13, 20]) {
      c.beginPath();
      c.arc(to.x, to.y, r * M, 0, TAU);
      c.stroke();
    }
    return (this.way = { key, canvas, scale, metres });
  }

  /** The streets of the jump this player is on, drawn if they are not yet. */
  private ways(me: Slot): NonNullable<LineLook['way']> | null {
    const from = me.g.booths.find((b) => b.id === me.line.look?.from),
      to = me.g.booths.find((b) => b.id === me.line.look?.to);
    return from && to ? this.strip(from, to) : null;
  }

  /**
   * Over the picture and the HUD's panels (what must stay in sight is drawn after it: a card, the
   * arrest, a phone's buttons): the flight between the booths, and the flash of coming out.
   * True while the screen is the flight.
   */
  over(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): boolean {
    const look = me.line.look;
    if (!look) return false;
    const lv = lineLevels(look);
    if (lv.flying) this.flight(c, me, w, h, look.t - LINE_LOOK.flight, lv.along);
    if (lv.flash > 0) {
      c.fillStyle = `rgba(214,255,228,${lv.flash * 0.9})`;
      c.fillRect(0, 0, w, h);
    }
    return lv.flying;
  }

  private flight(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, since: number, along: number): void {
    const from = me.g.booths.find((b) => b.id === me.line.look!.from),
      to = me.g.booths.find((b) => b.id === me.line.look!.to);
    const way = this.ways(me);
    if (!from || !to || !way) return;
    const L = LINE_LOOK;
    const u = this.k.u;
    this.letters(w);
    const fade = clamp01(since / 0.3);
    const yh = Math.round(h * HORIZON);
    c.save();
    // night over a city of light
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, `rgba(0,6,3,${fade})`);
    sky.addColorStop(HORIZON, `rgba(2,30,14,${fade})`);
    sky.addColorStop(1, `rgba(0,9,4,${fade})`);
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    // the ground: bands from the horizon down, each a slice of the strip as far ahead as that band looks
    const at = BEHIND + along * way.metres;
    const cx = way.canvas.width / 2;
    c.globalCompositeOperation = 'lighter';
    const far = (y: number): number => (NEAR * (h - yh)) / (y - yh);
    for (let y = yh + Math.ceil((NEAR * (h - yh)) / L.ahead); y < h; y += BAND) {
      const d = far(y),
        d1 = far(y + BAND);
      const half = ((L.wide / 2) * d) / L.ahead;
      const sy = way.canvas.height - (at + d) * way.scale;
      const sh = Math.max(1, (d - d1) * way.scale);
      if (sy < 0) continue;
      c.globalAlpha = fade * clamp01(1.25 - d / L.ahead) * clamp01((h - y) / (h * 0.1) + 0.35);
      c.drawImage(way.canvas, cx - half * way.scale, sy, half * 2 * way.scale, sh, 0, y, w, BAND);
    }
    // where it goes: a light on the horizon that grows
    const glow = c.createRadialGradient(w / 2, yh, 0, w / 2, yh, w * (0.08 + along * 0.5));
    glow.addColorStop(0, `rgba(220,255,232,${0.5 + along * 0.5})`);
    glow.addColorStop(0.25, `rgba(61,255,138,${0.35 + along * 0.25})`);
    glow.addColorStop(1, 'rgba(61,255,138,0)');
    c.globalAlpha = fade;
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'source-over';
    // the rain over the sky
    c.beginPath();
    c.rect(0, 0, w, yh);
    c.clip();
    this.rain(c, w, yh, 0.75, 0.5 * fade);
    c.restore();
    // from where to where, and how far is left
    const km = ((1 - along) * way.metres) / 1000;
    this.k.text(c, TEXT.line.flying(from.name, to.name).toUpperCase(), w / 2, h - 58 * u - this.k.inset.b, `700 ${15 * u}px ${MONO}`, `rgba(141,255,187,${fade})`, 'center', false);
    this.k.text(c, TEXT.line.left(km.toFixed(1).replace('.', ',')), w / 2, h - 34 * u - this.k.inset.b, `700 ${22 * u}px ${MONO}`, `rgba(234,255,241,${fade})`, 'center', false);
  }
}
