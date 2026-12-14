import type { Game } from '../Game';
import { M, dist, rnd, weightedPick } from '../core/math';
import { NearPicker } from '../core/NearPicker';
import { NPC_TYPES } from '../data/npcs';
import { WORLD_CONFIG } from '../data/world';
import type { NavEdge } from '../world/NavGraph';

const SPAWN_MIN = 34 * M;
const SPAWN_MAX = 92 * M;
const DESPAWN = 120 * M;

/**
 * Ambient street life: spawns pedestrians on pavements and footways near the
 * player, removes them when far away, and spreads panic when shots are fired.
 */
export class PedestrianSystem {
  private edges: NearPicker<NavEdge>;
  private timer = 0;

  constructor(private readonly g: Game) {
    const mid = (e: NavEdge): { x: number; y: number } => ({ x: (e.from.x + e.to.x) / 2, y: (e.from.y + e.to.y) / 2 });
    this.edges = new NearPicker(
      g.world.pedNav.edges.filter((e) => g.world.inBounds(mid(e).x, mid(e).y)),
      mid,
      40 * M,
    );
    g.bus.on('WEAPON_FIRED', (e) => {
      if (e.loudness > 0) this.panic(e.x, e.y, (10 + e.loudness * 26) * M);
    });
    g.bus.on('EXPLOSION', (e) => this.panic(e.x, e.y, e.radius + 42 * M));
  }

  prefill(): void {
    for (let i = 0; i < 90; i++) this.trySpawn(true);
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
      if (n.alertDelay < 0) n.alertDelay = (d / radius) * rnd(0.25, 0.7);
    }
    g.traffic.panicNear(x, y, radius * 0.8);
  }

  update(dt: number): void {
    const g = this.g;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.15;
    const f = g.focus();
    let count = 0;
    for (const n of g.npcs) {
      if (!n.alive) continue;
      const hidden = !g.camera.isVisible(n.x, n.y, 3 * M);
      if (n.dead) {
        if ((n.deadTime > 22 && hidden) || n.deadTime > 70) n.alive = false;
        continue;
      }
      if (n.vehicle || n.tag) continue;
      const d = dist(n.x, n.y, f.x, f.y);
      if (n.fading && hidden) {
        n.alive = false;
        continue;
      }
      if (n.type.ambientWeight > 0) {
        if (d > DESPAWN && hidden) n.alive = false;
        else count++;
      } else if (d > DESPAWN * 1.5 && hidden && n.brain !== 'contact') n.alive = false;
    }
    if (count < WORLD_CONFIG.ambient.pedestrians) this.trySpawn(false);
  }

  private trySpawn(initial: boolean): boolean {
    const g = this.g;
    if (this.edges.empty) return false;
    const f = g.focus();
    for (let tries = 0; tries < 14; tries++) {
      const e = this.edges.pick(f.x, f.y, SPAWN_MAX);
      if (!e) return false;
      const t = Math.random();
      const side = Math.random() < 0.5 ? 1 : -1;
      const off = side * (e.road.cls === 'foot' ? rnd(0.2, 0.9) * M : e.road.width / 2 + rnd(0.8, 1.6) * M);
      const x = e.from.x + (e.to.x - e.from.x) * t - e.dirY * off,
        y = e.from.y + (e.to.y - e.from.y) * t + e.dirX * off;
      const d = dist(x, y, f.x, f.y);
      if (d > SPAWN_MAX || d < (initial ? 6 * M : SPAWN_MIN)) continue;
      if (!initial && g.camera.isVisible(x, y, 3 * M)) continue;
      if (g.world.isInsideBuilding(x, y)) continue;
      const type = weightedPick(NPC_TYPES, (n) => n.ambientWeight);
      if (!type) return false;
      const n = g.spawnNpc(type.id, x, y, { angle: Math.atan2(e.dirY, e.dirX) });
      n.edge = e;
      n.side = side;
      return true;
    }
    return false;
  }
}
