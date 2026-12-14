import type { Game } from '../Game';
import { M, angleDiff, chance, clamp, clamp01, dist, rnd } from '../core/math';
import type { Npc } from '../entities/Npc';
import type { Player } from '../entities/Player';
import { Projectile } from '../entities/Projectile';
import type { Vehicle } from '../entities/Vehicle';
import { WEAPONS } from '../data/weapons';
import type { WeaponDef } from '../data/weapons';

/** Entry parameter (0..1) of a segment into an oriented box, or -1. */
function segmentVsObb(x0: number, y0: number, x1: number, y1: number, v: Vehicle): number {
  const c = Math.cos(v.angle),
    s = Math.sin(v.angle);
  const ax = (x0 - v.x) * c + (y0 - v.y) * s,
    ay = -(x0 - v.x) * s + (y0 - v.y) * c;
  const bx = (x1 - v.x) * c + (y1 - v.y) * s,
    by = -(x1 - v.x) * s + (y1 - v.y) * c;
  const dx = bx - ax,
    dy = by - ay;
  let tmin = 0,
    tmax = 1;
  for (let axis = 0; axis < 2; axis++) {
    const o = axis === 0 ? ax : ay,
      d = axis === 0 ? dx : dy,
      h = axis === 0 ? v.halfL : v.halfW;
    if (Math.abs(d) < 1e-9) {
      if (o < -h || o > h) return -1;
    } else {
      let t1 = (-h - o) / d,
        t2 = (h - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

function segmentVsCircle(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number): number {
  const dx = x1 - x0,
    dy = y1 - y0;
  const fx = x0 - cx,
    fy = y0 - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-9) return fx * fx + fy * fy <= r * r ? 0 : -1;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

/**
 * Everything that shoots: data-driven fire rate, spread, bloom, reloads,
 * drive-bys, shell ejection, swept projectile collision and explosions.
 */
export class WeaponSystem {
  private tmpV: Vehicle[] = [];
  private tmpN: Npc[] = [];
  private hintTimer = 0;

  constructor(private readonly g: Game) {}

  // ---------------------------------------------------------------- player
  startReload(p: Player): void {
    const slot = p.current;
    if (p.reloadLeft > 0 || slot.def.magSize === 0 || slot.mag >= slot.def.magSize || slot.reserve <= 0) return;
    p.reloadLeft = slot.def.reloadTime;
    this.g.audio.reload();
  }

  updatePlayer(dt: number): void {
    const g = this.g;
    const p = g.player;
    this.hintTimer = Math.max(0, this.hintTimer - dt);
    if (p.dead) return;
    const slot = p.current;
    const w = slot.def;
    if (p.reloadLeft > 0) {
      p.reloadLeft -= dt;
      if (p.reloadLeft <= 0) {
        const take = Math.min(w.magSize - slot.mag, slot.reserve);
        slot.mag += take;
        slot.reserve -= take;
      }
    }
    if (p.wantReload) {
      p.wantReload = false;
      this.startReload(p);
    }
    const trigger = w.auto ? p.wantFire : p.firePressed;
    p.firePressed = false;
    if (!trigger || p.fireCooldown > 0 || p.dashTime > 0) return;
    const veh = p.vehicle;
    if (veh && !w.driveBy) {
      if (this.hintTimer <= 0) {
        this.hintTimer = 2.5;
        const usable = WEAPONS.filter((x) => x.driveBy).map((x) => x.name).join(' / ');
        g.messages.notify(usable ? `Only the ${usable} fires from the driver’s seat` : 'You cannot shoot while driving', '#ffc233');
      }
      return;
    }
    if (w.kind === 'melee') {
      p.fireCooldown = w.fireInterval;
      p.punchAnim = 1;
      this.melee(p, w, p.angle, true);
      return;
    }
    if (p.reloadLeft > 0) return;
    if (slot.mag <= 0) {
      if (slot.reserve > 0) this.startReload(p);
      else {
        g.audio.dryFire();
        p.fireCooldown = 0.3;
      }
      return;
    }
    slot.mag--;
    p.fireCooldown = w.fireInterval;
    p.recoilAnim = 1;

    let ox: number, oy: number, base: number;
    if (veh) {
      base = Math.atan2(p.aimY - veh.y, p.aimX - veh.x);
      ox = veh.x + Math.cos(base) * (veh.halfW + 0.4 * M);
      oy = veh.y + Math.sin(base) * (veh.halfW + 0.4 * M);
    } else {
      base = p.angle;
      const reach = (0.6 + w.held.length * 1.05) * M;
      ox = p.x + Math.cos(base) * reach - Math.sin(base) * 0.2 * M;
      oy = p.y + Math.sin(base) * reach + Math.cos(base) * 0.2 * M;
      // muzzle poking through a wall: fire from the body instead
      if (g.world.raycast(p.x, p.y, ox, oy)) {
        ox = p.x;
        oy = p.y;
      }
    }
    const spread = w.spread + p.bloom;
    p.bloom = Math.min(0.13, p.bloom + w.bloom);
    this.emit(w, ox, oy, base, spread, { id: p.id, vehicleId: veh ? veh.id : -1, byPlayer: true, faction: 'player' });
    g.camera.kick(-Math.cos(base) * w.recoil, -Math.sin(base) * w.recoil);
    g.camera.addTrauma(w.shake);
    g.reportCrime('gunfire', ox, oy);
    if (slot.mag <= 0 && slot.reserve > 0) this.startReload(p);
  }

  // ------------------------------------------------------------------ NPCs
  /** One trigger pull by an NPC (the caller already added its aim error). */
  fire(n: Npc, w: WeaponDef, angle: number): void {
    const reach = (0.6 + w.held.length * 1.05) * M;
    let ox = n.x + Math.cos(angle) * reach,
      oy = n.y + Math.sin(angle) * reach;
    if (this.g.world.raycast(n.x, n.y, ox, oy)) {
      ox = n.x;
      oy = n.y;
    }
    this.emit(w, ox, oy, angle, w.spread, { id: n.id, vehicleId: n.homeVehicle?.id ?? -1, byPlayer: false, faction: n.type.faction });
  }

  fireFromVehicle(v: Vehicle, w: WeaponDef, angle: number, faction: string): void {
    const ox = v.x + Math.cos(angle) * (v.halfW + 0.4 * M),
      oy = v.y + Math.sin(angle) * (v.halfW + 0.4 * M);
    this.emit(w, ox, oy, angle, w.spread, { id: -1, vehicleId: v.id, byPlayer: false, faction });
  }

  npcMelee(n: Npc, w: WeaponDef): void {
    const g = this.g;
    const p = g.player;
    if (p.vehicle || p.dead) return;
    if (dist(n.x, n.y, p.x, p.y) < (w.range + 0.3) * M) {
      const a = Math.atan2(p.y - n.y, p.x - n.x);
      p.knockX += Math.cos(a) * w.knockback * M * 0.5;
      p.knockY += Math.sin(a) * w.knockback * M * 0.5;
      g.life.damage(w.damage * 0.45, 'melee');
      g.audio.punch(p.x, p.y);
    }
  }

  private melee(p: Player, w: WeaponDef, angle: number, byPlayer: boolean): void {
    const g = this.g;
    let hit = false;
    this.tmpN.length = 0;
    g.npcGrid.queryRadius(p.x, p.y, (w.range + 1) * M, this.tmpN);
    for (const n of this.tmpN) {
      if (!n.active) continue;
      const d = dist(p.x, p.y, n.x, n.y);
      if (d > w.range * M + n.radius) continue;
      const a = Math.atan2(n.y - p.y, n.x - p.x);
      if (Math.abs(angleDiff(angle, a)) > w.spread) continue;
      hit = true;
      const k = w.knockback * M;
      n.damage(g, w.damage, { byPlayer, kx: Math.cos(a) * k, ky: Math.sin(a) * k, cause: w.id });
      if (!n.dead && chance(0.3)) n.knockDown(Math.cos(a) * k * 0.6, Math.sin(a) * k * 0.6, rnd(0.8, 1.4));
    }
    this.tmpV.length = 0;
    g.vehicleGrid.queryRadius(p.x, p.y, (w.range + 4) * M, this.tmpV);
    for (const v of this.tmpV) {
      if (segmentVsObb(p.x, p.y, p.x + Math.cos(angle) * w.range * M, p.y + Math.sin(angle) * w.range * M, v) >= 0) {
        hit = true;
        g.vehicleUse.damage(v, 2, byPlayer, 'melee');
      }
    }
    if (hit) {
      g.audio.punch(p.x, p.y);
      g.camera.addTrauma(w.shake);
    } else g.audio.whoosh();
  }

  // ------------------------------------------------------------ projectiles
  private emit(
    w: WeaponDef, ox: number, oy: number, angle: number, spread: number,
    owner: { id: number; vehicleId: number; byPlayer: boolean; faction: string },
  ): void {
    const g = this.g;
    for (let i = 0; i < Math.max(1, w.pellets); i++) {
      const a = angle + rnd(-spread, spread);
      const speed = w.bulletSpeed * M * (w.pellets > 1 ? rnd(0.88, 1.08) : 1);
      const pr = new Projectile(w, ox, oy, a, speed, w.range * M * (w.pellets > 1 ? rnd(0.8, 1.05) : 1), owner);
      pr.headshot = owner.byPlayer && chance(w.headshotChance);
      g.projectiles.push(pr);
    }
    g.fx.flash(ox + Math.cos(angle) * 4, oy + Math.sin(angle) * 4, angle, w.muzzleFlash);
    if (w.casing !== 'none') g.fx.casing(ox - Math.cos(angle) * 6, oy - Math.sin(angle) * 6, angle, w.casing === 'shell');
    if (w.projectile === 'rocket') for (let i = 0; i < 6; i++) g.fx.smoke(ox - Math.cos(angle) * 14, oy - Math.sin(angle) * 14, 1.3, 0.3);
    g.audio.shot(w.sound, ox, oy);
    g.bus.emit('WEAPON_FIRED', { weapon: w.id, x: ox, y: oy, loudness: w.loudness, byPlayer: owner.byPlayer });
  }

  updateProjectiles(dt: number): void {
    const g = this.g;
    const p = g.player;
    for (const pr of g.projectiles) {
      if (!pr.alive) continue;
      pr.beginStep();
      pr.age += dt;
      const x0 = pr.x,
        y0 = pr.y;
      const x1 = x0 + pr.vx * dt,
        y1 = y0 + pr.vy * dt;
      let best = 2;
      let kind = 0; // 1 wall, 2 vehicle, 3 npc, 4 player
      let hitV: Vehicle | null = null,
        hitN: Npc | null = null;
      const wall = g.world.raycast(x0, y0, x1, y1);
      if (wall) {
        best = wall.t;
        kind = 1;
      }
      const minX = Math.min(x0, x1) - 3 * M,
        minY = Math.min(y0, y1) - 3 * M,
        maxX = Math.max(x0, x1) + 3 * M,
        maxY = Math.max(y0, y1) + 3 * M;
      this.tmpV.length = 0;
      g.vehicleGrid.query(minX - 3 * M, minY - 3 * M, maxX + 3 * M, maxY + 3 * M, this.tmpV);
      for (const v of this.tmpV) {
        if (!v.alive || v.id === pr.ownerVehicleId) continue;
        // officers and crews do not shoot up their own units
        if (!pr.byPlayer && v.brain && v.brain.faction === pr.faction) continue;
        const t = segmentVsObb(x0, y0, x1, y1, v);
        if (t >= 0 && t < best) {
          best = t;
          kind = 2;
          hitV = v;
        }
      }
      this.tmpN.length = 0;
      g.npcGrid.query(minX, minY, maxX, maxY, this.tmpN);
      for (const n of this.tmpN) {
        if (!n.active || n.id === pr.ownerId) continue;
        if (!pr.byPlayer && n.type.faction === pr.faction) continue;
        const t = segmentVsCircle(x0, y0, x1, y1, n.x, n.y, n.radius + 1.5);
        if (t >= 0 && t < best) {
          best = t;
          kind = 3;
          hitN = n;
        }
      }
      if (!pr.byPlayer && !p.dead && !p.vehicle) {
        const t = segmentVsCircle(x0, y0, x1, y1, p.x, p.y, p.radius + 1);
        if (t >= 0 && t < best) {
          best = t;
          kind = 4;
        }
      }

      if (pr.isRocket) {
        g.fx.smoke(x0, y0, 1.1, 0.25);
        if (chance(0.6)) g.fx.fire(x0, y0, 0.6);
        g.fx.light(x0, y0, 5 * M, '255,170,80', 0.06);
      }
      if (kind === 0) {
        pr.x = x1;
        pr.y = y1;
        pr.range -= Math.hypot(x1 - x0, y1 - y0);
        if (pr.range <= 0) {
          if (pr.isRocket) this.detonate(pr);
          pr.alive = false;
        }
        continue;
      }
      const hx = (pr.x = x0 + (x1 - x0) * best),
        hy = (pr.y = y0 + (y1 - y0) * best);
      pr.alive = false;
      const dir = Math.atan2(pr.vy, pr.vx);
      if (pr.isRocket) {
        this.detonate(pr);
        continue;
      }
      const w = pr.weapon;
      if (kind === 1 && wall) {
        g.fx.spark(hx, hy, Math.atan2(wall.ny, wall.nx), 4, 6, 1.0);
        if (chance(0.5)) g.fx.decal('hole', hx + wall.nx * 1.5, hy + wall.ny * 1.5, 1.6, 30);
        if (chance(0.3)) g.audio.ricochet(hx, hy);
      } else if (kind === 2 && hitV) {
        g.fx.spark(hx, hy, dir + Math.PI, 4, 7, 1.1);
        if (chance(0.25)) g.fx.glass(hx, hy, 3);
        g.audio.hit(hx, hy);
        // the car you are driving shrugs off small-arms fire better than a parked one
        const armour = hitV.driver === 'player' && !pr.byPlayer ? 0.36 : 0.55;
        g.vehicleUse.damage(hitV, pr.damage * armour, pr.byPlayer, w.id);
        if (hitV.driver === 'player' && !pr.byPlayer && chance(0.22)) g.life.damage(pr.damage * 0.25, w.id);
        if (pr.byPlayer) {
          if (hitV.brain?.faction === 'police') g.reportCrime('cop_assault', hx, hy);
          else if (hitV.brain?.kind === 'traffic') hitV.brain.panic = rnd(5, 9);
        }
      } else if (kind === 3 && hitN) {
        const k = w.knockback * M;
        const dmg = pr.headshot ? pr.damage * 5 : pr.damage;
        hitN.damage(g, dmg, { byPlayer: pr.byPlayer, headshot: pr.headshot, kx: Math.cos(dir) * k, ky: Math.sin(dir) * k, cause: w.id });
        if (!hitN.dead && w.knockback > 6 && chance(0.6)) hitN.knockDown(Math.cos(dir) * k, Math.sin(dir) * k, rnd(0.9, 1.6));
        g.audio.hit(hx, hy);
      } else if (kind === 4) {
        p.knockX += Math.cos(dir) * w.knockback * M * 0.3;
        p.knockY += Math.sin(dir) * w.knockback * M * 0.3;
        g.fx.blood(hx, hy, dir, 4);
        g.life.damage(pr.damage * 0.33, w.id);
        g.audio.hit(hx, hy);
      }
    }
  }

  private detonate(pr: Projectile): void {
    const ex = pr.weapon.explosion;
    if (ex) this.explode(pr.x, pr.y, ex.radius * M, ex.damage, pr.byPlayer);
  }

  /** Area damage with fall-off, knock-back, vehicle chain reactions and all the FX. */
  explode(x: number, y: number, radius: number, damage: number, byPlayer: boolean): void {
    const g = this.g;
    g.fx.explosionFx(x, y, radius);
    g.audio.explosion(x, y, clamp(radius / (7 * M), 0.6, 1.3));
    const pt = g.playerTarget();
    g.camera.addTrauma(clamp01(1.25 - dist(x, y, pt.x, pt.y) / (radius * 4)) * 0.9);

    this.tmpN.length = 0;
    g.npcGrid.queryRadius(x, y, radius + 2 * M, this.tmpN);
    for (const n of this.tmpN) {
      if (!n.active) continue;
      const d = dist(x, y, n.x, n.y);
      if (d > radius) continue;
      const f = Math.pow(1 - d / radius, 0.7);
      const a = Math.atan2(n.y - y, n.x - x);
      const k = 16 * M * f;
      n.knockDown(Math.cos(a) * k, Math.sin(a) * k, rnd(1.5, 2.6));
      n.damage(g, damage * f, { byPlayer, cause: 'explosion' });
    }
    this.tmpV.length = 0;
    g.vehicleGrid.queryRadius(x, y, radius + 6 * M, this.tmpV);
    for (const v of this.tmpV) {
      if (!v.alive || v.wreck) continue;
      const d = Math.max(0, dist(x, y, v.x, v.y) - v.halfW);
      if (d > radius) continue;
      const f = Math.pow(1 - d / radius, 0.7);
      const a = Math.atan2(v.y - y, v.x - x);
      const k = (11 * M * f * 1300) / v.mass;
      v.vx += Math.cos(a) * k;
      v.vy += Math.sin(a) * k;
      v.spin += rnd(-3, 3) * f;
      g.vehicleUse.damage(v, damage * f * 0.9, byPlayer, 'explosion');
      // a destroyed car goes up moments later: chain explosions
      if (v.health <= 0 && v.chainTimer < 0) v.chainTimer = rnd(0.2, 0.55);
    }
    const p = g.player;
    if (!p.dead && !p.vehicle) {
      const d = dist(x, y, p.x, p.y);
      if (d < radius) {
        const f = Math.pow(1 - d / radius, 0.7);
        const a = Math.atan2(p.y - y, p.x - x);
        p.knockX += Math.cos(a) * 14 * M * f;
        p.knockY += Math.sin(a) * 14 * M * f;
        g.life.damage(damage * f * 0.55, 'explosion');
      }
    }
    g.bus.emit('EXPLOSION', { x, y, radius, byPlayer });
    if (byPlayer) g.reportCrime('explosion', x, y);
  }
}
