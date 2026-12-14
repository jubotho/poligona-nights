import type { WeaponDef } from '../data/weapons';
import { Entity } from './Entity';

/**
 * Bullets, shotgun pellets and RPG rockets. They are fast, so the WeaponSystem
 * sweeps the segment travelled each step instead of testing a point.
 */
export class Projectile extends Entity {
  readonly kind = 'projectile' as const;
  readonly weapon: WeaponDef;
  /** Entity that fired it (never hit) and the vehicle it was fired from, if any. */
  readonly ownerId: number;
  readonly ownerVehicleId: number;
  readonly byPlayer: boolean;
  readonly faction: string;
  damage: number;
  /** Remaining travel distance in px. */
  range: number;
  /** Seconds alive — drives the rocket's smoke trail. */
  age = 0;
  headshot = false;

  constructor(
    weapon: WeaponDef, x: number, y: number, angle: number, speed: number, range: number,
    owner: { id: number; vehicleId: number; byPlayer: boolean; faction: string },
  ) {
    super();
    this.weapon = weapon;
    this.place(x, y, angle);
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.range = range;
    this.damage = weapon.damage;
    this.ownerId = owner.id;
    this.ownerVehicleId = owner.vehicleId;
    this.byPlayer = owner.byPlayer;
    this.faction = owner.faction;
  }

  get isRocket(): boolean {
    return this.weapon.projectile === 'rocket';
  }
}
