import { TEXT } from '../data/text';
import { M, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import type { Game } from '../Game';
import type { QuestMarker } from '../systems/QuestSystem';

/** The GPS: what the arrow points at, the route to it, the player's waypoint and street name. */
export class Gps {
  waypoint: Vec2 | null = null;
  path: Vec2[] = [];
  streetName = '';
  private routeTimer = 0;
  private streetTimer = 0;

  constructor(private readonly g: Game) {}

  clear(): void {
    this.waypoint = null;
    this.path = [];
  }

  /** Recompute the route on the next step (the target changed). */
  reroute(): void {
    this.routeTimer = 0;
  }

  /** Where the GPS arrow points: mission objective → custom waypoint → ringing phone. */
  target(): (QuestMarker & { label: string }) | null {
    const g = this.g;
    const m = g.quests.marker();
    if (m) return { ...m, label: TEXT.gps.objective };
    if (this.waypoint) return { x: this.waypoint.x, y: this.waypoint.y, radius: 0, kind: 'place', label: TEXT.gps.waypoint };
    if (!g.quests.active) {
      const ph = g.payphones.find((q) => q.ringing);
      if (ph) return { x: ph.x, y: ph.y, radius: 0, kind: 'place', label: TEXT.gps.payphone };
    }
    return null;
  }

  /** A click on the map drops a waypoint, or clears the one under the cursor. */
  toggleWaypoint(x: number, y: number, pickRadius: number): void {
    if (this.waypoint && dist(this.waypoint.x, this.waypoint.y, x, y) < pickRadius) this.waypoint = null;
    else if (this.g.world.inBounds(x, y)) this.waypoint = { x, y };
    this.reroute();
  }

  update(dt: number): void {
    const g = this.g;
    this.routeTimer -= dt;
    this.streetTimer -= dt;
    const f = g.focus();
    if (this.streetTimer <= 0) {
      this.streetTimer = 0.4;
      this.streetName = g.world.streetNameAt(f.x, f.y);
    }
    if (this.waypoint && dist(f.x, f.y, this.waypoint.x, this.waypoint.y) < 12 * M) {
      this.waypoint = null;
      g.messages.notify(TEXT.gps.reached, '#28e0ff');
    }
    if (this.routeTimer > 0) return;
    this.routeTimer = 0.7;
    const t = this.target();
    this.path = [];
    if (!t) return;
    const nav = g.world.nav;
    const a = nav.nearestCore(f.x, f.y, 150 * M),
      b = nav.nearestCore(t.x, t.y, 150 * M);
    if (!a || !b) return;
    const route = nav.findPath(a, b);
    if (!route || route.length < 2) return;
    this.path = [{ x: f.x, y: f.y }, ...route.map((n) => ({ x: n.x, y: n.y })), { x: t.x, y: t.y }];
  }
}
