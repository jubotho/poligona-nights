import { M, clamp } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import type { Game } from '../Game';

export type DownKind = '' | 'dead' | 'busted';

/** The player getting hurt, wiped out or arrested, and waking up again. */
export class PlayerLife {
  /** Set while the respawn countdown runs. */
  downKind: DownKind = '';
  respawnTimer = 0;

  constructor(private readonly g: Game) {}

  reset(): void {
    this.downKind = '';
    this.respawnTimer = 0;
  }

  damage(amount: number, cause: string): void {
    const g = this.g;
    if (g.state !== 'playing' || g.dialog.active) return;
    const died = g.player.damage(amount);
    g.camera.addTrauma(clamp(amount / 60, 0.1, 0.5));
    if (died) this.down('dead', cause);
  }

  busted(): void {
    const p = this.g.player;
    if (p.dead) return;
    p.dead = true;
    p.deadTime = 0;
    this.down('busted', 'arrest');
  }

  update(dt: number): void {
    if (!this.downKind) return;
    this.respawnTimer -= dt;
    if (this.respawnTimer <= 0) this.respawn();
  }

  private down(kind: 'dead' | 'busted', cause: string): void {
    const g = this.g;
    const p = g.player;
    if (p.vehicle) g.vehicleUse.leave(true);
    this.downKind = kind;
    this.respawnTimer = 3.6;
    g.audio.fail();
    if (kind === 'dead') {
      g.stats.timesWipedOut++;
      g.fx.decal('blood', p.x, p.y, 1.1 * M);
      g.bus.emit('PLAYER_DIED', { cause });
    } else {
      g.stats.timesArrested++;
      g.bus.emit('PLAYER_BUSTED', {});
    }
  }

  private respawn(): void {
    const g = this.g;
    const p = g.player;
    const kind = this.downKind;
    const spot = g.world.resolveAnchor(kind === 'busted' ? WORLD_CONFIG.policeStation : WORLD_CONFIG.hospital);
    const loss = Math.round(p.cash * (kind === 'busted' ? WORLD_CONFIG.bustCashLoss : WORLD_CONFIG.deathCashLoss));
    p.dead = false;
    p.health = p.maxHealth;
    p.armor = 0;
    p.invuln = 3;
    p.knockX = p.knockY = p.vx = p.vy = 0;
    p.place(spot.x, spot.y, spot.angle);
    this.downKind = '';
    g.wanted.clear();
    // the heat goes home, hostile crews lose interest
    for (const v of g.vehicles) if (v.brain?.kind === 'pursuit') v.alive = false;
    for (const n of g.npcs) if (n.type.faction !== 'civ' || n.hostile) n.alive = false;
    g.projectiles.length = 0;
    p.lookYaw = spot.angle;
    p.lookPitch = 0;
    if (loss > 0) g.addCash(-loss);
    g.messages.notify(kind === 'busted' ? `Released at ${spot.label} — bail cost $${loss}` : `Patched up near ${spot.label} — bill $${loss}`, '#ffc233');
    g.bus.emit('PLAYER_RESPAWNED', {});
    g.session.save();
  }
}
