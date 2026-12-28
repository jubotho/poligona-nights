import { M, clamp, dist } from '../core/math';
import { FROST } from '../data/frost';
import type { ThrowerDef } from '../data/frost';
import { AIM } from '../data/views';
import type { Npc } from '../entities/Npc';
import { isCar } from '../systems/Shots';
import type { Landing } from '../systems/Shots';
import type { Slot } from './Slot';

/**
 * Where a player on foot throws: at what the middle of their screen covers (a person, a
 * car, a wall, the ground), helped onto a body near that line. The shot is fired by it
 * where the world is stepped, and the crosshair is drawn by it in the player's browser,
 * from the same few numbers (`look` in `StepCmd`): so what the crosshair says is what happens.
 */

/** A point thrown at (world px, `z` above the ground); `on`: the person or player it is on. */
export interface Aim {
  x: number;
  y: number;
  z: number;
  on: { x: number; y: number } | null;
}

/** The line of sight passes the hero this high (m), whatever the view: between a first person's eyes and a camera behind. */
const EYE = { low: 1.8, high: 2.4, near: 2 };
/** Looking over people's heads by so much (m above the ground), nobody is helped onto. */
const OVERHEAD = 3.5;
const tmp: Npc[] = [];

export function aimOf(s: Slot, def: ThrowerDef): Aim {
  const g = s.g;
  const p = s.player;
  const range = def.range * M,
    chest = FROST.chest * M;
  // the line of sight over the map: the way they look, through the point aimed at (so past the
  // hero's shoulder, when the camera stands over it), which is at a chest's height; its slope
  // is worked out from that point, so it holds on a hill too
  const ux = Math.cos(p.lookYaw),
    uy = Math.sin(p.lookYaw);
  const span = Math.max(M, (p.aimX - p.x) * ux + (p.aimY - p.y) * uy);
  let x0 = p.aimX - ux * span,
    y0 = p.aimY - uy * span;
  // the shoulder in a wall: from the hero
  if (dist(x0, y0, p.x, p.y) > 3 * M || !g.world.lineOfSight(p.x, p.y, x0, y0)) {
    x0 = p.x;
    y0 = p.y;
  }
  const pitch = Math.tan(p.lookPitch);
  let eye = EYE.low * M,
    slope = pitch;
  if (span < (AIM.near + 1) * M) eye = EYE.near * M;
  else if (span < (AIM.far - 1) * M) {
    eye = clamp(chest - span * pitch, EYE.low * M, EYE.high * M);
    slope = (chest - eye) / span;
  }

  const body = nearLine(s, def, x0, y0, ux, uy, Math.min(range, Math.max(7 * M, span)), eye, slope);
  if (body) return body;

  // what stands first on that line: a wall, a person, a car, else the ground
  let far = slope < 0 ? Math.min(range, eye / -slope) : range;
  const wall = g.world.raycast(x0, y0, x0 + ux * far, y0 + uy * far);
  if (wall && eye + slope * far * wall.t < (wall.building.height || 12) * M) far *= wall.t;
  const m = g.shots.meets({ by: s.id, byNpc: 0, level: p.level }, x0, y0, eye, x0 + ux * far, y0 + uy * far, eye + slope * far);
  if (m) far *= m.t;
  const z = Math.max(0, eye + slope * far);
  // over a car's or a person's edge is on them: a little lower, so it does not skim past
  return { x: x0 + ux * far, y: y0 + uy * far, z: m ? Math.min(z, chest) : z, on: m && !isCar(m.what) ? ('player' in m.what ? m.what.player : m.what) : null };
}

/** The person or player nearest the line (within a cone: a phone's thumb is not a mouse), led by where they are going. */
function nearLine(s: Slot, def: ThrowerDef, x0: number, y0: number, ux: number, uy: number, len: number, eye: number, slope: number): Aim | null {
  const g = s.g;
  const p = s.player;
  const far = Math.min(def.range * M, len + 6 * M);
  let best = Infinity;
  let on: { x: number; y: number; vx: number; vy: number } | null = null;
  const consider = (o: { x: number; y: number; vx: number; vy: number }): void => {
    const along = (o.x - x0) * ux + (o.y - y0) * uy;
    if (along < 1.5 * M || along > far || eye + slope * along > OVERHEAD * M) return;
    const across = Math.abs(-(o.x - x0) * uy + (o.y - y0) * ux);
    const room = (1.1 + along / M / 25) * M;
    if (across > room) return;
    const score = across / room + along / far / 4;
    if (score >= best || !g.world.lineOfSight(p.x, p.y, o.x, o.y)) return;
    best = score;
    on = o;
  };
  const whose = { by: s.id, byNpc: 0, level: p.level };
  tmp.length = 0;
  for (const n of g.npcGrid.queryRadius(p.x + ux * far * 0.5, p.y + uy * far * 0.5, far * 0.5 + 3 * M, tmp)) {
    if (n.frost.frozen <= 0 && g.shots.mayHit(whose, n)) consider(n);
  }
  for (const o of g.slots) {
    if (o.player.frost.frozen <= 0 && g.shots.mayHit(whose, o)) consider(o.player);
  }
  if (!on) return null;
  const { x, y, vx, vy } = on;
  // led by how far they go while the shot flies
  const t = dist(x, y, p.x, p.y) / (def.speed * M);
  return { x: x + vx * t, y: y + vy * t, z: def.zone > 0 ? 0 : FROST.chest * M, on };
}

/** The hand a shot leaves from: a little ahead of the hero and to their right, facing where they throw. */
export function handOf(s: Slot, at: { x: number; y: number }): { x: number; y: number } {
  const p = s.player;
  const a = Math.atan2(at.y - p.y, at.x - p.x);
  return { x: p.x + (Math.cos(a) * 0.45 - Math.sin(a) * 0.25) * M, y: p.y + (Math.sin(a) * 0.45 + Math.cos(a) * 0.25) * M };
}

/**
 * Where what is in hand would land if thrown now (into `out`): on the one aimed at, or
 * wherever its flight ends (a wall, a car or a ledge in the way too).
 */
export function landingOf(s: Slot, def: ThrowerDef, out: Landing): Landing {
  const at = aimOf(s, def);
  const from = handOf(s, at);
  s.g.shots.trace(def, from.x, from.y, at.x, at.y, at.z, s.id, s.player.level, out);
  // led ahead of someone walking, it lands on them by then: nothing in its way before, it is on them now
  const o = at.on;
  if (o && (out.body || dist(from.x, from.y, out.x, out.y) > dist(from.x, from.y, o.x, o.y) - M)) {
    out.x = o.x;
    out.y = o.y;
    out.z = FROST.chest * M;
    out.body = true;
  }
  return out;
}
