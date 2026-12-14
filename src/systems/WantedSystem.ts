import type { Game } from '../Game';
import { M, clamp, clamp01, dist, rnd, weightedPick } from '../core/math';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle } from '../entities/Vehicle';
import { CRIMES, MAX_STARS, POLICE_RESPONSE, STAR_HEAT } from '../data/wanted';
import type { PoliceResponse } from '../data/wanted';

const SIGHT = 52 * M;

/**
 * 1–5 star heat. Crimes need witnesses, stars escalate the police response
 * (more units → lethal force → SWAT), and the heat only fades once no officer
 * has had line of sight for a while.
 */
export class WantedSystem {
  heat = 0;
  level = 0;
  /** Seconds since any officer last saw the player. */
  unseen = 0;
  seen = false;
  /** Scripted floor: the level cannot fade while this is positive. */
  hold = 0;
  lastKnownX = 0;
  lastKnownY = 0;
  /** 0..1 progress of an arrest. */
  bustProgress = 0;
  private cooldowns = new Map<string, number>();
  private spawnTimer = 0;
  /** Seconds since anyone last saw the suspect, before the search clock starts. */
  private grace = 0;
  private senseTimer = 0;
  private flashTimer = 0;

  constructor(private readonly g: Game) {}

  get response(): PoliceResponse {
    return POLICE_RESPONSE[this.level] ?? POLICE_RESPONSE[0]!;
  }
  get lethal(): boolean {
    return this.response.lethal;
  }
  /** 0..1 — how close the player is to shaking the heat (drives the blinking stars). */
  get evading(): number {
    return this.level > 0 && !this.seen ? clamp01(this.unseen / this.response.evadeTime) : 0;
  }

  /** Somebody (or the law itself) must witness a quiet crime for it to count. */
  private witnessed(x: number, y: number): boolean {
    const g = this.g;
    for (const n of g.npcGrid.queryRadius(x, y, 30 * M)) {
      if (!n.active || n.type.faction === 'gang' || n.state === 'down') continue;
      if (dist(n.x, n.y, x, y) < 30 * M && g.world.lineOfSight(n.x, n.y, x, y)) return true;
    }
    for (const v of g.vehicleGrid.queryRadius(x, y, 26 * M)) {
      if (v.driver === 'ai' && dist(v.x, v.y, x, y) < 26 * M) return true;
    }
    return false;
  }

  report(crime: string, x: number, y: number): void {
    const def = CRIMES[crime];
    const g = this.g;
    if (!def || g.player.dead) return;
    const last = this.cooldowns.get(crime) ?? -99;
    if (g.time - last < def.cooldown) return;
    if (def.needsWitness && this.level === 0 && !this.witnessed(x, y)) return;
    this.cooldowns.set(crime, g.time);
    this.heat = Math.min(STAR_HEAT[MAX_STARS]! + 30, this.heat + def.heat);
    this.lastKnownX = x;
    this.lastKnownY = y;
    this.unseen = Math.min(this.unseen, this.response.evadeTime * 0.4);
    g.bus.emit('CRIME_COMMITTED', { crime, x, y });
    this.syncLevel();
  }

  private levelForHeat(): number {
    let lvl = 0;
    for (let i = 1; i <= MAX_STARS; i++) if (this.heat >= STAR_HEAT[i]!) lvl = i;
    return lvl;
  }

  private syncLevel(): void {
    const lvl = this.levelForHeat();
    if (lvl !== this.level) this.apply(lvl);
  }

  private apply(lvl: number): void {
    const g = this.g;
    const previous = this.level;
    if (lvl === previous) return;
    this.level = lvl;
    if (lvl > previous) {
      this.unseen = 0;
      this.grace = 0;
      this.spawnTimer = Math.min(this.spawnTimer, 1.2);
      const p = g.playerTarget();
      g.fx.popup('WANTED ' + '★'.repeat(lvl), p.x, p.y - 26, '#ffc233', 16, 1.6);
      g.audio.wantedUp();
      if (previous === 0) {
        this.lastKnownX = p.x;
        this.lastKnownY = p.y;
      }
    } else if (lvl === 0) {
      this.heat = 0;
      this.bustProgress = 0;
      g.audio.wantedClear();
      const p = g.playerTarget();
      g.fx.popup('HEAT LOST', p.x, p.y - 26, '#7ee081', 15, 1.6);
    }
    g.bus.emit('WANTED_CHANGED', { level: lvl, previous });
  }

  /** Scripted control (missions). `hold` keeps the level from fading for that many seconds. */
  setLevel(level: number, mode: 'set' | 'atLeast' | 'atMost' = 'set', hold = 0): void {
    let lvl = clamp(Math.round(level), 0, MAX_STARS);
    if (mode === 'atLeast') lvl = Math.max(lvl, this.level);
    if (mode === 'atMost') lvl = Math.min(lvl, this.level);
    this.heat = lvl === 0 ? 0 : STAR_HEAT[lvl]! + 2;
    if (lvl > this.level) {
      // a scripted alarm gives the suspect's position away
      const p = this.g.playerTarget();
      this.lastKnownX = p.x;
      this.lastKnownY = p.y;
    }
    this.hold = Math.max(mode === 'atMost' ? 0 : this.hold, hold);
    if (mode === 'atMost') this.hold = hold;
    this.unseen = 0;
    this.apply(lvl);
  }

  clear(): void {
    this.heat = 0;
    this.hold = 0;
    this.apply(0);
    this.bustProgress = 0;
  }

  /** Active response vehicles (driving or with the crew on foot). */
  private units(): Vehicle[] {
    return this.g.vehicles.filter((v) => v.alive && !v.wreck && v.brain?.kind === 'pursuit' && v.brain.faction === 'police');
  }

  update(dt: number): void {
    const g = this.g;
    const p = g.playerTarget();
    this.hold = Math.max(0, this.hold - dt);

    // ---- can the law see the suspect?
    this.senseTimer -= dt;
    if (this.senseTimer <= 0) {
      this.senseTimer = 0.2;
      this.seen = false;
      if (this.level > 0) {
        for (const n of g.npcs) {
          if (n.active && n.type.faction === 'police' && n.sees) {
            this.seen = true;
            break;
          }
        }
        if (!this.seen) {
          for (const v of this.units()) {
            if (v.driver === 'ai' && dist(v.x, v.y, p.x, p.y) < SIGHT && g.world.lineOfSight(v.x, v.y, p.x, p.y)) {
              this.seen = true;
              break;
            }
          }
        }
      }
    }

    let nearest = Infinity;
    const units = this.units();
    for (const v of units) nearest = Math.min(nearest, dist(v.x, v.y, p.x, p.y));
    if (this.level > 0) {
      if (this.seen) {
        this.unseen = 0;
        this.grace = 0;
        this.lastKnownX = p.x;
        this.lastKnownY = p.y;
      } else {
        // The search clock only runs once a unit is actually combing the last known
        // spot (or dispatch has clearly failed to get anyone there).
        this.grace += dt;
        let searching = this.grace > 16;
        if (!searching) {
          for (const v of units) {
            if (dist(v.x, v.y, this.lastKnownX, this.lastKnownY) < 45 * M) {
              searching = true;
              break;
            }
          }
        }
        if (searching) this.unseen += dt;
      }
      if (this.unseen > this.response.evadeTime && this.hold <= 0) this.clear();
    }

    // ---- dispatch
    if (this.level > 0) {
      this.spawnTimer -= dt;
      const want = this.response.units;
      if (units.length < want && this.spawnTimer <= 0) {
        this.spawnTimer = this.spawnUnit() ? this.response.spawnInterval : 0.6;
      }
      // units left far behind are recycled closer to the action
      for (const v of units) {
        if (v.brain!.state === 'drive' && dist(v.x, v.y, p.x, p.y) > 210 * M && !g.camera.isVisible(v.x, v.y, v.radius)) v.alive = false;
      }
    } else {
      for (const v of units) if (v.brain!.state === 'drive') v.brain!.state = 'leaving';
    }

    // ---- arrest: an officer at arm's length while the suspect is on foot or stopped
    let cuffing = false;
    if (this.level > 0 && !g.player.dead && g.player.invuln <= 0) {
      const slow = Math.hypot(p.vx, p.vy) < 1.5 * M;
      if (!this.lethal || slow) {
        for (const n of g.npcGrid.queryRadius(p.x, p.y, 4 * M)) {
          if (!n.active || n.type.faction !== 'police' || n.state === 'down') continue;
          const reach = (p.inVehicle ? 2.6 : 1.5) * M;
          if (dist(n.x, n.y, p.x, p.y) < reach && (!p.inVehicle || slow)) cuffing = true;
        }
      }
    }
    this.bustProgress = clamp01(this.bustProgress + (cuffing ? dt / 1.6 : -dt * 1.5));
    if (this.bustProgress >= 1) {
      this.bustProgress = 0;
      g.playerBusted();
    }

    // ---- siren + flashing light bars
    this.flashTimer += dt;
    const sirenClose = nearest < Infinity ? clamp01(1 - nearest / (130 * M)) : 0;
    g.audio.setSiren(this.level > 0 ? 0.25 + sirenClose * 0.75 : 0);
  }

  private spawnUnit(): boolean {
    const g = this.g;
    const real = g.playerTarget();
    // dispatch sends units to where the suspect was last reported
    const p = this.seen || this.grace < 2 ? real : { x: this.lastKnownX, y: this.lastKnownY, vx: 0, vy: 0 };
    const nav = g.world.nav;
    const def = weightedPick(this.response.vehicles, (v) => v.weight);
    if (!def) return false;
    for (let tries = 0; tries < 18; tries++) {
      // prefer arriving from ahead of the suspect so chases feel like interceptions
      const speed = Math.hypot(p.vx, p.vy);
      const base = speed > 4 * M ? Math.atan2(p.vy, p.vx) + rnd(-1.5, 1.5) : rnd(0, Math.PI * 2);
      const r = rnd(60, 105) * M;
      const x = p.x + Math.cos(base) * r,
        y = p.y + Math.sin(base) * r;
      const hit = nav.nearestEdge(x, y, 30 * M, (e) => e.road.cls !== 'service' && e.road.cls !== 'track' && e.from.core && e.to.core);
      if (!hit || g.camera.isVisible(hit.x, hit.y, 7 * M) || dist(hit.x, hit.y, real.x, real.y) < 55 * M) continue;
      let clear = true;
      for (const o of g.vehicleGrid.queryRadius(hit.x, hit.y, 8 * M)) if (o.alive && dist(o.x, o.y, hit.x, hit.y) < 6 * M) clear = false;
      if (!clear) continue;
      // face along the road toward the suspect
      const e = hit.edge;
      const toward = (p.x - hit.x) * e.dirX + (p.y - hit.y) * e.dirY >= 0 || e.road.oneway ? 0 : Math.PI;
      const v = g.spawnVehicle(def.id, hit.x, hit.y, Math.atan2(e.dirY, e.dirX) + toward);
      v.driver = 'ai';
      v.driverType = v.def.driver;
      v.sirenOn = true;
      v.brain = makeBrain('pursuit', 'police');
      v.brain.crewLeft = Math.max(1, v.def.crew.length);
      const s = 9 * M;
      v.vx = Math.cos(v.angle) * s;
      v.vy = Math.sin(v.angle) * s;
      return true;
    }
    return false;
  }
}
