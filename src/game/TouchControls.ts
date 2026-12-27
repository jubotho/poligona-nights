import { buzz, safeArea } from '../core/Device';
import { M } from '../core/math';
import type { Finger } from '../core/TouchInput';
import { TOUCH, TOUCH_BUTTONS, TOUCH_STICK } from '../data/phone';
import type { TouchMode } from '../data/phone';
import type { Slot } from './Slot';
import { hitRect } from './types';
import type { TouchButton, TouchLayout } from './types';

/**
 * Fingers → commands on a phone (src/data/phone.ts says which buttons and where).
 * Each frame, before anything reads the commands: lay the buttons out for what the
 * player is doing (driving, on foot, the map, photo mode), give each new finger a meaning (a
 * button, the walking stick, turning the view, a click in menus) and keep feeding
 * it until it lifts. The layout is left in `s.ui.touch` for the HUD to draw
 * (render/hud/TouchPad.ts). A press and a knock are felt as a buzz, where the phone can.
 */
export class TouchControls {
  private readonly layout: TouchLayout = { mode: 'none', buttons: [], stick: null, portrait: false, inset: { l: 0, r: 0, t: 0, b: 0 } };
  private insetFor = '';
  private stickAt = { x: 0, y: 0 };
  private jolt = 0;
  /** The held button that has gone over to its `standing` command, until it is let go or the gas is pressed. */
  private standing = '';

  constructor(private readonly s: Slot) {}

  frame(): void {
    const s = this.s;
    const inp = s.input;
    const fingers = inp.touches?.fingers;
    if (!fingers) return;
    const w = s.camera.viewW,
      h = s.camera.viewH;
    if (this.insetFor !== `${w}x${h}`) {
      this.insetFor = `${w}x${h}`;
      this.layout.inset = safeArea();
    }
    const L = this.layout;
    L.portrait = h > w * 1.05;
    if (L.portrait && s.state === 'playing') {
      // held upright: wait for the phone to turn sideways
      s.state = 'paused';
      s.audio.quiet();
      s.session.save();
    }
    L.mode = this.mode();
    // a knock is felt as well as seen
    const jolt = s.camera.jolt;
    if (jolt - this.jolt > TOUCH.buzz.jolt) buzz(TOUCH.buzz.knock + TOUCH.buzz.knockMore * jolt);
    this.jolt = jolt;
    // playing: the screen must not dim under a thumb that holds the gas
    inp.keepAwake(s.state === 'playing');
    this.place(w, h);
    s.ui.touch = L;

    inp.releaseHeld();
    inp.stick.x = inp.stick.y = 0;
    L.stick = null;
    for (const f of fingers.values()) {
      if (f.isNew) f.owner = this.claim(f, w, h);
      this.feed(f, w, h);
    }
    this.giveStanding();
    if (!L.stick && L.mode === 'foot') {
      const s = Math.min(w, h);
      const x = L.inset.l * TOUCH.thumbInset + TOUCH_STICK.x * s,
        y = h - L.inset.b - TOUCH_STICK.y * s;
      L.stick = { x, y, kx: x, ky: y, r: TOUCH_STICK.radius * s, active: false };
    }
  }

  private mode(): TouchMode {
    const s = this.s;
    if (s.state !== 'playing' || s.dialog.active || s.player.dead) return 'none';
    if (s.photo.open) return 'photo';
    if (s.mapOpen) return 'map';
    // riding with someone: no wheel, no pedals, only the way out
    return s.driving ? (s.driving.def.plane ? 'plane' : 'car') : s.player.vehicle ? 'ride' : 'foot';
  }

  /** The buttons of this mode, where they are on this screen. */
  private place(w: number, h: number): void {
    const s = Math.min(w, h),
      ins = this.layout.inset;
    const prompt = this.s.interaction.prompt;
    const L = this.layout;
    L.buttons.length = 0;
    for (const def of TOUCH_BUTTONS) {
      if (!def.modes.includes(L.mode) || (def.context && !prompt)) continue;
      if (def.needs === 'hose' && !this.s.driving?.hose) continue;
      if (def.needs === 'radio' && !this.s.driving?.def.radio) continue;
      if (def.needs === 'arms' && this.s.arsenal.owned.length < 2) continue;
      if (def.needs === 'cocoa' && (this.s.arsenal.cups < 1 || (this.s.player.frost.frozen <= 0 && this.s.player.frost.cold < 0.15))) continue;
      // bottom corners: under the thumbs, clear of the notch anyway
      const side = def.from[0] === 'b' ? TOUCH.thumbInset : 1;
      const cx = def.from[1] === 'l' ? ins.l * side + def.x * s : w - ins.r * side - def.x * s;
      const cy = def.from[0] === 't' ? ins.t + def.y * s : h - ins.b - def.y * s;
      const bw = def.w * s,
        bh = def.h * s;
      L.buttons.push({ def, rect: { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh }, label: def.context ? prompt.toUpperCase() : def.label, down: false });
    }
  }

  /** The button under a point (a little outside counts), of one group if given. */
  private buttonAt(x: number, y: number, group?: string): TouchButton | null {
    const s = this.s;
    const pad = TOUCH.slack * Math.min(s.camera.viewW, s.camera.viewH);
    let best: TouchButton | null = null,
      bestD = Infinity;
    for (const b of this.layout.buttons) {
      if (group !== undefined && b.def.group !== group) continue;
      const r = b.rect;
      const dx = Math.max(r.x - x, 0, x - r.x - r.w),
        dy = Math.max(r.y - y, 0, y - r.y - r.h);
      const d = Math.hypot(dx, dy);
      if (d <= pad && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    return best;
  }

  /** What a finger that just landed means. */
  private claim(f: Finger, w: number, h: number): string {
    const s = this.s;
    const inp = s.input;
    const mode = this.layout.mode;
    const b = this.buttonAt(f.x, f.y);
    if (b) {
      buzz(TOUCH.buzz.press);
      if (!b.def.hold) inp.tap(b.def.action);
      return 'b:' + b.def.id;
    }
    if (mode === 'car' || mode === 'plane' || mode === 'ride' || mode === 'foot') {
      const mm = s.ui.minimapRect;
      if (mm && hitRect(mm, f.x, f.y)) {
        inp.tap('map');
        return 'done';
      }
      if (mode === 'foot' && f.x < w * TOUCH_STICK.zoneW && f.y > h * (1 - TOUCH_STICK.zoneH)) {
        this.stickAt = { x: f.x, y: f.y };
        return 'stick';
      }
      return 'look';
    }
    if (mode === 'photo') {
      // a finger turns the camera round the hero; a second one pinches it nearer or further
      for (const o of inp.touches!.fingers.values()) if (o !== f && o.owner === 'look' && !o.up) return 'pinch';
      return 'look';
    }
    // menus, talking, the map: a finger is a mouse, a second one on the map pinches
    for (const o of inp.touches!.fingers.values()) {
      if (o !== f && o.owner === 'mouse' && !o.up) return mode === 'map' ? 'pinch' : 'done';
    }
    return 'mouse';
  }

  /**
   * A held button with a `standing` command (the drift): its own while the vehicle moves, the
   * other once it has all but stopped. It stays there while it backs, however fast; the gas ends it.
   */
  private giveStanding(): void {
    const inp = this.s.input;
    const v = this.s.driving;
    const b = this.layout.buttons.find((o) => o.down && o.def.standing);
    if (!b?.def.standing || !v || inp.isDown('up')) this.standing = '';
    else if (Math.hypot(v.vx, v.vy) < TOUCH.standing * M) this.standing = b.def.id;
    if (b?.def.standing) inp.hold(this.standing === b.def.id ? b.def.standing : b.def.action);
  }

  /** Keep a finger doing what it means. */
  private feed(f: Finger, w: number, h: number): void {
    const s = this.s;
    const inp = s.input;
    const L = this.layout;
    if (f.owner.startsWith('b:')) {
      const id = f.owner.slice(2);
      const own = L.buttons.find((b) => b.def.id === id);
      if (!own || f.up) return;
      if (!own.def.hold) {
        own.down = true;
        return;
      }
      // a held button: the finger may slide onto its neighbour (◀ to ▶, gas to drift)
      const b = own.def.group ? this.buttonAt(f.x, f.y, own.def.group) : this.buttonAt(f.x, f.y) === own ? own : null;
      if (b) {
        if (!b.def.standing) inp.hold(b.def.action);
        b.down = true;
      }
    } else if (f.owner === 'stick') {
      const s = Math.min(w, h),
        R = TOUCH_STICK.radius * s;
      let dx = f.x - this.stickAt.x,
        dy = f.y - this.stickAt.y;
      const len = Math.hypot(dx, dy);
      if (len > R) {
        // the stick follows a thumb that runs past its edge
        this.stickAt.x = f.x - (dx / len) * R;
        this.stickAt.y = f.y - (dy / len) * R;
        dx = (dx / len) * R;
        dy = (dy / len) * R;
      }
      if (!f.up && len > TOUCH_STICK.dead * R) {
        inp.stick.x = dx / R;
        inp.stick.y = dy / R;
      }
      if (!f.up) L.stick = { x: this.stickAt.x, y: this.stickAt.y, kx: this.stickAt.x + dx, ky: this.stickAt.y + dy, r: R, active: true };
    } else if (f.owner === 'look') {
      // two fingers pinching in photo mode only bring the camera nearer, they do not turn it
      if (L.mode === 'photo' && [...inp.touches!.fingers.values()].some((o) => o.owner === 'pinch' && !o.up)) return;
      inp.turn.yaw += (f.x - f.px) * TOUCH.look;
      inp.turn.pitch -= (f.y - f.py) * TOUCH.look;
    } else if (f.owner === 'mouse') {
      const m = inp.mouse;
      m.x = f.x;
      m.y = f.y;
      if (f.isNew) m.pressed = m.down = true;
      if (f.up) {
        m.down = false;
        m.released = true;
      }
    } else if (f.owner === 'pinch') {
      let other: Finger | undefined;
      for (const o of inp.touches!.fingers.values()) if (o.owner === 'mouse' || o.owner === 'look') other = o;
      if (!other) return;
      const now = Math.hypot(f.x - other.x, f.y - other.y),
        before = Math.hypot(f.px - other.px, f.py - other.py);
      if (!f.isNew && before > 8) inp.zoom *= now / before;
      // two fingers on the map are not a tap
      if (s.ui.mapDrag) s.ui.mapDrag.moved += 1000;
    }
  }
}
