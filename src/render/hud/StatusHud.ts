import { M, TAU, clamp, clamp01, dist } from '../../core/math';
import { getCharacter } from '../../data/characters';
import { MAX_STARS } from '../../data/wanted';
import { drawPortrait } from '../PortraitRenderer';
import type { Game } from '../../Game';
import { DISPLAY, UI, MONO, PINK, CYAN, AMBER, GREEN, rr } from './kit';
import type { HudKit } from './kit';

/** The in-play overlays: cash / health / stars, objective, toasts, pager, prompts, GPS arrow, banners, crosshair, the wiped-out screen. */
export class StatusHud {
  constructor(
    private readonly k: HudKit,
  ) {}

  vignettes(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const p = g.player;
    const hurt = Math.max(p.hurtFlash * 0.55, p.health < 30 && !p.dead ? 0.22 + Math.sin(this.k.t * 6) * 0.1 : 0);
    if (hurt > 0.01) {
      const gr = c.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.8);
      gr.addColorStop(0, 'rgba(255,0,40,0)');
      gr.addColorStop(1, `rgba(255,0,40,${hurt})`);
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
    }
    if (g.wanted.level > 0 && g.wanted.seen) {
      // red / blue wash on the screen edges while the law has eyes on you
      const phase = Math.floor(this.k.t * 3.5) % 2 === 0;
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

  status(c: CanvasRenderingContext2D, g: Game, w: number): void {
    const u = this.k.u;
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
      this.k.star(c, sx, sy, sr);
      if (on) {
        // blink while you are slipping away
        const blink = evading > 0 ? 0.35 + 0.65 * Math.abs(Math.sin(this.k.t * (4 + evading * 8))) : 1;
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
    this.k.text(c, '$' + Math.round(g.displayCash).toLocaleString('en-US'), right, cashY, `${32 * u}px ${DISPLAY}`, '#b6f5a4', 'right');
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
      this.k.text(c, label, right - bw - 8, by + bh - 0.5, `700 ${10 * u}px ${UI}`, 'rgba(255,255,255,0.75)', 'right');
      by += bh + 6 * u;
    };
    bar(p.health / p.maxHealth, p.health < 30 ? '#ff3b4e' : PINK, 'HEALTH');
    if (p.armor > 0) bar(p.armor / 100, '#4d8dff', 'ARMOUR');
    this.k.text(c, g.timePreset.name.toUpperCase(), right, by + 11 * u, `700 ${10 * u}px ${UI}`, g.timePreset.accent, 'right');
    if (g.wanted.bustProgress > 0.02) {
      const bx = w / 2 - 110,
        byy = 150 * u;
      this.k.panel(c, bx, byy, 220, 34, '#4d8dff');
      this.k.text(c, 'BEING ARRESTED — MOVE!', w / 2, byy + 15, `700 11px ${UI}`, '#ffffff', 'center');
      c.fillStyle = '#4d8dff';
      c.fillRect(bx + 10, byy + 22, 200 * g.wanted.bustProgress, 5);
    }
  }

  objective(c: CanvasRenderingContext2D, g: Game, w: number): void {
    const u = this.k.u;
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
      this.k.panel(c, w / 2 - tw / 2, 16, tw, 30 * u, 'rgba(255,46,136,0.5)', 15 * u);
      c.fillStyle = PINK;
      c.beginPath();
      c.arc(w / 2 - tw / 2 + 17, 16 + 15 * u, 4 + Math.sin(this.k.t * 6) * 1.5, 0, TAU);
      c.fill();
      this.k.text(c, label, w / 2 + 10, 16 + 19.5 * u, `600 ${13 * u}px ${UI}`, '#ffffff', 'center', false);
      return;
    }
    c.font = `600 ${15 * u}px ${UI}`;
    const lines = this.k.wrap(c, g.quests.objectiveText(), maxW - 32);
    const hint = q.hint;
    const hgt = 30 * u + lines.length * 20 * u + (hint ? 18 * u : 0) + 6;
    const x = w / 2 - maxW / 2;
    const giver = getCharacter(q.def.giver);
    this.k.panel(c, x, 16, maxW, hgt, giver.color);
    this.k.text(c, `${q.def.title.toUpperCase()}  ·  ${q.index + 1}/${q.def.steps.length}`, x + 16, 16 + 19 * u, `700 ${11 * u}px ${UI}`, giver.color, 'left', false);
    lines.forEach((l, i) => this.k.text(c, l, x + 16, 16 + 40 * u + i * 20 * u, `600 ${15 * u}px ${UI}`, '#ffffff', 'left', false));
    if (hint) this.k.text(c, '▸ ' + hint, x + 16, 16 + 40 * u + lines.length * 20 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
  }

  toasts(c: CanvasRenderingContext2D, g: Game, w: number): void {
    const u = this.k.u;
    let y = 128 * u + (g.quests.active ? 30 * u : 0);
    for (const t of g.messages.toasts) {
      const age = this.k.t - t.born;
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
      this.k.text(c, t.text, w / 2, y + 17.5 * u, `600 ${13 * u}px ${UI}`, t.color, 'center', false);
      y += 31 * u;
    }
    c.globalAlpha = 1;
  }

  vehiclePanel(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const v = g.player.vehicle;
    if (!v) return;
    const u = this.k.u;
    const pw = 200 * u,
      ph = 104 * u;
    const x = w - pw - 16,
      y = h - ph - 34;
    this.k.panel(c, x, y, pw, ph, 'rgba(40,224,255,0.4)');
    const kmh = Math.round((Math.abs(v.speed) / M) * 3.6);
    this.k.text(c, v.def.name.toUpperCase(), x + 12, y + 19 * u, `700 ${10.5 * u}px ${UI}`, 'rgba(255,255,255,0.75)', 'left', false);
    this.k.text(c, String(kmh), x + pw - 58 * u, y + 70 * u, `${46 * u}px ${DISPLAY}`, v.speed < -5 ? AMBER : '#ffffff', 'right', false);
    this.k.text(c, v.speed < -5 ? 'REV' : 'KM/H', x + pw - 14, y + 70 * u, `700 ${11 * u}px ${UI}`, CYAN, 'right', false);
    // body condition
    const f = v.healthFrac;
    rr(c, x + 12, y + ph - 18 * u, pw - 24, 7 * u, 3.5 * u);
    c.fillStyle = 'rgba(255,255,255,0.12)';
    c.fill();
    rr(c, x + 12, y + ph - 18 * u, Math.max(7 * u, (pw - 24) * f), 7 * u, 3.5 * u);
    c.fillStyle = v.onFire ? (Math.floor(this.k.t * 8) % 2 ? '#ff3b4e' : AMBER) : f > 0.5 ? GREEN : f > 0.25 ? AMBER : '#ff3b4e';
    c.fill();
    if (v.input.handbrake) this.k.text(c, 'DRIFT', x + 12, y + 68 * u, `700 ${11 * u}px ${UI}`, PINK, 'left', false);
  }

  pager(c: CanvasRenderingContext2D, g: Game, h: number): void {
    const m = g.messages.pager;
    if (!m) return;
    const u = this.k.u;
    const ch = getCharacter(m.from);
    const age = this.k.t - m.born;
    const slide = clamp01(age / 0.25) * clamp01((m.life - age) / 0.3);
    const pw = 400 * u;
    c.font = `${13.5 * u}px ${UI}`;
    const lines = this.k.wrap(c, m.text, pw - 92 * u - 18);
    const ph = Math.max(86 * u, 44 * u + lines.length * 18 * u);
    const x = 16 - (1 - slide) * (pw + 30),
      y = h - ph - 16;
    this.k.panel(c, x, y, pw, ph, ch.color);
    const typed = Math.floor(age * 60);
    drawPortrait(c, ch, x + 10, y + 10, 66 * u, this.k.t, typed < m.text.length ? 0.5 + 0.5 * Math.sin(this.k.t * 22) : 0);
    this.k.text(c, ch.name.toUpperCase(), x + 86 * u, y + 22 * u, `700 ${11.5 * u}px ${UI}`, ch.color, 'left', false);
    let left = typed;
    lines.forEach((l, i) => {
      if (left <= 0) return;
      this.k.text(c, l.slice(0, left), x + 86 * u, y + 42 * u + i * 18 * u, `${13.5 * u}px ${UI}`, '#f1f1f6', 'left', false);
      left -= l.length + 1;
    });
  }

  prompt(c: CanvasRenderingContext2D, g: Game, w: number): void {
    if (!g.interaction.prompt || g.dialog.active) return;
    const u = this.k.u;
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
    this.k.text(c, g.interaction.prompt, x + tw / 2, y + 17.5 * u, `700 ${13 * u}px ${UI}`, '#ffffff', 'center', false);
  }

  /** Directional arrow orbiting the player, pointing at the active objective. */
  gpsArrow(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const t = g.gps.target();
    if (!t || g.dialog.active || g.player.dead) return;
    const f = g.focus();
    const metres = dist(f.x, f.y, t.x, t.y) / M;
    if (metres < 14) return;
    const u = this.k.u;
    // looking around with the mouse: the arrow circles the crosshair, "up" is straight ahead
    const look = g.views.current.mouseLook;
    const s = look ? { x: w / 2, y: h / 2 } : g.camera.worldToScreen(f.x, f.y);
    const ang = Math.atan2(t.y - f.y, t.x - f.x) - (look ? g.player.lookYaw + Math.PI / 2 : 0);
    const R = Math.min(w, h) * 0.16 + Math.sin(this.k.t * 5) * 3;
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
    this.k.text(c, `${Math.round(metres)} m`, lx, ly + 4, `700 ${12 * u}px ${MONO}`, '#ffffff', 'center');
  }

  banner(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const b = g.messages.banner;
    if (!b) return;
    const age = this.k.t - b.born;
    if (age > b.life) {
      g.messages.banner = null;
      return;
    }
    const u = this.k.u;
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
    this.k.text(c, b.subtitle, w / 2, y + 34 * u, `600 ${17 * u}px ${UI}`, '#ffffff', 'center');
    c.globalAlpha = 1;
  }

  crosshair(c: CanvasRenderingContext2D, g: Game): void {
    const p = g.player;
    const m = g.input.mouse;
    const w = p.current.def;
    const blocked = p.vehicle !== null && !w.driveBy;
    const spread = w.kind === 'melee' ? 0 : (w.spread + p.bloom) * 190;
    const r = 7 + spread;
    c.save();
    // mouse-look views aim through the centre of the screen
    if (g.views.current.mouseLook) c.translate(g.camera.viewW / 2, g.camera.viewH / 2);
    else c.translate(m.x, m.y);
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

  down(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const u = this.k.u;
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
    this.k.text(c, dead ? 'The paramedics know you by name.' : 'The desk sergeant keeps your bail money.', w / 2, h / 2 + 40 * u, `600 ${17 * u}px ${UI}`, '#ffffff', 'center');
    c.globalAlpha = 1;
  }
}
