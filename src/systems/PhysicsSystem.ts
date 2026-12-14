import type { Game } from '../Game';
import { M, clamp, rnd } from '../core/math';
import type { Vec2 } from '../core/math';
import type { Npc } from '../entities/Npc';
import type { Vehicle } from '../entities/Vehicle';
import type { Contact } from '../world/WorldMap';

interface Manifold {
  nx: number;
  ny: number;
  depth: number;
}

/**
 * Collision detection + response:
 *  - circle vs building polygons (closest-point, sliding) for people,
 *  - three circles per car vs building polygons with rigid-body impulses,
 *  - OBB vs OBB (separating axis theorem) for car-vs-car impulses,
 *  - car vs pedestrian knock-back and run-overs.
 */
export class PhysicsSystem {
  private contact: Contact = { nx: 0, ny: 0, depth: 0, building: null };
  private manifold: Manifold = { nx: 0, ny: 0, depth: 0 };
  private cA: Vec2[] = [];
  private cB: Vec2[] = [];
  private nearV: Vehicle[] = [];
  private nearN: Npc[] = [];
  private groundTick = 0;

  constructor(private readonly g: Game) {}

  step(dt: number): void {
    const g = this.g;
    this.groundTick++;

    // ---- vehicles: integrate, then walls
    for (const v of g.vehicles) {
      if (!v.alive) continue;
      const moving = v.occupied || Math.abs(v.vx) + Math.abs(v.vy) + Math.abs(v.spin) > 0.5;
      if (!moving) {
        v.skid = 0;
        v.speed = 0;
        continue;
      }
      if (v.driver === 'player' && this.groundTick % 6 === 0) {
        const ground = g.world.groundAt(v.x, v.y);
        v.surface = ground === 'road' || ground === 'parking' || ground === 'commercial' || ground === 'industrial' || ground === 'plaza' || ground === 'ground' ? 1 : 0.7;
      }
      v.update(dt);
      this.vehicleVsWorld(v);
    }
    g.rebuildGrids();

    // ---- vehicles vs vehicles
    for (const a of g.vehicles) {
      if (!a.alive) continue;
      if (!a.occupied && Math.abs(a.vx) + Math.abs(a.vy) < 0.5) continue; // asleep: only hit by awake ones
      this.nearV.length = 0;
      g.vehicleGrid.queryRadius(a.x, a.y, a.radius + 4 * M, this.nearV);
      for (const b of this.nearV) {
        if (b === a || !b.alive) continue;
        const bAwake = b.occupied || Math.abs(b.vx) + Math.abs(b.vy) >= 0.5;
        if (bAwake && b.id < a.id) continue; // awake pairs are handled once
        this.vehicleVsVehicle(a, b);
      }
    }

    // ---- people
    const p = g.player;
    if (!p.vehicle) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this.circleVsWorld(p);
    }
    for (const n of g.npcs) {
      if (!n.alive || n.vehicle) continue;
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      if (n.dead) continue;
      this.circleVsWorld(n);
    }
    this.separatePeople();
    this.vehiclesVsPeople();

    // ---- keep the player inside the district
    const b = g.world.bounds;
    const body = p.vehicle ?? p;
    const m = 4 * M;
    if (body.x < b.minX + m) {
      body.x = b.minX + m;
      body.vx = Math.max(0, body.vx);
    } else if (body.x > b.maxX - m) {
      body.x = b.maxX - m;
      body.vx = Math.min(0, body.vx);
    }
    if (body.y < b.minY + m) {
      body.y = b.minY + m;
      body.vy = Math.max(0, body.vy);
    } else if (body.y > b.maxY - m) {
      body.y = b.maxY - m;
      body.vy = Math.min(0, body.vy);
    }
  }

  private circleVsWorld(e: { x: number; y: number; vx: number; vy: number; radius: number }): void {
    const c = this.contact;
    for (let i = 0; i < 2; i++) {
      if (!this.g.world.circleVsBuildings(e.x, e.y, e.radius, c)) break;
      e.x += c.nx * c.depth;
      e.y += c.ny * c.depth;
      const vn = e.vx * c.nx + e.vy * c.ny;
      if (vn < 0) {
        e.vx -= vn * c.nx;
        e.vy -= vn * c.ny;
      }
    }
  }

  /** Apply an impulse `j` along (nx, ny) at offset (rx, ry) from the vehicle centre. */
  private impulse(v: Vehicle, j: number, nx: number, ny: number, rx: number, ry: number): void {
    v.vx += (j * nx) / v.mass;
    v.vy += (j * ny) / v.mass;
    v.spin += ((rx * ny - ry * nx) * j) / v.inertia;
  }

  private vehicleVsWorld(v: Vehicle): void {
    const g = this.g;
    const c = this.contact;
    const r = v.halfW;
    const d = v.halfL - v.halfW;
    for (let iter = 0; iter < 2; iter++) {
      const cos = Math.cos(v.angle),
        sin = Math.sin(v.angle);
      let any = false;
      for (let k = -1; k <= 1; k++) {
        const ox = cos * d * k,
          oy = sin * d * k;
        if (!g.world.circleVsBuildings(v.x + ox, v.y + oy, r, c)) continue;
        any = true;
        v.x += c.nx * c.depth;
        v.y += c.ny * c.depth;
        const rx = ox - c.nx * r,
          ry = oy - c.ny * r;
        const vpx = v.vx - v.omega * ry,
          vpy = v.vy + v.omega * rx;
        const vn = vpx * c.nx + vpy * c.ny;
        if (vn >= 0) continue;
        const rn = rx * c.ny - ry * c.nx;
        const invM = 1 / v.mass,
          invI = 1 / v.inertia;
        const j = (-(1 + 0.22) * vn) / (invM + rn * rn * invI);
        this.impulse(v, j, c.nx, c.ny, rx, ry);
        // scrape friction along the wall
        const tx = -c.ny,
          ty = c.nx;
        const vt = vpx * tx + vpy * ty;
        const rt = rx * ty - ry * tx;
        const jt = clamp(-vt / (invM + rt * rt * invI), -0.22 * j, 0.22 * j);
        this.impulse(v, jt, tx, ty, rx, ry);
        this.impactFx(v, -vn, v.x + rx, v.y + ry, Math.atan2(c.ny, c.nx), Math.abs(vt) > 3 * M);
        if (-vn > 4 * M) g.vehicleUse.damage(v, ((-vn / M - 4) * 1.6 * 1200) / Math.max(900, v.mass) + 1, false, 'crash');
      }
      if (!any) break;
    }
  }

  private impactFx(v: Vehicle, speed: number, x: number, y: number, angle: number, scraping: boolean): void {
    const g = this.g;
    const ms = speed / M;
    if (scraping && ms < 2.5 && Math.random() < 0.3) g.fx.spark(x, y, angle, 1, 5, 1.2);
    if (ms < 2.5 || v.impactCooldown > 0) return;
    v.impactCooldown = 0.18;
    const k = clamp(ms / 16, 0.15, 1);
    g.fx.spark(x, y, angle, Math.round(4 + k * 12), 6 + k * 10, 1.1);
    if (ms > 7) g.fx.debris(x, y, Math.round(k * 5), '#3a3a40', 6);
    if (ms > 9) g.fx.glass(x, y, 5);
    g.audio.crash(k, x, y);
    if (v.driver === 'player') g.camera.addTrauma(k * 0.55);
  }

  /** Separating-axis test between two oriented boxes. Normal points from A to B. */
  private obbOverlap(a: Vehicle, b: Vehicle, out: Manifold): boolean {
    const ca = Math.cos(a.angle),
      sa = Math.sin(a.angle),
      cb = Math.cos(b.angle),
      sb = Math.sin(b.angle);
    const dx = b.x - a.x,
      dy = b.y - a.y;
    out.depth = Infinity;
    const axes = [ca, sa, -sa, ca, cb, sb, -sb, cb];
    for (let i = 0; i < 8; i += 2) {
      const ax = axes[i]!,
        ay = axes[i + 1]!;
      const ra = a.halfL * Math.abs(ca * ax + sa * ay) + a.halfW * Math.abs(-sa * ax + ca * ay);
      const rb = b.halfL * Math.abs(cb * ax + sb * ay) + b.halfW * Math.abs(-sb * ax + cb * ay);
      const d = dx * ax + dy * ay;
      const overlap = ra + rb - Math.abs(d);
      if (overlap <= 0) return false;
      if (overlap < out.depth) {
        out.depth = overlap;
        const s = d < 0 ? -1 : 1;
        out.nx = ax * s;
        out.ny = ay * s;
      }
    }
    return true;
  }

  private static inside(v: Vehicle, p: Vec2): boolean {
    const dx = p.x - v.x,
      dy = p.y - v.y;
    const c = Math.cos(v.angle),
      s = Math.sin(v.angle);
    return Math.abs(dx * c + dy * s) <= v.halfL + 0.5 && Math.abs(-dx * s + dy * c) <= v.halfW + 0.5;
  }

  private vehicleVsVehicle(a: Vehicle, b: Vehicle): void {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const rr = a.radius + b.radius;
    if (dx * dx + dy * dy > rr * rr) return;
    const m = this.manifold;
    if (!this.obbOverlap(a, b, m)) return;
    const g = this.g;

    // contact point: average of the corners poking into the other box
    let cx = 0,
      cy = 0,
      n = 0;
    for (const p of a.corners(this.cA)) {
      if (PhysicsSystem.inside(b, p)) {
        cx += p.x;
        cy += p.y;
        n++;
      }
    }
    for (const p of b.corners(this.cB)) {
      if (PhysicsSystem.inside(a, p)) {
        cx += p.x;
        cy += p.y;
        n++;
      }
    }
    if (n > 0) {
      cx /= n;
      cy /= n;
    } else {
      cx = (a.x + b.x) / 2;
      cy = (a.y + b.y) / 2;
    }

    // wrecks and burning shells act as much heavier bodies
    const ma = a.mass * (a.wreck ? 3 : 1),
      mb = b.mass * (b.wreck ? 3 : 1);
    const total = ma + mb;
    a.x -= m.nx * m.depth * (mb / total);
    a.y -= m.ny * m.depth * (mb / total);
    b.x += m.nx * m.depth * (ma / total);
    b.y += m.ny * m.depth * (ma / total);

    const rax = cx - a.x,
      ray = cy - a.y,
      rbx = cx - b.x,
      rby = cy - b.y;
    const vax = a.vx - a.omega * ray,
      vay = a.vy + a.omega * rax;
    const vbx = b.vx - b.omega * rby,
      vby = b.vy + b.omega * rbx;
    const rvx = vbx - vax,
      rvy = vby - vay;
    const vn = rvx * m.nx + rvy * m.ny;
    if (vn >= 0) return;
    const ran = rax * m.ny - ray * m.nx,
      rbn = rbx * m.ny - rby * m.nx;
    const denom = 1 / ma + 1 / mb + (ran * ran) / a.inertia + (rbn * rbn) / b.inertia;
    const j = (-(1 + 0.25) * vn) / denom;
    this.impulse(a, -j * (a.mass / ma), m.nx, m.ny, rax, ray);
    this.impulse(b, j * (b.mass / mb), m.nx, m.ny, rbx, rby);
    const tx = -m.ny,
      ty = m.nx;
    const vt = rvx * tx + rvy * ty;
    const rat = rax * ty - ray * tx,
      rbt = rbx * ty - rby * tx;
    const jt = clamp(-vt / (1 / ma + 1 / mb + (rat * rat) / a.inertia + (rbt * rbt) / b.inertia), -0.3 * j, 0.3 * j);
    this.impulse(a, -jt * (a.mass / ma), tx, ty, rax, ray);
    this.impulse(b, jt * (b.mass / mb), tx, ty, rbx, rby);

    const impact = -vn;
    const angle = Math.atan2(m.ny, m.nx);
    this.impactFx(a.driver === 'player' ? a : b, impact, cx, cy, angle, false);
    if (impact > 3.5 * M) {
      const base = (impact / M - 3.5) * 1.3 + 1;
      const playerInvolved = a.driver === 'player' || b.driver === 'player';
      g.vehicleUse.damage(a, (base * mb) / total * 2, playerInvolved && b.driver === 'player', 'crash');
      g.vehicleUse.damage(b, (base * ma) / total * 2, playerInvolved && a.driver === 'player', 'crash');
      if (playerInvolved) {
        const other = a.driver === 'player' ? b : a;
        if (other.brain?.faction === 'police') g.reportCrime('ram_police', cx, cy);
        else if (other.brain && impact > 7 * M) g.traffic.onRammed(other);
      }
    }
  }

  private separatePeople(): void {
    const g = this.g;
    const p = g.player;
    for (const n of g.npcs) {
      if (!n.active) continue;
      this.nearN.length = 0;
      g.npcGrid.queryRadius(n.x, n.y, n.radius * 2.2, this.nearN);
      for (const o of this.nearN) {
        if (o.id <= n.id || !o.active) continue;
        const dx = o.x - n.x,
          dy = o.y - n.y;
        const d = Math.hypot(dx, dy),
          min = n.radius + o.radius;
        if (d >= min || d < 0.001) continue;
        const push = (min - d) / 2 / d;
        n.x -= dx * push;
        n.y -= dy * push;
        o.x += dx * push;
        o.y += dy * push;
      }
      if (!p.vehicle && !p.dead) {
        const dx = n.x - p.x,
          dy = n.y - p.y;
        const d = Math.hypot(dx, dy),
          min = n.radius + p.radius;
        if (d < min && d > 0.001) {
          // the player shoulders people aside
          const push = (min - d) / d;
          n.x += dx * push * 0.8;
          n.y += dy * push * 0.8;
          p.x -= dx * push * 0.2;
          p.y -= dy * push * 0.2;
        }
      }
    }
  }

  private vehiclesVsPeople(): void {
    const g = this.g;
    const p = g.player;
    for (const v of g.vehicles) {
      if (!v.alive) continue;
      this.nearN.length = 0;
      g.npcGrid.queryRadius(v.x, v.y, v.radius + M, this.nearN);
      for (const n of this.nearN) if (n.active) this.vehicleVsPerson(v, n, null);
      if (!p.vehicle && !p.dead) this.vehicleVsPerson(v, null, p);
    }
  }

  private vehicleVsPerson(v: Vehicle, n: Npc | null, player: Game['player'] | null): void {
    const e = (n ?? player)!;
    const cos = Math.cos(v.angle),
      sin = Math.sin(v.angle);
    const dx = e.x - v.x,
      dy = e.y - v.y;
    const lx = dx * cos + dy * sin,
      ly = -dx * sin + dy * cos;
    const qx = clamp(lx, -v.halfL, v.halfL),
      qy = clamp(ly, -v.halfW, v.halfW);
    let ex = lx - qx,
      ey = ly - qy;
    let d = Math.hypot(ex, ey);
    let pen: number;
    if (d < 0.001) {
      // centre is inside the body: leave through the nearest side
      const px = v.halfL - Math.abs(lx),
        py = v.halfW - Math.abs(ly);
      if (px < py) {
        ex = lx < 0 ? -1 : 1;
        ey = 0;
        pen = px + e.radius;
      } else {
        ex = 0;
        ey = ly < 0 ? -1 : 1;
        pen = py + e.radius;
      }
      d = 1;
    } else {
      if (d >= e.radius) return;
      pen = e.radius - d;
      ex /= d;
      ey /= d;
    }
    const nx = ex * cos - ey * sin,
      ny = ex * sin + ey * cos;
    const rx = e.x - v.x,
      ry = e.y - v.y;
    // how fast the bodywork is closing on the person
    const closing = (v.vx - v.omega * ry - e.vx) * nx + (v.vy + v.omega * rx - e.vy) * ny;
    e.x += nx * pen;
    e.y += ny * pen;
    const ms = closing / M;
    if (ms < 3.2) return;
    const g = this.g;
    const heavy = clamp(v.mass / 1300, 0.8, 1.8);
    const byPlayer = v.driver === 'player';
    const kx = nx * closing * 0.8 + v.vx * 0.5,
      ky = ny * closing * 0.8 + v.vy * 0.5;
    if (n) {
      if (n.hitCooldown > 0) return;
      n.hitCooldown = 0.5;
      n.knockDown(kx, ky, rnd(1.6, 3));
      n.damage(g, (ms - 2.2) * 12 * heavy, { byPlayer, kx: 0, ky: 0, cause: 'vehicle' });
      if (byPlayer) {
        g.reportCrime('hit_and_run', n.x, n.y);
        g.camera.addTrauma(0.2);
      }
      v.vx *= 0.97;
      v.vy *= 0.97;
      g.audio.hit(n.x, n.y);
    } else if (player) {
      if (player.invuln > 0) return;
      player.invuln = 0.4;
      player.knockX = kx * 0.6;
      player.knockY = ky * 0.6;
      g.life.damage((ms - 2.5) * 6.5 * heavy, 'vehicle');
      g.audio.hit(player.x, player.y);
    }
  }
}
