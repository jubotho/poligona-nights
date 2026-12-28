import type { Game } from '../Game';
import { M, dist } from '../core/math';
import { AMBULANCE as A } from '../data/ambulance';
import { TEXT } from '../data/text';
import type { Vehicle } from '../entities/Vehicle';
import type { Slot } from '../game/Slot';
import { backToTraffic, dispatch } from './dispatch';
import { sendCar } from './Errands';

/** One ambulance on its way: who drives ahead of it, and for how much of its way (px; Infinity: paid). */
interface Run {
  v: Vehicle;
  since: number;
  /** Sim time it came to the hospital (0: still on its way). */
  there: number;
  ahead: Map<number, number>;
}

/**
 * The ambulances (`AMBULANCE`): now and then one hurries past a player to a hospital of the
 * map, siren on, along the roads as any car sent somewhere (`Errands`). A player who drives
 * ahead of it and keeps its way clear is paid. One a player takes is theirs.
 */
export class Ambulances {
  readonly runs: Run[] = [];
  /** When the next one may pass each player (`Slot.id` → sim seconds). */
  private readonly next = new Map<number, number>();
  private timer = 0;

  constructor(private readonly g: Game) {}

  update(dt: number): void {
    const g = this.g;
    this.timer += dt;
    if (this.timer < 0.25) return;
    const gone = this.timer;
    this.timer = 0;
    for (const id of this.next.keys()) if (!g.slot(id)) this.next.delete(id);
    for (const s of g.slots) {
      const at = this.next.get(s.id);
      if (at === undefined) this.next.set(s.id, g.time + g.rng.range(A.every[0], A.every[1]) * 0.5);
      else if (g.time >= at && s.state === 'playing') this.next.set(s.id, g.time + (this.send(s) ? g.rng.range(A.every[0], A.every[1]) : 5));
    }
    for (let i = this.runs.length - 1; i >= 0; i--) if (!this.follow(this.runs[i]!, gone)) this.runs.splice(i, 1);
  }

  private send(s: Slot): boolean {
    const g = this.g;
    if (this.runs.length >= A.atOnce) return false;
    const f = s.focus();
    const to = g.places.near(A.to.kinds, f.x, f.y, A.to.near, A.to.far, () => g.rng.next(), { snap: 'curb' });
    const v = to && dispatch(g, A.vehicle, 'errand', f.x, f.y, A.from);
    if (!v) return false;
    sendCar(v, to.x, to.y, A.pace);
    v.sirenOn = true;
    this.runs.push({ v, since: g.time, there: 0, ahead: new Map() });
    return true;
  }

  /** One ambulance a moment later; false when it is no longer on its way. */
  private follow(r: Run, dt: number): boolean {
    const g = this.g;
    const { v } = r;
    if (!v.alive || v.brain?.kind !== 'errand') return false;
    if (v.wreck || v.onFire) {
      v.persistent = false;
      return false;
    }
    if (v.brain.state === 'deployed') {
      v.sirenOn = false;
      r.there ||= g.time;
      if (g.time - r.there < A.stands) return true;
      v.persistent = false;
      v.input.handbrake = false;
      backToTraffic(v);
      return false;
    }
    const p = g.nearestPlayer(v.x, v.y);
    const far = !p || dist(p.x, p.y, v.x, v.y) > A.gone * M;
    if ((far || g.time - r.since > A.giveUp) && !g.anyoneSees(v.x, v.y, v.radius + 2 * M)) {
      v.alive = false;
      return false;
    }
    for (const s of g.slots) this.escort(r, s, dt);
    return true;
  }

  /** A player driving ahead of it: how much of its way they have kept clear. */
  private escort(r: Run, s: Slot, dt: number): void {
    const { v } = r;
    const car = s.driving;
    const e = A.escort;
    if (!car || car === v || car.speed < e.speed * M || car.level !== v.level) return;
    const dx = car.x - v.x,
      dy = car.y - v.y;
    const c = Math.cos(v.angle),
      si = Math.sin(v.angle);
    // ahead of it, going its way
    if (Math.hypot(dx, dy) > e.within * M || dx * c + dy * si < 0 || Math.cos(car.angle) * c + Math.sin(car.angle) * si < 0.3) return;
    const had = r.ahead.get(s.id);
    if (had === undefined) s.messages.notify(TEXT.ambulance.near, '#5aa9ff');
    const now = (had ?? 0) + Math.max(0, v.speed) * dt;
    r.ahead.set(s.id, now);
    if (now === Infinity || now < e.metres * M) return;
    r.ahead.set(s.id, Infinity);
    s.addCash(e.reward);
    s.messages.notify(TEXT.ambulance.thanks(e.reward), '#7dffa0');
  }
}
