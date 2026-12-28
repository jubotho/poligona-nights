import { M, dist } from '../core/math';
import { FOOD_BY_ID } from '../data/food';
import { TEXT } from '../data/text';
import type { Vehicle } from '../entities/Vehicle';
import type { Slot } from './Slot';

/** Driven, on its rounds, and selling. */
const open = (v: Vehicle): boolean => v.alive && !!v.def.vendor && !v.wreck && !v.onFire && v.driver === 'ai' && !!v.brain?.round;
const stands = (v: Vehicle): boolean => v.brain!.round!.wait > 0 && Math.abs(v.speed) < 0.5 * M;

/** The van whose hatch (on its right side) is at hand of this player on foot, standing. */
export function hatchAt(s: Slot): Vehicle | null {
  const p = s.player;
  for (const v of s.g.vehicleGrid.queryRadius(p.x, p.y, 8 * M)) {
    if (!open(v) || !stands(v) || v.level !== p.level) continue;
    const d = v.def.vendor!;
    const at = v.localToWorld(d.hatch * M, v.halfW);
    const c = Math.cos(v.angle),
      si = Math.sin(v.angle);
    if (-(p.x - v.x) * si + (p.y - v.y) * c > v.halfW * 0.8 && dist(at.x, at.y, p.x, p.y) < d.reach * M) return v;
  }
  return null;
}

/** A van driving by that would see this player wave: near, and not past them yet, nor stopping already. */
export function vanToWave(s: Slot): Vehicle | null {
  const p = s.player;
  let best: Vehicle | null = null,
    near = Infinity;
  for (const v of s.g.vehicleGrid.queryRadius(p.x, p.y, 30 * M)) {
    if (!open(v) || v.level !== p.level || v.brain!.round!.stop || v.brain!.round!.hailed) continue;
    const d = dist(v.x, v.y, p.x, p.y);
    const ahead = (p.x - v.x) * Math.cos(v.angle) + (p.y - v.y) * Math.sin(v.angle);
    if (d > v.def.vendor!.hail * M || d >= near || ahead < -v.halfL) continue;
    near = d;
    best = v;
  }
  return best;
}

/** The player waves: it stops at the first place it can, and waits for them. */
export function wave(s: Slot, v: Vehicle): void {
  v.brain!.round!.hailed = true;
  s.messages.notify(TEXT.vendor.stops, '#ffb3d1');
}

/** One bought at the hatch, into the bag. */
export function buyAt(s: Slot, v: Vehicle): void {
  const d = FOOD_BY_ID.get(v.def.vendor!.food)!;
  if (s.inventory.full(d.id)) s.messages.notify(TEXT.vendor.full, '#ffc233');
  else if (s.player.cash < d.price) s.messages.notify(TEXT.vendor.poor, '#ffc233');
  else {
    s.addCash(-d.price);
    s.inventory.add(d.id);
    s.g.audio.cash();
    s.messages.notify(`${TEXT.inventory.got(d.name)} · ${d.line}`, '#ffb3d1');
  }
}

/** Someone stands by its hatch: it does not drive off under their nose. */
export function served(v: Vehicle, slots: readonly Slot[]): boolean {
  const at = v.localToWorld(v.def.vendor!.hatch * M, v.halfW);
  return slots.some((s) => !s.player.vehicle && !s.player.dead && s.player.level === v.level && dist(s.player.x, s.player.y, at.x, at.y) < v.def.vendor!.reach * M);
}
