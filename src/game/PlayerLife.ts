import { ownedBy } from '../entities/ownership';
import { TEXT } from '../data/text';
import { newFrost } from '../entities/frost';
import { clamp } from '../core/math';
import { INSURANCE } from '../data/items';
import { WORLD_CONFIG } from '../data/world';
import type { Slot } from './Slot';

export type DownKind = '' | 'dead' | 'busted';

/** The player getting hurt (a car blowing up), knocked out or arrested, and coming round again. */
export class PlayerLife {
  /** Set while the respawn countdown runs. */
  downKind: DownKind = '';
  respawnTimer = 0;

  constructor(private readonly s: Slot) {}

  reset(): void {
    this.downKind = '';
    this.respawnTimer = 0;
  }

  damage(amount: number, cause: string): void {
    const s = this.s;
    if (s.state !== 'playing' || s.dialog.active) return;
    const most = s.eating.now.most;
    const died = s.player.damage(Number.isFinite(most) ? Math.min(amount, most, Math.max(0, s.player.health - 1)) : amount);
    s.camera.addTrauma(clamp(amount / 60, 0.1, 0.5));
    if (died) this.down('dead', cause);
  }

  busted(): void {
    const p = this.s.player;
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
    const s = this.s;
    s.eating.reset();
    const p = s.player;
    if (p.vehicle) s.vehicleUse.leave(true);
    this.downKind = kind;
    this.respawnTimer = 3.6;
    s.audio.fail();
    if (kind === 'dead') {
      s.tally.add('hospital');
      s.bus.emit('PLAYER_DIED', { cause });
    } else {
      s.tally.add('arrested');
      s.bus.emit('PLAYER_BUSTED', {});
    }
  }

  private respawn(): void {
    const s = this.s;
    const p = s.player;
    const kind = this.downKind;
    // from a room they are carried out by its door: the nearest place is counted from the street
    if (p.indoor) s.indoors.exit();
    const to = WORLD_CONFIG.comeRound[kind === 'busted' ? 'busted' : 'dead'];
    const spot = s.g.world.resolveAnchor(s.g.places.nearest(to.kinds, p.x, p.y, to.within, 'curb')?.spec ?? to.else);
    // a hospital stay paid ahead (the verb `insure`) is used up
    const insured = kind === 'dead' && s.inventory.take(INSURANCE);
    const loss = insured ? 0 : Math.round(p.cash * (kind === 'busted' ? WORLD_CONFIG.bustCashLoss : WORLD_CONFIG.deathCashLoss));
    p.dead = false;
    p.health = p.maxHealth;
    p.invuln = 3;
    p.knockX = p.knockY = p.vx = p.vy = 0;
    // out of hospital or the station warm again
    p.frost = newFrost();
    p.place(spot.x, spot.y, spot.angle);
    p.level = 0;
    this.downKind = '';
    s.wanted.clear();
    // the heat goes home, the crews chasing this player lose interest
    for (const v of s.g.vehicles) if (v.brain?.kind === 'pursuit' && ownedBy(v, s)) v.alive = false;
    for (const n of s.g.npcs) if (n.type.faction === 'police' && ownedBy(n, s)) n.alive = false;
    p.lookYaw = spot.angle;
    p.lookPitch = 0;
    // their second car is waiting beside them
    s.vehicleUse.parkBesideCar();
    if (loss > 0) s.addCash(-loss);
    s.messages.notify(
      kind === 'busted' ? TEXT.notice.bail(spot.label, loss) : insured ? TEXT.notice.insurancePaid(spot.label) : TEXT.notice.patched(spot.label, loss),
      '#ffc233',
    );
    s.bus.emit('PLAYER_RESPAWNED', {});
    s.session.save();
  }
}
