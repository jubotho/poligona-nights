import { M, angleLerp, clamp, damp } from '../core/math';
import { Entity } from './Entity';
import type { Vehicle } from './Vehicle';

const RUN_SPEED = 6.2 * M;
const DASH_SPEED = 15.5 * M;
const DASH_TIME = 0.24;
const DASH_COOLDOWN = 0.85;

/** The player on foot: movement, dash-roll, where they look, health. */
export class Player extends Entity {
  readonly kind = 'player' as const;
  override radius = 0.44 * M;

  health = 100;
  readonly maxHealth = 100;
  cash = 0;
  vehicle: Vehicle | null = null;

  // intent, written by Game.frameInput / read by the fixed step
  moveX = 0;
  moveY = 0;
  aimX = 0;
  aimY = 0;
  /**
   * Where the player looks in the mouse-look views (radians): yaw like `angle`, pitch
   * up positive. W walks along the yaw there; the point looked at is derived from both.
   */
  lookYaw = 0;
  lookPitch = 0;
  wantDash = false;

  dashTime = 0;
  dashCooldown = 0;
  private dashDirX = 1;
  private dashDirY = 0;
  /** Seconds of invulnerability left (dash-roll, respawn). */
  invuln = 0;
  walkPhase = 0;
  moving = false;
  hurtFlash = 0;
  dead = false;
  deadTime = 0;
  /** External shove (a car blowing up nearby), decays quickly. */
  knockX = 0;
  knockY = 0;
  /** Seconds since last damage, drives slow regeneration. */
  sinceHurt = 99;

  get inVehicle(): boolean {
    return this.vehicle !== null;
  }

  heal(amount: number): void {
    this.health = clamp(this.health + amount, 0, this.maxHealth);
  }

  /** Applies damage. Returns true when this knocks the player out. */
  damage(amount: number): boolean {
    if (this.dead || this.invuln > 0 || amount <= 0) return false;
    this.health -= amount;
    this.hurtFlash = 1;
    this.sinceHurt = 0;
    if (this.health <= 0) {
      this.health = 0;
      this.dead = true;
      this.deadTime = 0;
      return true;
    }
    return false;
  }

  /** On-foot movement for one fixed step (collisions are resolved by PhysicsSystem). */
  update(dt: number): void {
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    this.sinceHurt += dt;
    if (this.sinceHurt > 9 && this.health < 40 && !this.dead) this.health = Math.min(40, this.health + 3 * dt);

    if (this.dead) {
      this.deadTime += dt;
      this.vx = damp(this.vx, 0, 8, dt);
      this.vy = damp(this.vy, 0, 8, dt);
      return;
    }
    if (this.vehicle) return;

    let mx = this.moveX,
      my = this.moveY;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    this.moving = len > 0.1;

    if (this.wantDash && this.dashCooldown <= 0 && this.dashTime <= 0) {
      // roll in the movement direction, or where you look when standing
      if (this.moving) {
        this.dashDirX = mx;
        this.dashDirY = my;
      } else {
        this.dashDirX = Math.cos(this.angle);
        this.dashDirY = Math.sin(this.angle);
      }
      this.dashTime = DASH_TIME;
      this.dashCooldown = DASH_COOLDOWN;
      this.invuln = Math.max(this.invuln, DASH_TIME + 0.05);
    }
    this.wantDash = false;

    if (this.dashTime > 0) {
      this.dashTime -= dt;
      const k = 0.55 + 0.45 * (this.dashTime / DASH_TIME);
      this.vx = this.dashDirX * DASH_SPEED * k;
      this.vy = this.dashDirY * DASH_SPEED * k;
    } else {
      this.vx = damp(this.vx, mx * RUN_SPEED, 16, dt);
      this.vy = damp(this.vy, my * RUN_SPEED, 16, dt);
    }
    this.vx += this.knockX;
    this.vy += this.knockY;
    this.knockX = damp(this.knockX, 0, 10, dt);
    this.knockY = damp(this.knockY, 0, 10, dt);

    const target = Math.atan2(this.aimY - this.y, this.aimX - this.x);
    this.angle = angleLerp(this.angle, target, 1 - Math.exp(-24 * dt));
    if (this.moving) this.walkPhase += dt * 11;
  }
}
