import { TEXT } from '../data/text';
import { clamp } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import type { Game } from '../Game';

export type DownKind = '' | 'dead' | 'busted';

/** The saved flag that counts the hospital stays already paid for (a shop's `insure`). */
export const INSURANCE_FLAG = 'insurance';
export const insuranceLeft = (flags: Record<string, unknown>): number => {
  const n = flags[INSURANCE_FLAG];
  return typeof n === 'number' && n > 0 ? n : 0;
};

/** The player getting hurt (a car blowing up), knocked out or arrested, and coming round again. */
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
    const insured = kind === 'dead' && insuranceLeft(g.flags) > 0;
    if (insured) g.flags[INSURANCE_FLAG] = insuranceLeft(g.flags) - 1;
    const loss = insured ? 0 : Math.round(p.cash * (kind === 'busted' ? WORLD_CONFIG.bustCashLoss : WORLD_CONFIG.deathCashLoss));
    if (p.indoor) g.indoors.exit();
    p.dead = false;
    p.health = p.maxHealth;
    p.invuln = 3;
    p.knockX = p.knockY = p.vx = p.vy = 0;
    p.place(spot.x, spot.y, spot.angle);
    this.downKind = '';
    g.wanted.clear();
    // the heat goes home, chasing crews lose interest
    for (const v of g.vehicles) if (v.brain?.kind === 'pursuit') v.alive = false;
    for (const n of g.npcs) if (n.type.faction === 'police') n.alive = false;
    p.lookYaw = spot.angle;
    p.lookPitch = 0;
    if (loss > 0) g.addCash(-loss);
    g.messages.notify(
      kind === 'busted' ? TEXT.notice.bail(spot.label, loss) : insured ? TEXT.notice.insurancePaid(spot.label) : TEXT.notice.patched(spot.label, loss),
      '#ffc233',
    );
    g.bus.emit('PLAYER_RESPAWNED', {});
    g.session.save();
  }
}
