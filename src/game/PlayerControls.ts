import { TEXT } from '../data/text';
import { M, angleLerp, clamp } from '../core/math';
import { LOOK_PITCH_LIMIT } from '../data/views';
import { ON_FOOT } from '../data/onFoot';
import type { Game } from '../Game';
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

  constructor(private readonly g: Game) {}

  frame(dtReal: number): void {
    const g = this.g;
    const inp = g.input;
    const m = inp.mouse;
    g.uiTime += dtReal;
    g.touchControls.frame();

    if (inp.pressed('mute')) {
      g.audio.setMuted(!g.audio.muted);
      g.messages.notify(g.audio.muted ? TEXT.notice.audioOff : TEXT.notice.audioOn, '#28e0ff');
    }

    if (g.state === 'menu') {
      let choice = this.clickedButton();
      if (inp.pressed('confirm') || inp.codePressed('Space')) choice = g.session.hasSave ? 'continue' : 'new';
      if (inp.codePressed('KeyN')) choice = 'new';
      if (choice === 'continue') g.session.continueGame();
      else if (choice === 'new') g.session.newGame();
      // the click or key that starts play also captures the mouse
      if (choice) inp.lockPointer();
      return;
    }

    if (inp.pressed('pause')) {
      if (g.mapOpen) g.mapOpen = false;
      else if (g.state === 'paused') {
        g.state = 'playing';
        inp.lockPointer();
      }
      else if (!g.dialog.active) {
        g.state = 'paused';
        g.audio.quiet();
        g.session.save();
      }
      g.audio.uiMove();
    }
    this.pointer();
    if (g.state === 'paused') {
      let choice = this.clickedButton();
      if (inp.pressed('confirm')) choice = 'resume';
      if (choice === 'resume') g.state = 'playing';
      else if (choice === 'new') g.session.newGame();
      if (choice === 'resume' || choice === 'new') inp.lockPointer();
      else if (choice === 'mute') g.audio.setMuted(!g.audio.muted);
      else if (choice === 'time') g.clock.next();
      if (choice) g.audio.uiSelect();
      return;
    }

    if (inp.pressed('time')) g.clock.next();
    if (inp.pressed('map') && !g.dialog.active && !g.player.dead) {
      g.mapOpen = !g.mapOpen;
      g.audio.uiMove();
      if (g.mapOpen) {
        const f = g.focus();
        g.ui.mapCx = f.x;
        g.ui.mapCy = f.y;
        g.audio.quiet();
      }
    }
    if (g.mapOpen) {
      this.map();
      return;
    }
    if (g.dialog.active) {
      this.dialog();
      return;
    }

    // ---- gameplay edges
    const p = g.player;
    if (inp.pressed('interact')) g.interaction.interact();
    if (inp.pressed('action') && !p.vehicle) p.wantJump = true;
    if (inp.pressed('horn') && p.vehicle) {
      p.vehicle.hornTimer = 0.6;
      g.audio.horn();
      g.peds.panic(p.vehicle.x, p.vehicle.y, 7 * M);
    }
    if (!inp.pointerLocked && m.pressed) {
      // a click captures the mouse
      inp.lockPointer();
      inp.consumeClick();
    }
    this.look(dtReal);
  }

  /** The mouse is captured while playing; losing it (Esc) pauses. */
  private pointer(): void {
    const g = this.g;
    const inp = g.input;
    const free = g.state === 'playing' && !g.mapOpen && !g.dialog.active;
    if (!free) inp.unlockPointer();
    if (free && inp.lockLost && !g.player.dead) {
      g.state = 'paused';
      g.audio.quiet();
      g.session.save();
    }
  }

  /** Turning (the mouse, a finger) turns the view; the player faces the point at the screen centre. */
  private look(dtReal: number): void {
    const g = this.g;
    const t = g.input.turn;
    const p = g.player;
    if (t.yaw !== 0 || t.pitch !== 0) {
      p.lookYaw += t.yaw;
      p.lookPitch = clamp(p.lookPitch + t.pitch, -LOOK_PITCH_LIMIT, LOOK_PITCH_LIMIT);
      this.idleLook = 0;
    } else this.idleLook += dtReal;
    const v = p.vehicle;
    if (v && this.idleLook > 0.8) {
      // driving: the camera settles back behind the car (at once from the driver's eyes)
      const k = 1 - Math.exp(-(g.views.current.rig === 'eye' ? 9 : 3.5) * dtReal);
      p.lookYaw = angleLerp(p.lookYaw, v.angle, k);
      p.lookPitch += (-0.06 - p.lookPitch) * k;
    }
    const f = g.focus();
    const fx = Math.cos(p.lookYaw),
      fy = Math.sin(p.lookYaw);
    const c = g.camera.screenToWorld(g.camera.viewW / 2, g.camera.viewH / 2);
    const along = (c.x - f.x) * fx + (c.y - f.y) * fy;
    // looking at your feet or the sky: aim straight ahead instead
    const ok = along > 3 * M && along < 90 * M;
    p.aimX = ok ? c.x : f.x + fx * 30 * M;
    p.aimY = ok ? c.y : f.y + fy * 30 * M;
  }

  /** Inside the fixed step: held direction keys move the player or drive the car. */
  drive(): void {
    const g = this.g;
    const inp = g.input;
    const p = g.player;
    const locked = g.dialog.active || p.dead;
    const stick = !p.vehicle && (inp.stick.x !== 0 || inp.stick.y !== 0);
    const x = locked ? 0 : stick ? inp.stick.x : (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0);
    const y = locked ? 0 : stick ? inp.stick.y : (inp.isDown('down') ? 1 : 0) - (inp.isDown('up') ? 1 : 0);
    const v = p.vehicle;
    if (v) {
      v.input.throttle = -y;
      v.input.steer = x;
      v.input.brake = 0;
      v.input.handbrake = !locked && inp.isDown('action');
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
    const m = this.g.input.mouse;
    if (!m.pressed) return '';
    for (const b of this.g.ui.buttons) if (hitRect(b.rect, m.x, m.y)) return b.id;
    return '';
  }

  private dialog(): void {
    const g = this.g;
    const inp = g.input;
    const m = inp.mouse;
    const d = g.dialog;
    const digit = inp.digitPressed();
    if (digit) {
      if (d.choose(digit - 1)) g.audio.uiSelect();
    } else if (m.pressed) {
      const picked = g.ui.choiceRects.findIndex((r) => hitRect(r, m.x, m.y));
      if (picked >= 0) {
        if (d.choose(picked)) g.audio.uiSelect();
      } else d.advance();
    } else if (inp.pressed('confirm') || inp.pressed('action') || inp.pressed('interact')) d.advance();
    d.hover = g.ui.choiceRects.findIndex((r) => hitRect(r, m.x, m.y));
    inp.consumeClick();
  }

  private map(): void {
    const g = this.g;
    const m = g.input.mouse,
      ui = g.ui;
    if (g.input.zoom !== 1) ui.mapZoom = clamp(ui.mapZoom * g.input.zoom, 0.03, 0.42);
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
        const wx = ui.mapCx + (m.x - g.camera.viewW / 2) / ui.mapZoom,
          wy = ui.mapCy + (m.y - g.camera.viewH / 2) / ui.mapZoom;
        g.gps.toggleWaypoint(wx, wy, 14 / ui.mapZoom);
        g.audio.uiSelect();
      }
      ui.mapDrag = null;
    }
    const b = g.world.bounds;
    ui.mapCx = clamp(ui.mapCx, b.minX, b.maxX);
    ui.mapCy = clamp(ui.mapCy, b.minY, b.maxY);
  }
}
