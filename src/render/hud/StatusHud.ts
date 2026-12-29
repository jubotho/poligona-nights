import { airspeed, stallSpeed } from '../../entities/flight';
import { TEXT } from '../../data/text';
import { M, TAU, clamp, clamp01, dist } from '../../core/math';
import { getCharacter } from '../../data/characters';
import { JOB_MARK } from '../../data/jobs';
import type { GpsTarget } from '../../game/Gps';
import { MAX_STARS } from '../../data/wanted';
import { PLAYER_MARKS } from '../../data/net';
import { drawPortrait } from '../PortraitRenderer';
import type { Slot } from '../../game/Slot';
import { DISPLAY, UI, MONO, PINK, CYAN, AMBER, GREEN, rr } from './kit';
import type { HudKit } from './kit';
import { drawClock } from './ClockHud';

/** The ring of a side line's arrow, of the one outside it. */
const SIDE_RING = 0.78;

/** The in-play overlays: cash / health / stars, objective, toasts, pager, prompts, GPS arrow, banners, the hospital and arrest screens. */
export class StatusHud {
  constructor(
    private readonly k: HudKit,
  ) {}

  vignettes(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const p = me.player;
    const hurt = Math.max(p.hurtFlash * 0.55, p.health < 30 && !p.dead ? 0.22 + Math.sin(this.k.t * 6) * 0.1 : 0);
    if (hurt > 0.01) {
      const gr = c.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.8);
      gr.addColorStop(0, 'rgba(255,0,40,0)');
      gr.addColorStop(1, `rgba(255,0,40,${hurt})`);
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
    }
    if (me.wanted.level > 0 && me.wanted.seen) {
      // red / blue wash on the screen edges while the law has eyes on you
      const phase = Math.floor(this.k.t * 3.5) % 2 === 0;
      const a = 0.11 + me.wanted.level * 0.018;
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

  status(c: CanvasRenderingContext2D, me: Slot, w: number): void {
    const u = this.k.u;
    const p = me.player;
    // on a phone, keep clear of the pause button in the corner
    const pause = me.ui.touch?.buttons.find((b) => b.def.action === 'pause');
    const right = pause ? pause.rect.x - 12 : w - 18 - this.k.inset.r;
    // wanted stars
    const lvl = me.wanted.level;
    const evading = me.wanted.evading;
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
    this.k.text(c, '$' + Math.round(me.displayCash).toLocaleString('en-US'), right, cashY, `${32 * u}px ${DISPLAY}`, '#b6f5a4', 'right');
    // health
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
    bar(p.health / p.maxHealth, p.health < 30 ? '#ff3b4e' : PINK, TEXT.hud.health);
    drawClock(this.k, c, me, right - bw, by + 2 * u, bw);
  }

  /** What to do now, at the top in the middle. Answers how far down the screen it comes (0: nothing is there). */
  objective(c: CanvasRenderingContext2D, me: Slot, w: number): number {
    const u = this.k.u;
    const q = me.quests.active;
    const maxW = Math.min(600, w - 2 * (220 * u + 30));
    if (maxW < 200) return 0;
    if (!q) {
      const next = me.quests.nextStoryQuest();
      const ph = next ? me.g.booths.find((p) => p.id === next.booth) : null;
      if (!ph || me.dialog.active) return 0;
      c.font = `600 ${13 * u}px ${UI}`;
      const label = TEXT.hud.ringing(ph.label);
      const tw = c.measureText(label).width + 44;
      this.k.panel(c, w / 2 - tw / 2, 16, tw, 30 * u, 'rgba(255,46,136,0.5)', 15 * u);
      c.fillStyle = PINK;
      c.beginPath();
      c.arc(w / 2 - tw / 2 + 17, 16 + 15 * u, 4 + Math.sin(this.k.t * 6) * 1.5, 0, TAU);
      c.fill();
      this.k.text(c, label, w / 2 + 10, 16 + 19.5 * u, `600 ${13 * u}px ${UI}`, '#ffffff', 'center', false);
      return 16 + 30 * u;
    }
    c.font = `600 ${15 * u}px ${UI}`;
    const lines = this.k.wrap(c, me.quests.objectiveText(), maxW - 32);
    const hint = q.hint;
    const hgt = 30 * u + lines.length * 20 * u + (hint ? 18 * u : 0) + 6;
    const x = w / 2 - maxW / 2;
    const giver = getCharacter(q.def.giver);
    this.k.panel(c, x, 16, maxW, hgt, giver.color);
    this.k.text(c, `${q.def.title.toUpperCase()}  ·  ${q.index + 1}/${q.def.steps.length}`, x + 16, 16 + 19 * u, `700 ${11 * u}px ${UI}`, giver.color, 'left', false);
    lines.forEach((l, i) => this.k.text(c, l, x + 16, 16 + 40 * u + i * 20 * u, `600 ${15 * u}px ${UI}`, '#ffffff', 'left', false));
    if (hint) this.k.text(c, '▸ ' + hint, x + 16, 16 + 40 * u + lines.length * 20 * u, `700 ${12 * u}px ${UI}`, AMBER, 'left', false);
    return 16 + hgt;
  }

  toasts(c: CanvasRenderingContext2D, me: Slot, w: number): void {
    const u = this.k.u;
    let y = 128 * u + (me.quests.active ? 30 * u : 0);
    for (const t of me.messages.toasts) {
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

  vehiclePanel(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const v = me.player.vehicle;
    if (!v) return;
    const u = this.k.u;
    if (this.k.touch) {
      this.speedo(c, v, w, h);
      return;
    }
    const pw = 200 * u,
      ph = 104 * u;
    const x = w - pw - 16,
      y = h - ph - 34;
    this.k.panel(c, x, y, pw, ph, 'rgba(40,224,255,0.4)');
    const kmh = Math.round((v.flight ? airspeed(v) : Math.abs(v.speed) / M) * 3.6);
    if (v.flight) this.flightLine(c, v, x + 12, y + 33 * u, pw - 24, `700 ${10.5 * u}px ${UI}`);
    this.k.text(c, v.def.name.toUpperCase(), x + 12, y + 19 * u, `700 ${10.5 * u}px ${UI}`, 'rgba(255,255,255,0.75)', 'left', false);
    this.k.text(c, String(kmh), x + pw - 58 * u, y + 70 * u, `${46 * u}px ${DISPLAY}`, v.speed < -5 ? AMBER : '#ffffff', 'right', false);
    this.k.text(c, v.speed < -5 ? TEXT.hud.reverse : TEXT.hud.kmh, x + pw - 14, y + 70 * u, `700 ${11 * u}px ${UI}`, CYAN, 'right', false);
    // body condition
    const f = v.healthFrac;
    rr(c, x + 12, y + ph - 18 * u, pw - 24, 7 * u, 3.5 * u);
    c.fillStyle = 'rgba(255,255,255,0.12)';
    c.fill();
    rr(c, x + 12, y + ph - 18 * u, Math.max(7 * u, (pw - 24) * f), 7 * u, 3.5 * u);
    c.fillStyle = v.onFire ? (Math.floor(this.k.t * 8) % 2 ? '#ff3b4e' : AMBER) : f > 0.5 ? GREEN : f > 0.25 ? AMBER : '#ff3b4e';
    c.fill();
    if (v.input.handbrake) this.k.text(c, TEXT.hud.drift, x + 12, y + 68 * u, `700 ${11 * u}px ${UI}`, PINK, 'left', false);
  }

  /** On a phone: just the speed and the car's condition, low in the middle between the thumbs. */
  private speedo(c: CanvasRenderingContext2D, v: NonNullable<Slot['player']['vehicle']>, w: number, h: number): void {
    const u = this.k.u;
    const pw = 120 * u,
      ph = 50 * u;
    const x = w / 2 - pw / 2,
      y = h - ph - 26 - this.k.inset.b;
    this.k.panel(c, x, y, pw, ph, 'rgba(40,224,255,0.4)');
    const kmh = Math.round((v.flight ? airspeed(v) : Math.abs(v.speed) / M) * 3.6);
    // a plane: its height and throttle above the panel
    if (v.flight) this.flightLine(c, v, x, y - 8 * u, pw, `700 ${10 * u}px ${UI}`);
    this.k.text(c, String(kmh), x + pw * 0.62, y + 32 * u, `${30 * u}px ${DISPLAY}`, v.speed < -5 ? AMBER : '#ffffff', 'right', false);
    this.k.text(c, v.speed < -5 ? TEXT.hud.reverse : TEXT.hud.kmh, x + pw * 0.66, y + 32 * u, `700 ${10 * u}px ${UI}`, CYAN, 'left', false);
    const f = v.healthFrac;
    rr(c, x + 10, y + ph - 11 * u, pw - 20, 5 * u, 2.5 * u);
    c.fillStyle = 'rgba(255,255,255,0.12)';
    c.fill();
    rr(c, x + 10, y + ph - 11 * u, Math.max(5 * u, (pw - 20) * f), 5 * u, 2.5 * u);
    c.fillStyle = v.onFire ? (Math.floor(this.k.t * 8) % 2 ? '#ff3b4e' : AMBER) : f > 0.5 ? GREEN : f > 0.25 ? AMBER : '#ff3b4e';
    c.fill();
  }

  /** A plane's height over the ground and its throttle lever on one line, and a warning as its wings stall. */
  private flightLine(c: CanvasRenderingContext2D, v: NonNullable<Slot['player']['vehicle']>, x: number, y: number, w: number, font: string): void {
    const f = v.flight!;
    const metres = Math.round(f.z / M);
    this.k.text(c, `${metres} ${TEXT.hud.metres}`, x, y, font, '#ffffff', 'left', false);
    this.k.text(c, `${TEXT.hud.lever} ${Math.round(f.lever * 100)}%`, x + w, y, font, CYAN, 'right', false);
    if (f.z > 0 && airspeed(v) < stallSpeed(v) * 1.08 && Math.floor(this.k.t * 4) % 2) this.k.text(c, TEXT.hud.stall, x + w / 2, y, font, '#ff3b4e', 'center', false);
  }

  /** A character's message. Answers how far up the screen it reaches from the bottom-left corner (`h`: it is not there). */
  pager(c: CanvasRenderingContext2D, me: Slot, h: number): number {
    const m = me.messages.pager;
    if (!m) return h;
    const u = this.k.u;
    const ch = getCharacter(m.from);
    const age = this.k.t - m.born;
    const slide = clamp01(age / 0.25) * clamp01((m.life - age) / 0.3);
    // on a phone the thumbs are below: the message comes in under the minimap
    const mm = this.k.touch ? me.ui.minimapRect : null;
    const pw = mm ? Math.min(400 * u, me.camera.viewW * 0.46) : 400 * u;
    c.font = `${13.5 * u}px ${UI}`;
    const lines = this.k.wrap(c, m.text, pw - 92 * u - 18);
    const ph = Math.max(86 * u, 44 * u + lines.length * 18 * u);
    const x0 = 16 + this.k.inset.l;
    const x = x0 - (1 - slide) * (pw + x0 + 14),
      y = mm ? mm.y + mm.h + 10 : h - ph - 16;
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
    return mm ? h : y;
  }

  prompt(c: CanvasRenderingContext2D, me: Slot, w: number): void {
    if (!me.interaction.prompt || me.dialog.active) return;
    const u = this.k.u;
    const s = me.camera.worldToScreen(me.interaction.promptX, me.interaction.promptY);
    // a phone shows what to do on its action button; a computer names the key
    const text = this.k.touch ? me.interaction.prompt : `[F] ${me.interaction.prompt}`;
    c.font = `700 ${13 * u}px ${UI}`;
    const tw = c.measureText(text).width + 24;
    const x = clamp(s.x - tw / 2, 8, w - tw - 8),
      y = s.y - 58 * u;
    rr(c, x, y, tw, 26 * u, 13 * u);
    c.fillStyle = 'rgba(8,8,18,0.86)';
    c.fill();
    c.strokeStyle = CYAN;
    c.lineWidth = 1.4;
    c.stroke();
    this.k.text(c, text, x + tw / 2, y + 17.5 * u, `700 ${13 * u}px ${UI}`, '#ffffff', 'center', false);
  }

  /**
   * Arrows orbiting the player: red to the main line; inside it, faint, blue to the mission of
   * the paper and green to the job on the street; grey (outside them) to each other player, named.
   */
  gpsArrow(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    if (me.dialog.active || me.player.dead) return;
    for (const o of me.gps.players()) {
      if (o.metres >= PLAYER_MARKS.near) this.arrow(c, me, w, h, o, PLAYER_MARKS.color, 1.24, 0.7, o.label);
    }
    const main = me.gps.main();
    if (main) this.arrow(c, me, w, h, main, PINK, 1);
    // each on a ring of its own, inside those before it
    let ring = main ? SIDE_RING : 1;
    c.save();
    c.globalAlpha *= JOB_MARK.sideArrow;
    for (const t of [me.gps.daily(), me.gps.job()]) {
      if (!t || t.line === 'main') continue;
      this.arrow(c, me, w, h, t, JOB_MARK[t.line], ring);
      ring *= SIDE_RING;
    }
    c.restore();
  }

  /** One arrow on a ring `scale` of the red one's, `size` of its size; `name`: written outside it, with how far. */
  private arrow(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, t: GpsTarget, color: string, scale: number, size = 1, name = ''): void {
    const f = me.focus();
    const metres = dist(f.x, f.y, t.x, t.y) / M;
    if (metres < 14) return;
    const u = this.k.u;
    const a = u * size;
    // the arrow circles the screen centre; "up" is straight ahead, where you look
    const s = { x: w / 2, y: h / 2 };
    const ang = Math.atan2(t.y - f.y, t.x - f.x) - me.player.lookYaw - Math.PI / 2;
    const R = (Math.min(w, h) * 0.16 + Math.sin(this.k.t * 5) * 3) * scale;
    const ax = s.x + Math.cos(ang) * R,
      ay = s.y + Math.sin(ang) * R;
    c.save();
    c.translate(ax, ay);
    c.rotate(ang);
    c.fillStyle = color;
    c.strokeStyle = 'rgba(8,6,20,0.9)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(17 * a, 0);
    c.lineTo(-9 * a, 11 * a);
    c.lineTo(-3 * a, 0);
    c.lineTo(-9 * a, -11 * a);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
    if (name) {
      const nx = s.x + Math.cos(ang) * (R + 26 * u),
        ny = s.y + Math.sin(ang) * (R + 26 * u);
      this.k.text(c, name, nx, ny, `700 ${12 * u}px ${UI}`, '#ffffff', 'center');
      this.k.text(c, `${Math.round(metres)} m`, nx, ny + 13 * u, `700 ${10 * u}px ${MONO}`, color, 'center');
      return;
    }
    const lx = s.x + Math.cos(ang) * (R - 30 * u),
      ly = s.y + Math.sin(ang) * (R - 30 * u);
    this.k.text(c, `${Math.round(metres)} m`, lx, ly + 4, `700 ${12 * u}px ${MONO}`, '#ffffff', 'center');
  }

  banner(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const b = me.messages.banner;
    if (!b) return;
    const age = this.k.t - b.born;
    if (age > b.life) {
      me.messages.banner = null;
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
    c.fillRect(0, y - 62 * u, w, (b.detail ? 144 : 118) * u);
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
    if (b.detail) this.k.text(c, b.detail, w / 2, y + 60 * u, `500 ${15 * u}px ${UI}`, '#c9cde6', 'center');
    c.globalAlpha = 1;
  }

  down(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const u = this.k.u;
    const dead = me.life.downKind === 'dead';
    const a = clamp01((3.6 - me.life.respawnTimer) / 0.6);
    c.fillStyle = dead ? `rgba(240,244,250,${0.55 * a})` : `rgba(8,18,70,${0.55 * a})`;
    c.fillRect(0, 0, w, h);
    c.globalAlpha = a;
    const title = dead ? TEXT.hud.hospital : TEXT.hud.arrested;
    c.font = `${96 * u}px ${DISPLAY}`;
    c.textAlign = 'center';
    c.fillStyle = dead ? CYAN : PINK;
    c.fillText(title, w / 2 - 4, h / 2 + 3);
    c.fillStyle = dead ? '#3a7bd5' : '#6f9bff';
    c.fillText(title, w / 2, h / 2);
    this.k.text(c, dead ? TEXT.hud.hospitalSub : TEXT.hud.arrestedSub, w / 2, h / 2 + 40 * u, `600 ${17 * u}px ${UI}`, '#ffffff', 'center');
    c.globalAlpha = 1;
  }
}
