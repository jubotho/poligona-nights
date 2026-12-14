import type { AudioSynth } from './core/AudioSynth';
import { Camera } from './core/Camera';
import { EventBus } from './core/EventBus';
import type { GameEvents } from './core/EventBus';
import type { InputManager } from './core/InputManager';
import { emptyStats } from './core/SaveSystem';
import type { SaveStats } from './core/SaveSystem';
import { M, dist, rnd } from './core/math';
import type { Vec2 } from './core/math';
import { getNpcType } from './data/npcs';
import { QUESTS } from './data/quests';
import { TIME_PRESETS } from './data/timeOfDay';
import type { TimePreset } from './data/timeOfDay';
import { getVehicle } from './data/vehicles';
import { PICKUP_BY_ID, WORLD_CONFIG } from './data/world';
import type { IntelMarker, Payphone, Pickup } from './entities/Entity';
import { Npc } from './entities/Npc';
import { Player } from './entities/Player';
import type { Projectile } from './entities/Projectile';
import { Vehicle } from './entities/Vehicle';
import { Gps } from './game/Gps';
import { Interaction } from './game/Interaction';
import { Messages } from './game/Messages';
import { PlayerControls } from './game/PlayerControls';
import { PlayerLife } from './game/PlayerLife';
import { Presentation } from './game/Presentation';
import { Session } from './game/Session';
import { StoryHost } from './game/StoryHost';
import type { GameState, PlayerTarget, UiState } from './game/types';
import { VehicleUse } from './game/VehicleUse';
import { Views } from './game/Views';
import { DialogSystem } from './systems/DialogSystem';
import { FxSystem } from './systems/FxSystem';
import { PedestrianSystem } from './systems/PedestrianSystem';
import { PhysicsSystem } from './systems/PhysicsSystem';
import { QuestSystem } from './systems/QuestSystem';
import { TrafficSystem } from './systems/TrafficSystem';
import { WantedSystem } from './systems/WantedSystem';
import { WeaponSystem } from './systems/WeaponSystem';
import { SpatialHashGrid } from './world/SpatialHashGrid';
import type { WorldMap } from './world/WorldMap';

/**
 * The simulation root: the world's live entities, the systems that move them and
 * the order they run in. `step(dt)` is only ever called with dt = 1/60 by the
 * accumulator in main.ts; rendering reads this state and interpolates.
 *
 * Behaviour lives in the modules it owns — `src/systems/` for the world
 * (traffic, physics, weapons, police, quests…) and `src/game/` for the player's
 * side of things (controls, cars, interaction, life, GPS, messages, saving).
 * Add new behaviour there, not here.
 */
export class Game {
  readonly bus = new EventBus<GameEvents>();
  readonly camera = new Camera();
  readonly fx = new FxSystem();
  readonly vehicleGrid = new SpatialHashGrid<Vehicle>(22 * M);
  readonly npcGrid = new SpatialHashGrid<Npc>(14 * M);

  // ---- live entities
  player = new Player();
  vehicles: Vehicle[] = [];
  npcs: Npc[] = [];
  projectiles: Projectile[] = [];
  pickups: Pickup[] = [];
  payphones: Payphone[] = [];
  intel: IntelMarker[] = [];

  // ---- world systems
  readonly physics: PhysicsSystem;
  readonly traffic: TrafficSystem;
  readonly peds: PedestrianSystem;
  readonly wanted: WantedSystem;
  readonly weapons: WeaponSystem;
  readonly quests: QuestSystem;
  readonly dialog: DialogSystem;

  // ---- player-side modules
  readonly story: StoryHost;
  readonly controls: PlayerControls;
  readonly vehicleUse: VehicleUse;
  readonly interaction: Interaction;
  readonly life: PlayerLife;
  readonly gps: Gps;
  readonly messages: Messages;
  readonly session: Session;
  /** The view the player picked (V): first or third person. */
  readonly views = new Views();
  private readonly presentation: Presentation;

  state: GameState = 'menu';
  mapOpen = false;
  /** Simulation time in seconds. */
  time = 0;
  /** Wall-clock seconds, keeps ticking in menus (UI animation). */
  uiTime = 0;
  timeIndex = 0;
  stats: SaveStats = emptyStats();
  flags: Record<string, string | number | boolean> = {};
  /** Layout written by the HUD each frame so input can hit-test it. */
  readonly ui: UiState = { choiceRects: [], dialogRect: null, buttons: [], mapCx: 0, mapCy: 0, mapZoom: 0.06, mapDrag: null };
  /** Cash counter shown in the HUD, easing toward the real amount. */
  displayCash = 0;
  private nextPickupId = 1;
  private target: PlayerTarget = { x: 0, y: 0, vx: 0, vy: 0, inVehicle: false };

  constructor(
    readonly world: WorldMap,
    readonly input: InputManager,
    readonly audio: AudioSynth,
  ) {
    this.messages = new Messages(this);
    this.gps = new Gps(this);
    this.life = new PlayerLife(this);
    this.vehicleUse = new VehicleUse(this);
    this.interaction = new Interaction(this);
    this.controls = new PlayerControls(this);
    this.session = new Session(this);
    this.presentation = new Presentation(this);
    this.story = new StoryHost(this);
    this.physics = new PhysicsSystem(this);
    this.wanted = new WantedSystem(this);
    this.weapons = new WeaponSystem(this);
    this.traffic = new TrafficSystem(this);
    this.peds = new PedestrianSystem(this);
    this.quests = new QuestSystem(this.story);
    this.dialog = new DialogSystem(this.story);

    for (const q of QUESTS) {
      const a = world.resolveAnchor(q.payphone);
      this.payphones.push({ id: 'phone_' + q.id, questId: q.id, x: a.x, y: a.y, angle: a.angle, label: a.label, ringing: false });
    }
    this.bus.on('NPC_KILLED', (e) => {
      if (e.byPlayer) this.stats.kills++;
    });
    this.resetWorld();
  }

  get timePreset(): TimePreset {
    return TIME_PRESETS[this.timeIndex % TIME_PRESETS.length]!;
  }

  // =================================================================== setup
  /** Clear every dynamic entity and repopulate the streets around the start. */
  resetWorld(): void {
    this.vehicles = [];
    this.npcs = [];
    this.projectiles = [];
    this.pickups = [];
    this.intel = [];
    this.fx.clear();
    for (const s of this.world.parkingSpots) s.used = false;
    this.wanted.clear();
    this.messages.clear();
    this.gps.clear();
    this.life.reset();

    const p = (this.player = new Player());
    const start = this.world.resolveAnchor(WORLD_CONFIG.playerStart);
    p.place(start.x, start.y, start.angle);
    p.lookYaw = start.angle;
    p.lookPitch = 0;
    p.aimX = start.x + Math.cos(start.angle) * 50;
    p.aimY = start.y + Math.sin(start.angle) * 50;
    p.cash = WORLD_CONFIG.startingCash;
    for (const w of WORLD_CONFIG.startingWeapons) p.giveWeapon(w.weapon, w.ammo);
    p.select(WORLD_CONFIG.startingWeapons[WORLD_CONFIG.startingWeapons.length - 1]!.weapon);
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
      p.wantFire = false;
    }
    p.update(dt);
    if (p.vehicle) {
      p.x = p.vehicle.x;
      p.y = p.vehicle.y;
      p.angle = p.vehicle.angle;
    }
    for (const n of this.npcs) if (n.alive) n.update(dt, this);
    this.traffic.update(dt);
    if (playing) this.weapons.updatePlayer(dt);
    this.physics.step(dt);
    if (p.vehicle) {
      p.x = p.vehicle.x;
      p.y = p.vehicle.y;
    }
    this.weapons.updateProjectiles(dt);
    this.vehicleUse.update(dt);
    this.peds.update(dt);
    this.fx.update(dt);

    if (playing) {
      this.wanted.update(dt);
      this.quests.update(dt);
      this.interaction.collectPickups();
      this.interaction.updatePrompt();
      this.interaction.updatePhones();
      this.gps.update(dt);
      this.life.update(dtFixed);
      this.session.update(dtFixed);
    }
    this.messages.update();
    this.presentation.update(dtFixed);

    // sweep the dead
    if (this.vehicles.some((v) => !v.alive)) this.vehicles = this.vehicles.filter((v) => v.alive);
    if (this.npcs.some((n) => !n.alive)) this.npcs = this.npcs.filter((n) => n.alive);
    if (this.projectiles.some((pr) => !pr.alive)) this.projectiles = this.projectiles.filter((pr) => pr.alive);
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

  rebuildGrids(): void {
    this.vehicleGrid.clear();
    for (const v of this.vehicles) if (v.alive) this.vehicleGrid.insert(v, v.x - v.radius, v.y - v.radius, v.x + v.radius, v.y + v.radius);
    this.npcGrid.clear();
    for (const n of this.npcs) if (n.active) this.npcGrid.insert(n, n.x - n.radius, n.y - n.radius, n.x + n.radius, n.y + n.radius);
  }

  spawnVehicle(defId: string, x: number, y: number, angle: number, opts: { color?: string; tag?: string } = {}): Vehicle {
    const def = getVehicle(defId);
    const v = new Vehicle(def, opts.color ?? def.colors[Math.floor(Math.random() * def.colors.length)]!);
    v.place(x, y, angle);
    v.tag = opts.tag ?? '';
    this.vehicles.push(v);
    this.vehicleGrid.insert(v, x - v.radius, y - v.radius, x + v.radius, y + v.radius);
    return v;
  }

  /** Make room for a scripted car: ambient cars on the spot are removed. */
  clearSpot(x: number, y: number): void {
    for (const o of this.vehicleGrid.queryRadius(x, y, 8 * M)) if (dist(o.x, o.y, x, y) < 5.5 * M && o.driver !== 'player' && !o.persistent) o.alive = false;
  }

  spawnNpc(typeId: string, x: number, y: number, opts: { angle?: number; tag?: string; character?: string } = {}): Npc {
    const n = new Npc(getNpcType(typeId));
    const p = this.world.pushOutOfBuildings(x, y, n.radius + 2);
    n.place(p.x, p.y, opts.angle ?? rnd(0, Math.PI * 2));
    n.homeX = p.x;
    n.homeY = p.y;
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
      id: this.nextPickupId++, def, x, y, tag: opts.tag ?? '', active: true, respawnAt: Infinity,
      expiresAt: opts.expires ? this.time + opts.expires : Infinity, amount: opts.amount ?? 0, born: this.time,
    };
    this.pickups.push(pk);
    return pk;
  }

  addCash(amount: number, x?: number, y?: number): void {
    if (amount === 0) return;
    const p = this.player;
    p.cash = Math.max(0, p.cash + amount);
    if (amount > 0) this.stats.cashEarned += amount;
    const f = this.focus();
    this.fx.popup((amount > 0 ? '+$' : '-$') + Math.abs(amount), x ?? f.x, (y ?? f.y) - 18, amount > 0 ? '#7ee081' : '#ff4d5e', 15);
    this.bus.emit('CASH_CHANGED', { cash: p.cash, delta: amount });
  }

  reportCrime(crime: string, x: number, y: number): void {
    if (this.state === 'playing') this.wanted.report(crime, x, y);
  }

  makeHostile(tag: string, one?: Npc): void {
    const rouse = (n: Npc): void => {
      if (!n.hostile) n.fireCooldown = Math.max(n.fireCooldown, rnd(0.6, 1.4));
      n.hostile = true;
    };
    if (one) rouse(one);
    if (!tag) return;
    for (const n of this.npcs) if (n.alive && !n.dead && n.tag === tag && n.brain === 'hostile') rouse(n);
    // one of a quest's crews opening fire brings the rest of that crew in
    const group = (this.quests.step()?.tag ?? '').split(',');
    if (group.includes(tag)) for (const n of this.npcs) if (n.alive && !n.dead && group.includes(n.tag) && n.brain === 'hostile') rouse(n);
  }

  cycleTime(): void {
    this.setTime(TIME_PRESETS[(this.timeIndex + 1) % TIME_PRESETS.length]!.id);
  }
  setTime(id: string): void {
    const i = TIME_PRESETS.findIndex((t) => t.id === id);
    if (i < 0 || i === this.timeIndex) return;
    this.timeIndex = i;
    this.messages.notify(this.timePreset.name, this.timePreset.accent);
    this.bus.emit('TIME_OF_DAY_CHANGED', { preset: this.timePreset.id });
  }
}
