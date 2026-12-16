import type { AudioSynth } from './core/AudioSynth';
import { Camera } from './core/Camera';
import { EventBus } from './core/EventBus';
import type { GameEvents } from './core/EventBus';
import type { InputManager } from './core/InputManager';
import { emptyStats } from './core/SaveSystem';
import type { SaveStats } from './core/SaveSystem';
import { M, Rng, dist } from './core/math';
import type { Vec2 } from './core/math';
import { getNpcType } from './data/npcs';
import { QUESTS } from './data/quests';
import { getVehicle } from './data/vehicles';
import { PICKUP_BY_ID, WORLD_CONFIG } from './data/world';
import type { IntelMarker, Payphone, Pickup } from './entities/Entity';
import { Npc } from './entities/Npc';
import { Player } from './entities/Player';
import { Vehicle } from './entities/Vehicle';
import { Encounters } from './game/Encounters';
import { Garage } from './game/Garage';
import { Gps } from './game/Gps';
import { Indoors } from './game/Indoors';
import { Interaction } from './game/Interaction';
import { Messages } from './game/Messages';
import { PlayerControls } from './game/PlayerControls';
import { TouchControls } from './game/TouchControls';
import { PlayerLife } from './game/PlayerLife';
import { Income } from './game/Income';
import { Presentation } from './game/Presentation';
import { Session } from './game/Session';
import { StoryHost } from './game/StoryHost';
import type { GameState, PlayerTarget, UiState } from './game/types';
import { VehicleUse } from './game/VehicleUse';
import { Views } from './game/Views';
import { DialogSystem } from './systems/DialogSystem';
import { FxSystem } from './systems/FxSystem';
import { Hitches } from './systems/Hitches';
import { PedestrianSystem } from './systems/PedestrianSystem';
import { PhysicsSystem } from './systems/PhysicsSystem';
import { QuestSystem } from './systems/QuestSystem';
import { allDialogs } from './systems/shopDialog';
import { DayClock } from './systems/DayClock';
import { TrafficSystem } from './systems/TrafficSystem';
import { WantedSystem } from './systems/WantedSystem';
import { SpatialHashGrid } from './world/SpatialHashGrid';
import type { WorldMap } from './world/WorldMap';

/**
 * The simulation root: the world's live entities, the systems that move them and
 * the order they run in. `step(dt)` is only ever called with dt = 1/60 by the
 * accumulator in main.ts; rendering reads this state and interpolates.
 *
 * Behaviour lives in the modules it owns — `src/systems/` for the world
 * (traffic, physics, police, quests…) and `src/game/` for the player's
 * side of things (controls, cars, interaction, life, GPS, messages, saving).
 * Add new behaviour there, not here.
 */
export class Game {
  readonly bus = new EventBus<GameEvents>();
  readonly camera = new Camera();
  /** All gameplay randomness (see `Rng`): one seed, one game. */
  readonly rng: Rng;
  readonly fx: FxSystem;
  readonly vehicleGrid = new SpatialHashGrid<Vehicle>(22 * M);
  readonly npcGrid = new SpatialHashGrid<Npc>(14 * M);

  // ---- live entities
  player: Player;
  vehicles: Vehicle[] = [];
  npcs: Npc[] = [];
  pickups: Pickup[] = [];
  payphones: Payphone[] = [];
  intel: IntelMarker[] = [];

  // ---- world systems
  readonly physics: PhysicsSystem;
  /** Trailers coupled to their tractor units (articulated lorries). */
  readonly hitches: Hitches;
  readonly traffic: TrafficSystem;
  readonly peds: PedestrianSystem;
  readonly wanted: WantedSystem;
  readonly quests: QuestSystem;
  readonly dialog: DialogSystem;
  /** People on the street who have a small job for the player (made up from src/data/jobs.ts). */
  readonly encounters: Encounters;
  /** The hour: day and night, five minutes each (`src/data/timeOfDay.ts`). */
  readonly clock: DayClock;

  // ---- player-side modules
  readonly story: StoryHost;
  readonly controls: PlayerControls;
  /** A phone's on-screen controls (fingers → commands); idle on a computer. */
  readonly touchControls: TouchControls;
  readonly vehicleUse: VehicleUse;
  /** Rooms behind real doors (shops): going in and out. */
  readonly indoors: Indoors;
  /** The cars the player bought. */
  readonly garage: Garage;
  readonly interaction: Interaction;
  readonly life: PlayerLife;
  readonly income: Income;
  readonly gps: Gps;
  readonly messages: Messages;
  readonly session: Session;
  /** The view the player picked (V): first or third person; the views offered depend on the device. */
  readonly views: Views;
  private readonly presentation: Presentation;

  state: GameState = 'menu';
  mapOpen = false;
  /** Simulation time in seconds. */
  time = 0;
  /** Wall-clock seconds, keeps ticking in menus (UI animation). */
  uiTime = 0;
  stats: SaveStats = emptyStats();
  flags: Record<string, string | number | boolean> = {};
  /** Layout written by the HUD each frame so input can hit-test it. */
  readonly ui: UiState = { choiceRects: [], dialogRect: null, buttons: [], mapCx: 0, mapCy: 0, mapZoom: 0.06, mapDrag: null, minimapRect: null, touch: null };
  /** Cash counter shown in the HUD, easing toward the real amount. */
  displayCash = 0;
  /** The next id for an entity or a pickup: ids are this game's own (see `Entity.id`). */
  private nextId = 1;
  private target: PlayerTarget = { x: 0, y: 0, vx: 0, vy: 0, inVehicle: false };

  constructor(
    readonly world: WorldMap,
    readonly input: InputManager,
    readonly audio: AudioSynth,
    /** The seed this game's randomness grows from: the same seed and commands replay the same game. */
    readonly seed: number,
  ) {
    this.rng = new Rng(seed);
    this.player = new Player(this.newId());
    this.clock = new DayClock((ph) => {
      this.bus.emit('TIME_OF_DAY_CHANGED', { phase: ph.id });
      if (this.state === 'playing') this.messages.notify(ph.name, ph.accent);
    });
    this.fx = new FxSystem(new Rng(seed ^ 0x5bd1e995));
    this.views = new Views(input.touch ? 'touch' : 'computer');
    this.messages = new Messages(this);
    this.gps = new Gps(this);
    this.life = new PlayerLife(this);
    this.income = new Income(this);
    this.vehicleUse = new VehicleUse(this);
    this.indoors = new Indoors(this);
    this.garage = new Garage(this);
    this.interaction = new Interaction(this);
    this.controls = new PlayerControls(this);
    this.touchControls = new TouchControls(this);
    this.session = new Session(this);
    this.presentation = new Presentation(this);
    this.story = new StoryHost(this);
    this.hitches = new Hitches(this);
    this.physics = new PhysicsSystem(this);
    this.wanted = new WantedSystem(this);
    this.traffic = new TrafficSystem(this);
    this.peds = new PedestrianSystem(this);
    this.quests = new QuestSystem(this.story);
    this.dialog = new DialogSystem(this.story, allDialogs());
    this.encounters = new Encounters(this);

    for (const q of QUESTS) {
      const a = world.resolveAnchor(q.payphone);
      this.payphones.push({ id: 'phone_' + q.id, questId: q.id, x: a.x, y: a.y, angle: a.angle, label: a.label, ringing: false });
    }
    this.resetWorld();
  }

  // =================================================================== setup
  /** Clear every dynamic entity and repopulate the streets around the start. */
  resetWorld(): void {
    this.encounters.reset();
    this.vehicles = [];
    this.npcs = [];
    this.pickups = [];
    this.intel = [];
    this.fx.clear();
    for (const s of this.world.parkingSpots) s.used = false;
    this.wanted.clear();
    this.messages.clear();
    this.gps.clear();
    this.life.reset();
    this.income.reset();
    this.garage.reset();

    const p = (this.player = new Player(this.newId()));
    const start = this.world.resolveAnchor(WORLD_CONFIG.playerStart);
    p.place(start.x, start.y, start.angle);
    p.lookYaw = start.angle;
    p.lookPitch = 0;
    p.aimX = start.x + Math.cos(start.angle) * 50;
    p.aimY = start.y + Math.sin(start.angle) * 50;
    p.cash = WORLD_CONFIG.startingCash;
    this.displayCash = p.cash;

    for (const pk of WORLD_CONFIG.pickups) {
      const a = this.world.resolveAnchor(pk.at);
      this.spawnPickup(pk.pickup, a.x, a.y, { permanent: true });
    }
    this.ui.mapCx = p.x;
    this.ui.mapCy = p.y;
    this.rebuildGrids();
    this.traffic.prefill();
    this.rebuildGrids();
    this.peds.prefill();
    this.vehicleUse.parkHomeCar();
    if (WORLD_CONFIG.starterVehicle.startInside && this.vehicleUse.homeCar) this.vehicleUse.enter(this.vehicleUse.homeCar);
  }

  // ============================================================== simulation
  step(dtFixed: number): void {
    if (this.state === 'paused' || this.mapOpen) return;
    // conversations play out in slow motion so the street stays alive but safe
    const dt = this.dialog.active ? dtFixed * 0.1 : dtFixed;
    this.time += dt;
    this.clock.update(dt);
    const p = this.player;
    const playing = this.state === 'playing';

    p.beginStep();
    for (const v of this.vehicles) v.beginStep();
    for (const n of this.npcs) n.beginStep();

    if (playing) {
      this.stats.playTime += dtFixed;
      this.dialog.update(dtFixed);
      this.controls.drive();
    } else {
      p.moveX = p.moveY = 0;
    }
    p.update(dt);
    if (p.vehicle) {
      p.x = p.vehicle.x;
      p.y = p.vehicle.y;
      p.angle = p.vehicle.angle;
    }
    for (const n of this.npcs) if (n.alive) n.update(dt, this);
    this.traffic.update(dt);
    this.physics.step(dt);
    if (p.vehicle) {
      p.x = p.vehicle.x;
      p.y = p.vehicle.y;
    }
    this.vehicleUse.update(dt);
    this.garage.update();
    this.peds.update(dt);
    this.fx.update(dt);

    if (playing) {
      this.wanted.update(dt);
      this.quests.update(dt);
      this.encounters.update(dt);
      this.interaction.collectPickups();
      this.interaction.updatePrompt();
      this.interaction.updatePhones();
      this.gps.update(dt);
      this.life.update(dtFixed);
      this.income.update(dtFixed);
      this.session.update(dtFixed);
    }
    this.messages.update();
    this.presentation.update(dtFixed);

    // sweep what left the world
    if (this.vehicles.some((v) => !v.alive)) this.vehicles = this.vehicles.filter((v) => v.alive);
    if (this.npcs.some((n) => !n.alive)) this.npcs = this.npcs.filter((n) => n.alive);
    this.displayCash += (p.cash - this.displayCash) * 0.14;
    if (Math.abs(p.cash - this.displayCash) < 0.6) this.displayCash = p.cash;
  }

  // ================================================================= helpers
  /** The player's body: the vehicle being driven, or the player on foot. */
  focus(): Vec2 {
    return this.player.vehicle ?? this.player;
  }
  playerTarget(): PlayerTarget {
    const b = this.player.vehicle ?? this.player;
    const t = this.target;
    t.x = b.x;
    t.y = b.y;
    t.vx = b.vx;
    t.vy = b.vy;
    t.inVehicle = this.player.vehicle !== null;
    return t;
  }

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

  spawnVehicle(defId: string, x: number, y: number, angle: number, opts: { color?: string; tag?: string } = {}): Vehicle {
    const def = getVehicle(defId);
    const v = new Vehicle(this.newId(), def, opts.color ?? this.rng.pick(def.colors));
    v.place(x, y, angle);
    v.tag = opts.tag ?? '';
    this.vehicles.push(v);
    this.vehicleGrid.insert(v, x - v.radius, y - v.radius, x + v.radius, y + v.radius);
    this.hitches.attachTrailer(v);
    return v;
  }

  /** Make room for a scripted car: ambient cars on the spot are removed. */
  clearSpot(x: number, y: number): void {
    for (const o of this.vehicleGrid.queryRadius(x, y, 12 * M)) {
      if (dist(o.x, o.y, x, y) > Math.max(5.5 * M, o.halfL)) continue;
      // a lorry goes as one: clearing its trailer takes its tractor (and the trailer follows it)
      const v = o.towedById ? (this.vehicles.find((t) => t.id === o.towedById) ?? o) : o;
      if (v.driver !== 'player' && !v.persistent) v.alive = false;
    }
  }

  spawnNpc(typeId: string, x: number, y: number, opts: { angle?: number; tag?: string; character?: string } = {}): Npc {
    const n = new Npc(this.newId(), getNpcType(typeId), this.rng);
    const p = this.world.pushOutOfBuildings(x, y, n.radius + 2);
    n.place(p.x, p.y, opts.angle ?? this.rng.range(0, Math.PI * 2));
    n.tag = opts.tag ?? '';
    n.character = opts.character ?? '';
    this.npcs.push(n);
    this.npcGrid.insert(n, p.x - n.radius, p.y - n.radius, p.x + n.radius, p.y + n.radius);
    return n;
  }

  spawnPickup(defId: string, x: number, y: number, opts: { amount?: number; expires?: number; tag?: string; permanent?: boolean } = {}): Pickup | null {
    const def = PICKUP_BY_ID[defId];
    if (!def) return null;
    const pk: Pickup = {
      id: this.newId(), def, x, y, tag: opts.tag ?? '', active: true, respawnAt: Infinity,
      expiresAt: opts.expires ? this.time + opts.expires : Infinity, amount: opts.amount ?? 0, born: this.time,
    };
    this.pickups.push(pk);
    return pk;
  }

  /** `quiet`: no popup over the player (money that trickles in by itself). */
  addCash(amount: number, x?: number, y?: number, quiet = false): void {
    if (amount === 0) return;
    const p = this.player;
    p.cash = Math.max(0, p.cash + amount);
    if (amount > 0) this.stats.cashEarned += amount;
    const f = this.focus();
    if (!quiet) this.fx.popup((amount > 0 ? '+$' : '-$') + Math.abs(amount), x ?? f.x, (y ?? f.y) - 18, amount > 0 ? '#7ee081' : '#ff4d5e', 15);
    this.bus.emit('CASH_CHANGED', { cash: p.cash, delta: amount });
  }

  reportCrime(crime: string, x: number, y: number): void {
    if (this.state === 'playing') this.wanted.report(crime, x, y);
  }
}
