import { M, angleLerp, clamp, damp, lerp } from '../core/math';
import { ON_FOOT, PARACHUTE } from '../data/onFoot';
import { AIR, stepBalloon } from './balloon';
import type { Air } from './balloon';
import { Entity } from './Entity';
import { stepFling } from './Fling';
import { newFrost, pace, stepFrost } from './frost';
import { aloft, holdFall } from './parachute';
import type { Frost } from './frost';
import type { Fling } from './Fling';
import type { Vehicle } from './Vehicle';

/** The player on foot: walking, running, jumping, where they look, health. */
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
  /** Run instead of walk (Shift held, or a phone's stick pushed to its edge). */
  wantRun = false;
  /** Jump at the next step (a press of Space / СКОК). */
  wantJump = false;
  /** The jump is held: a bubble of gum lifts them while it is. */
  wantRise = false;
  /** The trigger of the thrower in hand is held (`game/Arsenal.ts` fires it in the world's step). */
  wantFire = false;
  /** How cold they are: frost slows, a freeze holds them still (entities/frost.ts). */
  frost: Frost = newFrost();
  /** How much faster than usual they thaw (a warmer they carry). */
  warmth = 1;

  /**
   * What they ate does to how they move (`game/Eating.ts` writes it, in a browser too, so that
   * it moves its own hero on the same): the pace, a jump's height, the fastest they come down and how fast
   * a held jump lifts them (m/s; 0: not at all).
   */
  readonly boost = { run: 1, jump: 1, sink: Infinity, lift: 0 };

  /** Height of the feet above the ground (world units) and its speed, while in a jump. */
  z = 0;
  vz = 0;
  pz = 0;
  /** What keeps them up there (entities/balloon.ts). */
  air: Air = AIR.free;
  /** Thrown off a motorbike: flying, sliding, lying, getting up (entities/Fling.ts); nobody steers them meanwhile. */
  fling: Fling | null = null;
  /** Seconds of invulnerability left (respawn). */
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

  get airborne(): boolean {
    return this.z > 0;
  }
  /** The feet's height for the frame, between the last two steps. */
  rz(alpha: number): number {
    return lerp(this.pz, this.z, alpha);
  }
  override beginStep(): void {
    super.beginStep();
    this.pz = this.z;
  }
  override place(x: number, y: number, angle = this.angle): void {
    super.place(x, y, angle);
    this.z = this.pz = this.vz = 0;
    this.air = AIR.free;
    this.fling = null;
  }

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
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    this.sinceHurt += dt;
    if (this.sinceHurt > 9 && this.health < 40 && !this.dead) this.health = Math.min(40, this.health + 3 * dt);

    if (this.dead || this.vehicle) {
      this.z = this.vz = 0;
      this.air = AIR.free;
      this.wantJump = false;
    }
    if (this.dead) {
      this.deadTime += dt;
      this.vx = damp(this.vx, 0, 8, dt);
      this.vy = damp(this.vy, 0, 8, dt);
      return;
    }
    if (this.vehicle) {
      stepFrost(this.frost, dt, this.warmth * 2);
      return;
    }
    stepFrost(this.frost, dt, this.warmth);
    if (this.frost.frozen > 0) {
      // frozen: an ice statue, only its own breaking out moves it (Intents: jump, interact)
      this.moving = false;
      this.wantJump = false;
      this.vx = damp(this.vx, 0, 14, dt);
      this.vy = damp(this.vy, 0, 14, dt);
      if (this.airborne || this.vz > 0) {
        this.z += this.vz * dt;
        this.vz -= ON_FOOT.gravity * M * dt;
        if (this.z <= 0) {
          this.z = this.vz = 0;
          this.air = AIR.free;
        }
      }
      return;
    }
    if (this.fling) {
      this.moving = false;
      this.wantJump = false;
      stepFling(this, dt);
      return;
    }

    let mx = this.moveX,
      my = this.moveY;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    this.moving = len > 0.1;

    if (this.wantJump && !this.airborne) this.vz = Math.sqrt(2 * ON_FOOT.gravity * ON_FOOT.jumpHeight * this.boost.jump) * M;
    this.wantJump = false;
    // out of a plane: falling free, then under the canopy (entities/parachute.ts)
    const drop = aloft(this);
    // a gum in the mouth: its bubble takes over from the jump, and is gone in the air with the gum
    if (this.boost.lift > 0) {
      if (this.air === AIR.free && !drop && (this.airborne || this.vz > 0)) this.air = AIR.gum;
    } else if (this.air !== AIR.free) this.air = AIR.burst;
    if (this.air !== AIR.free) {
      if (stepBalloon(this, dt, this.wantRise && this.indoor === '', this.boost.lift, this.boost.sink)) this.fling = { phase: 'slide', left: 0 };
    } else if (this.airborne || this.vz > 0) {
      this.z += this.vz * dt;
      this.vz -= ON_FOOT.gravity * M * dt;
      holdFall(this, dt);
      if (!drop) this.vz = Math.max(this.vz, -this.boost.sink * M);
      if (this.z <= 0) this.z = this.vz = 0;
    }

    // in the air the hero keeps going the way they jumped, steering only a little
    const speed = (drop && this.air === AIR.free ? PARACHUTE.glide : (this.wantRun ? ON_FOOT.run : ON_FOOT.walk) * this.boost.run) * M * pace(this.frost);
    const grip = this.airborne ? ON_FOOT.airControl : 16;
    this.vx = damp(this.vx, mx * speed, grip, dt);
    this.vy = damp(this.vy, my * speed, grip, dt);
    this.vx += this.knockX;
    this.vy += this.knockY;
    this.knockX = damp(this.knockX, 0, 10, dt);
    this.knockY = damp(this.knockY, 0, 10, dt);

    const target = Math.atan2(this.aimY - this.y, this.aimX - this.x);
    this.angle = angleLerp(this.angle, target, 1 - Math.exp(-24 * dt));
    if (this.moving && !this.airborne) this.walkPhase += dt * (this.wantRun ? 11 : 7.5);
  }
}
