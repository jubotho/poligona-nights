import { openTo } from '../../entities/ownership';
import { CHAINS } from '../../data/chains';
import { PLACE_MARK, PLACE_MARKS } from '../../data/interiors';
import type { PlaceMarkKind } from '../../data/interiors';
import { JOB_MARK } from '../../data/jobs';
import { TEXT } from '../../data/text';
import { M, TAU, dist, polylineLength } from '../../core/math';
import type { AABB, Vec2 } from '../../core/math';
import { getCharacter } from '../../data/characters';
import { PLAYER_MARKS } from '../../data/net';
import { unproject } from '../../world/GeoProjection';
import type { Rect } from '../../game/types';
import type { Slot } from '../../game/Slot';
import type { WorldMap } from '../../world/WorldMap';
import type { MapLayer } from './MapLayer';
import { DISPLAY, UI, MONO, PINK, CYAN, AMBER, GREEN } from './kit';
import type { HudKit } from './kit';

interface StreetLabel {
  name: string;
  x: number;
  y: number;
  angle: number;
  rank: number;
}

/** Metres between two labels of one street's name where the map is drawn from its overview. */
const FAR_LABELS = 2500;

/** From this zoom on the branches of the chains (`data/chains.ts`) have their names on the map. */
const CHAIN_NAMES = 0.07;

/** The full-screen tactical map (Tab): satellite photo, labels, blips, waypoint. */
export class TacticalMap {
  private placed: Rect[] = [];
  private streetLabels: StreetLabel[] = [];
  /** The map's `rev` the labels were made for: they are made again when its cells change. */
  private labelsOf = -1;
  private labelsFar: WorldMap['overview'] = null;

  constructor(
    private readonly k: HudKit,
    private readonly map: MapLayer,
    private readonly world: WorldMap,
  ) {}

  /**
   * One label per street name, on its longest piece: of the streets the map holds now, and,
   * where it holds none, of the main streets of the whole map (its overview), there one
   * label a name every `FAR_LABELS` metres or so (a boulevard crosses the whole city).
   */
  private labels(): StreetLabel[] {
    const world = this.world;
    if (this.labelsOf === world.rev && this.labelsFar === world.overview) return this.streetLabels;
    this.labelsOf = world.rev;
    this.labelsFar = world.overview;
    const best = new Map<string, { len: number; label: StreetLabel }>();
    const take = (key: string, r: { name: string; pts: Vec2[]; rank: number }, length: number): void => {
      let acc = 0,
        mid: StreetLabel | null = null;
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i]!,
          b = r.pts[i + 1]!;
        const l = dist(a.x, a.y, b.x, b.y);
        if (acc + l >= length / 2) {
          const t = l > 0 ? (length / 2 - acc) / l : 0;
          let ang = Math.atan2(b.y - a.y, b.x - a.x);
          if (ang > Math.PI / 2) ang -= Math.PI;
          if (ang < -Math.PI / 2) ang += Math.PI;
          mid = { name: r.name, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: ang, rank: r.rank };
          break;
        }
        acc += l;
      }
      if (!mid || !world.inBounds(mid.x, mid.y)) return;
      const k = key || `${r.name}@${Math.floor(mid.x / (FAR_LABELS * M))},${Math.floor(mid.y / (FAR_LABELS * M))}`;
      const prev = best.get(k);
      if (!prev || length > prev.len) best.set(k, { len: length, label: mid });
    };
    for (const r of world.roads) if (r.name && !r.foot && r.length >= 30 * M) take(r.name, r, r.length);
    for (const r of world.overview?.roads ?? []) {
      if (!r.name || world.holds(r.id)) continue;
      const length = polylineLength(r.pts);
      if (length >= 60 * M) take('', r, length);
    }
    return (this.streetLabels = [...best.values()].map((b) => b.label).sort((a, b) => b.rank - a.rank));
  }

  private label(c: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, color: string, force = false): boolean {
    c.font = font;
    const tw = c.measureText(s).width;
    const r: Rect = { x: x - tw / 2 - 3, y: y - 12, w: tw + 6, h: 16 };
    if (!force) for (const p of this.placed) if (r.x < p.x + p.w && r.x + r.w > p.x && r.y < p.y + p.h && r.y + r.h > p.y) return false;
    this.placed.push(r);
    c.textAlign = 'center';
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(5,8,18,0.9)';
    c.strokeText(s, x, y);
    c.fillStyle = color;
    c.fillText(s, x, y);
    return true;
  }

  /** What each sign is: a column down the right edge, from `top`, as many rows as there is room for. */
  private legend(c: CanvasRenderingContext2D, w: number, h: number, top: number): void {
    const u = this.k.u;
    const L = TEXT.map.legend;
    const dot = (color: string) => (x: number, y: number): void => {
      c.fillStyle = '#05060c';
      c.beginPath();
      c.arc(x, y, 6.5, 0, TAU);
      c.fill();
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, 5, 0, TAU);
      c.fill();
    };
    const diamond = (color: string) => (x: number, y: number): void => {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(x, y - 7);
      c.lineTo(x + 6, y);
      c.lineTo(x, y + 7);
      c.lineTo(x - 6, y);
      c.closePath();
      c.fill();
    };
    const rows: { text: string; draw: (x: number, y: number) => void }[] = [
      { text: L.you, draw: (x, y) => this.arrow(c, x, y, -Math.PI / 2, 0.7) },
      { text: L.objective, draw: diamond(PINK) },
      { text: L.waypoint, draw: dot(CYAN) },
      { text: L.phone, draw: (x, y) => this.k.phoneIcon(c, { x, y, in: true }, false, true, 1) },
      { text: L.job, draw: dot(JOB_MARK.color) },
      { text: L.intel, draw: diamond(AMBER) },
      ...(Object.keys(PLACE_MARKS) as PlaceMarkKind[]).map((mark) => ({ text: PLACE_MARKS[mark].label, draw: (x: number, y: number) => this.k.placeIcon(c, x, y, 1, { mark }) })),
      ...CHAINS.map((ch) => ({ text: ch.label, draw: (x: number, y: number) => this.k.placeIcon(c, x, y, 1, { chain: ch.id }) })),
      { text: L.player, draw: dot(PLAYER_MARKS.color) },
      { text: L.police, draw: dot(Math.floor(this.k.t * 5) % 2 === 0 ? '#ff3b4e' : '#4d8dff') },
    ];
    const row = 22 * u,
      lw = 196 * u;
    // over the scale bar and the map's credits
    const room = h - 64 - this.k.inset.b - top - 30 * u;
    const n = Math.max(0, Math.min(rows.length, Math.floor(room / row)));
    if (!n) return;
    const x0 = w - 20 - this.k.inset.r - lw,
      y0 = top;
    this.k.panel(c, x0, y0, lw, 30 * u + n * row, 'rgba(255,255,255,0.14)');
    this.k.text(c, L.title, x0 + 14, y0 + 20 * u, `700 ${11 * u}px ${UI}`, AMBER, 'left', false);
    for (let i = 0; i < n; i++) {
      const y = y0 + 30 * u + i * row + row / 2;
      rows[i]!.draw(x0 + 26 * u, y);
      this.k.text(c, rows[i]!.text, x0 + 50 * u, y + 4 * u, `600 ${12 * u}px ${UI}`, '#ffffff', 'left', false);
    }
  }

  /** The player's arrow at (x, y), pointing along `heading`. */
  private arrow(c: CanvasRenderingContext2D, x: number, y: number, heading: number, scale: number): void {
    c.save();
    c.translate(x, y);
    c.rotate(heading);
    c.scale(scale, scale);
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#05060c';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(13, 0);
    c.lineTo(-8, 8);
    c.lineTo(-3.5, 0);
    c.lineTo(-8, -8);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  }

  tactical(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const u = this.k.u;
    const ui = me.ui;
    const z = ui.mapZoom;
    const world = this.world;
    c.fillStyle = '#070b16';
    c.fillRect(0, 0, w, h);
    const view: AABB = { minX: ui.mapCx - w / 2 / z, minY: ui.mapCy - h / 2 / z, maxX: ui.mapCx + w / 2 / z, maxY: ui.mapCy + h / 2 / z };
    const sx = (wx: number): number => (wx - ui.mapCx) * z + w / 2;
    const sy = (wy: number): number => (wy - ui.mapCy) * z + h / 2;

    // 100 m survey grid
    c.strokeStyle = 'rgba(80,120,200,0.09)';
    c.lineWidth = 1;
    c.beginPath();
    const step = 100 * M;
    for (let gx = Math.floor(view.minX / step) * step; gx < view.maxX; gx += step) {
      c.moveTo(sx(gx), 0);
      c.lineTo(sx(gx), h);
    }
    for (let gy = Math.floor(view.minY / step) * step; gy < view.maxY; gy += step) {
      c.moveTo(0, sy(gy));
      c.lineTo(w, sy(gy));
    }
    c.stroke();

    c.save();
    c.translate(w / 2, h / 2);
    c.scale(z, z);
    c.translate(-ui.mapCx, -ui.mapCy);
    this.map.draw(c, view, z, true);
    const b = world.bounds;
    c.strokeStyle = 'rgba(40,224,255,0.55)';
    c.lineWidth = 2 / z;
    c.setLineDash([14 / z, 9 / z]);
    c.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    c.setLineDash([]);
    if (me.gps.path.length > 1) {
      c.strokeStyle = PINK;
      c.lineWidth = 4 / z;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.setLineDash([10 / z, 8 / z]);
      c.lineDashOffset = (-this.k.t * 30) / z;
      c.beginPath();
      c.moveTo(me.gps.path[0]!.x, me.gps.path[0]!.y);
      for (let i = 1; i < me.gps.path.length; i++) c.lineTo(me.gps.path[i]!.x, me.gps.path[i]!.y);
      c.stroke();
      c.setLineDash([]);
      c.lineDashOffset = 0;
    }
    c.restore();

    this.placed.length = 0;
    const on = (x: number, y: number): boolean => x > -40 && x < w + 40 && y > -20 && y < h + 20;

    // ---- high-priority markers first so their labels win
    const f = me.focus();
    const heading = me.player.vehicle ? me.player.vehicle.angle : me.player.angle;
    const target = me.quests.marker();
    if (target) {
      const x = sx(target.x),
        y = sy(target.y);
      const t = (this.k.t * 1.1) % 1;
      c.strokeStyle = `rgba(255,46,136,${1 - t})`;
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, y, 8 + t * 26, 0, TAU);
      c.stroke();
      c.fillStyle = PINK;
      c.beginPath();
      c.moveTo(x, y - 10);
      c.lineTo(x + 8, y);
      c.lineTo(x, y + 10);
      c.lineTo(x - 8, y);
      c.closePath();
      c.fill();
      this.label(c, TEXT.gps.objective, x, y - 16, `800 ${12 * u}px ${UI}`, PINK, true);
    }
    if (me.gps.waypoint) {
      const x = sx(me.gps.waypoint.x),
        y = sy(me.gps.waypoint.y);
      c.strokeStyle = CYAN;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x, y - 20);
      c.stroke();
      c.fillStyle = CYAN;
      c.beginPath();
      c.moveTo(x, y - 20);
      c.lineTo(x + 13, y - 15);
      c.lineTo(x, y - 10);
      c.closePath();
      c.fill();
      this.label(c, TEXT.gps.waypoint, x, y + 16, `800 ${11 * u}px ${UI}`, CYAN, true);
    }
    for (const r of me.g.rooms.list) {
      const x = sx(r.outside.x),
        y = sy(r.outside.y);
      if (!on(x, y)) continue;
      // a chain's branches are many: small from far out, named once the streets are
      const small = !!r.def.chain && z < CHAIN_NAMES;
      this.k.placeIcon(c, x, y, small ? 0.7 : 1.5, r.def);
      if (small) continue;
      this.label(c, r.def.label.toUpperCase(), x, y - 17, `800 ${12 * u}px ${UI}`, PLACE_MARK.color, true);
    }
    for (const ph of me.g.payphones) {
      const x = sx(ph.x),
        y = sy(ph.y);
      if (!on(x, y)) continue;
      const q = me.quests.story(ph.questId)!;
      const done = me.quests.completed.has(q.id);
      const unlocked = q.requires.every((r) => me.quests.completed.has(r));
      const ringing = me.interaction.rings.has(ph.id);
      this.k.phoneIcon(c, { x, y, in: true }, ringing, unlocked, 1.4);
      const name = unlocked ? q.title + (done ? ' ✓' : '') : TEXT.map.locked;
      this.label(c, name.toUpperCase(), x, y - 16, `800 ${11.5 * u}px ${UI}`, ringing ? PINK : done ? GREEN : unlocked ? CYAN : '#8088a0', true);
    }
    for (const m of me.intel) {
      const x = sx(m.x),
        y = sy(m.y);
      c.fillStyle = AMBER;
      c.beginPath();
      c.moveTo(x, y - 8);
      c.lineTo(x + 7, y);
      c.lineTo(x, y + 8);
      c.lineTo(x - 7, y);
      c.closePath();
      c.fill();
      this.label(c, m.label.toUpperCase(), x, y - 13, `800 ${11 * u}px ${UI}`, AMBER, true);
    }
    for (const pk of me.g.pickups) {
      if (!pk.active || pk.expiresAt !== Infinity || !openTo(pk, me)) continue;
      const x = sx(pk.x),
        y = sy(pk.y);
      if (!on(x, y)) continue;
      c.fillStyle = '#05060c';
      c.beginPath();
      c.arc(x, y, 5.5, 0, TAU);
      c.fill();
      c.fillStyle = pk.def.color;
      c.beginPath();
      c.arc(x, y, 4, 0, TAU);
      c.fill();
      if (z > 0.1) this.label(c, pk.def.label, x, y - 9, `700 ${10 * u}px ${UI}`, pk.def.color);
    }
    if (me.wanted.level > 0) {
      const blink = Math.floor(this.k.t * 5) % 2 === 0;
      for (const v of me.g.vehicles) {
        if (v.brain?.faction !== 'police' || v.wreck) continue;
        c.fillStyle = blink ? '#ff3b4e' : '#4d8dff';
        c.beginPath();
        c.arc(sx(v.x), sy(v.y), 5, 0, TAU);
        c.fill();
      }
    }
    for (const o of me.gps.players()) {
      const x = sx(o.x),
        y = sy(o.y);
      if (!on(x, y)) continue;
      c.fillStyle = '#05060c';
      c.beginPath();
      c.arc(x, y, 6.5, 0, TAU);
      c.fill();
      c.fillStyle = PLAYER_MARKS.color;
      c.beginPath();
      c.arc(x, y, 5, 0, TAU);
      c.fill();
      this.label(c, o.label, x, y - 11, `800 ${11 * u}px ${UI}`, '#ffffff', true);
    }
    // player
    c.save();
    c.translate(sx(f.x), sy(f.y));
    c.rotate(heading);
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#05060c';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(13, 0);
    c.lineTo(-9, 9);
    c.lineTo(-4, 0);
    c.lineTo(-9, -9);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
    this.label(c, TEXT.map.you, sx(f.x), sy(f.y) + 24, `800 ${11 * u}px ${UI}`, '#ffffff', true);

    // ---- street names along the roads
    for (const s of this.labels()) {
      if (s.rank < 6 && z < 0.075) continue;
      if (s.rank < 5 && z < 0.12) continue;
      // from far off (a city across the screen) only the greater streets are named
      if (s.rank < 7 && z < 0.02) continue;
      if (s.rank < 8 && z < 0.011) continue;
      if (s.rank < 9 && z < 0.0065) continue;
      const x = sx(s.x),
        y = sy(s.y);
      if (!on(x, y)) continue;
      const font = `${s.rank >= 7 ? 700 : 600} ${(s.rank >= 7 ? 13 : 11.5) * u}px ${UI}`;
      c.font = font;
      const tw = c.measureText(s.name).width;
      const r: Rect = { x: x - tw / 2, y: y - 9, w: tw, h: 18 };
      let clash = false;
      for (const p of this.placed) if (r.x < p.x + p.w && r.x + r.w > p.x && r.y < p.y + p.h && r.y + r.h > p.y) clash = true;
      if (clash) continue;
      this.placed.push(r);
      c.save();
      c.translate(x, y);
      c.rotate(s.angle);
      c.textAlign = 'center';
      c.lineWidth = 3.5;
      c.strokeStyle = 'rgba(5,8,18,0.92)';
      c.strokeText(s.name, 0, 4);
      c.fillStyle = s.rank >= 8 ? '#ffd79a' : s.rank >= 6 ? '#d6e0ff' : '#9fb0d8';
      c.fillText(s.name, 0, 4);
      c.restore();
    }
    // ---- real landmarks
    for (const lm of world.mapLandmarks()) {
      const major = lm.kind === 'building' || lm.kind === 'fuel' || lm.kind === 'hospital' || lm.kind === 'place';
      // apartment block numbers: how residents find their way, shown once you zoom in a little
      if (lm.kind === 'block' && z < 0.1) continue;
      if (!major && z < 0.14 && lm.kind !== 'block') continue;
      if (major && z < 0.055) continue;
      const x = sx(lm.x),
        y = sy(lm.y);
      if (!on(x, y)) continue;
      if (this.label(c, lm.name, x, y - 7, `600 ${10.5 * u}px ${UI}`, major ? '#f2e6c8' : '#aab4cc')) {
        c.fillStyle = major ? AMBER : '#7f8cb0';
        c.beginPath();
        c.arc(x, y, 2.6, 0, TAU);
        c.fill();
      }
    }

    // ---- chrome
    const head = c.createLinearGradient(0, 0, 0, 86 * u);
    head.addColorStop(0, 'rgba(5,7,16,0.95)');
    head.addColorStop(1, 'rgba(5,7,16,0)');
    c.fillStyle = head;
    c.fillRect(0, 0, w, 86 * u);
    // on a phone: clear of the notch and of the close button in the corner
    const left = 24 + this.k.inset.l;
    const close = me.ui.touch?.buttons.find((b) => b.def.icon === 'close');
    const right = close ? close.rect.x - 12 : w - 24 - this.k.inset.r;
    this.k.text(c, TEXT.map.heading, left, 44 * u, `${38 * u}px ${DISPLAY}`, '#ffffff');
    c.font = `${38 * u}px ${DISPLAY}`;
    const tw = c.measureText(TEXT.map.heading).width;
    this.k.text(c, TEXT.map.subheading, left + tw + 14, 43 * u, `700 ${13 * u}px ${MONO}`, CYAN);
    const mw = unproject(ui.mapCx + (me.input.mouse.x - w / 2) / z, ui.mapCy + (me.input.mouse.y - h / 2) / z);
    this.k.text(c, `${mw.lat.toFixed(5)}° N   ${mw.lon.toFixed(5)}° E`, right, 30 * u, `700 ${12 * u}px ${MONO}`, AMBER, 'right');
    const help = this.k.touch
      ? TEXT.map.helpTouch
      : TEXT.map.helpKeys;
    this.k.text(c, help, right, 50 * u, `${12 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'right');

    // mission list
    const lw = 280 * u;
    const lh = 34 * u + me.quests.stories.length * 40 * u;
    const lx = 20 + this.k.inset.l,
      ly = h - lh - 20 - this.k.inset.b;
    this.k.panel(c, lx, ly, lw, lh, 'rgba(255,255,255,0.14)');
    this.k.text(c, TEXT.map.jobs, lx + 14, ly + 21 * u, `700 ${11 * u}px ${UI}`, AMBER, 'left', false);
    me.quests.stories.forEach((q, i) => {
      const y = ly + 34 * u + i * 40 * u;
      const done = me.quests.completed.has(q.id);
      const active = me.quests.active?.def.id === q.id;
      const unlocked = q.requires.every((r) => me.quests.completed.has(r));
      const col = active ? PINK : done ? GREEN : unlocked ? '#ffffff' : '#6c7390';
      c.fillStyle = col;
      c.beginPath();
      c.arc(lx + 22, y + 13 * u, 5, 0, TAU);
      c.fill();
      this.k.text(c, unlocked ? q.title : TEXT.map.locked, lx + 38, y + 14 * u, `700 ${13 * u}px ${UI}`, col, 'left', false);
      const sub = active ? TEXT.map.active : done ? TEXT.map.passed : unlocked ? TEXT.map.giver(getCharacter(q.giver).name) : TEXT.map.previous;
      this.k.text(c, sub, lx + 38, y + 30 * u, `${10.5 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'left', false);
    });

    this.legend(c, w, h, close ? close.rect.y + close.rect.h + 12 : 70 * u);

    // scale bar
    const bar = 100 * M * z;
    const bx = w - 24 - this.k.inset.r - bar,
      byy = h - 30 - this.k.inset.b;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(bx, byy - 5);
    c.lineTo(bx, byy);
    c.lineTo(bx + bar, byy);
    c.lineTo(bx + bar, byy - 5);
    c.stroke();
    this.k.text(c, '100 m', bx + bar / 2, byy - 8, `700 ${11 * u}px ${MONO}`, '#ffffff', 'center');
    const imagery = this.map.imagery ? ` · ${this.map.imagery.grid.attribution}` : '';
    this.k.text(c, `Map data © OpenStreetMap contributors${imagery}`, w - 24 - this.k.inset.r, h - 8 - this.k.inset.b, `${10 * u}px ${UI}`, 'rgba(255,255,255,0.6)', 'right', false);
  }
}
