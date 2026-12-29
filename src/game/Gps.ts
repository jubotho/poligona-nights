import { isDailyQuest } from '../data/daily';
import { TEXT } from '../data/text';
import { PLAYER_MARKS } from '../data/net';
import { WORLD_CONFIG } from '../data/world';
import { M, closestT, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import type { Slot } from './Slot';
import type { QuestMarker } from '../systems/QuestSystem';
import type { PathSearch } from '../world/NavGraph';

/** Whose arrow it is: the main line's (red), a mission of the paper's (blue), a job's on the street (green). */
export type GpsLine = 'main' | 'paper' | 'job';

/** Where an arrow points. */
export type GpsTarget = QuestMarker & { label: string; line: GpsLine };

/** A waypoint is reached, and gone, within so many metres of it. */
export const WAYPOINT_REACH = 12;

/** How far along a kept route the player is looked for: this many junctions ahead, or this far (m). */
const AHEAD = { nodes: 40, metres: 700 };

/**
 * The GPS: what the arrows point at, the route, the player's waypoint and street name.
 *
 * A route is looked for once (a little each step: `systems/Routes.ts`) and then kept: as
 * the player drives it, what is behind them is dropped. It is looked for again only when
 * they leave it, or its end moves.
 */
export class Gps {
  waypoint: Vec2 | null = null;
  /** What the maps draw: from the player along the route to its end. */
  path: Vec2[] = [];
  streetName = '';
  private routeTimer = 0;
  private streetTimer = 0;
  /** The kept route from the start of the stretch the player is on: the junctions still ahead, after the one behind. */
  private route: Vec2[] = [];
  /** Where the kept route leads, where it was asked from, and whether there was a way. */
  private planned: { tx: number; ty: number; fx: number; fy: number; found: boolean } | null = null;
  /** The route being looked for, and where to. */
  private search: { job: PathSearch; tx: number; ty: number; fx: number; fy: number } | null = null;

  constructor(private readonly s: Slot) {}

  clear(): void {
    this.waypoint = null;
    this.forget();
  }

  /** Recompute the route on the next step (the target changed). */
  reroute(): void {
    this.routeTimer = 0;
    this.forget();
  }

  /** No route, kept or looked for. */
  private forget(): void {
    this.search?.job.cancel();
    this.search = null;
    this.planned = null;
    this.route = [];
    if (this.path.length) this.path = [];
  }

  /** What the route and the beacon lead to: the story or the waypoint, else the job being done, else the ringing phone. */
  target(): GpsTarget | null {
    return this.led() ?? this.doing() ?? this.ringing();
  }

  /** The main line (the red arrow): story objective → custom waypoint → ringing phone. */
  main(): GpsTarget | null {
    return this.led() ?? this.ringing();
  }

  /** The main line leads to a phone that rings for them (no story objective, no waypoint before it). */
  get toPhone(): boolean {
    return !this.led() && !!this.ringing();
  }

  private led(): GpsTarget | null {
    const s = this.s;
    const q = s.quests.active;
    if (q && s.quests.story(q.def.id)) {
      const m = s.quests.marker();
      if (m) return { ...m, label: TEXT.gps.objective, line: 'main' };
    }
    if (this.waypoint) return { x: this.waypoint.x, y: this.waypoint.y, radius: 0, kind: 'place', label: TEXT.gps.waypoint, line: 'main' };
    return null;
  }

  /** The phone that rings for them: also during a mission that gives way to the story. */
  private ringing(): GpsTarget | null {
    const { g, interaction } = this.s;
    const ph = g.booths.find((p) => interaction.rings.has(p.id));
    return ph ? { x: ph.x, y: ph.y, radius: 0, kind: 'place', label: TEXT.gps.booth, line: 'main' } : null;
  }

  /** The paper's line (the blue arrow): the objective of its mission being done. */
  daily(): GpsTarget | null {
    const t = this.doing();
    return t?.line === 'paper' ? t : null;
  }

  /** The street's line (the green arrow): the job being done, else the nearest person with one for this player. */
  job(): GpsTarget | null {
    const s = this.s;
    const q = s.quests.active;
    // during a mission of the paper someone may still wait with a job; during any other nobody does
    if (q && !isDailyQuest(q.def.id)) return this.doing();
    const f = s.focus();
    let best: GpsTarget | null = null,
      bestD = Infinity;
    for (const n of s.g.npcs) {
      if (!n.alive || n.hails !== s.id) continue;
      const d = dist(n.x, n.y, f.x, f.y);
      if (d < bestD) {
        bestD = d;
        best = { x: n.x, y: n.y, radius: 0, kind: 'person', label: TEXT.gps.job, line: 'job' };
      }
    }
    return best;
  }

  /** The other players in the world (the grey arrows), nearest first, each named; at most `PLAYER_MARKS.max`. */
  players(): (GpsTarget & { metres: number })[] {
    const s = this.s;
    const f = s.focus();
    const out: (GpsTarget & { metres: number })[] = [];
    for (const o of s.g.slots) {
      if (o === s || o.state === 'menu' || o.player.dead) continue;
      const p = o.focus();
      out.push({ x: p.x, y: p.y, radius: 0, kind: 'person', label: o.name, line: 'main', metres: dist(p.x, p.y, f.x, f.y) / M });
    }
    out.sort((a, b) => a.metres - b.metres);
    return out.slice(0, PLAYER_MARKS.max);
  }

  /** The objective of what is being done that is not the story: a mission of the paper or a job. */
  private doing(): GpsTarget | null {
    const s = this.s;
    const q = s.quests.active;
    if (!q || s.quests.story(q.def.id)) return null;
    const m = s.quests.marker();
    return m && { ...m, label: TEXT.gps.job, line: isDailyQuest(q.def.id) ? 'paper' : 'job' };
  }

  /** A click on the map drops a waypoint, or clears the one under the cursor. */
  toggleWaypoint(x: number, y: number, pickRadius: number): void {
    if (this.waypoint && dist(this.waypoint.x, this.waypoint.y, x, y) < pickRadius) this.waypoint = null;
    else if (this.s.g.world.inBounds(x, y)) this.waypoint = { x, y };
    this.reroute();
  }

  update(dt: number): void {
    const s = this.s;
    this.routeTimer -= dt;
    this.streetTimer -= dt;
    const f = s.focus();
    if (this.streetTimer <= 0) {
      this.streetTimer = 0.4;
      this.streetName = s.g.world.streetNameAt(f.x, f.y);
    }
    if (this.waypoint && dist(f.x, f.y, this.waypoint.x, this.waypoint.y) < WAYPOINT_REACH * M) {
      this.waypoint = null;
      s.messages.notify(TEXT.gps.reached, '#28e0ff');
    }
    // a route looked for has been found (or there is none)
    const found = this.search;
    if (found?.job.done) {
      this.search = null;
      const nodes = found.job.path;
      const ok = !!nodes && nodes.length >= 2;
      // from where it was asked: the way to the first junction is part of the route
      this.route = ok ? [{ x: found.fx, y: found.fy }, ...nodes.map((n) => ({ x: n.x, y: n.y }))] : [];
      this.planned = { tx: found.tx, ty: found.ty, fx: found.fx, fy: found.fy, found: ok };
      if (!ok) this.path = [];
      this.routeTimer = 0;
    }
    if (this.routeTimer > 0) return;
    this.routeTimer = 0.7;
    const t = this.target();
    if (!t) {
      this.forget();
      return;
    }
    const cfg = WORLD_CONFIG.routes;
    const p = this.planned;
    // the kept route still leads to where the arrow points
    const same = !!p && dist(p.tx, p.ty, t.x, t.y) < cfg.moved * M;
    // and the player is on it: only what is behind them is dropped
    if (same && p!.found && this.follow(f, t)) return;
    // there was no way from here: asked for again once the player is somewhere else
    if (same && !p!.found && dist(p!.fx, p!.fy, f.x, f.y) < cfg.retry * M) return;
    // one search at a time: an end that keeps moving must not keep every search from finishing
    if (this.search) return;
    // the arrow points somewhere else now: the old route is not drawn while the new one is looked for
    if (p && !same && dist(p.tx, p.ty, t.x, t.y) > cfg.offRoute * M) {
      this.route = [];
      this.path = [];
    }
    const nav = s.g.world.nav;
    // from the level they are on (a bridge's deck is not the street under it; a deck that only
    // leads on, as a flyover does, is still where they are), to the ground the arrow points at
    const on = (s.player.vehicle ?? s.player).level;
    const a = nav.nearestOn(on, f.x, f.y, 150 * M) ?? nav.nearestCore(f.x, f.y, 150 * M),
      b = nav.nearestOn(0, t.x, t.y, 150 * M) ?? nav.nearestCore(t.x, t.y, 150 * M);
    if (!a || !b) {
      this.planned = { tx: t.x, ty: t.y, fx: f.x, fy: f.y, found: false };
      this.route = [];
      this.path = [];
      return;
    }
    this.search = { job: s.g.routes.ask(nav, a, b), tx: t.x, ty: t.y, fx: f.x, fy: f.y };
  }

  /**
   * Is the player still on the kept route? Then what they have passed is dropped and the
   * path is drawn from where they are. Looked for only a little way along it: a route
   * that doubles back on itself must not be cut short.
   */
  private follow(f: Vec2, t: Vec2): boolean {
    const r = this.route;
    let best = Infinity,
      at = -1,
      along = 0;
    for (let i = 0; i < r.length && i < AHEAD.nodes && along < AHEAD.metres * M; i++) {
      const a = r[i]!,
        b = r[i + 1] ?? t;
      const k = closestT(f.x, f.y, a.x, a.y, b.x, b.y);
      const d = dist(f.x, f.y, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
      if (d < best) {
        best = d;
        at = i;
      }
      along += dist(a.x, a.y, b.x, b.y);
    }
    if (at < 0 || best > WORLD_CONFIG.routes.offRoute * M) return false;
    // the stretch the player is on stays (its far end is the next junction to draw to)
    if (at > 0) this.route = r.slice(at);
    this.path = [{ x: f.x, y: f.y }, ...this.route.slice(1), { x: t.x, y: t.y }];
    return true;
  }
}
