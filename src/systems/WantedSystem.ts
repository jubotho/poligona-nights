import { ownedBy } from '../entities/ownership';
import { aloft } from '../entities/parachute';
import { TEXT } from '../data/text';
import type { Slot } from '../game/Slot';
import { M, clamp, clamp01, dist } from '../core/math';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle } from '../entities/Vehicle';
import { ARREST, CRIMES, MAX_STARS, POLICE_RESPONSE, STAR_HEAT } from '../data/wanted';
import type { PoliceResponse } from '../data/wanted';

const SIGHT = 52 * M;

/**
 * One player's 1–5 star heat. Crimes need witnesses, stars bring more police cars, and
 * the heat only fades once no officer has had line of sight for a while. The units it
 * sends are this player's (`owner`): they chase only them. The police never shoot:
 * they chase you down and arrest you.
 */
export class WantedSystem {
  heat = 0;
  /** The heaviest crime (`CRIMES`) of this chase, '' with none: what they are let go for. */
  charge = '';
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
  /** Seconds the bar still stands still after stepping out of a car (`ARREST.outOfCar`). */
  outOfCar = 0;
  private wasInCar = false;
  private cooldowns = new Map<string, number>();
  private spawnTimer = 0;
  /** Seconds since anyone last saw the suspect, before the search clock starts. */
  private grace = 0;
  private senseTimer = 0;
  private flashTimer = 0;

  constructor(private readonly s: Slot) {}

  get response(): PoliceResponse {
    return POLICE_RESPONSE[this.level] ?? POLICE_RESPONSE[0]!;
  }
  /** 0..1 — how close the player is to shaking the heat (drives the blinking stars). */
  get evading(): number {
    return this.level > 0 && !this.seen ? clamp01(this.unseen / this.response.evadeTime) : 0;
  }

  /** Somebody (or the law itself) must witness a quiet crime for it to count. */
  private witnessed(x: number, y: number): boolean {
    const s = this.s;
    const g = s.g;
    // whoever cracks seeds with the neighbours is told on by nobody but the officers
    const hushed = s.eating.now.hushes;
    for (const n of g.npcGrid.queryRadius(x, y, 30 * M)) {
      if (!n.active || n.type.faction === 'gang' || (hushed && n.type.faction !== 'police')) continue;
      if (dist(n.x, n.y, x, y) < 30 * M && g.world.lineOfSight(n.x, n.y, x, y)) return true;
    }
    for (const v of g.vehicleGrid.queryRadius(x, y, 26 * M)) {
      if (v.driver === 'ai' && (!hushed || v.brain?.faction === 'police') && dist(v.x, v.y, x, y) < 26 * M) return true;
    }
    return false;
  }

  /**
   * The suspect went where nobody could follow with their eyes (the line between phone booths):
   * the law has them where it last saw them, and looks there.
   */
  vanished(): void {
    this.seen = false;
    // (a whole look-round from now: what an officer saw a moment ago is not where they are)
    this.senseTimer = 0.2;
    this.grace = Math.max(this.grace, 2);
  }

  report(crime: string, x: number, y: number): void {
    const def = CRIMES[crime];
    const s = this.s;
    const g = s.g;
    if (!def || s.player.dead) return;
    const last = this.cooldowns.get(crime) ?? -99;
    if (g.time - last < def.cooldown) return;
    if (def.needsWitness && this.level === 0 && !this.witnessed(x, y)) return;
    this.cooldowns.set(crime, g.time);
    if (def.heat >= (CRIMES[this.charge]?.heat ?? 0)) this.charge = crime;
    this.heat = Math.min(STAR_HEAT[MAX_STARS]! + 30, this.heat + def.heat);
    this.lastKnownX = x;
    this.lastKnownY = y;
    this.unseen = Math.min(this.unseen, this.response.evadeTime * 0.4);
    s.bus.emit('CRIME_COMMITTED', { crime, x, y });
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
    const s = this.s;
    const g = s.g;
    const previous = this.level;
    if (lvl === previous) return;
    this.level = lvl;
    if (lvl > previous) {
      this.unseen = 0;
      this.grace = 0;
      this.spawnTimer = Math.min(this.spawnTimer, 1.2);
      const p = s.playerTarget();
      g.fx.popup(TEXT.hud.wanted + '★'.repeat(lvl), p.x, p.y - 26, '#ffc233', 16, 1.6);
      s.audio.wantedUp();
      if (previous === 0) {
        this.lastKnownX = p.x;
        this.lastKnownY = p.y;
      }
    } else if (lvl === 0) {
      this.heat = 0;
      this.bustProgress = 0;
      s.audio.wantedClear();
      const p = s.playerTarget();
      g.fx.popup(TEXT.hud.heatLost, p.x, p.y - 26, '#7ee081', 15, 1.6);
    }
    s.bus.emit('WANTED_CHANGED', { level: lvl, previous });
  }

  /** Scripted control (missions). `hold` keeps the level from fading for that many seconds. */
  setLevel(level: number, mode: 'set' | 'atLeast' | 'atMost' = 'set', hold = 0): void {
    let lvl = clamp(Math.round(level), 0, MAX_STARS);
    if (mode === 'atLeast') lvl = Math.max(lvl, this.level);
    if (mode === 'atMost') lvl = Math.min(lvl, this.level);
    this.heat = lvl === 0 ? 0 : STAR_HEAT[lvl]! + 2;
    if (lvl > this.level) {
      // a scripted alarm gives the suspect's position away
      const p = this.s.playerTarget();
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
    this.charge = '';
    this.hold = 0;
    this.apply(0);
    this.bustProgress = 0;
  }

  /** This player's active response vehicles (driving or with the crew on foot). */
  private units(): Vehicle[] {
    return this.s.g.vehicles.filter((v) => v.alive && !v.wreck && ownedBy(v, this.s) && v.brain?.kind === 'pursuit' && v.brain.faction === 'police');
  }

  update(dt: number): void {
    const s = this.s;
    const g = s.g;
    const p = s.playerTarget();
    this.hold = Math.max(0, this.hold - dt);

    // ---- can the law see the suspect?
    this.senseTimer -= dt;
    if (this.senseTimer <= 0) {
      this.senseTimer = 0.2;
      this.seen = false;
      if (this.level > 0) {
        for (const n of g.npcs) {
          if (n.active && n.type.faction === 'police' && ownedBy(n, s) && n.sees) {
            this.seen = true;
            break;
          }
        }
        if (!this.seen) {
          for (const v of this.units()) {
            if (v.driver === 'ai' && dist(v.x, v.y, p.x, p.y) < SIGHT && (v.level === p.level || g.world.decks.joined(v, p)) && g.world.lineOfSight(v.x, v.y, p.x, p.y)) {
              this.seen = true;
              break;
            }
          }
        }
      }
    }

    const units = this.units();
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
        if (searching) this.unseen += dt * s.eating.now.hides;
      }
      if (this.unseen > this.response.evadeTime && this.hold <= 0) {
        this.s.bus.emit('POLICE_ESCAPED', { level: this.level });
        this.clear();
      }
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
        if (v.brain!.state === 'drive' && dist(v.x, v.y, p.x, p.y) > 210 * M && !g.anyoneSees(v.x, v.y, v.radius)) v.alive = false;
      }
    } else {
      for (const v of units) if (v.brain!.state === 'drive') v.brain!.state = 'leaving';
    }

    // ---- arrest: an officer at arm's length while the suspect is on foot or stopped
    const inCar = s.player.inVehicle;
    if (this.wasInCar && !inCar) this.outOfCar = ARREST.outOfCar;
    this.wasInCar = inCar;
    this.outOfCar = Math.max(0, this.outOfCar - dt);
    let cuffing = false;
    // nobody is cuffed under a parachute
    if (this.level > 0 && !s.player.dead && s.player.invuln <= 0 && !aloft(s.player)) {
      const slow = Math.hypot(p.vx, p.vy) < ARREST.slow * M;
      const reach = (p.inVehicle ? ARREST.reach.inCar : ARREST.reach.onFoot) * M;
      for (const n of g.npcGrid.queryRadius(p.x, p.y, 4 * M)) {
        // a frozen officer cannot put the cuffs on
        if (!n.active || n.type.faction !== 'police' || !ownedBy(n, s) || n.frost.frozen > 0 || n.level !== p.level) continue;
        if (dist(n.x, n.y, p.x, p.y) < reach && (!p.inVehicle || slow)) cuffing = true;
      }
    }
    const takes = (inCar ? ARREST.inCar : ARREST.onFoot) * s.eating.now.slips;
    // just out of a car, an officer still at you holds the bar where it was
    const fill = this.outOfCar > 0 ? 0 : dt / takes;
    this.bustProgress = clamp01(this.bustProgress + (cuffing ? fill : -dt * ARREST.letGo));
    if (this.bustProgress >= 1) {
      this.bustProgress = 0;
      s.life.busted();
    }

    // ---- flashing light bars (the siren is heard from the cars: `Presentation`)
    this.flashTimer += dt;
  }

  private spawnUnit(): boolean {
    const s = this.s;
    const g = s.g;
    const real = s.playerTarget();
    // dispatch sends units to where the suspect was last reported
    const p = this.seen || this.grace < 2 ? real : { x: this.lastKnownX, y: this.lastKnownY, vx: 0, vy: 0 };
    const nav = g.world.nav;
    const def = g.rng.weighted(this.response.vehicles, (v) => v.weight);
    if (!def) return false;
    for (let tries = 0; tries < 18; tries++) {
      // prefer arriving from ahead of the suspect so chases feel like interceptions
      const speed = Math.hypot(p.vx, p.vy);
      const base = speed > 4 * M ? Math.atan2(p.vy, p.vx) + g.rng.range(-1.5, 1.5) : g.rng.range(0, Math.PI * 2);
      const r = g.rng.range(60, 105) * M;
      const x = p.x + Math.cos(base) * r,
        y = p.y + Math.sin(base) * r;
      const hit = nav.nearestEdge(x, y, 30 * M, (e) => e.road.cls !== 'service' && e.road.cls !== 'track' && e.from.core && e.to.core);
      if (!hit || g.anyoneSees(hit.x, hit.y, 7 * M) || dist(hit.x, hit.y, real.x, real.y) < 55 * M) continue;
      let clear = true;
      for (const o of g.vehicleGrid.queryRadius(hit.x, hit.y, 8 * M)) if (o.alive && dist(o.x, o.y, hit.x, hit.y) < 6 * M) clear = false;
      if (!clear) continue;
      // face along the road toward the suspect
      const e = hit.edge;
      const toward = (p.x - hit.x) * e.dirX + (p.y - hit.y) * e.dirY >= 0 || e.road.oneway ? 0 : Math.PI;
      const v = g.spawnVehicle(def.id, hit.x, hit.y, Math.atan2(e.dirY, e.dirX) + toward, { owner: s.id, level: e.road.level });
      v.driver = 'ai';
      v.driverType = v.def.driver;
      v.sirenOn = true;
      v.brain = makeBrain('pursuit', 'police');
      v.brain.crewLeft = Math.max(1, v.def.crew.length);
      const speed0 = 9 * M;
      v.vx = Math.cos(v.angle) * speed0;
      v.vy = Math.sin(v.angle) * speed0;
      return true;
    }
    return false;
  }
}
