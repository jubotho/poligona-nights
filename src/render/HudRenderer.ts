import type { Game } from '../Game';
import type { Rect } from '../game/types';
import { M, TAU, clamp, clamp01, dist } from '../core/math';
import type { AABB } from '../core/math';
import { getCharacter } from '../data/characters';
import { QUESTS } from '../data/quests';
import { MAX_STARS } from '../data/wanted';
import { WEAPONS } from '../data/weapons';
import type { WeaponDef } from '../data/weapons';
import { WORLD_CONFIG } from '../data/world';
import { unproject } from '../world/GeoProjection';
import type { WorldMap } from '../world/WorldMap';
import type { MapRenderer } from './MapRenderer';
import { drawPortrait } from './PortraitRenderer';

const DISPLAY = 'Impact, "Arial Narrow Bold", "Helvetica Neue", sans-serif';
const UI = '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = '"SF Mono", Menlo, Consolas, "Courier New", monospace';
const PINK = '#ff2e88';
const CYAN = '#28e0ff';
const AMBER = '#ffc233';
const GREEN = '#7ee081';
const PANEL = 'rgba(10,9,22,0.84)';
const TONE: Record<string, string> = { accept: GREEN, push: AMBER, ask: CYAN, decline: '#9aa0b4' };

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y);
  c.lineTo(x + w - k, y);
  c.quadraticCurveTo(x + w, y, x + w, y + k);
  c.lineTo(x + w, y + h - k);
  c.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  c.lineTo(x + k, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - k);
  c.lineTo(x, y + k);
  c.quadraticCurveTo(x, y, x + k, y);
  c.closePath();
}

interface StreetLabel {
  name: string;
  x: number;
  y: number;
  angle: number;
  rank: number;
}

/** Screen-space UI: HUD, pager / dialog box, tactical map, title and pause screens. */
export class HudRenderer {
  private wrapCache = new Map<string, string[]>();
  private streetLabels: StreetLabel[] = [];
  private placed: Rect[] = [];
  private t = 0;
  private u = 1;

  constructor(
    private readonly map: MapRenderer,
    private readonly world: WorldMap,
  ) {
    // one label per street name, on its longest piece
    const best = new Map<string, { len: number; label: StreetLabel }>();
    for (const r of world.roads) {
      if (!r.name || r.foot || r.length < 30 * M) continue;
      let acc = 0,
        mid: StreetLabel | null = null;
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i]!,
          b = r.pts[i + 1]!;
        const l = dist(a.x, a.y, b.x, b.y);
        if (acc + l >= r.length / 2) {
          const t = l > 0 ? (r.length / 2 - acc) / l : 0;
          let ang = Math.atan2(b.y - a.y, b.x - a.x);
          if (ang > Math.PI / 2) ang -= Math.PI;
          if (ang < -Math.PI / 2) ang += Math.PI;
          mid = { name: r.name, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: ang, rank: r.rank };
          break;
        }
        acc += l;
      }
      if (!mid || !world.inBounds(mid.x, mid.y)) continue;
      const prev = best.get(r.name);
      if (!prev || r.length > prev.len) best.set(r.name, { len: r.length, label: mid });
    }
    this.streetLabels = [...best.values()].map((b) => b.label).sort((a, b) => b.rank - a.rank);
  }

  private wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
    const key = `${c.font}|${Math.round(width)}|${text}`;
    let lines = this.wrapCache.get(key);
    if (lines) return lines;
    lines = [];
    let line = '';
    for (const word of text.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (line && c.measureText(test).width > width) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    if (line) lines.push(line);
    if (this.wrapCache.size > 300) this.wrapCache.clear();
    this.wrapCache.set(key, lines);
    return lines;
  }

  private panel(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, accent = 'rgba(255,255,255,0.14)', r = 8): void {
    rr(c, x, y, w, h, r);
    c.fillStyle = PANEL;
    c.fill();
    c.strokeStyle = accent;
    c.lineWidth = 1.5;
    c.stroke();
  }

  private text(c: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', shadow = true): void {
    c.font = font;
    c.textAlign = align;
    c.textBaseline = 'alphabetic';
    if (shadow) {
      c.fillStyle = 'rgba(0,0,0,0.75)';
      c.fillText(s, x + 1.5, y + 1.5);
    }
    c.fillStyle = color;
    c.fillText(s, x, y);
  }

  // =================================================================== entry
  draw(c: CanvasRenderingContext2D, g: Game, w: number, h: number, fps: number): void {
    this.t = g.uiTime;
    this.u = clamp(h / 900, 0.78, 1.35);
    g.ui.buttons.length = 0;
    g.ui.choiceRects.length = 0;
    g.ui.dialogRect = null;
    c.lineJoin = 'round';
    c.setLineDash([]);
    c.textBaseline = 'alphabetic';
    c.globalAlpha = 1;
    if (g.state === 'menu') {
      this.menu(c, g, w, h);
      return;
    }
    if (g.mapOpen) {
      this.tactical(c, g, w, h);
      return;
    }
    this.vignettes(c, g, w, h);
    this.gpsArrow(c, g, w, h);
    this.prompt(c, g, w);
    this.minimap(c, g);
    this.status(c, g, w);
    this.objective(c, g, w);
    this.toasts(c, g, w);
    if (g.dialog.active) this.dialog(c, g, w, h);
    else {
      this.weaponBar(c, g, w, h);
      this.pager(c, g, h);
      this.vehiclePanel(c, g, w, h);
    }
    this.banner(c, g, w, h);
    if (!g.dialog.active && g.state === 'playing' && !g.life.downKind) this.crosshair(c, g);
    if (g.life.downKind) this.down(c, g, w, h);
    if (g.state === 'paused') this.pause(c, g, w, h);
    c.globalAlpha = 0.4;
    this.text(c, `${fps.toFixed(0)} fps`, w - 10, h - 8, `11px ${MONO}`, '#ffffff', 'right', false);
    c.globalAlpha = 1;
  }

  // ============================================================== gameplay HUD
  private vignettes(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const p = g.player;
    const hurt = Math.max(p.hurtFlash * 0.55, p.health < 30 && !p.dead ? 0.22 + Math.sin(this.t * 6) * 0.1 : 0);
    if (hurt > 0.01) {
      const gr = c.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.8);
      gr.addColorStop(0, 'rgba(255,0,40,0)');
      gr.addColorStop(1, `rgba(255,0,40,${hurt})`);
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
    }
    if (g.wanted.level > 0 && g.wanted.seen) {
      // red / blue wash on the screen edges while the law has eyes on you
      const phase = Math.floor(this.t * 3.5) % 2 === 0;
      const a = 0.11 + g.wanted.level * 0.018;
      const l = c.createLinearGradient(0, 0, w * 0.16, 0);
      l.addColorStop(0, phase ? `rgba(255,30,60,${a})` : `rgba(50,110,255,${a})`);
      l.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = l;
      c.fillRect(0, 0, w * 0.16, h);
      const r = c.createLinearGradient(w, 0, w * 0.84, 0);
      r.addColorStop(0, phase ? `rgba(50,110,255,${a})` : `rgba(255,30,60,${a})`);
      r.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = r;
      c.fillRect(w * 0.84, 0, w * 0.16, h);
    }
  }

  private minimap(c: CanvasRenderingContext2D, g: Game): void {
    const u = this.u;
    const S = Math.round(188 * u),
      x0 = 16,
      y0 = 16;
    const f = g.focus();
    const ms = 0.06 * u;
    const half = S / 2 / ms;
    const view: AABB = { minX: f.x - half, minY: f.y - half, maxX: f.x + half, maxY: f.y + half };
    c.save();
    rr(c, x0, y0, S, S, 10);
    c.clip();
    c.fillStyle = '#0a0f1c';
    c.fillRect(x0, y0, S, S);
    c.save();
    c.translate(x0 + S / 2, y0 + S / 2);
    c.scale(ms, ms);
    c.translate(-f.x, -f.y);
    this.map.drawTactical(c, view, ms, false);
    if (g.gps.path.length > 1) {
      c.strokeStyle = PINK;
      c.lineWidth = 3.2 / ms;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.globalAlpha = 0.9;
      c.beginPath();
      c.moveTo(g.gps.path[0]!.x, g.gps.path[0]!.y);
      for (let i = 1; i < g.gps.path.length; i++) c.lineTo(g.gps.path[i]!.x, g.gps.path[i]!.y);
      c.stroke();
      c.globalAlpha = 1;
    }
    c.restore();

    const cx = x0 + S / 2,
      cy = y0 + S / 2;
    /** World → minimap px; far points are pinned to the rim. */
    const at = (wx: number, wy: number, pin: boolean): { x: number; y: number; in: boolean } => {
      let dx = (wx - f.x) * ms,
        dy = (wy - f.y) * ms;
      const lim = S / 2 - 9;
      const inside = Math.abs(dx) <= lim && Math.abs(dy) <= lim;
      if (!inside && pin) {
        const k = lim / Math.max(Math.abs(dx), Math.abs(dy));
        dx *= k;
        dy *= k;
      }
      return { x: cx + dx, y: cy + dy, in: inside };
    };
    const dot = (wx: number, wy: number, r: number, color: string, pin = false): void => {
      const p = at(wx, wy, pin);
      if (!p.in && !pin) return;
      c.fillStyle = 'rgba(0,0,0,0.7)';
      c.beginPath();
      c.arc(p.x, p.y, r + 1.2, 0, TAU);
      c.fill();
      c.fillStyle = color;
      c.beginPath();
      c.arc(p.x, p.y, r, 0, TAU);
      c.fill();
    };
    for (const pk of g.pickups) if (pk.active) dot(pk.x, pk.y, 2.2, pk.def.color);
    for (const m of g.intel) dot(m.x, m.y, 3.4, AMBER, true);
    if (this.world.home) {
      const hp = at(this.world.home.x, this.world.home.y, true);
      this.homeIcon(c, hp.x, hp.y, 1);
    }
    for (const ph of g.payphones) {
      const available = g.quests.isAvailable(ph.questId);
      this.phoneIcon(c, at(ph.x, ph.y, ph.ringing), ph.ringing, available, 1);
    }
    if (g.wanted.level > 0) {
      const blink = Math.floor(this.t * 5) % 2 === 0;
      for (const v of g.vehicles) if (v.brain?.faction === 'police' && !v.wreck) dot(v.x, v.y, 3.4, blink ? '#ff3b4e' : '#4d8dff');
      for (const n of g.npcs) if (n.active && n.type.faction === 'police') dot(n.x, n.y, 2.4, blink ? '#4d8dff' : '#ff3b4e');
    }
    for (const n of g.npcs) if (n.active && n.hostile && n.type.faction === 'gang') dot(n.x, n.y, 2.6, '#ff4d5e');
    for (const v of g.vehicles) if (v.brain?.faction === 'gang' && !v.wreck) dot(v.x, v.y, 3.2, '#ff4d5e');
    if (g.gps.waypoint) dot(g.gps.waypoint.x, g.gps.waypoint.y, 4, CYAN, true);
    const target = g.quests.marker();
    if (target) {
      const p = at(target.x, target.y, true);
      const pulse = 1 + Math.sin(this.t * 6) * 0.25;
      c.fillStyle = 'rgba(0,0,0,0.75)';
      c.beginPath();
      c.arc(p.x, p.y, 7.5, 0, TAU);
      c.fill();
      c.fillStyle = PINK;
      c.beginPath();
      c.moveTo(p.x, p.y - 6 * pulse);
      c.lineTo(p.x + 5 * pulse, p.y);
      c.lineTo(p.x, p.y + 6 * pulse);
      c.lineTo(p.x - 5 * pulse, p.y);
      c.closePath();
      c.fill();
    }
    // player arrow
    const heading = g.player.vehicle ? g.player.vehicle.angle : g.player.angle;
    c.save();
    c.translate(cx, cy);
    c.rotate(heading);
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#05060c';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(8, 0);
    c.lineTo(-5.5, 5.5);
    c.lineTo(-2.5, 0);
    c.lineTo(-5.5, -5.5);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
    c.restore();

    rr(c, x0, y0, S, S, 10);
    const hot = g.wanted.level > 0 && g.wanted.seen;
    c.strokeStyle = hot ? (Math.floor(this.t * 3.5) % 2 === 0 ? '#ff3b4e' : '#4d8dff') : 'rgba(255,255,255,0.22)';
    c.lineWidth = hot ? 3 : 2;
    c.stroke();
    this.text(c, 'N', cx, y0 + 15, `700 ${11 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'center');

    // street name plate: the real Poligona street you are on
    const py = y0 + S + 8;
    this.panel(c, x0, py, S, 40 * u, 'rgba(255,255,255,0.12)', 7);
    c.save();
    rr(c, x0, py, S, 40 * u, 7);
    c.clip();
    this.text(c, (g.gps.streetName || 'Poligona').toUpperCase(), x0 + 10, py + 17 * u, `700 ${12.5 * u}px ${UI}`, '#ffffff');
    this.text(c, WORLD_CONFIG.district, x0 + 10, py + 32 * u, `${10.5 * u}px ${UI}`, 'rgba(255,255,255,0.55)');
    c.restore();
  }

  private phoneIcon(c: CanvasRenderingContext2D, p: { x: number; y: number; in: boolean }, ringing: boolean, available: boolean, scale: number): void {
    if (!p.in && !ringing) return;
    const r = 6.5 * scale;
    if (ringing) {
      const t = (this.t * 1.2) % 1;
      c.strokeStyle = `rgba(255,46,136,${1 - t})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(p.x, p.y, r + t * 12 * scale, 0, TAU);
      c.stroke();
    }
    c.fillStyle = ringing ? PINK : available ? '#1f6f8f' : '#3a4056';
    c.strokeStyle = '#05060c';
    c.lineWidth = 1.5;
    rr(c, p.x - r, p.y - r, r * 2, r * 2, 3 * scale);
    c.fill();
    c.stroke();
    // handset glyph
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2 * scale;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(p.x, p.y + r * 0.9, r * 1.05, Math.PI * 1.25, Math.PI * 1.75);
    c.stroke();
  }

  /** Little house badge marking home on the maps. */
  private homeIcon(c: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
    const r = 7 * scale;
    c.fillStyle = '#12301c';
    c.strokeStyle = '#05060c';
    c.lineWidth = 1.5;
    rr(c, x - r, y - r, r * 2, r * 2, 3 * scale);
    c.fill();
    c.stroke();
    c.fillStyle = GREEN;
    c.beginPath();
    c.moveTo(x, y - r * 0.72);
    c.lineTo(x + r * 0.74, y - r * 0.06);
    c.lineTo(x + r * 0.5, y - r * 0.06);
    c.lineTo(x + r * 0.5, y + r * 0.62);
    c.lineTo(x - r * 0.5, y + r * 0.62);
    c.lineTo(x - r * 0.5, y - r * 0.06);
    c.lineTo(x - r * 0.74, y - r * 0.06);
    c.closePath();
    c.fill();
    c.fillStyle = '#12301c';
    c.fillRect(x - r * 0.14, y + r * 0.14, r * 0.28, r * 0.48);
  }

  private star(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? r : r * 0.45;
      c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    }
    c.closePath();
  }

  private status(c: CanvasRenderingContext2D, g: Game, w: number): void {
    const u = this.u;
    const p = g.player;
    const right = w - 18;
    // wanted stars
    const lvl = g.wanted.level;
    const evading = g.wanted.evading;
    const sr = 12 * u;
    for (let i = 0; i < MAX_STARS; i++) {
      const sx = right - sr - (MAX_STARS - 1 - i) * sr * 2.3,
        sy = 16 + sr;
      const on = i < lvl;
      this.star(c, sx, sy, sr);
      if (on) {
        // blink while you are slipping away
        const blink = evading > 0 ? 0.35 + 0.65 * Math.abs(Math.sin(this.t * (4 + evading * 8))) : 1;
        c.fillStyle = `rgba(255,194,51,${blink})`;
        c.fill();
        c.strokeStyle = '#3a2600';
        c.lineWidth = 1.5;
        c.stroke();
      } else {
        c.fillStyle = 'rgba(8,8,18,0.55)';
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.22)';
        c.lineWidth = 1.2;
        c.stroke();
      }
    }
    // cash
    const cashY = 16 + sr * 2 + 34 * u;
    this.text(c, '$' + Math.round(g.displayCash).toLocaleString('en-US'), right, cashY, `${32 * u}px ${DISPLAY}`, '#b6f5a4', 'right');
    // health / armour
    const bw = 170 * u,
      bh = 9 * u;
    let by = cashY + 12 * u;
    const bar = (frac: number, color: string, label: string): void => {
      rr(c, right - bw, by, bw, bh, bh / 2);
      c.fillStyle = 'rgba(6,6,14,0.75)';
      c.fill();
      if (frac > 0) {
        rr(c, right - bw, by, Math.max(bh, bw * clamp01(frac)), bh, bh / 2);
        c.fillStyle = color;
        c.fill();
      }
      rr(c, right - bw, by, bw, bh, bh / 2);
      c.strokeStyle = 'rgba(255,255,255,0.25)';
      c.lineWidth = 1;
      c.stroke();
      this.text(c, label, right - bw - 8, by + bh - 0.5, `700 ${10 * u}px ${UI}`, 'rgba(255,255,255,0.75)', 'right');
      by += bh + 6 * u;
    };
    bar(p.health / p.maxHealth, p.health < 30 ? '#ff3b4e' : PINK, 'HEALTH');
    if (p.armor > 0) bar(p.armor / 100, '#4d8dff', 'ARMOUR');
    this.text(c, g.timePreset.name.toUpperCase(), right, by + 11 * u, `700 ${10 * u}px ${UI}`, g.timePreset.accent, 'right');
    if (g.wanted.bustProgress > 0.02) {
      const bx = w / 2 - 110,
        byy = 150 * u;
      this.panel(c, bx, byy, 220, 34, '#4d8dff');
      this.text(c, 'BEING ARRESTED — MOVE!', w / 2, byy + 15, `700 11px ${UI}`, '#ffffff', 'center');
      c.fillStyle = '#4d8dff';
      c.fillRect(bx + 10, byy + 22, 200 * g.wanted.bustProgress, 5);
    }
  }

  private objective(c: CanvasRenderingContext2D, g: Game, w: number): void {
    const u = this.u;
    const q = g.quests.active;
    const maxW = Math.min(600, w - 2 * (220 * u + 30));
    if (maxW < 200) return;
    if (!q) {
      const next = g.quests.nextStoryQuest();
      const ph = next ? g.payphones.find((p) => p.questId === next.id) : null;
      if (!ph || g.dialog.active) return;
      c.font = `600 ${13 * u}px ${UI}`;
      const label = `A payphone is ringing near ${ph.label}`;
      const tw = c.measureText(label).width + 44;
      this.panel(c, w / 2 - tw / 2, 16, tw, 30 * u, 'rgba(255,46,136,0.5)', 15 * u);
      c.fillStyle = PINK;
      c.beginPath();
      c.arc(w / 2 - tw / 2 + 17, 16 + 15 * u, 4 + Math.sin(this.t * 6) * 1.5, 0, TAU);
      c.fill();
      this.text(c, label, w / 2 + 10, 16 + 19.5 * u, `600 ${13 * u}px ${UI}`, '#ffffff', 'center', false);
      return;
    }
    c.font = `600 ${15 * u}px ${UI}`;
    const lines = this.wrap(c, g.quests.objectiveText(), maxW - 32);
    const hint = q.hint;
    const hgt = 30 * u + lines.length * 20 * u + (hint ? 18 * u : 0) + 6;
    const x = w / 2 - maxW / 2;
    const giver = getCharacter(q.def.giver);
    this.panel(c, x, 16, maxW, hgt, giver.color);
    this.text(c, `${q.def.title.toUpperCase()}  ·  ${q.index + 1}/${q.def.steps.length}`, x + 16, 16 + 19 * u, `700 ${11 * u}px ${UI}`, giver.color, 'left', false);
    lines.forEach((l, i) => this.text(c, l, x + 16, 16 + 40 * u + i * 20 * u, `600 ${15 * u}px ${UI}`, '#ffffff', 'left', false));
    if (hint) this.text(c, '▸ ' + hint, x + 16, 16 + 40 * u + lines.length * 20 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
  }

  private toasts(c: CanvasRenderingContext2D, g: Game, w: number): void {
    const u = this.u;
    let y = 128 * u + (g.quests.active ? 30 * u : 0);
    for (const t of g.messages.toasts) {
      const age = this.t - t.born;
      if (age > 4) continue;
      const a = clamp01(age / 0.2) * clamp01((4 - age) / 0.6);
      c.globalAlpha = a;
      c.font = `600 ${13 * u}px ${UI}`;
      const tw = c.measureText(t.text).width + 28;
      rr(c, w / 2 - tw / 2, y, tw, 26 * u, 13 * u);
      c.fillStyle = 'rgba(8,8,18,0.78)';
      c.fill();
      c.strokeStyle = t.color;
      c.lineWidth = 1.2;
      c.stroke();
      this.text(c, t.text, w / 2, y + 17.5 * u, `600 ${13 * u}px ${UI}`, t.color, 'center', false);
      y += 31 * u;
    }
    c.globalAlpha = 1;
  }

  private weaponIcon(c: CanvasRenderingContext2D, def: WeaponDef, x: number, y: number, w: number, color: string): void {
    const ic = def.icon;
    c.fillStyle = color;
    if (def.kind === 'melee') {
      rr(c, x + w * 0.3, y - w * 0.14, w * 0.4, w * 0.3, 4);
      c.fill();
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(x + w * 0.35 + i * w * 0.1, y - w * 0.15, w * 0.055, 0, TAU);
        c.fill();
      }
      return;
    }
    const x0 = x + w * 0.1,
      len = w * 0.8;
    const body = len * ic.body * (ic.stock ? 0.7 : 1);
    const sx = ic.stock ? x0 + len * 0.22 : x0;
    if (ic.tube) {
      c.fillRect(x0 + len * 0.12, y - 3, len * 0.66, 6);
      c.beginPath();
      c.moveTo(x0 + len * 0.78, y - 5.5);
      c.lineTo(x0 + len, y);
      c.lineTo(x0 + len * 0.78, y + 5.5);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(x0 + len * 0.12, y - 3);
      c.lineTo(x0, y - 6);
      c.lineTo(x0, y + 6);
      c.lineTo(x0 + len * 0.12, y + 3);
      c.closePath();
      c.fill();
      c.fillRect(x0 + len * 0.38, y + 3, 4, 8);
      return;
    }
    if (ic.stock) {
      c.beginPath();
      c.moveTo(x0, y - 2);
      c.lineTo(sx + 2, y - 3.5);
      c.lineTo(sx + 2, y + 3);
      c.lineTo(x0, y + 6);
      c.closePath();
      c.fill();
    }
    c.fillRect(sx, y - 4, body, 7.5);
    c.fillRect(sx + body - 1, y - 3, len * ic.barrel * (ic.stock ? 0.55 : 0.5), 3.6);
    c.beginPath();
    c.moveTo(sx + 3, y + 3);
    c.lineTo(sx + 9, y + 3);
    c.lineTo(sx + 6, y + 12);
    c.lineTo(sx, y + 12);
    c.closePath();
    c.fill();
    if (ic.mag) c.fillRect(sx + body * 0.55, y + 3, 5, 11);
  }

  private weaponBar(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const u = this.u;
    const p = g.player;
    const all = [...WEAPONS].sort((a, b) => a.slot - b.slot);
    const bw = 78 * u,
      bh = 52 * u,
      gap = 7 * u;
    const total = all.length * bw + (all.length - 1) * gap;
    let x = w / 2 - total / 2;
    const y = h - bh - 16;
    for (const def of all) {
      const slot = p.weapons.get(def.id);
      const cur = slot !== undefined && slot === p.current;
      rr(c, x, y, bw, bh, 7);
      c.fillStyle = cur ? 'rgba(40,14,44,0.92)' : PANEL;
      c.fill();
      c.strokeStyle = cur ? PINK : 'rgba(255,255,255,0.14)';
      c.lineWidth = cur ? 2.2 : 1.2;
      c.stroke();
      this.text(c, String(def.slot), x + 7, y + 14 * u, `700 ${11 * u}px ${MONO}`, cur ? PINK : 'rgba(255,255,255,0.5)', 'left', false);
      c.globalAlpha = slot ? 1 : 0.22;
      this.weaponIcon(c, def, x + bw * 0.14, y + bh * 0.42, bw * 0.78, slot ? def.icon.color : '#ffffff');
      c.globalAlpha = 1;
      if (slot) {
        const ammo = def.magSize === 0 ? '∞' : `${slot.mag}/${slot.reserve}`;
        const low = def.magSize > 0 && slot.mag === 0 && slot.reserve === 0;
        this.text(c, ammo, x + bw - 7, y + bh - 7, `700 ${11 * u}px ${MONO}`, low ? '#ff4d5e' : '#ffffff', 'right', false);
      } else {
        this.text(c, 'LOCKED', x + bw - 7, y + bh - 7, `700 ${8.5 * u}px ${UI}`, 'rgba(255,255,255,0.3)', 'right', false);
      }
      if (cur && p.reloadLeft > 0) {
        const f = 1 - p.reloadLeft / def.reloadTime;
        c.fillStyle = AMBER;
        c.fillRect(x + 5, y + bh - 4, (bw - 10) * f, 2.5);
      }
      x += bw + gap;
    }
    const cur = p.current.def;
    const label = p.reloadLeft > 0 ? 'RELOADING…' : cur.name.toUpperCase() + (p.vehicle && cur.driveBy ? '  ·  DRIVE-BY READY' : '');
    this.text(c, label, w / 2, y - 8, `700 ${11 * u}px ${UI}`, p.reloadLeft > 0 ? AMBER : 'rgba(255,255,255,0.8)', 'center');
  }

  private vehiclePanel(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const v = g.player.vehicle;
    if (!v) return;
    const u = this.u;
    const pw = 200 * u,
      ph = 104 * u;
    const x = w - pw - 16,
      y = h - ph - 34;
    this.panel(c, x, y, pw, ph, 'rgba(40,224,255,0.4)');
    const kmh = Math.round((Math.abs(v.speed) / M) * 3.6);
    this.text(c, v.def.name.toUpperCase(), x + 12, y + 19 * u, `700 ${10.5 * u}px ${UI}`, 'rgba(255,255,255,0.75)', 'left', false);
    this.text(c, String(kmh), x + pw - 58 * u, y + 70 * u, `${46 * u}px ${DISPLAY}`, v.speed < -5 ? AMBER : '#ffffff', 'right', false);
    this.text(c, v.speed < -5 ? 'REV' : 'KM/H', x + pw - 14, y + 70 * u, `700 ${11 * u}px ${UI}`, CYAN, 'right', false);
    // body condition
    const f = v.healthFrac;
    rr(c, x + 12, y + ph - 18 * u, pw - 24, 7 * u, 3.5 * u);
    c.fillStyle = 'rgba(255,255,255,0.12)';
    c.fill();
    rr(c, x + 12, y + ph - 18 * u, Math.max(7 * u, (pw - 24) * f), 7 * u, 3.5 * u);
    c.fillStyle = v.onFire ? (Math.floor(this.t * 8) % 2 ? '#ff3b4e' : AMBER) : f > 0.5 ? GREEN : f > 0.25 ? AMBER : '#ff3b4e';
    c.fill();
    if (v.input.handbrake) this.text(c, 'DRIFT', x + 12, y + 68 * u, `700 ${11 * u}px ${UI}`, PINK, 'left', false);
  }

  private pager(c: CanvasRenderingContext2D, g: Game, h: number): void {
    const m = g.messages.pager;
    if (!m) return;
    const u = this.u;
    const ch = getCharacter(m.from);
    const age = this.t - m.born;
    const slide = clamp01(age / 0.25) * clamp01((m.life - age) / 0.3);
    const pw = 400 * u;
    c.font = `${13.5 * u}px ${UI}`;
    const lines = this.wrap(c, m.text, pw - 92 * u - 18);
    const ph = Math.max(86 * u, 44 * u + lines.length * 18 * u);
    const x = 16 - (1 - slide) * (pw + 30),
      y = h - ph - 16;
    this.panel(c, x, y, pw, ph, ch.color);
    const typed = Math.floor(age * 60);
    drawPortrait(c, ch, x + 10, y + 10, 66 * u, this.t, typed < m.text.length ? 0.5 + 0.5 * Math.sin(this.t * 22) : 0);
    this.text(c, ch.name.toUpperCase(), x + 86 * u, y + 22 * u, `700 ${11.5 * u}px ${UI}`, ch.color, 'left', false);
    let left = typed;
    lines.forEach((l, i) => {
      if (left <= 0) return;
      this.text(c, l.slice(0, left), x + 86 * u, y + 42 * u + i * 18 * u, `${13.5 * u}px ${UI}`, '#f1f1f6', 'left', false);
      left -= l.length + 1;
    });
  }

  private dialog(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const d = g.dialog;
    const node = d.node;
    if (!node) return;
    const u = this.u;
    const ch = getCharacter(node.speaker);
    const pw = Math.min(900 * u, w - 32);
    const portrait = 150 * u;
    const pad = 18 * u;
    const tx = portrait + pad * 2;
    const textW = pw - tx - pad;
    c.font = `${17 * u}px ${UI}`;
    const lines = this.wrap(c, node.text, textW);
    const lineH = 24 * u,
      choiceH = 34 * u;
    const nChoices = d.choices.length;
    const ph = Math.max(portrait + pad * 2, 62 * u + lines.length * lineH + (nChoices ? nChoices * choiceH + 14 * u : 26 * u) + pad);
    const x = w / 2 - pw / 2,
      y = h - ph - 18;
    g.ui.dialogRect = { x, y, w: pw, h: ph };

    // letterbox the world a little: this is a conversation
    c.fillStyle = 'rgba(5,4,14,0.42)';
    c.fillRect(0, 0, w, h);
    rr(c, x + 5, y + 6, pw, ph, 12);
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fill();
    this.panel(c, x, y, pw, ph, ch.color, 12);
    // pager chrome
    c.fillStyle = ch.color;
    c.fillRect(x + 14, y, 46 * u, 3);
    this.text(c, 'PAGER · LINE 1', x + pw - pad, y + 20 * u, `700 ${9.5 * u}px ${MONO}`, 'rgba(255,255,255,0.35)', 'right', false);

    const talking = d.typing ? 0.5 + 0.5 * Math.sin(this.t * 24) : 0;
    drawPortrait(c, ch, x + pad, y + pad, portrait, this.t, talking);
    this.text(c, ch.name, x + tx, y + 32 * u, `${25 * u}px ${DISPLAY}`, ch.color, 'left', false);
    c.font = `${25 * u}px ${DISPLAY}`;
    const nameW = c.measureText(ch.name).width;
    this.text(c, ch.role.toUpperCase(), x + tx + nameW + 12, y + 31 * u, `700 ${10 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'left', false);

    let left = Math.floor(d.shown);
    lines.forEach((l, i) => {
      if (left <= 0) return;
      this.text(c, l.slice(0, left), x + tx, y + 62 * u + i * lineH, `${17 * u}px ${UI}`, '#f4f4fa', 'left', false);
      left -= l.length + 1;
    });

    const cy0 = y + 62 * u + lines.length * lineH + 2 * u;
    if (nChoices) {
      const ready = d.awaitingChoice;
      d.choices.forEach((ch2, i) => {
        const ry = cy0 + i * choiceH;
        const rect = { x: x + tx - 6, y: ry, w: textW + 12, h: choiceH - 5 * u };
        if (ready) g.ui.choiceRects.push(rect);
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
        this.text(c, String(i + 1), rect.x + 7 + 11 * u, rect.y + rect.h / 2 + 4.5 * u, `800 ${12 * u}px ${MONO}`, '#0a0916', 'center', false);
        this.text(c, ch2.label, rect.x + 38 * u, rect.y + rect.h / 2 + 5 * u, `600 ${14.5 * u}px ${UI}`, hover ? '#ffffff' : '#dcdce6', 'left', false);
        c.globalAlpha = 1;
      });
    } else if (!d.typing && Math.floor(this.t * 2.5) % 2 === 0) {
      this.text(c, 'SPACE ▸', x + pw - pad, y + ph - 12 * u, `700 ${11 * u}px ${MONO}`, ch.color, 'right', false);
    }
  }

  private prompt(c: CanvasRenderingContext2D, g: Game, w: number): void {
    if (!g.interaction.prompt || g.dialog.active) return;
    const u = this.u;
    const s = g.camera.worldToScreen(g.interaction.promptX, g.interaction.promptY);
    c.font = `700 ${13 * u}px ${UI}`;
    const tw = c.measureText(g.interaction.prompt).width + 24;
    const x = clamp(s.x - tw / 2, 8, w - tw - 8),
      y = s.y - 58 * u;
    rr(c, x, y, tw, 26 * u, 13 * u);
    c.fillStyle = 'rgba(8,8,18,0.86)';
    c.fill();
    c.strokeStyle = CYAN;
    c.lineWidth = 1.4;
    c.stroke();
    this.text(c, g.interaction.prompt, x + tw / 2, y + 17.5 * u, `700 ${13 * u}px ${UI}`, '#ffffff', 'center', false);
  }

  /** Directional arrow orbiting the player, pointing at the active objective. */
  private gpsArrow(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const t = g.gps.target();
    if (!t || g.dialog.active || g.player.dead) return;
    const f = g.focus();
    const metres = dist(f.x, f.y, t.x, t.y) / M;
    if (metres < 14) return;
    const u = this.u;
    const s = g.camera.worldToScreen(f.x, f.y);
    const ang = Math.atan2(t.y - f.y, t.x - f.x);
    const R = Math.min(w, h) * 0.16 + Math.sin(this.t * 5) * 3;
    const ax = s.x + Math.cos(ang) * R,
      ay = s.y + Math.sin(ang) * R;
    c.save();
    c.translate(ax, ay);
    c.rotate(ang);
    c.fillStyle = PINK;
    c.strokeStyle = 'rgba(8,6,20,0.9)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(17 * u, 0);
    c.lineTo(-9 * u, 11 * u);
    c.lineTo(-3 * u, 0);
    c.lineTo(-9 * u, -11 * u);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
    const lx = s.x + Math.cos(ang) * (R - 30 * u),
      ly = s.y + Math.sin(ang) * (R - 30 * u);
    this.text(c, `${Math.round(metres)} m`, lx, ly + 4, `700 ${12 * u}px ${MONO}`, '#ffffff', 'center');
  }

  private banner(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const b = g.messages.banner;
    if (!b) return;
    const age = this.t - b.born;
    if (age > b.life) {
      g.messages.banner = null;
      return;
    }
    const u = this.u;
    const a = clamp01(age / 0.25) * clamp01((b.life - age) / 0.6);
    const y = h * 0.26;
    c.globalAlpha = a;
    const band = c.createLinearGradient(0, 0, w, 0);
    band.addColorStop(0, 'rgba(6,5,16,0)');
    band.addColorStop(0.25, 'rgba(6,5,16,0.86)');
    band.addColorStop(0.75, 'rgba(6,5,16,0.86)');
    band.addColorStop(1, 'rgba(6,5,16,0)');
    c.fillStyle = band;
    c.fillRect(0, y - 62 * u, w, 118 * u);
    const slide = (1 - clamp01(age / 0.3)) * 60;
    const font = `${62 * u}px ${DISPLAY}`;
    // chromatic split title
    c.font = font;
    c.textAlign = 'center';
    c.fillStyle = CYAN;
    c.fillText(b.title, w / 2 - 3 - slide, y + 2);
    c.fillStyle = PINK;
    c.fillText(b.title, w / 2 + 3 + slide, y - 2);
    c.fillStyle = b.color;
    c.fillText(b.title, w / 2, y);
    this.text(c, b.subtitle, w / 2, y + 34 * u, `600 ${17 * u}px ${UI}`, '#ffffff', 'center');
    c.globalAlpha = 1;
  }

  private crosshair(c: CanvasRenderingContext2D, g: Game): void {
    const p = g.player;
    const m = g.input.mouse;
    const w = p.current.def;
    const blocked = p.vehicle !== null && !w.driveBy;
    const spread = w.kind === 'melee' ? 0 : (w.spread + p.bloom) * 190;
    const r = 7 + spread;
    c.save();
    c.translate(m.x, m.y);
    c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.lineWidth = 3.4;
    const strokeAll = (): void => {
      c.beginPath();
      if (blocked) {
        c.moveTo(-6, -6);
        c.lineTo(6, 6);
        c.moveTo(6, -6);
        c.lineTo(-6, 6);
      } else {
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          c.lineTo(Math.cos(a) * (r + 7), Math.sin(a) * (r + 7));
        }
        c.moveTo(1.2, 0);
        c.arc(0, 0, 1.2, 0, TAU);
      }
      c.stroke();
    };
    strokeAll();
    c.strokeStyle = blocked ? 'rgba(255,255,255,0.4)' : p.reloadLeft > 0 ? AMBER : '#ffffff';
    c.lineWidth = 1.6;
    strokeAll();
    c.restore();
  }

  private down(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const u = this.u;
    const dead = g.life.downKind === 'dead';
    const a = clamp01((3.6 - g.life.respawnTimer) / 0.6);
    c.fillStyle = dead ? `rgba(90,0,18,${0.5 * a})` : `rgba(8,18,70,${0.55 * a})`;
    c.fillRect(0, 0, w, h);
    c.globalAlpha = a;
    const title = dead ? 'WIPED OUT' : 'ARRESTED';
    c.font = `${96 * u}px ${DISPLAY}`;
    c.textAlign = 'center';
    c.fillStyle = dead ? CYAN : PINK;
    c.fillText(title, w / 2 - 4, h / 2 + 3);
    c.fillStyle = dead ? '#ff3b4e' : '#6f9bff';
    c.fillText(title, w / 2, h / 2);
    this.text(c, dead ? 'The paramedics know you by name.' : 'The desk sergeant keeps your bail money.', w / 2, h / 2 + 40 * u, `600 ${17 * u}px ${UI}`, '#ffffff', 'center');
    c.globalAlpha = 1;
  }

  // ==================================================================== menus
  private button(c: CanvasRenderingContext2D, g: Game, id: string, label: string, x: number, y: number, w: number, h: number, primary: boolean): void {
    const m = g.input.mouse;
    const hover = m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
    rr(c, x, y, w, h, 8);
    c.fillStyle = primary ? (hover ? '#ff5aa3' : PINK) : hover ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
    c.fill();
    c.strokeStyle = primary ? '#ffd0e4' : 'rgba(255,255,255,0.3)';
    c.lineWidth = 1.5;
    c.stroke();
    this.text(c, label, x + w / 2, y + h / 2 + 6 * this.u, `700 ${16 * this.u}px ${UI}`, primary ? '#12061a' : '#ffffff', 'center', false);
    g.ui.buttons.push({ id, rect: { x, y, w, h } });
  }

  private controlsList(c: CanvasRenderingContext2D, x: number, y: number, colW: number): number {
    const u = this.u;
    const rows: [string, string][] = [
      ['W A S D / Arrows', 'Move · drive (throttle, brake / reverse, steer)'],
      ['Space', 'Dash-roll on foot · handbrake drift in a car'],
      ['Mouse / Left click', 'Aim · fire or punch'],
      ['1 – 5 / Scroll', 'Switch weapon'],
      ['R', 'Reload'],
      ['F or E', 'Enter / exit / hijack vehicle · answer payphone · talk'],
      ['Tab', 'Tactical map (drag, scroll, click = waypoint)'],
      ['T / V', 'Time of day · switch 3D / top-down view'],
      ['H', 'Horn'],
      ['M / Esc', 'Mute audio · pause'],
    ];
    rows.forEach(([k, v], i) => {
      const ry = y + i * 25 * u;
      c.font = `700 ${11.5 * u}px ${MONO}`;
      const kw = c.measureText(k).width + 14;
      rr(c, x, ry - 14 * u, kw, 19 * u, 4);
      c.fillStyle = 'rgba(255,255,255,0.1)';
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.25)';
      c.lineWidth = 1;
      c.stroke();
      this.text(c, k, x + 7, ry, `700 ${11.5 * u}px ${MONO}`, CYAN, 'left', false);
      this.text(c, v, x + Math.max(colW, kw + 10), ry, `${13 * u}px ${UI}`, '#e6e6f0', 'left', false);
    });
    return rows.length * 25 * u;
  }

  private menu(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const u = this.u;
    const grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(8,4,22,0.9)');
    grad.addColorStop(0.45, 'rgba(18,6,34,0.55)');
    grad.addColorStop(1, 'rgba(6,4,16,0.94)');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    // scanlines
    c.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);

    const ty = h * 0.25;
    const size = Math.min(150 * u, w * 0.115);
    c.font = `${size}px ${DISPLAY}`;
    c.textAlign = 'center';
    const title = WORLD_CONFIG.title;
    const jitter = Math.sin(this.t * 1.7) * 2;
    c.fillStyle = CYAN;
    c.fillText(title, w / 2 - 5 - jitter, ty + 3);
    c.fillStyle = PINK;
    c.fillText(title, w / 2 + 5 + jitter, ty - 3);
    c.fillStyle = '#fff6e8';
    c.fillText(title, w / 2, ty);
    this.text(c, 'КВ. ПОЛИГОНА · СОФИЯ  ·  42.6636° N  23.3833° E', w / 2, ty + 34 * u, `700 ${15 * u}px ${MONO}`, AMBER, 'center');
    this.text(c, 'A top-down crime story on the real streets of Poligona', w / 2, ty + 60 * u, `${16 * u}px ${UI}`, 'rgba(255,255,255,0.78)', 'center');

    const bw = 250 * u,
      bh = 52 * u;
    let by = ty + 92 * u;
    if (g.session.hasSave) {
      this.button(c, g, 'continue', 'CONTINUE', w / 2 - bw / 2, by, bw, bh, true);
      by += bh + 12 * u;
      this.button(c, g, 'new', 'NEW GAME  [N]', w / 2 - bw / 2, by, bw, bh, false);
    } else {
      this.button(c, g, 'new', 'START', w / 2 - bw / 2, by, bw, bh, true);
    }
    by += bh + 16 * u;
    if (Math.floor(this.t * 1.6) % 2 === 0) this.text(c, 'PRESS ENTER', w / 2, by + 6 * u, `700 ${12 * u}px ${MONO}`, 'rgba(255,255,255,0.7)', 'center');

    const cw = Math.min(620 * u, w - 40);
    const cx = w / 2 - cw / 2,
      cy = by + 30 * u;
    if (cy + 290 * u < h) {
      this.panel(c, cx, cy, cw, 276 * u, 'rgba(255,255,255,0.12)');
      this.controlsList(c, cx + 20, cy + 30 * u, 170 * u);
    }
    const st = this.world.stats;
    this.text(
      c, `${st.roads} roads · ${st.buildings} buildings · ${st.navNodes} junction nodes — ${st.source === 'baked' ? 'baked OpenStreetMap data' : st.source + ' map'}  ·  Map data © OpenStreetMap contributors${this.map.imagery ? '  ·  ' + this.map.imagery.grid.attribution : ''}`,
      w / 2, h - 14, `${11 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'center',
    );
  }

  private pause(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const u = this.u;
    c.fillStyle = 'rgba(6,5,16,0.82)';
    c.fillRect(0, 0, w, h);
    const pw = Math.min(900 * u, w - 40);
    const x = w / 2 - pw / 2,
      y = Math.max(20, h / 2 - 300 * u);
    c.font = `${72 * u}px ${DISPLAY}`;
    c.textAlign = 'left';
    c.fillStyle = CYAN;
    c.fillText('PAUSED', x - 3, y + 62 * u + 2);
    c.fillStyle = PINK;
    c.fillText('PAUSED', x + 3, y + 62 * u - 2);
    c.fillStyle = '#ffffff';
    c.fillText('PAUSED', x, y + 62 * u);
    this.text(c, 'CONTROLS', x, y + 108 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
    this.controlsList(c, x, y + 136 * u, 170 * u);

    const sx = x + pw - 250 * u;
    this.text(c, 'RAP SHEET', sx, y + 108 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
    const s = g.stats;
    const mins = Math.floor(s.playTime / 60);
    const rows: [string, string][] = [
      ['Missions passed', `${g.quests.completed.size} / ${QUESTS.length}`],
      ['Cash earned', '$' + Math.round(s.cashEarned).toLocaleString('en-US')],
      ['Takedowns', String(s.kills)],
      ['Vehicles stolen', String(s.vehiclesStolen)],
      ['Distance driven', `${(s.distanceDriven / 1000).toFixed(1)} km`],
      ['Wiped out / arrested', `${s.timesWipedOut} / ${s.timesArrested}`],
      ['Time on the street', `${mins} min`],
    ];
    rows.forEach(([k, v], i) => {
      const ry = y + 136 * u + i * 25 * u;
      this.text(c, k, sx, ry, `${13 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'left', false);
      this.text(c, v, x + pw, ry, `700 ${13 * u}px ${MONO}`, '#ffffff', 'right', false);
    });

    const by = y + 136 * u + 10 * 25 * u + 22 * u;
    const bw = (pw - 36 * u) / 4,
      bh = 48 * u;
    this.button(c, g, 'resume', 'RESUME', x, by, bw, bh, true);
    this.button(c, g, 'time', g.timePreset.id.toUpperCase(), x + (bw + 12 * u), by, bw, bh, false);
    this.button(c, g, 'mute', g.audio.muted ? 'AUDIO OFF' : 'AUDIO ON', x + (bw + 12 * u) * 2, by, bw, bh, false);
    this.button(c, g, 'new', 'NEW GAME', x + (bw + 12 * u) * 3, by, bw, bh, false);
    this.text(c, 'Progress is saved automatically (cash, weapons, missions, stats).', x, by + bh + 26 * u, `${12 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'left', false);
  }

  // ============================================================= tactical map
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

  private tactical(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const u = this.u;
    const ui = g.ui;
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
    this.map.drawTactical(c, view, z, true);
    const b = world.bounds;
    c.strokeStyle = 'rgba(40,224,255,0.55)';
    c.lineWidth = 2 / z;
    c.setLineDash([14 / z, 9 / z]);
    c.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    c.setLineDash([]);
    if (g.gps.path.length > 1) {
      c.strokeStyle = PINK;
      c.lineWidth = 4 / z;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.setLineDash([10 / z, 8 / z]);
      c.lineDashOffset = (-this.t * 30) / z;
      c.beginPath();
      c.moveTo(g.gps.path[0]!.x, g.gps.path[0]!.y);
      for (let i = 1; i < g.gps.path.length; i++) c.lineTo(g.gps.path[i]!.x, g.gps.path[i]!.y);
      c.stroke();
      c.setLineDash([]);
      c.lineDashOffset = 0;
    }
    c.restore();

    this.placed.length = 0;
    const on = (x: number, y: number): boolean => x > -40 && x < w + 40 && y > -20 && y < h + 20;

    // ---- high-priority markers first so their labels win
    const f = g.focus();
    const heading = g.player.vehicle ? g.player.vehicle.angle : g.player.angle;
    const target = g.quests.marker();
    if (target) {
      const x = sx(target.x),
        y = sy(target.y);
      const t = (this.t * 1.1) % 1;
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
      this.label(c, 'OBJECTIVE', x, y - 16, `800 ${12 * u}px ${UI}`, PINK, true);
    }
    if (g.gps.waypoint) {
      const x = sx(g.gps.waypoint.x),
        y = sy(g.gps.waypoint.y);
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
      this.label(c, 'WAYPOINT', x, y + 16, `800 ${11 * u}px ${UI}`, CYAN, true);
    }
    if (world.home) {
      const x = sx(world.home.x),
        y = sy(world.home.y);
      if (on(x, y)) {
        this.homeIcon(c, x, y, 1.5);
        this.label(c, world.home.label, x, y - 17, `800 ${11.5 * u}px ${UI}`, GREEN, true);
      }
    }
    for (const ph of g.payphones) {
      const x = sx(ph.x),
        y = sy(ph.y);
      if (!on(x, y)) continue;
      const q = g.quests.byId(ph.questId)!;
      const done = g.quests.completed.has(q.id);
      const unlocked = q.requires.every((r) => g.quests.completed.has(r));
      this.phoneIcon(c, { x, y, in: true }, ph.ringing, unlocked, 1.4);
      const name = unlocked ? q.title + (done ? ' ✓' : '') : '— locked —';
      this.label(c, name.toUpperCase(), x, y - 16, `800 ${11.5 * u}px ${UI}`, ph.ringing ? PINK : done ? GREEN : unlocked ? CYAN : '#8088a0', true);
    }
    for (const m of g.intel) {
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
    for (const pk of g.pickups) {
      if (!pk.active || pk.expiresAt !== Infinity) continue;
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
    if (g.wanted.level > 0) {
      const blink = Math.floor(this.t * 5) % 2 === 0;
      for (const v of g.vehicles) {
        if (v.brain?.faction !== 'police' || v.wreck) continue;
        c.fillStyle = blink ? '#ff3b4e' : '#4d8dff';
        c.beginPath();
        c.arc(sx(v.x), sy(v.y), 5, 0, TAU);
        c.fill();
      }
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
    this.label(c, 'YOU', sx(f.x), sy(f.y) + 24, `800 ${11 * u}px ${UI}`, '#ffffff', true);

    // ---- street names along the roads
    for (const s of this.streetLabels) {
      if (s.rank < 6 && z < 0.075) continue;
      if (s.rank < 5 && z < 0.12) continue;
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
    this.text(c, 'POLIGONA', 24, 44 * u, `${38 * u}px ${DISPLAY}`, '#ffffff');
    c.font = `${38 * u}px ${DISPLAY}`;
    const tw = c.measureText('POLIGONA').width;
    this.text(c, 'TACTICAL MAP · SOFIA', 24 + tw + 14, 43 * u, `700 ${13 * u}px ${MONO}`, CYAN);
    const mw = unproject(ui.mapCx + (g.input.mouse.x - w / 2) / z, ui.mapCy + (g.input.mouse.y - h / 2) / z);
    this.text(c, `${mw.lat.toFixed(5)}° N   ${mw.lon.toFixed(5)}° E`, w - 24, 30 * u, `700 ${12 * u}px ${MONO}`, AMBER, 'right');
    this.text(c, 'Drag to pan · Scroll to zoom · Click to set / clear a waypoint · Tab to close', w - 24, 50 * u, `${12 * u}px ${UI}`, 'rgba(255,255,255,0.7)', 'right');

    // mission list
    const lw = 280 * u;
    const lh = 34 * u + QUESTS.length * 40 * u;
    const lx = 20,
      ly = h - lh - 20;
    this.panel(c, lx, ly, lw, lh, 'rgba(255,255,255,0.14)');
    this.text(c, 'JOBS', lx + 14, ly + 21 * u, `700 ${11 * u}px ${UI}`, AMBER, 'left', false);
    QUESTS.forEach((q, i) => {
      const y = ly + 34 * u + i * 40 * u;
      const done = g.quests.completed.has(q.id);
      const active = g.quests.active?.def.id === q.id;
      const unlocked = q.requires.every((r) => g.quests.completed.has(r));
      const col = active ? PINK : done ? GREEN : unlocked ? '#ffffff' : '#6c7390';
      c.fillStyle = col;
      c.beginPath();
      c.arc(lx + 22, y + 13 * u, 5, 0, TAU);
      c.fill();
      this.text(c, unlocked ? q.title : '— locked —', lx + 38, y + 14 * u, `700 ${13 * u}px ${UI}`, col, 'left', false);
      const sub = active ? 'in progress' : done ? 'passed · payphone replays it' : unlocked ? `payphone · ${getCharacter(q.giver).name}` : 'finish the previous job';
      this.text(c, sub, lx + 38, y + 30 * u, `${10.5 * u}px ${UI}`, 'rgba(255,255,255,0.5)', 'left', false);
    });

    // scale bar
    const bar = 100 * M * z;
    const bx = w - 24 - bar,
      byy = h - 30;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(bx, byy - 5);
    c.lineTo(bx, byy);
    c.lineTo(bx + bar, byy);
    c.lineTo(bx + bar, byy - 5);
    c.stroke();
    this.text(c, '100 m', bx + bar / 2, byy - 8, `700 ${11 * u}px ${MONO}`, '#ffffff', 'center');
    const imagery = this.map.imagery ? ` · ${this.map.imagery.grid.attribution}` : '';
    this.text(c, `Map data © OpenStreetMap contributors${imagery}`, w - 24, h - 8, `${10 * u}px ${UI}`, 'rgba(255,255,255,0.6)', 'right', false);
  }
}
