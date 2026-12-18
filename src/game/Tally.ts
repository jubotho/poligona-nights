import { M, dist } from '../core/math';
import type { SaveStats } from '../core/SaveSystem';
import { DISTRICTS } from '../data/districts';
import { SIGHT_KINDS, SIGHT_PHOTO } from '../data/sights';
import { TEXT } from '../data/text';
import { VEHICLES } from '../data/vehicles';
import type { VehicleDef } from '../data/vehicles';
import { wheelieOf } from '../entities/bikeRide';
import { airborne } from '../entities/flight';
import type { Vehicle } from '../entities/Vehicle';
import { sunUp } from '../systems/DayClock';
import { nameKey } from '../net/names';
import { streetKey } from '../world/Sights';
import type { Sight } from '../world/Sights';
import type { Slot } from './Slot';

/** What a vehicle is, for the counts: a car, a motorbike, a van or a lorry, a plane. */
export const VEHICLE_KINDS = ['car', 'bike', 'lorry', 'plane'] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];

export function kindOf(d: VehicleDef): VehicleKind {
  if (d.plane) return 'plane';
  if (d.bike) return 'bike';
  const shape = d.style.shape?.kind;
  return shape === 'van' || shape === 'truck' || shape === 'trailer' ? 'lorry' : 'car';
}

/**
 * Every key counted (the doc of `Tally` says what each means): an achievement or a row of
 * the stats page names one of these, and `knownStat` tells.
 */
export const STAT_KEYS = {
  n: [
    'walk', 'ride', 'drive', 'drive.night', 'fly', 'air', 'takeoffs', 'landings', 'wheelies', 'wheelie',
    'taken', 'blown', 'escapes', 'arrested', 'hospital', 'missions', 'jobs', 'cash', 'time', 'carry', 'bump',
  ],
  best: ['speed', 'stars', 'escape', 'height', 'wheelieTime', 'aboard'],
  seen: ['district', 'street', 'achievement', 'player', ...SIGHT_KINDS],
} as const;

/** Sums counted by the vehicle too: `<key>.kind.<kind>`, `<key>.def.<vehicle id>`, `<key>.of.<who usually drives one>`. */
export const BY_VEHICLE = ['drive', 'fly', 'taken', 'blown', 'carry'] as const;

/** `key` is one that is counted in `stats[map]` (a family's prefix too, ending in a dot: `drive.def.`). */
export function knownStat(map: keyof typeof STAT_KEYS, key: string): boolean {
  if ((STAT_KEYS[map] as readonly string[]).includes(key)) return true;
  // the streets and the sights come to in each neighbourhood: `street.in.<neighbourhood id>`, `sight.in.<…>`
  for (const by of ['street.in.', 'sight.in.'])
    if (map === 'n' && key.startsWith(by)) return key === by || DISTRICTS.some((d) => `${by}${d.id}` === key);
  const [base, by, what, ...rest] = key.split('.');
  if (rest.length || by === undefined || what === undefined) return false;
  if (map === 'best') return base === 'speed' && by === 'kind' && (VEHICLE_KINDS as readonly string[]).includes(what);
  if (map !== 'n' || !(BY_VEHICLE as readonly string[]).includes(base)) return false;
  if (what === '') return by === 'kind' || by === 'def' || by === 'of';
  if (by === 'kind') return (VEHICLE_KINDS as readonly string[]).includes(what);
  if (by === 'def') return VEHICLES.some((d) => d.id === what);
  return by === 'of' && VEHICLES.some((d) => d.driver === what);
}

/** `best` top speed keys by kind, made once. */
const SPEED_KEYS = Object.fromEntries(VEHICLE_KINDS.map((k) => [k, `speed.kind.${k}`])) as Record<VehicleKind, string>;

/** A sum's keys by a vehicle (`drive.kind.car`, `drive.def.octavia`, `drive.of.civilian`), made once a pair: a step leaves nothing behind. */
const VEHICLE_KEYS = new Map<string, Map<string, string[]>>();
function keysFor(key: string, d: VehicleDef): string[] {
  let byDef = VEHICLE_KEYS.get(key);
  if (!byDef) VEHICLE_KEYS.set(key, (byDef = new Map()));
  let keys = byDef.get(d.id);
  if (!keys) byDef.set(d.id, (keys = [`${key}.kind.${kindOf(d)}`, `${key}.def.${d.id}`, `${key}.of.${d.driver}`]));
  return keys;
}

/** The furthest a body may move in a step and still have gone there itself (further: it was carried, out of hospital say). */
const MOST_STEP = 20 * M;
/** How quickly the speed a top speed is taken from follows the real one (1/s): the jolt of a knock is no top speed. */
const SPEED_FOLLOW = 3;
/** A wheelie: the front wheel up at least this share of the most the bike lifts it, for at least this long (s). */
const WHEELIE_UP = 0.5;
const WHEELIE_TIME = 0.5;
/** A street is come to once the player has been along it this long (s): not the cross street at a junction. */
const STREET_HOLD = 1;
/** A flight counts (its take-off, then its landing) once it has been up this long (s) or this high (m): not a hop. */
const FLIGHT_TIME = 5;
const FLIGHT_HEIGHT = 10;
/** How often the sights and the other players round a player are looked for (s). */
const SIGHT_LOOK = 0.25;
/** Another player this near (on the street or in the same room) is met. */
const MEET = 30 * M;

/**
 * Counting what a player does, into `s.stats` (kept in their save): the generic counters
 * achievements are made of. It runs where the world is stepped (the game server, a game
 * alone); a browser in the shared world is told the counts (`net/statsTold.ts`).
 *
 * `n`, sums:
 * - `walk` metres on foot (in rooms too); `ride` metres riding in someone else's car;
 * - `drive` metres driving on the ground, and the same by the vehicle's kind
 *   (`drive.kind.bike`), model (`drive.def.octavia`) and who usually drives one
 *   (`drive.of.cop`: a police car's); `drive.night` metres driven with the sun down;
 * - `fly` metres in the air (by kind, model and driver as `drive`), `air` seconds,
 *   `takeoffs` and gentle `landings` of flights (a hop is none: `FLIGHT_TIME`);
 * - `wheelies` (each at least `WHEELIE_TIME`), `wheelie` metres on the back wheel;
 * - `taken` cars taken that were not the player's, `blown` cars they blew up, each by
 *   kind, model and usual driver as `drive`;
 * - `escapes` times the police lost them; `arrested`, `hospital`;
 * - `missions`, `jobs`, `cash` earned, `time` seconds played;
 * - together: `carry` metres driven or flown with another player aboard (by kind, model and
 *   usual driver as `drive`; a plane's only in the air), `bump` times their car was driven
 *   into one another player drives (the one rammed counts none).
 *
 * `best`: `speed` km/h on wheels (not a plane), `speed.kind.<kind>`, `stars` the most at
 * once, `escape` the most got away from, `height` metres up, `wheelieTime` the longest (s),
 * `aboard` the most other players carried at once.
 *
 * `seen` (on the ground only): `district` the neighbourhoods been in (`DistrictNotice`),
 * `street` the streets been along (`streetKey`: a name in a neighbourhood; how many in
 * each: `n['street.in.<neighbourhood>']`), and by kind the sights found (`park`,
 * `monument`… : `g.sights`, `SIGHT_REACH`; in each neighbourhood: `n['sight.in.<…>']`);
 * `achievement` those earned (`game/Achievements.ts`); `player` the other players met
 * (`nameKey`: come within `MEET` of, on the street or in the same room).
 * Whatever is new is told on the player's bus (`SEEN`).
 *
 * Every key is in `STAT_KEYS` / `BY_VEHICLE`.
 */
const NO_NAMES: readonly string[] = [];

export class Tally {
  /** What the player is doing (driving or riding which car, walking in which room; '' when down), and where they were. */
  private mode: '' | 'drive' | 'ride' | 'walk' = '';
  /** The car driven or ridden in, or the room walked in. */
  private modeOf: unknown = null;
  private lastX = 0;
  private lastY = 0;
  /** The speed a top speed is taken from (km/h), eased. */
  private pace = 0;
  private wheelieFor = 0;
  /** Up last step; this flight: since when (s), how high (m), whether it counts, whether it began on the ground. */
  private flying = false;
  private flightFor = 0;
  private flightUp = 0;
  private flight = false;
  private fromGround = false;
  private health = 0;
  /** Seconds to the next look for sights round the player. */
  private lookFor = 0;
  /** The street the player is along, for how long, and whether it was noted. */
  private street = '';
  private streetFor = 0;
  private streetNoted = false;
  /**
   * The keys changed since the achievements last looked (`game/Achievements.ts`): they
   * look only at the goals of those, and empty it.
   */
  readonly dirty = { n: new Set<string>(), best: new Set<string>(), seen: new Set<string>() };
  /** The sights to be photographed this player was told of, coming near (once each, while they play). */
  private readonly urged = new Set<string>();
  /** The other players' names as `seen.player` keeps them, made once a name. */
  private readonly keys = new WeakMap<Slot, { name: string; key: string }>();
  /** `s.stats.seen` as sets, for the stats they were made from. */
  private sets = new Map<string, Set<string>>();
  /** How long each list was when its set was made. */
  private readonly setLength = new Map<string, number>();
  private setsOf: SaveStats | null = null;

  constructor(private readonly s: Slot) {
    s.bus.on('VEHICLE_STOLEN', (e) => this.addFor('taken', e.vehicle.def));
    s.bus.on('VEHICLE_DESTROYED', (e) => {
      if (e.by === s.id) this.addFor('blown', e.vehicle.def);
    });
    s.bus.on('POLICE_ESCAPED', (e) => {
      this.add('escapes');
      this.best('escape', e.level);
    });
    // their car driven into one another player drives (machines may meet machines: nobody is hurt); the one rammed counts none
    s.bus.on('VEHICLE_HIT', (e) => {
      const o = e.other;
      if (e.rammed && o && o.driver === 'player' && o.driverSlot !== s.id && s.g.slot(o.driverSlot)) this.add('bump');
    });
  }

  add(key: string, by = 1): void {
    const n = this.s.stats.n;
    n[key] = (n[key] ?? 0) + by;
    this.dirty.n.add(key);
  }

  best(key: string, value: number): void {
    const b = this.s.stats.best;
    if (value <= (b[key] ?? 0)) return;
    b[key] = value;
    this.dirty.best.add(key);
  }

  /** Count `key` and the same by the vehicle's kind, model and usual driver. */
  addFor(key: string, d: VehicleDef, by = 1): void {
    this.add(key, by);
    for (const k of keysFor(key, d)) this.add(k, by);
  }

  /** Note `name` as come to (a neighbourhood, a street); false when it was already. */
  saw(kind: string, name: string): boolean {
    const set = this.set(kind);
    if (set.has(name)) return false;
    set.add(name);
    const list = (this.s.stats.seen[kind] ??= []);
    list.push(name);
    this.setLength.set(kind, list.length);
    this.dirty.seen.add(kind);
    return true;
  }

  /** Whether `name` was come to (a neighbourhood, a sight, an achievement earned). */
  has(kind: string, name: string): boolean {
    return this.set(kind).has(name);
  }

  private set(kind: string): Set<string> {
    const stats = this.s.stats;
    if (this.setsOf !== stats) {
      this.sets.clear();
      this.setsOf = stats;
    }
    // made again when its list grew by other hands (a page is told what the server noted)
    const list = stats.seen[kind] ?? NO_NAMES;
    let set = this.sets.get(kind);
    if (!set || this.setLength.get(kind) !== list.length) {
      this.sets.set(kind, (set = new Set(list)));
      this.setLength.set(kind, list.length);
    }
    return set;
  }

  /**
   * Each neighbourhood's streets and sights counted again from those come to
   * (`street.in.<id>`, `sight.in.<id>`): a save from before they were counted, or one whose
   * lists were cut short. Only where the world knows its sights and streets.
   */
  recount(): void {
    const sights = this.s.g.sights;
    if (!sights.full) return;
    const stats = this.s.stats;
    const counts = new Map<string, number>();
    const one = (key: string): void => void counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const key of stats.seen.street ?? []) {
      const d = sights.streetIn(key);
      if (d) one(`street.in.${d}`);
    }
    for (const kind of SIGHT_KINDS)
      for (const id of stats.seen[kind] ?? []) {
        const d = sights.byId.get(id)?.district;
        if (d) one(`sight.in.${d}`);
      }
    const n = stats.n;
    for (const k of Object.keys(n)) if ((k.startsWith('street.in.') || k.startsWith('sight.in.')) && !counts.has(k)) n[k] = 0;
    for (const [k, v] of counts) n[k] = v;
  }

  /** A sight come to, or photographed: found, and counted in its neighbourhood. */
  sight(sight: Sight): boolean {
    if (!this.found(sight.kind, sight.id, sight.district)) return false;
    if (sight.district) this.add(`sight.in.${sight.district}`);
    return true;
  }

  /** Note it, and tell the player's bus when it is new (`district`: the neighbourhood it is in). */
  found(kind: string, id: string, district: string): boolean {
    if (!this.saw(kind, id)) return false;
    this.s.bus.emit('SEEN', { kind, id, district });
    return true;
  }

  /** At the end of the player's side of the step: where they went and how. */
  update(dt: number): void {
    const s = this.s;
    const p = s.player;
    const v = p.vehicle;
    const driving = s.driving;
    // down, or thrown through the air off a bike: going nowhere of their own
    const down = p.dead || s.life.downKind !== '' || !!p.fling;
    const mode = down ? '' : driving ? 'drive' : v ? 'ride' : 'walk';
    const modeOf = v ?? p.indoor;
    const body = v ?? p;
    const step = dist(this.lastX, this.lastY, body.x, body.y);
    const again = mode === this.mode && modeOf === this.modeOf;
    const same = mode !== '' && again && step < MOST_STEP;
    if (!again) this.changed(driving);
    this.mode = mode;
    this.modeOf = modeOf;
    this.lastX = body.x;
    this.lastY = body.y;
    if (mode === '') return;
    const m = same ? step / M : 0;

    if (driving) this.driving(driving, m, dt);
    else if (v) this.add('ride', m);
    else this.add('walk', m);

    const up = !!v && airborne(v);
    const here = s.districtNotice.here;
    if (!up && here) this.found('district', here, here);
    if (!up && !p.indoor && m > 0) this.along(s.gps.streetName, here, dt);
    this.lookFor -= dt;
    if (this.lookFor <= 0) {
      this.lookFor = SIGHT_LOOK;
      if (!up && !p.indoor)
        for (const sight of s.g.sights.at(body.x, body.y)) {
          // a monument is found by a picture of it: on foot near one not yet photographed, the player is told so, once
          if (!SIGHT_PHOTO[sight.kind]) this.sight(sight);
          else if (!v && !this.has(sight.kind, sight.id) && !this.urged.has(sight.id)) {
            this.urged.add(sight.id);
            s.messages.notify(TEXT.sights.near(TEXT.sights.what[sight.kind] ?? '', sight.name, s.input.touch), '#ff5a66');
          }
        }
      if (!up) this.meet(body.x, body.y);
    }
    if (s.wanted.level > 0) this.best('stars', s.wanted.level);
  }

  /** The other players this near on the ground (on the street or in the same room): met. */
  private meet(x: number, y: number): void {
    const s = this.s;
    for (const o of s.g.slots) {
      if (o === s || !o.name || o.state === 'menu' || o.player.indoor !== s.player.indoor) continue;
      const v = o.player.vehicle;
      if (v && airborne(v)) continue;
      const b = v ?? o.player;
      if (Math.abs(b.x - x) > MEET || Math.abs(b.y - y) > MEET || dist(b.x, b.y, x, y) > MEET) continue;
      let k = this.keys.get(o);
      if (k?.name !== o.name) this.keys.set(o, (k = { name: o.name, key: nameKey(o.name) }));
      if (!this.has('player', k.key)) this.found('player', k.key, '');
    }
  }

  /** A new way of going: nothing carries over from the last car (a plane taken in the air is on a flight). */
  private changed(v: Vehicle | null): void {
    this.pace = 0;
    this.wheelieFor = 0;
    this.flying = this.flight = !!v && airborne(v);
    this.fromGround = false;
    this.health = v?.health ?? 0;
  }

  /** Along `name` (the GPS's street, '' for none) in the neighbourhood `district`. */
  private along(name: string, district: string, dt: number): void {
    if (name !== this.street) {
      this.street = name;
      this.streetFor = 0;
      this.streetNoted = false;
    }
    this.streetFor += dt;
    if (!name || this.streetNoted || this.streetFor < STREET_HOLD) return;
    this.streetNoted = true;
    const key = streetKey(name, district);
    if (!this.saw('street', key)) return;
    if (district) this.add(`street.in.${district}`);
    this.s.bus.emit('SEEN', { kind: 'street', id: key, district });
  }

  private driving(v: Vehicle, m: number, dt: number): void {
    const d = v.def;
    const kind = kindOf(d);
    const up = airborne(v);
    if (up) this.addFor('fly', d, m);
    else {
      this.addFor('drive', d, m);
      if (!sunUp(this.s.g.clock.hour)) this.add('drive.night', m);
    }
    // the other players aboard (counted, not listed: a step leaves nothing behind)
    let aboard = 0;
    for (const o of this.s.g.slots) if (o !== this.s && o.player.vehicle === v) aboard++;
    // a plane carries them only in the air: taxiing is no flight
    if (aboard && (!d.plane || up)) {
      this.addFor('carry', d, m);
      this.best('aboard', aboard);
    }

    const kmh = (Math.abs(v.speed) / M) * 3.6;
    this.pace += (kmh - this.pace) * Math.min(1, SPEED_FOLLOW * dt);
    this.best(SPEED_KEYS[kind], this.pace);
    if (kind !== 'plane') this.best('speed', this.pace);

    const b = d.bike;
    if (b && b.wheelie > 0 && !v.fallen && wheelieOf(d, v.input.throttle, v.speed, v.braking) >= WHEELIE_UP * b.wheelie) {
      const before = this.wheelieFor;
      this.wheelieFor += dt;
      if (this.wheelieFor >= WHEELIE_TIME) {
        if (before < WHEELIE_TIME) this.add('wheelies');
        this.add('wheelie', m);
        this.best('wheelieTime', this.wheelieFor);
      }
    } else this.wheelieFor = 0;

    if (d.plane && v.flight) {
      if (up && !this.flying) {
        this.flightFor = this.flightUp = 0;
        this.flight = false;
        this.fromGround = true;
      }
      if (up) {
        this.add('air', dt);
        this.flightFor += dt;
        this.flightUp = Math.max(this.flightUp, v.flight.z / M);
        this.best('height', v.flight.z / M);
        if (!this.flight && (this.flightFor >= FLIGHT_TIME || this.flightUp >= FLIGHT_HEIGHT)) {
          this.flight = true;
          if (this.fromGround) this.add('takeoffs');
        }
      }
      // a touchdown its wheels took harmed nothing (`PhysicsSystem.touchdown`)
      if (!up && this.flying && this.flight && v.alive && !v.wreck && v.health >= this.health) this.add('landings');
      if (!up) this.flight = false;
      this.flying = up;
    }
    this.health = v.health;
  }
}
