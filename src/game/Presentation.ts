import { TUNES } from '../data/vendors';
import type { TrafficEngine } from '../core/AudioSynth';
import { M, clamp01, dist, hash32 } from '../core/math';
import { engineRevs, type Vehicle } from '../entities/Vehicle';
import { CITY_SOUND } from '../data/citySounds';
import { POLICE_RADIO } from '../data/policeRadio';
import { RADIO } from '../data/radio';
import type { Slot } from './Slot';

/**
 * Camera shake and what this player's audio mix plays, derived from the
 * game state each step. Nothing here changes the simulation.
 */
export class Presentation {
  constructor(private readonly s: Slot) {}

  update(dt: number): void {
    this.s.camera.update(dt);
    this.audio(dt);
  }

  private audio(dt: number): void {
    const s = this.s;
    const a = s.audio;
    if (!a.ready) return;
    const f = s.focus();
    a.setListener(f.x, f.y);
    const v = s.player.vehicle;
    s.radio.update();
    if (s.state !== 'playing') {
      a.quiet();
      s.policeRadio.hush();
      return;
    }
    if (v && !v.wreck) {
      a.setEngine(true, v.rpm, Math.abs(v.input.throttle), v.def.engine, v.gear);
      a.setSkid(v.skid * clamp01(Math.hypot(v.vx, v.vy) / (8 * M)));
    } else {
      a.setEngine(false);
      a.setSkid(0);
    }
    s.policeRadio.update(dt);
    const police = s.policeRadio.speaking ? POLICE_RADIO.music : s.wanted.level > 0 ? POLICE_RADIO.chased : 1;
    s.radio.hears(a.setRadio(v && !v.wreck ? v.radio : '', s.g.time, Math.min(police, s.dialog.active ? RADIO.talking : 1)), a.radioTitle);
    a.setCity({
      hour: s.g.clock.hour,
      traffic: s.g.clock.traffic,
      people: this.people(f.x, f.y),
      indoors: s.player.indoor !== '',
      inCar: !!v,
      steps: !v && !s.player.dead && s.player.moving && !s.player.airborne ? (s.player.wantRun ? 2 : 1) : 0,
    });
    let ring = 0;
    if (!s.dialog.active) for (const ph of s.g.booths) if (s.interaction.rings.has(ph.id)) ring = Math.max(ring, clamp01(1 - dist(ph.x, ph.y, f.x, f.y) / (42 * M)));
    a.setPhoneRing(ring * ring);
    // the line: its tones as it dials, the rush of the flight (the look's own clock: `Line.look`)
    const line = s.line.look;
    a.setLine(line && line.out < 0 && line.drop < 0 ? line.t : -1);
    const siren = this.siren(f.x, f.y);
    a.setSiren(siren.level, siren.id);
    a.setWater(this.water(f.x, f.y));
    const tune = this.tune(f.x, f.y);
    a.setTune(tune.id, tune.level * (v || s.player.indoor ? 0.45 : 1));
    a.setTraffic(this.trafficEngines(f.x, f.y, v));
  }

  /** The nearest few cars driven round the player, for their engines (`CITY_SOUND.traffic`). */
  private trafficEngines(x: number, y: number, own: Vehicle | null): TrafficEngine[] {
    const { voices, reach } = CITY_SOUND.traffic;
    const most = Math.max(voices.computer, voices.phone);
    const r = reach * M;
    const near: [number, Vehicle][] = [];
    for (const o of this.s.g.vehicles) {
      if (o === own || !o.alive || o.wreck || o.driver === 'none' || !o.def.engine.recorded || o.indoor !== this.s.player.indoor) continue;
      if (Math.abs(o.x - x) > r || Math.abs(o.y - y) > r) continue;
      const d = dist(o.x, o.y, x, y);
      if (d < r) near.push([d, o]);
    }
    near.sort((p, q) => p[0] - q[0]);
    return near.slice(0, most).map(([, o]) => {
      const revs = engineRevs(o.def, Math.hypot(o.vx, o.vy), o.input.throttle);
      return { key: o.id, id: o.def.engine.recorded!, x: o.x, y: o.y, rpm: revs.rpm, load: Math.abs(o.input.throttle), gear: revs.gear, loud: o.def.engine.loud ?? 1 };
    });
  }

  /**
   * How loud a siren is here: the nearest car with its siren on, as this page sees the
   * world (alone or in the shared world, where the server tells each car's siren).
   */
  private siren(x: number, y: number): { level: number; id?: string } {
    const { reach, own } = CITY_SOUND.sirenHeard;
    const sirenOf = (v: Vehicle): string => {
      // a fire engine has its own (`sirens` on the vehicle)
      const list = v.def.sirens ?? CITY_SOUND.siren;
      return list[hash32(v.id) % list.length]!;
    };
    const mine = this.s.player.vehicle;
    if (mine?.sirenOn) return { level: own, id: sirenOf(mine) };
    const r = reach * M;
    let d = Infinity,
      near: Vehicle | null = null;
    for (const v of this.s.g.vehicles) {
      if (!v.alive || !v.sirenOn || v.wreck || Math.abs(v.x - x) > r || Math.abs(v.y - y) > r) continue;
      const dv = dist(v.x, v.y, x, y);
      if (dv < d) {
        d = dv;
        near = v;
      }
    }
    return near && d < r ? { level: 0.2 + 0.8 * (1 - d / r), id: sirenOf(near) } : { level: 0 };
  }

  /** The tune of the nearest van that sells in the street, and how loud it is here. */
  private tune(x: number, y: number): { id: string; level: number } {
    let id = '',
      level = 0;
    for (const v of this.s.g.vehicles) {
      const t = v.def.vendor?.tune;
      if (!t || !v.alive || v.wreck || v.driver === 'none') continue;
      const l = clamp01(1 - dist(v.x, v.y, x, y) / (TUNES[t]!.reach * M));
      if (l > level) [id, level] = [t, l];
    }
    return { id, level: level * level };
  }

  /** How loud the water of the nearest cannon that sprays is here: at the nozzle or where it lands, whichever is nearer. */
  private water(x: number, y: number): number {
    const r = CITY_SOUND.waterHeard * M;
    let level = 0;
    for (const v of this.s.g.vehicles) {
      const h = v.hose;
      if (!h?.on || !v.alive || Math.abs(v.x - x) > r + h.reach || Math.abs(v.y - y) > r + h.reach) continue;
      const a = v.angle + h.yaw;
      const d = Math.min(dist(v.x, v.y, x, y), dist(v.x + Math.cos(a) * h.reach, v.y + Math.sin(a) * h.reach, x, y));
      level = Math.max(level, v === this.s.player.vehicle ? 0.8 : clamp01(1 - d / r));
    }
    return level;
  }

  /** How many people are near the player, as a share of a crowd (`CITY_SOUND.people`). */
  private people(x: number, y: number): number {
    const near = CITY_SOUND.people.near * M;
    const here = this.s.player.indoor;
    let n = 0;
    for (const p of this.s.g.npcs) if (!p.vehicle && p.indoor === here && Math.abs(p.x - x) < near && Math.abs(p.y - y) < near && dist(p.x, p.y, x, y) < near) n++;
    return clamp01(n / CITY_SOUND.people.crowd);
  }
}
