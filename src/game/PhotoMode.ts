import { M, clamp } from '../core/math';
import { PHOTO } from '../data/photo';
import { TEXT } from '../data/text';
import { Hitches } from '../systems/Hitches';
import type { Slot } from './Slot';
import { hitRect } from './types';

/**
 * Photo mode, this player's own (C; on a phone the camera button): the HUD gives way and
 * the camera orbits the hero or their car (the `orbit` rig reads `yaw`, `pitch`, `dist`);
 * the shutter asks the view for a picture (`takeShot`, read by `render/Photos.ts`). Once it is
 * taken (`taken`) and has been seen flying to the album (`seen`), the mode leaves by itself.
 * Only the view and the commands: while it is open the player is out of the action as
 * on the map (`Slot.halted`: the hero stands, the car brakes, alone the world waits, the
 * shared world is told only `halt`); the world hears of a picture only where its camera
 * stood (the `snap` intent: a monument in it is found, `game/Sightseeing.ts`).
 * The view the player had (first or third person, where they looked) is never touched,
 * so leaving gives it back as it was.
 */
export class PhotoMode {
  open = false;
  /** Where the camera looks round the hero: the view's yaw and pitch (radians), and how far away (metres). */
  yaw = 0;
  pitch = 0;
  dist = 0;
  /** The shutter was pressed: the view takes the picture at its next frame. */
  private shot = false;
  /** A picture was taken and is flying to the album: nothing more is taken or turned; then it was seen, and the mode leaves. */
  private keeping: '' | 'flying' | 'seen' = '';
  /** The mouse held down off the buttons: dragging turns the camera. */
  private drag: { x: number; y: number } | null = null;

  constructor(private readonly s: Slot) {}

  /** In from play; a car must stand (nearly) still: the shared world goes on meanwhile. A notice says why not. */
  tryOpen(): boolean {
    const s = this.s;
    const p = s.player;
    if (this.open || s.state !== 'playing' || s.mapOpen || s.dialog.active || p.dead || s.life.downKind) return false;
    const v = p.vehicle;
    if (v && Math.abs(v.speed) > (PHOTO.maxSpeed / 3.6) * M) {
      s.messages.notify(TEXT.photo.tooFast, '#ffc233');
      return false;
    }
    const o = PHOTO.orbit;
    this.open = true;
    this.yaw = p.lookYaw;
    this.pitch = o.startPitch;
    this.dist = this.limits().start;
    this.drag = null;
    this.shot = false;
    this.keeping = '';
    s.audio.uiMove();
    return true;
  }

  close(): void {
    this.open = false;
    this.drag = null;
    this.shot = false;
    this.keeping = '';
  }

  /** The view took the picture. */
  taken(): void {
    if (this.open) this.keeping = 'flying';
  }

  /** The view showed it going into the album (a mode opened anew meanwhile is not that picture's). */
  seen(): void {
    if (this.keeping) this.keeping = 'seen';
  }

  /** How near and far the camera goes, and where it starts: round the hero, or round their car by its length (a lorry's with its trailer). */
  limits(): { min: number; start: number; max: number } {
    const v = this.s.player.vehicle;
    const o = PHOTO.orbit;
    if (!v) return o.foot;
    const len = v.def.length / 2 + Hitches.reachBehind(v.def),
      k = o.car.perLength;
    return { min: Math.max(o.car.min, len * k.min), start: Math.max(o.car.start, len * k.start), max: Math.max(o.car.max, len * k.max) };
  }

  /** The view takes the picture now? Once per press. */
  takeShot(): boolean {
    const t = this.shot;
    this.shot = false;
    return t;
  }

  /** Once a rendered frame while open: turning, nearer and further, the shutter, leaving. */
  frame(): void {
    const s = this.s;
    const inp = s.input;
    const m = inp.mouse;
    const o = PHOTO.orbit;
    if (inp.pressed('photo') || this.keeping === 'seen') {
      this.leave();
      return;
    }
    // the mouse: a button (the computer's shutter and ✕ are the HUD's), or a drag that turns the camera
    if (m.pressed) {
      const hit = s.ui.buttons.find((b) => hitRect(b.rect, m.x, m.y))?.id;
      if (hit === 'close_photo') {
        this.leave();
        inp.consumeClick();
        return;
      }
      if (this.keeping) return;
      if (hit === 'shutter') this.shoot();
      else this.drag = { x: m.x, y: m.y };
    }
    // the picture is on its way: the view stays as it was taken
    if (this.keeping) return;
    if (this.drag && m.down) {
      this.turn((m.x - this.drag.x) * o.mouse, -(m.y - this.drag.y) * o.mouse);
      this.drag.x = m.x;
      this.drag.y = m.y;
    } else this.drag = null;
    // a finger's drag turns it as it turns the view
    this.turn(inp.turn.yaw, inp.turn.pitch);
    // the wheel, a pinch: nearer and further
    if (inp.zoom !== 1) {
      const l = this.limits();
      this.dist = clamp(this.dist / inp.zoom, l.min, l.max);
    }
    if (inp.pressed('shutter')) this.shoot();
  }

  private turn(yaw: number, pitch: number): void {
    const o = PHOTO.orbit;
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, o.pitchMin, o.pitchMax);
  }

  private shoot(): void {
    this.shot = true;
    this.s.audio.shutter();
    this.s.controls.intend({ do: 'snap', yaw: this.yaw, pitch: this.pitch, dist: this.dist });
  }

  /** Back to play, the mouse captured again (C and a click are gestures; Esc is not, a click then captures it). */
  leave(): void {
    this.close();
    this.s.audio.uiMove();
    this.s.input.lockPointer();
  }
}
