import { ART } from '../data/art';
import { TEXT } from '../data/text';
import { M, angleLerp, clamp } from '../core/math';
import { HINTS } from '../data/hints';
import { MAP_ZOOM } from '../data/map';
import { AIM, LOOK_PITCH_LIMIT } from '../data/views';
import { ON_FOOT } from '../data/onFoot';
import { noseUp } from '../entities/flight';
import { aimAt } from '../entities/hose';
import type { Intent } from './Intents';
import { playIntent } from './Intents';
import type { Slot } from './Slot';
import { hitRect } from './types';

/**
 * The player's commands (`InputManager`: held actions, presses, the stick, turning,
 * zooming, whatever device gave them) → what the player wants. `frame()` runs once
 * per rendered frame (menus, dialog, map, edge-triggered actions); `drive()` runs
 * inside the fixed step and turns held commands into movement. Keep device handling
 * out of here and game rules elsewhere.
 */
export class PlayerControls {
  /** Seconds since the mouse last turned the view (a car's camera swings back behind it). */
  private idleLook = 99;
  /** Out of the action as last told (`halt`): only the shared world is told. */
  private halted = false;
  /**
   * Where this player's intents go: played at once on their slot, or (the shared world)
   * sent to the game server. True when it did something.
   */
  intend: (it: Intent) => boolean;
  /** A menu choice the game itself does not handle (the shared world's 'shared', 'leave'; 'discord', 'viber'); true = taken. */
  menuHook: ((choice: string) => boolean) | null = null;

  constructor(private readonly s: Slot) {
    this.intend = (it) => playIntent(s, it);
  }

  /** A new press (of anything, or a finger that lands) shuts a cover, and still does what it does. The card of a good end stays: its player may be driving. */
  private shutArt(): void {
    const { ui, input, messages, g } = this.s;
    const b = messages.banner;
    if (b?.show !== 'cover') ui.artShut = '';
    else if (g.uiTime - b.born > ART.least && (input.anyPressed() || [...(input.touches?.fingers.values() ?? [])].some((f) => f.isNew))) ui.artShut = b.art;
  }

  /** `dtReal` seconds since the last frame; `dtLook` of them for the look settling behind a car. */
  frame(dtReal: number, dtLook = dtReal): void {
    const s = this.s;
    const inp = s.input;
    const m = inp.mouse;
    // the device's clock: the first player's frames drive it (the only one in the browser)
    if (s.g.slots[0] === s) s.g.uiTime += dtReal;
    s.touchControls.frame();
    s.hints.frame(dtReal);
    this.shutArt();

    if (inp.pressed('mute')) {
      s.audio.setMuted(!s.audio.muted);
      s.messages.notify(s.audio.muted ? TEXT.notice.audioOff : TEXT.notice.audioOn, '#28e0ff');
    }
    if (inp.pressed('diag')) {
      s.ui.diag = !s.ui.diag;
      s.messages.notify(s.ui.diag ? TEXT.notice.diagOn : TEXT.notice.diagOff, '#28e0ff');
    }

    if (s.state === 'menu') {
      let choice: string | null = this.clickedButton();
      const only = s.session.sharedOnly;
      if (inp.pressed('confirm') || inp.codePressed('Space')) choice = only ? 'shared' : s.session.hasSave ? 'continue' : 'new';
      if (inp.codePressed('KeyN') && !only) choice = 'new';
      if (choice && this.menuHook?.(choice)) return;
      if (only) choice = null;
      if (choice === 'continue') s.session.continueGame();
      else if (choice === 'new') s.session.newGame();
      // the click or key that starts play also captures the mouse
      if (choice) inp.lockPointer();
      return;
    }

    // photo mode lasts while playing (a phone held upright pauses; the hero went down; someone talks)
    if (s.photo.open && (s.state !== 'playing' || s.player.dead || s.life.downKind || s.dialog.active)) s.photo.close();
    if (inp.pressed('pause')) {
      if (s.photo.open) s.photo.close();
      else if (s.mapOpen) s.mapOpen = false;
      else if (s.page.open) s.page.back();
      else if (s.state === 'paused') {
        s.state = 'playing';
        inp.lockPointer();
      }
      else if (!s.dialog.active) {
        s.state = 'paused';
        s.page.close();
        s.audio.quiet();
        s.session.save();
      }
      s.audio.uiMove();
    }
    if (inp.pressed('inventory')) this.inventory();
    this.pointer();
    if (s.state === 'paused') {
      let choice = this.clickedButton();
      if (inp.pressed('confirm')) choice = s.page.open ? 'page_back' : 'resume';
      if (s.album.open && !choice) choice = inp.pressed('left') ? 'picture_prev' : inp.pressed('right') ? 'picture_next' : '';
      if (choice && this.menuHook?.(choice)) return;
      if (choice && s.page.choose(choice)) {
        // a page's own button
      } else if (choice === 'resume') s.state = 'playing';
      else if (choice === 'new' && !s.g.shared) s.session.newGame();
      if (choice === 'resume' || choice === 'new') inp.lockPointer();
      else if (choice === 'mute') s.audio.setMuted(!s.audio.muted);
      else if (choice === 'diag') s.ui.diag = !s.ui.diag;
      else if (choice === 'cap') s.ui.cap = !s.ui.cap;
      else if (choice === 'hints') s.hints.step();
      else if (choice === 'ice') this.intend({ do: 'icePlay', on: !s.icePlay });
      else if (choice === 'tag') this.intend({ do: 'tag' });
      else if (choice === 'time' && !s.g.shared) s.g.clock.next();
      if (choice) s.audio.uiSelect();
      this.tellHalted();
      return;
    }

    // the hour is everyone's in the shared world: only a player alone may skip it
    if (inp.pressed('time') && !s.g.shared) s.g.clock.next();
    if (s.photo.open) {
      s.photo.frame();
      this.tellHalted();
      return;
    }
    if (inp.pressed('map') && !s.dialog.active && !s.player.dead) {
      s.mapOpen = !s.mapOpen;
      s.audio.uiMove();
      if (s.mapOpen) {
        const f = s.focus();
        s.ui.mapCx = f.x;
        s.ui.mapCy = f.y;
        s.audio.quiet();
      }
    }
    this.tellHalted();
    if (s.mapOpen) {
      this.map();
      return;
    }
    if (s.dialog.active) {
      this.dialog();
      return;
    }

    // ---- gameplay edges
    const p = s.player;
    if (inp.pressed('photo') && s.photo.tryOpen()) {
      this.tellHalted();
      return;
    }
    if (inp.pressed('help')) s.messages.notify(TEXT.hints.level(s.hints.step(), HINTS.key), '#28e0ff');
    if (inp.pressed('interact')) this.intend({ do: 'interact' });
    if (inp.pressed('action') && !p.vehicle) this.intend({ do: 'jump' });
    if (inp.pressed('horn') && p.vehicle) this.intend({ do: 'horn' });
    if (inp.pressed('radio') && s.driving?.def.radio) this.intend({ do: 'radio' });
    if (inp.pressed('arm') && !p.vehicle && s.arsenal.owned.length > 1) this.intend({ do: 'arm' });
    if (inp.pressed('eat') && s.eating.next()) this.intend({ do: 'eat' });
    if (inp.pressed('warm') && s.arsenal.cups > 0) this.intend({ do: 'warm' });
    if (!inp.pointerLocked && m.pressed) {
      // a click captures the mouse
      inp.lockPointer();
      inp.consumeClick();
    }
    this.look(dtLook);
  }

  /** The inventory, open and shut: straight from play (and back to it), or from the pause screen as its button does. */
  private inventory(): void {
    const s = this.s;
    if (s.page.open === 'inventory') s.page.back();
    else if (s.state === 'paused') {
      if (s.page.open) return;
      s.page.choose('inventory');
    } else if (s.state === 'playing' && !s.mapOpen && !s.photo.open && !s.dialog.active && !s.player.dead && !s.life.downKind) {
      s.page.show('inventory');
      s.audio.quiet();
      s.session.save();
    } else return;
    s.audio.uiMove();
  }

  /** The shared world goes on while a player is paused, on the map or taking a picture: the server hears so, and stops their hero. */
  private tellHalted(): void {
    const s = this.s;
    if (!s.g.shared || s.halted === this.halted) return;
    this.halted = s.halted;
    this.intend({ do: 'halt', on: s.halted });
  }

  /** The mouse is captured while playing; losing it (Esc) pauses. */
  private pointer(): void {
    const s = this.s;
    const inp = s.input;
    // photo mode lets the mouse go: it drags the camera and clicks the shutter
    const free = s.state === 'playing' && !s.mapOpen && !s.photo.open && !s.dialog.active;
    if (!free) inp.unlockPointer();
    if (free && inp.lockLost && !s.player.dead) {
      s.state = 'paused';
      s.audio.quiet();
      s.session.save();
    }
  }

  /** Turning (the mouse, a finger) turns the view; the player faces the point at the screen centre. */
  private look(dt: number): void {
    const s = this.s;
    const t = s.input.turn;
    const p = s.player;
    if (t.yaw !== 0 || t.pitch !== 0) {
      p.lookYaw += t.yaw;
      p.lookPitch = clamp(p.lookPitch + t.pitch, -LOOK_PITCH_LIMIT, LOOK_PITCH_LIMIT);
      this.idleLook = 0;
    } else this.idleLook += dt;
    const v = p.vehicle;
    // spraying, the view stays where the water is aimed
    if (v && this.idleLook > 0.8 && !(s.driving === v && v.hose?.on)) {
      // driving: the camera settles back behind the car (at once from the driver's eyes)
      const k = 1 - Math.exp(-(s.views.current.rig === 'eye' ? 9 : 3.5) * dt);
      p.lookYaw = angleLerp(p.lookYaw, v.angle, k);
      // flying: the camera looks along the plane's climb, a little from above
      const eye = s.views.current.rig === 'eye';
      const level = v.flight ? (eye ? clamp(noseUp(v), -1.2, 1.2) : clamp(noseUp(v) * 0.7, -0.9, 0.9) - 0.12) : -0.06;
      p.lookPitch += (level - p.lookPitch) * k;
    }
    const f = s.focus();
    const fx = Math.cos(p.lookYaw),
      fy = Math.sin(p.lookYaw);
    const c = s.camera.screenToWorld(s.camera.viewW / 2, s.camera.viewH / 2);
    const along = (c.x - f.x) * fx + (c.y - f.y) * fy;
    const { near, far } = AIM;
    if (along > near * M && along < far * M) {
      p.aimX = c.x;
      p.aimY = c.y;
    } else {
      // at your feet or at the sky: straight ahead, under the middle of the screen (the camera stands over a shoulder)
      const d = (p.lookPitch < 0 && along <= near * M ? near : far) * M;
      const view = s.views.current;
      const side = v || view.rig !== 'shoulder' ? 0 : view.foot.side * M;
      p.aimX = f.x + fx * d - fy * side;
      p.aimY = f.y + fy * d + fx * side;
    }
  }

  /** Inside the fixed step: held direction keys move the player or drive the car. */
  drive(): void {
    const s = this.s;
    const inp = s.input;
    const p = s.player;
    const locked = s.dialog.active || p.dead;
    const stick = !p.vehicle && (inp.stick.x !== 0 || inp.stick.y !== 0);
    // in a car the stick only steers (a phone turned like a wheel), as far as it is pushed
    const wheel = !!p.vehicle && inp.stick.x !== 0;
    const x = locked ? 0 : stick || wheel ? inp.stick.x : (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0);
    const y = locked ? 0 : stick ? inp.stick.y : (inp.isDown('down') ? 1 : 0) - (inp.isDown('up') ? 1 : 0);
    const v = s.driving;
    p.wantFire = !locked && !p.vehicle && inp.isDown('fire');
    p.wantRise = !locked && !p.vehicle && inp.isDown('action');
    if (p.vehicle && !v) {
      // riding with someone: they drive
      p.moveX = p.moveY = 0;
    } else if (v) {
      v.input.throttle = -y;
      v.input.steer = x;
      v.input.brake = 0;
      if (v.def.plane) {
        // a plane: Space pulls the nose up, Shift pushes it down
        v.input.handbrake = false;
        v.input.pitch = locked ? 0 : (inp.isDown('action') ? 1 : 0) - (inp.isDown('run') ? 1 : 0);
      } else v.input.handbrake = !locked && inp.isDown('action');
      // a roof cannon follows where the player looks, and sprays while held
      if (v.hose) {
        aimAt(v, p.aimX, p.aimY);
        v.hose.on = !locked && !v.wreck && !v.onFire && inp.isDown('spray');
      }
      p.moveX = p.moveY = 0;
    } else {
      // W walks where you look, A / D step sideways
      const fx = Math.cos(p.lookYaw),
        fy = Math.sin(p.lookYaw);
      p.moveX = fx * -y - fy * x;
      p.moveY = fy * -y + fx * x;
      // Shift runs; a phone runs with the stick pushed to its edge
      p.wantRun = !locked && (inp.isDown('run') || (stick && Math.hypot(x, y) >= ON_FOOT.runStick));
    }
  }

  private clickedButton(): string {
    const m = this.s.input.mouse;
    if (!m.pressed) return '';
    for (const b of this.s.ui.buttons) if (hitRect(b.rect, m.x, m.y)) return b.id;
    return '';
  }

  private dialog(): void {
    const s = this.s;
    const inp = s.input;
    const m = inp.mouse;
    const d = s.dialog;
    const digit = inp.digitPressed();
    if (digit) {
      if (this.intend({ do: 'choose', i: digit - 1 })) s.audio.uiSelect();
    } else if (m.pressed) {
      const row = s.ui.choiceRects.findIndex((r) => hitRect(r, m.x, m.y));
      const picked = row >= 0 ? row : s.ui.choiceMarks.find((k) => hitRect(k.rect, m.x, m.y))?.i ?? -1;
      if (picked >= 0) {
        if (this.intend({ do: 'choose', i: picked })) s.audio.uiSelect();
      } else this.intend({ do: 'advance' });
    } else if ((d.node?.shelf || d.node?.still) && inp.pressed('interact')) {
      // the key that opened the shop (or a thing's panel) closes it: goodbye is the last answer
      this.intend({ do: 'choose', i: d.choices.length - 1 });
    } else if (inp.pressed('confirm') || inp.pressed('action') || inp.pressed('interact')) this.intend({ do: 'advance' });
    const over = s.ui.choiceRects.findIndex((r) => hitRect(r, m.x, m.y));
    d.hover = over >= 0 ? over : s.ui.choiceMarks.find((k) => hitRect(k.rect, m.x, m.y))?.i ?? -1;
    inp.consumeClick();
  }

  private map(): void {
    const s = this.s;
    const m = s.input.mouse,
      ui = s.ui;
    // out until the whole map is across the screen (a city: far), in to a street
    const bounds = s.g.world.bounds;
    const out = Math.min(MAP_ZOOM.out, Math.max(MAP_ZOOM.far, s.camera.viewW / (bounds.maxX - bounds.minX)));
    if (s.input.zoom !== 1) ui.mapZoom = clamp(ui.mapZoom * s.input.zoom, out, MAP_ZOOM.in);
    if (m.pressed) ui.mapDrag = { x: m.x, y: m.y, moved: 0 };
    if (ui.mapDrag && m.down) {
      const dx = m.x - ui.mapDrag.x,
        dy = m.y - ui.mapDrag.y;
      ui.mapDrag.moved += Math.abs(dx) + Math.abs(dy);
      ui.mapCx -= dx / ui.mapZoom;
      ui.mapCy -= dy / ui.mapZoom;
      ui.mapDrag.x = m.x;
      ui.mapDrag.y = m.y;
    }
    if (m.released && ui.mapDrag) {
      if (ui.mapDrag.moved < 6) {
        // a click (not a drag) drops or clears a custom GPS waypoint
        const wx = ui.mapCx + (m.x - s.camera.viewW / 2) / ui.mapZoom,
          wy = ui.mapCy + (m.y - s.camera.viewH / 2) / ui.mapZoom;
        this.intend({ do: 'waypoint', x: wx, y: wy, r: 14 / ui.mapZoom });
        s.audio.uiSelect();
      }
      ui.mapDrag = null;
    }
    ui.mapCx = clamp(ui.mapCx, bounds.minX, bounds.maxX);
    ui.mapCy = clamp(ui.mapCy, bounds.minY, bounds.maxY);
  }
}
