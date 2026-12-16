import { TEXT } from '../data/text';
import { M, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import type { Slot } from './Slot';
import type { QuestMarker } from '../systems/QuestSystem';

/** Where an arrow points; `side`: a job's (the blue arrow), not the main line's (the red one). */
export type GpsTarget = QuestMarker & { label: string; side: boolean };

/** The GPS: what the arrows point at, the route, the player's waypoint and street name. */
export class Gps {
  waypoint: Vec2 | null = null;
  path: Vec2[] = [];
  streetName = '';
  private routeTimer = 0;
  private streetTimer = 0;

  constructor(private readonly s: Slot) {}

  clear(): void {
    this.waypoint = null;
    this.path = [];
  }

  /** Recompute the route on the next step (the target changed). */
  reroute(): void {
    this.routeTimer = 0;
  }

  /** What the route and the beacon lead to: the main line first, else the job being done. */
  target(): GpsTarget | null {
    return this.main() ?? this.job();
  }

  /** The main line (the red arrow): story objective → custom waypoint → ringing phone. */
  main(): GpsTarget | null {
    const s = this.s;
    const q = s.quests.active;
    if (q && s.quests.story(q.def.id)) {
      const m = s.quests.marker();
      if (m) return { ...m, label: TEXT.gps.objective, side: false };
    }
    if (this.waypoint) return { x: this.waypoint.x, y: this.waypoint.y, radius: 0, kind: 'place', label: TEXT.gps.waypoint, side: false };
    if (!q) {
      const ph = s.g.payphones.find((p) => s.interaction.rings.has(p.id));
      if (ph) return { x: ph.x, y: ph.y, radius: 0, kind: 'place', label: TEXT.gps.payphone, side: false };
    }
    return null;
  }

  /** The side line (the blue arrow): the job being done, else the nearest person with one for this player. */
  side(): GpsTarget | null {
    const s = this.s;
    const job = this.job();
    if (job || s.quests.active) return job;
    const f = s.focus();
    let best: GpsTarget | null = null,
      bestD = Infinity;
    for (const n of s.g.npcs) {
      if (!n.alive || n.hails !== s.id) continue;
      const d = dist(n.x, n.y, f.x, f.y);
      if (d < bestD) {
        bestD = d;
        best = { x: n.x, y: n.y, radius: 0, kind: 'person', label: TEXT.gps.job, side: true };
      }
    }
    return best;
  }

  /** The objective of a job (not a story mission) being done. */
  private job(): GpsTarget | null {
    const s = this.s;
    const q = s.quests.active;
    if (!q || s.quests.story(q.def.id)) return null;
    const m = s.quests.marker();
    return m && { ...m, label: TEXT.gps.job, side: true };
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
    if (this.waypoint && dist(f.x, f.y, this.waypoint.x, this.waypoint.y) < 12 * M) {
      this.waypoint = null;
      s.messages.notify(TEXT.gps.reached, '#28e0ff');
    }
    if (this.routeTimer > 0) return;
    this.routeTimer = 0.7;
    const t = this.target();
    this.path = [];
    if (!t) return;
    const nav = s.g.world.nav;
    const a = nav.nearestCore(f.x, f.y, 150 * M),
      b = nav.nearestCore(t.x, t.y, 150 * M);
    if (!a || !b) return;
    const route = nav.findPath(a, b);
    if (!route || route.length < 2) return;
    this.path = [{ x: f.x, y: f.y }, ...route.map((n) => ({ x: n.x, y: n.y })), { x: t.x, y: t.y }];
  }
}
