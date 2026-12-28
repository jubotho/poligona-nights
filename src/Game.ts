import { DAILY_ISSUES } from './data/daily';
import type { DailyIssue } from './data/daily';
import type { AudioSynth } from './core/AudioSynth';
import { EventBus } from './core/EventBus';
import type { GameEvents } from './core/EventBus';
import { M, Rng, dist } from './core/math';
import type { Vec2 } from './core/math';
import { NET } from './data/net';
import { getNpcType } from './data/npcs';
import { QUESTS } from './data/quests';
import type { StoryQuestDef } from './data/quests';
import { storyOn } from './systems/QuestSystem';
import { getVehicle } from './data/vehicles';
import { PICKUP_BY_ID, WORLD_CONFIG } from './data/world';
import type { Payphone, Pickup } from './entities/Entity';
import { Npc } from './entities/Npc';
import type { Player } from './entities/Player';
import { Vehicle } from './entities/Vehicle';
import { Slot } from './game/Slot';
import type { SlotOptions } from './game/Slot';
import { CarDamage } from './systems/CarDamage';
import { FireBrigade } from './systems/FireBrigade';
import { TowTrucks } from './systems/TowTrucks';
import { Convoys } from './systems/Convoys';
import { Ambulances } from './systems/Ambulances';
import { FxSystem } from './systems/FxSystem';
import { Hitches } from './systems/Hitches';
import { Hoses } from './systems/Hoses';
import { PedestrianSystem } from './systems/PedestrianSystem';
import { PhysicsSystem } from './systems/PhysicsSystem';
import { Routes } from './systems/Routes';
import { FreezeTag } from './systems/FreezeTag';
import { Ice } from './systems/Ice';
import { Shots } from './systems/Shots';
import { DayClock } from './systems/DayClock';
import { Airfield } from './systems/Airfield';
import { TrafficSystem } from './systems/TrafficSystem';
import { Places } from './world/Places';
import { Rooms } from './world/Rooms';
import type { RoomTold } from './world/Rooms';
import { Sights } from './world/Sights';
import { AchievementBook } from './game/AchievementBook';
import { CityGoal } from './game/CityGoal';
import type { SightsTold } from './world/Sights';
import { SpatialHashGrid } from './world/SpatialHashGrid';
import type { WorldMap } from './world/WorldMap';

/**
 * What the game server placed on the whole map and tells a browser on joining: a browser
 * holds only the cells round its player, so it can place none of these itself.
 */
export interface WorldTold {
  payphones: Payphone[];
  rooms: RoomTold[];
  /** How many sights there are, by kind and in each neighbourhood (a page holds none of them). */
  sights: SightsTold;
  /** This world lets its players skip the hour (`Game.freeHour`). */
  freeHour?: true;
}

/** Events of the world as a whole: every player hears them (`broadcast`). */
type WorldEvent = 'EXPLOSION' | 'VEHICLE_DESTROYED' | 'TIME_OF_DAY_CHANGED' | 'ACHIEVEMENT_TOLD';

/**
 * The shared world, the simulation root: the street's live entities, the systems that
 * move them, the hour, and the players in it (`slots`, one `Slot` each: src/game/Slot.ts).
 * `step(dt)` is only ever called with dt = 1/60 by the accumulator in main.ts (or the
 * game server); rendering reads this state and interpolates.
 *
 * Behaviour lives in the modules it owns — `src/systems/` for the world (traffic,
 * physics, car damage…), which loop over `slots` where they meet the players, and
 * `src/game/` for each player's side of things (controls, cars, quests, police heat,
 * GPS, messages, saving). Add new behaviour there, not here.
 */
export class Game {
  /** The world's events (`broadcast` also gives them to every player's bus). */
  readonly bus = new EventBus<GameEvents>();
  /** All gameplay randomness (see `Rng`): one seed, one game. */
  readonly rng: Rng;
  readonly fx: FxSystem;
  readonly vehicleGrid = new SpatialHashGrid<Vehicle>(22 * M);
  readonly npcGrid = new SpatialHashGrid<Npc>(14 * M);
  /** The players in the world. */
  readonly slots: Slot[] = [];
  /**
   * A world shared over the network: it never pauses for anyone. Off (one player on
   * their own), the world pauses with its player's pause or map and runs in slow
   * motion while they talk.
   */
  shared = false;
  /**
   * A shared world where any player may skip to the next part of the day, for everyone: a
   * site set up to try things on (`freeHour` on its entry in `server/deploy/sites.json`).
   * Off, the hour of a shared world is everyone's and nobody skips it. A browser is told.
   */
  freeHour = false;
  /** When the hour was last skipped in a shared world, in the world's seconds. */
  private hourSkipped = -Infinity;

  // ---- live entities
  vehicles: Vehicle[] = [];
  npcs: Npc[] = [];
  pickups: Pickup[] = [];
  payphones: Payphone[] = [];
  /**
   * The story missions this world plays, in their order: those whose `needs` its map holds
   * (`storyOn`). A browser is told them by their payphones, as it holds only part of the map.
   */
  story: StoryQuestDef[] = [];

  // ---- world systems
  readonly physics: PhysicsSystem;
  /** Trailers coupled to their tractor units (articulated lorries). */
  readonly hitches: Hitches;
  readonly traffic: TrafficSystem;
  readonly airfield: Airfield;
  readonly peds: PedestrianSystem;
  /** Damage, fire, wrecks and blasts of every car. */
  readonly carDamage: CarDamage;
  /** The fire brigade's calls and engines, and the water of every roof cannon. */
  readonly brigade: FireBrigade;
  readonly hoses: Hoses;
  /** The tow trucks and the impound lots. */
  readonly tow: TowTrucks;
  /** The ambulances on their way to a hospital. */
  readonly ambulances: Ambulances;
  /** Weddings and officials, cars that drive in a row. */
  readonly convoys: Convoys;
  /** Every snowball and bolt of frost in the air (`systems/Shots.ts`). */
  readonly shots: Shots;
  /** Ice on the road, and cars whose engine is frozen. */
  readonly ice: Ice;
  /** A round of freeze tag between players who play with ice. */
  readonly freezeTag: FreezeTag;
  /** The rooms behind real doors, placed in their buildings. */
  readonly rooms: Rooms;
  /** The hour: day and night, five minutes each (`src/data/timeOfDay.ts`). */
  readonly clock: DayClock;
  /** The routes being looked for, a little each step. */
  readonly routes = new Routes();
  /** The map's places by kind, to pick a real one near a point (jobs name them). */
  readonly places: Places;
  /**
   * Sofia's sights a player can come to, and what each neighbourhood holds to be found
   * (`world/Sights.ts`): loaded by what steps the world (the game server, a game alone);
   * a page in the shared world is told only how many.
   */
  readonly sights: Sights;
  /** Every achievement, the written and those made from the map (`game/AchievementBook.ts`); each player's are `slot.achievements`. */
  readonly achievements: AchievementBook;
  /** The issue of the daily paper on the street, the same for everyone (`game/DailyPaper.ts`). */
  issue: DailyIssue = DAILY_ISSUES[DAILY_ISSUES.length - 1]!;
  /** What the whole city does together today (`game/CityGoal.ts`). */
  readonly city = new CityGoal(this);

  /** Simulation time in seconds. */
  time = 0;
  /** Wall-clock seconds, keeps ticking in menus (UI animation). */
  uiTime = 0;
  /** The next id for an entity, a pickup or a player: ids are this game's own (see `Entity.id`). */
  private nextId = 1;

  constructor(
    readonly world: WorldMap,
    /** The device's sound of the world, where it happens: crashes, blasts, doors, horns. */
    readonly audio: AudioSynth,
    /** The seed this game's randomness grows from: the same seed and commands replay the same game. */
    readonly seed: number,
    /**
     * Given, this game is a browser's picture of the server's (`net/Mirror.ts`): it places
     * nothing from the map and puts nothing on the streets, everything is told.
     */
    told?: WorldTold,
  ) {
    this.rng = new Rng(seed);
    this.places = new Places(world);
    this.sights = told?.sights ? Sights.fromTold(told.sights) : new Sights();
    this.achievements = new AchievementBook(this.sights);
    this.clock = new DayClock((ph) => {
      this.broadcast('TIME_OF_DAY_CHANGED', { phase: ph.id });
      for (const s of this.slots) if (s.state === 'playing') s.messages.notify(ph.name, ph.accent);
    });
    this.fx = new FxSystem(new Rng(seed ^ 0x5bd1e995));
    this.rooms = new Rooms(world, told?.rooms);
    this.hitches = new Hitches(this);
    this.physics = new PhysicsSystem(this);
    this.carDamage = new CarDamage(this);
    this.brigade = new FireBrigade(this);
    this.hoses = new Hoses(this);
    this.tow = new TowTrucks(this);
    this.ambulances = new Ambulances(this);
    this.convoys = new Convoys(this);
    this.shots = new Shots(this);
    this.ice = new Ice(this);
    this.freezeTag = new FreezeTag(this);
    this.traffic = new TrafficSystem(this);
    this.airfield = new Airfield(this);
    this.peds = new PedestrianSystem(this);

    if (told) {
      this.freeHour = told.freeHour === true;
      this.payphones = told.payphones;
      this.story = QUESTS.filter((q) => told.payphones.some((p) => p.questId === q.id));
      return;
    }
    this.story = storyOn((spec) => world.locate(spec));
    for (const q of this.story) {
      const a = world.resolveAnchor(q.payphone);
      this.payphones.push({ id: 'phone_' + q.id, questId: q.id, x: a.x, y: a.y, angle: a.angle, label: a.label });
    }
    this.resetWorld();
  }

  // ================================================================ players
  /** A player joins: put at the start, fresh, with their own car parked. */
  addSlot(opts: SlotOptions): Slot {
    const s = new Slot(this, opts);
    this.slots.push(s);
    s.reset();
    return s;
  }

  /** A player leaves: what was theirs goes, the units after them drive off. */
  /**
   * A slot taken as it is, not put at the start: how a browser in the shared world holds
   * its own player and pictures the others (`src/net/Mirror.ts`), all told by the server.
   */
  addSlotAsIs(opts: SlotOptions): Slot {
    const s = new Slot(this, opts);
    this.slots.push(s);
    return s;
  }

  /** Ids from here on are at least `from`: a browser's own things never take the server's ids. */
  idsFrom(from: number): void {
    this.nextId = Math.max(this.nextId, from);
  }

  removeSlot(s: Slot): void {
    const i = this.slots.indexOf(s);
    if (i < 0) return;
    if (s.player.indoor) s.indoors.exit();
    s.release();
    s.quests.dispose();
    s.bus.clear();
    this.slots.splice(i, 1);
  }

  /** The player of this id, if they are still here. */
  slot(id: number): Slot | null {
    if (!id) return null;
    for (const s of this.slots) if (s.id === id) return s;
    return null;
  }

  /** Every player in a car: its driver and those riding with them. */
  inCar(v: Vehicle): Slot[] {
    return this.slots.filter((s) => s.player.vehicle === v);
  }

  /** The player driving this car, if a player drives it. */
  driverOf(v: Vehicle): Slot | null {
    return v.driver === 'player' ? this.slot(v.driverSlot) : null;
  }

  /** Could any player see this ground point? (Things appear and vanish only where nobody looks.) */
  anyoneSees(x: number, y: number, margin = 0): boolean {
    for (const s of this.slots) if (s.camera.isVisible(x, y, margin)) return true;
    return false;
  }

  /** The hero nearest a point (on foot or at a wheel), null with nobody here. */
  nearestPlayer(x: number, y: number): Player | null {
    let best: Player | null = null,
      bestD = Infinity;
    for (const s of this.slots) {
      const d = dist(s.player.x, s.player.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = s.player;
      }
    }
    return best;
  }

  /** Whether a player may skip the hour here: alone always, in a shared world only where it lets them. */
  get hourIsFree(): boolean {
    return !this.shared || this.freeHour;
  }

  /**
   * Straight to the next part of the day, on a player's word (the `hour` intent). In a shared
   * world it is skipped for everyone, so at most once in `NET.hourSkipEvery` seconds, whoever
   * asks: two who press together meant the same part of the day.
   */
  skipHour(): boolean {
    if (!this.hourIsFree) return false;
    if (this.shared) {
      if (this.time - this.hourSkipped < NET.hourSkipEvery) return false;
      this.hourSkipped = this.time;
    }
    this.clock.next();
    return true;
  }

  /** One player on their own (not shared): the world waits for them. */
  get solo(): Slot | null {
    return !this.shared && this.slots.length === 1 ? this.slots[0]! : null;
  }

  /** An event of the world: on the world's bus and every player's (their quests listen there). */
  broadcast<K extends WorldEvent>(type: K, payload: GameEvents[K]): void {
    this.bus.emit(type, payload);
    for (const s of this.slots) s.bus.emit(type, payload);
  }

  // =================================================================== setup
  /** Clear every dynamic entity and repopulate the streets around the start (players: `Slot.reset`). */
  resetWorld(): void {
    this.vehicles = [];
    this.npcs = [];
    this.pickups = [];
    this.shots.list.length = 0;
    this.ice.reset();
    this.freezeTag.reset();
    this.fx.clear();
    for (const s of this.world.parkingSpots) s.used = false;

    for (const pk of WORLD_CONFIG.pickups) {
      const a = this.world.resolveAnchor(pk.at);
      this.spawnPickup(pk.pickup, a.x, a.y, { permanent: true });
    }
    // every player starts there
    const start: Vec2 = this.world.resolveAnchor(WORLD_CONFIG.playerStart);
    this.rebuildGrids();
    this.traffic.prefill(start);
    this.rebuildGrids();
    this.peds.prefill(start);
  }

  /** A new issue of the daily paper comes out, for everyone at once. */
  publish(issue: DailyIssue): void {
    this.issue = issue;
    this.city.turn();
    for (const s of this.slots) s.daily.turn();
  }

  // ============================================================== simulation
  step(dtFixed: number): void {
    const solo = this.solo;
    if (solo?.halted) return;
    // a conversation on your own plays out in slow motion so the street stays alive but safe
    const dt = solo?.dialog.active ? dtFixed * 0.1 : dtFixed;
    this.time += dt;
    this.clock.update(dt);

    for (const s of this.slots) s.player.beginStep();
    for (const v of this.vehicles) v.beginStep();
    for (const n of this.npcs) n.beginStep();

    for (const s of this.slots) s.drive(dtFixed);
    for (const s of this.slots) s.move(dt);
    for (const n of this.npcs) if (n.alive) n.update(dt, this);
    this.traffic.update(dt);
    this.airfield.update(dt);
    this.hoses.update(dt);
    this.shots.update(dt);
    this.ice.update(dt);
    this.freezeTag.update();
    this.physics.step(dt);
    for (const s of this.slots) s.follow();
    this.carDamage.update(dt);
    this.brigade.update(dt);
    this.tow.update(dt);
    this.ambulances.update(dt);
    this.convoys.update(dt);
    this.peds.update(dt);
    this.fx.update(dt);

    this.updatePickups();
    this.routes.update();
    for (const s of this.slots) s.update(dt, dtFixed);
    for (const s of this.slots) s.present(dtFixed);

    // sweep what left the world
    if (this.vehicles.some((v) => !v.alive)) this.vehicles = this.vehicles.filter((v) => v.alive);
    if (this.npcs.some((n) => !n.alive)) this.npcs = this.npcs.filter((n) => n.alive);
  }

  /** Pickups come back after a while; dropped ones lie only so long. */
  private updatePickups(): void {
    for (const pk of this.pickups) {
      if (!pk.active) {
        if (this.time >= pk.respawnAt) {
          pk.active = true;
          pk.born = this.time;
        }
      } else if (this.time > pk.expiresAt) {
        pk.active = false;
        pk.respawnAt = Infinity;
      }
    }
    if (this.pickups.length > 60) this.pickups = this.pickups.filter((pk) => pk.active || pk.respawnAt !== Infinity);
  }

  // ================================================================= helpers
  /** A fresh id for something new in this game's world. */
  newId(): number {
    return this.nextId++;
  }

  rebuildGrids(): void {
    this.vehicleGrid.clear();
    for (const v of this.vehicles) if (v.alive) this.vehicleGrid.insert(v, v.x - v.radius, v.y - v.radius, v.x + v.radius, v.y + v.radius);
    this.npcGrid.clear();
    for (const n of this.npcs) if (n.active) this.npcGrid.insert(n, n.x - n.radius, n.y - n.radius, n.x + n.radius, n.y + n.radius);
  }

  /** `owner`: the player it is there for (`Entity.owner`). `level`: the deck of a bridge it is put on (`Entity.level`), else the ground. */
  spawnVehicle(defId: string, x: number, y: number, angle: number, opts: { color?: string; tag?: string; owner?: number; level?: number } = {}): Vehicle {
    const def = getVehicle(defId);
    const v = new Vehicle(this.newId(), def, opts.color ?? this.rng.pick(def.colors));
    v.place(x, y, angle);
    v.level = opts.level ?? 0;
    v.tag = opts.tag ?? '';
    v.owner = opts.owner ?? 0;
    this.vehicles.push(v);
    this.vehicleGrid.insert(v, x - v.radius, y - v.radius, x + v.radius, y + v.radius);
    this.hitches.attachTrailer(v);
    return v;
  }

  /** Make room for a scripted car: ambient cars on the spot are removed. */
  clearSpot(x: number, y: number, level = 0): void {
    for (const o of this.vehicleGrid.queryRadius(x, y, 12 * M)) {
      if (o.level !== level || dist(o.x, o.y, x, y) > Math.max(5.5 * M, o.halfL)) continue;
      // a lorry goes as one: clearing its trailer takes its tractor (and the trailer follows it)
      const v = o.towedById ? (this.vehicles.find((t) => t.id === o.towedById) ?? o) : o;
      if (v.driver !== 'player' && !v.persistent) v.alive = false;
    }
  }

  /** `beside`: the car they get out of, or whoever they are put next to: they are on its level (a bridge's deck) while they stand on its deck. */
  spawnNpc(typeId: string, x: number, y: number, opts: { angle?: number; tag?: string; character?: string; owner?: number; beside?: { level: number } } = {}): Npc {
    const n = new Npc(this.newId(), getNpcType(typeId), this.rng);
    const level = opts.beside?.level ? this.world.decks.beside(opts.beside.level, x, y) : 0;
    // what is mapped under a deck is no wall to someone on it
    const p = level ? { x, y } : this.world.pushOutOfBuildings(x, y, n.radius + 2);
    n.place(p.x, p.y, opts.angle ?? this.rng.range(0, Math.PI * 2));
    n.level = level;
    n.tag = opts.tag ?? '';
    n.character = opts.character ?? '';
    n.owner = opts.owner ?? 0;
    this.npcs.push(n);
    this.npcGrid.insert(n, p.x - n.radius, p.y - n.radius, p.x + n.radius, p.y + n.radius);
    return n;
  }

  spawnPickup(defId: string, x: number, y: number, opts: { amount?: number; expires?: number; tag?: string; permanent?: boolean; owner?: number } = {}): Pickup | null {
    const def = PICKUP_BY_ID[defId];
    if (!def) return null;
    const pk: Pickup = {
      id: this.newId(), def, x, y, tag: opts.tag ?? '', owner: opts.owner ?? 0, active: true, respawnAt: Infinity,
      expiresAt: opts.expires ? this.time + opts.expires : Infinity, amount: opts.amount ?? 0, born: this.time,
    };
    this.pickups.push(pk);
    return pk;
  }
}
