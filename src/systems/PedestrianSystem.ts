import type { Game } from '../Game';
import { M, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import { NearPicker } from '../core/NearPicker';
import { NPC_TYPES } from '../data/npcs';
import { WORLD_CONFIG } from '../data/world';
import type { NavEdge } from '../world/NavGraph';

const SPAWN_MIN = 34 * M;
const SPAWN_MAX = 92 * M;
const DESPAWN = 120 * M;

/**
 * Ambient street life: spawns pedestrians on pavements and footways near each
 * player, removes them when far from all of them and seen by none, and spreads a
 * fright (a horn, a car blowing up).
 */
export class PedestrianSystem {
  /** The pavements people may appear on: worked out the first time someone is put on the street. */
  private picks: NearPicker<NavEdge> | null = null;
  private timer = 0;

  constructor(private readonly g: Game) {
    g.bus.on('EXPLOSION', (e) => this.panic(e.x, e.y, e.radius + 42 * M));
  }

  private get edges(): NearPicker<NavEdge> {
    const g = this.g;
    const mid = (e: NavEdge): { x: number; y: number } => ({ x: (e.from.x + e.to.x) / 2, y: (e.from.y + e.to.y) / 2 });
    return (this.picks ??= new NearPicker(
      g.world.pedNav.edges.filter((e) => g.world.inBounds(mid(e).x, mid(e).y)),
      mid,
      40 * M,
    ));
  }

  /** People on the pavements round a point, whoever is looking (game start). */
  prefill(f: Vec2): void {
    for (let i = 0; i < 90; i++) this.trySpawn(f, true);
  }

  /** Everyone in earshot runs; the fright ripples outward with a short delay. */
  panic(x: number, y: number, radius: number): void {
    const g = this.g;
    for (const n of g.npcGrid.queryRadius(x, y, radius)) {
      if (!n.active || n.brain !== 'civilian' || n.state === 'flee') continue;
      const d = dist(n.x, n.y, x, y);
      if (d > radius) continue;
      n.fleeX = x;
      n.fleeY = y;
      if (n.alertDelay < 0) n.alertDelay = (d / radius) * g.rng.range(0.25, 0.7);
    }
    g.traffic.panicNear(x, y, radius * 0.8);
  }

  update(dt: number): void {
    const g = this.g;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.15;
    // nobody is there: the pavements wait for them
    if (g.slots.length === 0) return;
    const foci = g.slots.map((s) => s.focus());
    const counts = foci.map(() => 0);
    for (const n of g.npcs) {
      if (!n.alive) continue;
      const hidden = !g.anyoneSees(n.x, n.y, 3 * M);
      if (n.vehicle || n.tag) continue;
      let d = Infinity;
      for (const f of foci) d = Math.min(d, dist(n.x, n.y, f.x, f.y));
      if (n.fading && hidden) {
        n.alive = false;
        continue;
      }
      if (n.type.ambientWeight > 0) {
        if (d > DESPAWN && hidden) n.alive = false;
        // each player's street counts the people near them, and those anyone sees
        else for (let i = 0; i < foci.length; i++) if (!hidden || dist(n.x, n.y, foci[i]!.x, foci[i]!.y) <= DESPAWN) counts[i]!++;
      } else if (d > DESPAWN * 1.5 && hidden && n.brain !== 'contact') n.alive = false;
    }
    for (let i = 0; i < foci.length; i++) if (counts[i]! < WORLD_CONFIG.ambient.pedestrians) this.trySpawn(foci[i]!, false);
  }

  /** Someone on a pavement near a player (at `f`), out of everyone's sight unless the game is starting. */
  private trySpawn(f: Vec2, initial: boolean): boolean {
    const g = this.g;
    if (this.edges.empty) return false;
    for (let tries = 0; tries < 14; tries++) {
      const e = this.edges.pick(f.x, f.y, SPAWN_MAX, () => g.rng.next());
      if (!e) return false;
      const t = g.rng.next();
      const side = g.rng.next() < 0.5 ? 1 : -1;
      const off = side * (e.road.cls === 'foot' ? g.rng.range(0.2, 0.9) * M : e.road.width / 2 + g.rng.range(0.8, 1.6) * M);
      const x = e.from.x + (e.to.x - e.from.x) * t - e.dirY * off,
        y = e.from.y + (e.to.y - e.from.y) * t + e.dirX * off;
      const d = dist(x, y, f.x, f.y);
      if (d > SPAWN_MAX || d < (initial ? 6 * M : SPAWN_MIN)) continue;
      if (!initial && (g.anyoneSees(x, y, 3 * M) || g.slots.some((o) => dist(x, y, o.focus().x, o.focus().y) < SPAWN_MIN))) continue;
      if (g.world.isInsideBuilding(x, y)) continue;
      const type = g.rng.weighted(NPC_TYPES, (n) => n.ambientWeight);
      if (!type) return false;
      const n = g.spawnNpc(type.id, x, y, { angle: Math.atan2(e.dirY, e.dirX), beside: e.road });
      n.edge = e;
      n.side = side;
      return true;
    }
    return false;
  }
}
