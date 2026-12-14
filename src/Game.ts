import { AudioSynth } from './core/AudioSynth';
import { Camera } from './core/Camera';
import { EventBus } from './core/EventBus';
import type { GameEvents } from './core/EventBus';
import type { InputManager } from './core/InputManager';
import { SaveSystem, emptyStats } from './core/SaveSystem';
import type { SaveStats } from './core/SaveSystem';
import { M, clamp, clamp01, dist, hashStr, lerp, rnd } from './core/math';
import type { Vec2 } from './core/math';
import { getCharacter } from './data/characters';
import type { DialogEffect } from './data/dialogs';
import { getNpcType } from './data/npcs';
import { QUESTS } from './data/quests';
import type { QuestAction, QuestDef } from './data/quests';
import { TIME_PRESETS } from './data/timeOfDay';
import type { TimePreset } from './data/timeOfDay';
import { getVehicle } from './data/vehicles';
import { WEAPON_BY_ID, getWeapon } from './data/weapons';
import { PICKUP_BY_ID, WORLD_CONFIG } from './data/world';
import type { IntelMarker, Payphone, Pickup } from './entities/Entity';
import { Npc } from './entities/Npc';
import { Player } from './entities/Player';
import type { Projectile } from './entities/Projectile';
import { Vehicle, makeBrain } from './entities/Vehicle';
import { DialogSystem } from './systems/DialogSystem';
import type { DialogHost } from './systems/DialogSystem';
import { FxSystem } from './systems/FxSystem';
import { PedestrianSystem } from './systems/PedestrianSystem';
import { PhysicsSystem } from './systems/PhysicsSystem';
import { QuestSystem } from './systems/QuestSystem';
import type { QuestHost, QuestMarker, TaggedState } from './systems/QuestSystem';
import { TrafficSystem } from './systems/TrafficSystem';
import { WantedSystem } from './systems/WantedSystem';
import { WeaponSystem } from './systems/WeaponSystem';
import { SpatialHashGrid } from './world/SpatialHashGrid';
import type { AnchorSpec, ResolvedAnchor, WorldMap } from './world/WorldMap';

export type GameState = 'menu' | 'playing' | 'paused';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Layout produced by the HUD each frame so input can hit-test it. */
export interface UiState {
  choiceRects: Rect[];
  dialogRect: Rect | null;
  buttons: { id: string; rect: Rect }[];
  /** Tactical map view: world point at the centre + pixels per world px. */
  mapCx: number;
  mapCy: number;
  mapZoom: number;
  mapDrag: { x: number; y: number; moved: number } | null;
}
export interface Toast {
  text: string;
  color: string;
  born: number;
}
export interface PagerMessage {
  from: string;
  text: string;
  born: number;
  life: number;
}
export interface Banner {
  title: string;
  subtitle: string;
  color: string;
  born: number;
  life: number;
}
export interface PlayerTarget {
  x: number;
  y: number;
  vx: number;
  vy: number;
  inVehicle: boolean;
}

const hit = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/**
 * The simulation root. `step(dt)` is only ever called with dt = 1/60 by the
 * accumulator in main.ts; rendering reads this state and interpolates.
 */
export class Game implements QuestHost, DialogHost {
  readonly bus = new EventBus<GameEvents>();
  readonly camera = new Camera();
  readonly fx = new FxSystem();
  readonly vehicleGrid = new SpatialHashGrid<Vehicle>(22 * M);
  readonly npcGrid = new SpatialHashGrid<Npc>(14 * M);

  player = new Player();
  vehicles: Vehicle[] = [];
  /** The player's own car (WORLD_CONFIG.starterVehicle). */
  homeCar: Vehicle | null = null;
  npcs: Npc[] = [];
  projectiles: Projectile[] = [];
  pickups: Pickup[] = [];
  payphones: Payphone[] = [];
  intel: IntelMarker[] = [];

  readonly physics: PhysicsSystem;
  readonly traffic: TrafficSystem;
  readonly peds: PedestrianSystem;
  readonly wanted: WantedSystem;
  readonly weapons: WeaponSystem;
  readonly quests: QuestSystem;
  readonly dialog: DialogSystem;

  state: GameState = 'menu';
  mapOpen = false;
  /** Simulation time in seconds. */
  time = 0;
  /** Wall-clock seconds, keeps ticking in menus (UI animation). */
  uiTime = 0;
  timeIndex = 0;
  stats: SaveStats = emptyStats();
  flags: Record<string, string | number | boolean> = {};
  private talkFlags: Record<string, string | number | boolean> = {};
  hasSave = false;

  // ---- HUD-facing state
  readonly ui: UiState = { choiceRects: [], dialogRect: null, buttons: [], mapCx: 0, mapCy: 0, mapZoom: 0.06, mapDrag: null };
  toasts: Toast[] = [];
  pager: PagerMessage | null = null;
  private pagerQueue: { from: string; text: string }[] = [];
  banner: Banner | null = null;
  prompt = '';
  promptX = 0;
  promptY = 0;
  waypoint: Vec2 | null = null;
  gpsPath: Vec2[] = [];
  private gpsTimer = 0;
  streetName = '';
  private streetTimer = 0;
  displayCash = 0;
  vehicleLabelTime = -99;
  /** 'dead' | 'busted' while the respawn countdown runs. */
  downKind: '' | 'dead' | 'busted' = '';
  respawnTimer = 0;
  private pendingQuest = '';
  private autosave = 0;
  private nextPickupId = 1;
  private target: PlayerTarget = { x: 0, y: 0, vx: 0, vy: 0, inVehicle: false };
  private menuAngle = 0;
  private lastDriveX = 0;
  private lastDriveY = 0;

  constructor(
    readonly world: WorldMap,
    readonly input: InputManager,
    readonly audio: AudioSynth,
  ) {
    this.physics = new PhysicsSystem(this);
    this.wanted = new WantedSystem(this);
    this.weapons = new WeaponSystem(this);
    this.traffic = new TrafficSystem(this);
    this.peds = new PedestrianSystem(this);
    this.quests = new QuestSystem(this);
    this.dialog = new DialogSystem(this);
    this.hasSave = SaveSystem.exists();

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
  private resetWorld(): void {
    this.vehicles = [];
    this.npcs = [];
    this.projectiles = [];
    this.pickups = [];
    this.intel = [];
    this.fx.clear();
    for (const s of this.world.parkingSpots) s.used = false;
    this.wanted.clear();
    this.toasts = [];
    this.pager = null;
    this.pagerQueue = [];
    this.banner = null;
    this.waypoint = null;
    this.downKind = '';

    const p = (this.player = new Player());
    const start = this.world.resolveAnchor(WORLD_CONFIG.playerStart);
    p.place(start.x, start.y, start.angle);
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
    this.camera.snapTo(p.x, p.y, 0.8);
    this.ui.mapCx = p.x;
    this.ui.mapCy = p.y;
    this.rebuildGrids();
    this.traffic.prefill();
    this.rebuildGrids();
    this.peds.prefill();
    this.homeCar = this.parkHomeCar();
  }

  /** Put the player's own car on its parking place, moving ambient cars out of the way. */
  private parkHomeCar(): Vehicle {
    const cfg = WORLD_CONFIG.starterVehicle;
    const at = this.world.resolveAnchor(cfg.at);
    for (const o of this.vehicleGrid.queryRadius(at.x, at.y, 8 * M)) if (dist(o.x, o.y, at.x, at.y) < 5.5 * M && o.driver !== 'player' && !o.persistent) o.alive = false;
    const v = this.spawnVehicle(cfg.vehicle, at.x, at.y, at.angle);
    v.parked = true;
    v.persistent = true;
    v.playerOwned = true;
    return v;
  }

  /** A wrecked home car is replaced once its wreck is gone and nobody is looking at the kerb. */
  private tendHomeCar(): void {
    if (!this.homeCar || this.homeCar.alive) return;
    const at = this.world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
    if (!this.camera.isVisible(at.x, at.y, 8 * M)) this.homeCar = this.parkHomeCar();
  }

  newGame(): void {
    SaveSystem.clear();
    this.quests.completed.clear();
    if (this.quests.active) this.quests.fail('');
    this.stats = emptyStats();
    this.flags = {};
    this.timeIndex = 0;
    this.time = 0;
    this.resetWorld();
    this.begin();
    this.pagerMessage('player', 'New in Poligona. Somewhere a payphone is ringing — follow the pink GPS arrow and press F to answer.');
    this.notify('WASD move · Mouse aim · Click fire · F enter cars · Tab map', '#28e0ff');
  }

  continueGame(): void {
    const save = SaveSystem.load();
    if (!save) {
      this.newGame();
      return;
    }
    this.resetWorld();
    const p = this.player;
    p.cash = save.cash;
    this.displayCash = p.cash;
    p.weapons.clear();
    const basic = WORLD_CONFIG.startingWeapons[0]!.weapon;
    p.giveWeapon(basic, 0);
    for (const [id, ammo] of Object.entries(save.weapons)) {
      if (!WEAPON_BY_ID[id]) continue; // weapon removed from the registry since the save
      p.giveWeapon(id, 0);
      const slot = p.weapons.get(id);
      if (slot) {
        slot.mag = clamp(ammo.mag, 0, slot.def.magSize);
        slot.reserve = Math.max(0, ammo.reserve);
      }
    }
    p.select(basic);
    p.select(save.currentWeapon);
    this.quests.completed = new Set(save.completedQuests);
    this.flags = save.flags;
    this.stats = save.stats;
    this.timeIndex = Math.max(0, TIME_PRESETS.findIndex((t) => t.id === save.timeOfDay));
    this.audio.setMuted(save.muted);
    this.begin();
    this.notify('Progress restored', '#7ee081');
  }

  private begin(): void {
    this.state = 'playing';
    this.mapOpen = false;
    this.audio.unlock();
    this.audio.uiSelect();
  }

  save(): void {
    const p = this.player;
    const weapons: Record<string, { mag: number; reserve: number }> = {};
    for (const [id, s] of p.weapons) weapons[id] = { mag: s.mag, reserve: s.reserve };
    this.hasSave = SaveSystem.save({
      cash: p.cash, weapons, currentWeapon: p.current.def.id, completedQuests: [...this.quests.completed],
      flags: this.flags, stats: this.stats, timeOfDay: this.timePreset.id, muted: this.audio.muted,
    });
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

  notify(text: string, color = '#ffffff'): void {
    if (this.toasts.length && this.toasts[this.toasts.length - 1]!.text === text) {
      this.toasts[this.toasts.length - 1]!.born = this.uiTime;
      return;
    }
    this.toasts.push({ text, color, born: this.uiTime });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  pagerMessage(from: string, text: string): void {
    this.pagerQueue.push({ from, text });
  }

  showBanner(title: string, subtitle: string, color: string, life = 4.2): void {
    this.banner = { title, subtitle, color, born: this.uiTime, life };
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
    const step = this.quests.step();
    const group = (step?.tag ?? '').split(',');
    if (group.includes(tag)) for (const n of this.npcs) if (n.alive && !n.dead && group.includes(n.tag) && n.brain === 'hostile') rouse(n);
  }

  damageVehicle(v: Vehicle, amount: number, byPlayer: boolean, _cause: string): void {
    if (v.wreck || !v.alive) return;
    // no single crash writes off the car you are driving
    if (v.driver === 'player' && _cause === 'crash') amount = Math.min(amount, v.def.health * 0.28);
    const caught = v.damage(amount, byPlayer);
    if (caught && v.driver === 'player') this.notify('ENGINE ON FIRE — BAIL OUT! [F]', '#ff4d5e');
  }

  damagePlayer(amount: number, cause: string): void {
    if (this.state !== 'playing' || this.dialog.active) return;
    const p = this.player;
    const died = p.damage(amount);
    this.camera.addTrauma(clamp(amount / 60, 0.1, 0.5));
    if (died) this.playerDown('dead', cause);
  }

  playerBusted(): void {
    if (this.player.dead) return;
    this.player.dead = true;
    this.player.deadTime = 0;
    this.playerDown('busted', 'arrest');
  }

  private playerDown(kind: 'dead' | 'busted', cause: string): void {
    const p = this.player;
    if (p.vehicle) this.leaveVehicle(true);
    this.downKind = kind;
    this.respawnTimer = 3.6;
    this.audio.fail();
    if (kind === 'dead') {
      this.stats.timesWipedOut++;
      this.fx.decal('blood', p.x, p.y, 1.1 * M);
      this.bus.emit('PLAYER_DIED', { cause });
    } else {
      this.stats.timesArrested++;
      this.bus.emit('PLAYER_BUSTED', {});
    }
  }

  private respawn(): void {
    const p = this.player;
    const kind = this.downKind;
    const spot = this.world.resolveAnchor(kind === 'busted' ? WORLD_CONFIG.policeStation : WORLD_CONFIG.hospital);
    const loss = Math.round(p.cash * (kind === 'busted' ? WORLD_CONFIG.bustCashLoss : WORLD_CONFIG.deathCashLoss));
    p.dead = false;
    p.health = p.maxHealth;
    p.armor = 0;
    p.invuln = 3;
    p.knockX = p.knockY = p.vx = p.vy = 0;
    p.place(spot.x, spot.y, spot.angle);
    this.downKind = '';
    this.wanted.clear();
    // the heat goes home, hostile crews lose interest
    for (const v of this.vehicles) if (v.brain?.kind === 'pursuit') v.alive = false;
    for (const n of this.npcs) if (n.type.faction !== 'civ' || n.hostile) n.alive = false;
    this.projectiles.length = 0;
    this.camera.snapTo(p.x, p.y, 1.5);
    if (loss > 0) this.addCash(-loss);
    this.notify(kind === 'busted' ? `Released at ${spot.label} — bail cost $${loss}` : `Patched up near ${spot.label} — bill $${loss}`, '#ffc233');
    this.bus.emit('PLAYER_RESPAWNED', {});
    this.save();
  }

  cycleTime(): void {
    this.setTime(TIME_PRESETS[(this.timeIndex + 1) % TIME_PRESETS.length]!.id);
  }
  setTime(id: string): void {
    const i = TIME_PRESETS.findIndex((t) => t.id === id);
    if (i < 0 || i === this.timeIndex) return;
    this.timeIndex = i;
    this.notify(this.timePreset.name, this.timePreset.accent);
    this.bus.emit('TIME_OF_DAY_CHANGED', { preset: this.timePreset.id });
  }

  // =============================================================== vehicles
  private nearestVehicle(maxDist: number): Vehicle | null {
    const p = this.player;
    let best: Vehicle | null = null,
      bestD = maxDist;
    for (const v of this.vehicleGrid.queryRadius(p.x, p.y, maxDist + 6 * M)) {
      if (!v.alive || v.wreck || v.onFire) continue;
      // distance to the body, not the centre
      const c = Math.cos(v.angle),
        s = Math.sin(v.angle);
      const lx = (p.x - v.x) * c + (p.y - v.y) * s,
        ly = -(p.x - v.x) * s + (p.y - v.y) * c;
      const d = Math.hypot(Math.max(0, Math.abs(lx) - v.halfL), Math.max(0, Math.abs(ly) - v.halfW));
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  enterVehicle(v: Vehicle): void {
    const p = this.player;
    if (p.vehicle || p.dead || v.wreck || v.onFire) return;
    const hijacked = v.driver === 'ai';
    const police = v.brain?.faction === 'police';
    if (hijacked) {
      const npc = this.traffic.ejectDriver(v);
      if (npc && npc.brain === 'civilian') npc.startFlee(v.x, v.y, rnd(8, 12));
    }
    const stolen = !v.playerOwned;
    v.brain = null;
    v.sirenOn = false;
    v.driver = 'player';
    v.parked = false;
    v.playerOwned = true;
    v.lastUsed = this.time;
    v.input.throttle = v.input.brake = v.input.steer = 0;
    v.input.handbrake = false;
    p.vehicle = v;
    p.vx = p.vy = 0;
    p.reloadLeft = 0;
    p.place(v.x, v.y, v.angle);
    this.lastDriveX = v.x;
    this.lastDriveY = v.y;
    this.vehicleLabelTime = this.uiTime;
    this.audio.door(v.x, v.y);
    if (stolen) {
      this.stats.vehiclesStolen++;
      this.bus.emit('VEHICLE_STOLEN', { vehicle: v, hijacked });
      this.reportCrime(police ? 'cop_assault' : hijacked ? 'carjack' : 'vehicle_theft', v.x, v.y);
    }
    this.bus.emit('VEHICLE_ENTERED', { vehicle: v, stolen });
  }

  /** Step out on the driver's side (or wherever there is room). */
  leaveVehicle(force = false): boolean {
    const p = this.player;
    const v = p.vehicle;
    if (!v) return false;
    if (!force && Math.abs(v.speed) > 9 * M) {
      this.notify('Too fast to bail out', '#ffc233');
      return false;
    }
    const side = v.halfW + p.radius + 0.25 * M;
    const options: [number, number][] = [[0, -side], [0, side], [-v.halfL - p.radius - 4, 0], [v.halfL + p.radius + 4, 0]];
    let pos = v.localToWorld(0, -side);
    for (const [lx, ly] of options) {
      const c = v.localToWorld(lx, ly);
      if (!this.world.isInsideBuilding(c.x, c.y)) {
        pos = c;
        break;
      }
    }
    p.vehicle = null;
    p.place(pos.x, pos.y, v.angle);
    p.vx = v.vx * 0.4;
    p.vy = v.vy * 0.4;
    v.driver = 'none';
    v.lastUsed = this.time;
    v.input.throttle = v.input.steer = v.input.brake = 0;
    v.input.handbrake = false;
    // passengers climb out too
    v.passengers.forEach((n, i) => {
      if (!n.alive || n.dead) return;
      const q = v.localToWorld(-0.3 * v.halfL - i * 10, side);
      const safe = this.world.pushOutOfBuildings(q.x, q.y, n.radius + 2);
      n.vehicle = null;
      n.place(safe.x, safe.y, v.angle);
    });
    v.passengers = [];
    this.audio.door(v.x, v.y);
    this.bus.emit('VEHICLE_EXITED', { vehicle: v });
    return true;
  }

  private explodeVehicle(v: Vehicle): void {
    if (v.wreck) return;
    const byPlayer = v.lastHitByPlayer;
    if (v.driver === 'player') {
      this.leaveVehicle(true);
      this.player.invuln = 0;
      this.damagePlayer(400, 'explosion');
    }
    v.wreck = true;
    v.onFire = false;
    v.health = 0;
    v.brain = null;
    v.driver = 'none';
    v.sirenOn = false;
    v.chainTimer = -1;
    v.wreckTime = 0;
    this.weapons.explode(v.x, v.y, 6.4 * M, 150, byPlayer);
    this.bus.emit('VEHICLE_DESTROYED', { vehicle: v, byPlayer });
    if (byPlayer) this.reportCrime('vehicle_destroyed', v.x, v.y);
  }

  private vehicleEffects(v: Vehicle, dt: number): void {
    const fx = this.fx;
    if (v.wreck) {
      v.wreckTime += dt;
      v.smokeTimer -= dt;
      if (v.wreckTime < 22 && v.smokeTimer <= 0) {
        v.smokeTimer = 0.16;
        fx.smoke(v.x + rnd(-8, 8), v.y + rnd(-8, 8), 1.6, 0.9, true);
        if (v.wreckTime < 7) fx.fire(v.x + rnd(-12, 12), v.y + rnd(-8, 8), 1.2, true);
      }
      return;
    }
    if (v.chainTimer >= 0) {
      v.chainTimer -= dt;
      if (v.chainTimer < 0) {
        this.explodeVehicle(v);
        return;
      }
    }
    const hood = v.localToWorld(v.halfL * 0.6, 0);
    if (v.onFire) {
      v.fireTimer -= dt;
      fx.fire(hood.x, hood.y, 1.3, true);
      if (Math.random() < 0.5) fx.smoke(hood.x, hood.y, 1.5, 0.95, true);
      if (Math.random() < 0.2) fx.light(hood.x, hood.y, 9 * M, '255,150,60', 0.12);
      if (v.fireTimer <= 0) this.explodeVehicle(v);
    } else if (v.healthFrac < 0.5) {
      v.smokeTimer -= dt;
      if (v.smokeTimer <= 0) {
        v.smokeTimer = lerp(0.05, 0.3, v.healthFrac * 2);
        fx.smoke(hood.x, hood.y, 0.9, v.healthFrac < 0.25 ? 0.85 : 0.35, false, v.vx * 0.3, v.vy * 0.3);
      }
    }
    // tyre marks from the rear wheels
    const sliding = v.skid > 0.12 && Math.hypot(v.vx, v.vy) > 2 * M;
    for (let i = 0; i < 2; i++) {
      if (!sliding) {
        v.skidPrev[i] = null;
        continue;
      }
      const w = v.localToWorld(-v.halfL * 0.62, (i === 0 ? -1 : 1) * v.halfW * 0.8);
      const prev = v.skidPrev[i];
      if (prev && dist(prev.x, prev.y, w.x, w.y) < 3 * M) {
        if (v.surface >= 1) fx.skid(prev.x, prev.y, w.x, w.y, 3.2, clamp01(v.skid) * 0.6);
        else if (Math.random() < 0.5) fx.dust(w.x, w.y, v.vx, v.vy);
      }
      v.skidPrev[i] = w;
      if (v.skid > 0.55 && v.surface >= 1 && Math.random() < 0.3) fx.smoke(w.x, w.y, 0.7, 0.1, false, v.vx * 0.2, v.vy * 0.2);
    }
  }

  // ============================================================ interaction
  private nearestPhone(maxDist: number): Payphone | null {
    const p = this.player;
    let best: Payphone | null = null,
      bestD = maxDist;
    for (const ph of this.payphones) {
      const d = dist(ph.x, ph.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = ph;
      }
    }
    return best;
  }
  private nearestTalker(maxDist: number): Npc | null {
    const p = this.player;
    for (const n of this.npcGrid.queryRadius(p.x, p.y, maxDist)) {
      if (n.active && n.tag && !n.hostile && dist(n.x, n.y, p.x, p.y) < maxDist && this.quests.dialogFor(n.tag)) return n;
    }
    return null;
  }

  private updatePrompt(): void {
    const p = this.player;
    this.prompt = '';
    if (p.dead || this.dialog.active) return;
    if (p.vehicle) return;
    const ph = this.nearestPhone(2.4 * M);
    if (ph) {
      const q = this.quests.byId(ph.questId);
      this.promptX = ph.x;
      this.promptY = ph.y;
      if (this.quests.active) this.prompt = 'Line busy — finish the current job';
      else if (q && this.quests.isAvailable(q.id)) this.prompt = `[F] Answer payphone${this.quests.completed.has(q.id) ? ' (replay)' : ''}`;
      else this.prompt = 'Dead line — earlier jobs first';
      return;
    }
    const talker = this.nearestTalker(3 * M);
    if (talker) {
      this.prompt = `[F] Talk to ${talker.character ? getCharacter(talker.character).name : talker.type.name}`;
      this.promptX = talker.x;
      this.promptY = talker.y;
      return;
    }
    const v = this.nearestVehicle(2.6 * M);
    if (v) {
      this.prompt = `[F] ${v.driver === 'ai' ? 'Hijack' : 'Enter'} ${v.def.name}`;
      this.promptX = v.x;
      this.promptY = v.y;
    }
  }

  private interact(): void {
    const p = this.player;
    if (p.dead || this.dialog.active) return;
    if (p.vehicle) {
      this.leaveVehicle();
      return;
    }
    const ph = this.nearestPhone(2.4 * M);
    if (ph) {
      const q = this.quests.byId(ph.questId);
      if (q && this.quests.isAvailable(q.id)) {
        this.bus.emit('PAYPHONE_ANSWERED', { phoneId: ph.id });
        this.audio.pager();
        this.dialog.start(q.offer);
      } else this.audio.dryFire();
      return;
    }
    const talker = this.nearestTalker(3 * M);
    if (talker) {
      const id = this.quests.dialogFor(talker.tag);
      if (id) {
        this.bus.emit('NPC_TALKED', { npc: talker });
        this.dialog.start(id);
      }
      return;
    }
    const v = this.nearestVehicle(2.6 * M);
    if (v) this.enterVehicle(v);
  }

  private collectPickups(): void {
    const p = this.player;
    const body = this.focus();
    for (const pk of this.pickups) {
      if (!pk.active) {
        if (this.time >= pk.respawnAt) {
          pk.active = true;
          pk.born = this.time;
        }
        continue;
      }
      if (this.time > pk.expiresAt) {
        pk.active = false;
        pk.respawnAt = Infinity;
        continue;
      }
      const reach = p.vehicle ? p.vehicle.halfW + 1.2 * M : 1.5 * M;
      if (p.dead || dist(pk.x, pk.y, body.x, body.y) > reach) continue;
      const e = pk.def.effect;
      let label = pk.def.label;
      if (e.type === 'health') {
        if (p.health >= p.maxHealth) continue;
        p.heal(e.amount);
      } else if (e.type === 'armor') {
        if (p.armor >= e.amount) continue;
        p.armor = e.amount;
      } else if (e.type === 'cash') {
        const amount = pk.amount || Math.round(rnd(e.min, e.max));
        this.addCash(amount, pk.x, pk.y);
        label = '';
      } else if (e.type === 'weapon') {
        const fresh = p.giveWeapon(e.weapon, e.ammo);
        label = fresh ? `${getWeapon(e.weapon).name} unlocked` : `${getWeapon(e.weapon).name} +${e.ammo}`;
        if (fresh && !p.vehicle) p.select(e.weapon);
      }
      pk.active = false;
      pk.respawnAt = pk.def.respawn > 0 && pk.expiresAt === Infinity ? this.time + pk.def.respawn : Infinity;
      if (label) this.fx.popup(label.toUpperCase(), pk.x, pk.y - 14, pk.def.color, 13, 1.5);
      if (e.type === 'cash') this.audio.cash();
      else this.audio.pickup();
      this.bus.emit('PICKUP_COLLECTED', { kind: pk.def.id, id: String(pk.id), tag: pk.tag });
    }
    if (this.pickups.length > 60) this.pickups = this.pickups.filter((pk) => pk.active || pk.respawnAt !== Infinity);
  }

  // ================================================================== input
  /** Once per rendered frame: turn key/mouse edges into intents and UI actions. */
  frameInput(dtReal: number): void {
    const inp = this.input;
    const m = inp.mouse;
    this.uiTime += dtReal;

    if (inp.pressed('mute')) {
      this.audio.setMuted(!this.audio.muted);
      this.notify(this.audio.muted ? 'Audio muted' : 'Audio on', '#28e0ff');
    }

    if (this.state === 'menu') {
      let choice = '';
      if (m.pressed) for (const b of this.ui.buttons) if (hit(b.rect, m.x, m.y)) choice = b.id;
      if (inp.pressed('confirm') || inp.codePressed('Space')) choice = this.hasSave ? 'continue' : 'new';
      if (inp.codePressed('KeyN')) choice = 'new';
      if (choice === 'continue') this.continueGame();
      else if (choice === 'new') this.newGame();
      return;
    }

    if (inp.pressed('pause')) {
      if (this.mapOpen) this.mapOpen = false;
      else if (this.state === 'paused') this.state = 'playing';
      else if (!this.dialog.active) {
        this.state = 'paused';
        this.audio.quiet();
        this.save();
      }
      this.audio.uiMove();
    }
    if (this.state === 'paused') {
      let choice = '';
      if (m.pressed) for (const b of this.ui.buttons) if (hit(b.rect, m.x, m.y)) choice = b.id;
      if (inp.pressed('confirm')) choice = 'resume';
      if (choice === 'resume') this.state = 'playing';
      else if (choice === 'new') this.newGame();
      else if (choice === 'mute') this.audio.setMuted(!this.audio.muted);
      else if (choice === 'time') this.cycleTime();
      if (choice) this.audio.uiSelect();
      return;
    }

    if (inp.pressed('time')) this.cycleTime();
    if (inp.pressed('map') && !this.dialog.active && !this.player.dead) {
      this.mapOpen = !this.mapOpen;
      this.audio.uiMove();
      if (this.mapOpen) {
        const f = this.focus();
        this.ui.mapCx = f.x;
        this.ui.mapCy = f.y;
        this.audio.quiet();
      }
    }
    if (this.mapOpen) {
      this.mapInput();
      return;
    }

    const p = this.player;
    if (this.dialog.active) {
      const d = this.dialog;
      const digit = inp.digitPressed();
      if (digit) {
        if (d.choose(digit - 1)) this.audio.uiSelect();
      } else if (m.pressed) {
        let picked = -1;
        this.ui.choiceRects.forEach((r, i) => {
          if (hit(r, m.x, m.y)) picked = i;
        });
        if (picked >= 0) {
          if (d.choose(picked)) this.audio.uiSelect();
        } else d.advance();
      } else if (inp.pressed('confirm') || inp.pressed('action') || inp.pressed('interact')) d.advance();
      d.hover = -1;
      this.ui.choiceRects.forEach((r, i) => {
        if (hit(r, m.x, m.y)) d.hover = i;
      });
      p.wantFire = false;
      p.firePressed = false;
      inp.consumeClick();
      return;
    }

    // ---- gameplay edges
    const digit = inp.digitPressed();
    if (digit && p.selectSlot(digit)) this.audio.uiMove();
    if (m.wheel !== 0 && p.cycle(m.wheel > 0 ? 1 : -1)) this.audio.uiMove();
    if (inp.pressed('interact')) this.interact();
    if (inp.pressed('reload')) p.wantReload = true;
    if (inp.pressed('action') && !p.vehicle) p.wantDash = true;
    if (inp.pressed('horn') && p.vehicle) {
      p.vehicle.hornTimer = 0.35;
      this.audio.horn();
      this.peds.panic(p.vehicle.x, p.vehicle.y, 7 * M);
    }
    if (m.pressed) p.firePressed = true;
    p.wantFire = m.down;
    const w = this.camera.screenToWorld(m.x, m.y);
    p.aimX = w.x;
    p.aimY = w.y;
  }

  private mapInput(): void {
    const inp = this.input,
      m = inp.mouse,
      ui = this.ui;
    if (m.wheel !== 0) ui.mapZoom = clamp(ui.mapZoom * (m.wheel < 0 ? 1.2 : 1 / 1.2), 0.03, 0.42);
    if (m.pressed) ui.mapDrag = { x: m.x, y: m.y, moved: 0 };
    if (ui.mapDrag && m.down) {
      const dx = m.x - ui.mapDrag.x,
        dy = m.y - ui.mapDrag.y;
      ui.mapDrag.moved += Math.abs(dx) + Math.abs(dy);
      ui.mapCx -= dx / ui.mapZoom;
      ui.mapCy -= dy / ui.mapZoom;
      ui.mapDrag.x = m.x;
      ui.mapDrag.y = m.y;
    }
    if (m.released && ui.mapDrag) {
      if (ui.mapDrag.moved < 6) {
        // a click (not a drag) drops or clears a custom GPS waypoint
        const wx = ui.mapCx + (m.x - this.camera.viewW / 2) / ui.mapZoom,
          wy = ui.mapCy + (m.y - this.camera.viewH / 2) / ui.mapZoom;
        if (this.waypoint && dist(this.waypoint.x, this.waypoint.y, wx, wy) < 14 / ui.mapZoom) this.waypoint = null;
        else if (this.world.inBounds(wx, wy)) this.waypoint = { x: wx, y: wy };
        this.gpsTimer = 0;
        this.audio.uiSelect();
      }
      ui.mapDrag = null;
    }
    const b = this.world.bounds;
    ui.mapCx = clamp(ui.mapCx, b.minX, b.maxX);
    ui.mapCy = clamp(ui.mapCy, b.minY, b.maxY);
  }

  // ============================================================= simulation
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
      this.controlPlayer();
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
      const moved = dist(this.lastDriveX, this.lastDriveY, p.x, p.y);
      this.stats.distanceDriven += moved / M;
      this.lastDriveX = p.x;
      this.lastDriveY = p.y;
      p.vehicle.lastUsed = this.time;
    }
    this.weapons.updateProjectiles(dt);
    this.tendHomeCar();
    for (const v of this.vehicles) if (v.alive) this.vehicleEffects(v, dt);
    this.peds.update(dt);
    this.fx.update(dt);

    if (playing) {
      this.wanted.update(dt);
      this.quests.update(dt);
      this.collectPickups();
      this.updatePrompt();
      this.updatePhones();
      this.updateGps(dt);
      if (this.downKind) {
        this.respawnTimer -= dtFixed;
        if (this.respawnTimer <= 0) this.respawn();
      }
      this.autosave += dtFixed;
      if (this.autosave > 25 && !this.quests.active && !this.downKind) {
        this.autosave = 0;
        this.save();
      }
    }
    this.updatePager();
    this.updateCamera(dtFixed);
    this.updateAudio();

    // sweep the dead
    if (this.vehicles.some((v) => !v.alive)) this.vehicles = this.vehicles.filter((v) => v.alive);
    if (this.npcs.some((n) => !n.alive)) this.npcs = this.npcs.filter((n) => n.alive);
    if (this.projectiles.some((pr) => !pr.alive)) this.projectiles = this.projectiles.filter((pr) => pr.alive);
    this.displayCash += (p.cash - this.displayCash) * 0.14;
    if (Math.abs(p.cash - this.displayCash) < 0.6) this.displayCash = p.cash;
  }

  private controlPlayer(): void {
    const inp = this.input;
    const p = this.player;
    const locked = this.dialog.active || p.dead;
    const x = locked ? 0 : (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0);
    const y = locked ? 0 : (inp.isDown('down') ? 1 : 0) - (inp.isDown('up') ? 1 : 0);
    const v = p.vehicle;
    if (v) {
      v.input.throttle = -y;
      // steering flips in reverse so "left" always turns the nose the same way on screen
      v.input.steer = x;
      v.input.brake = 0;
      v.input.handbrake = !locked && inp.isDown('action');
      p.moveX = p.moveY = 0;
    } else {
      p.moveX = x;
      p.moveY = y;
    }
    if (locked) {
      p.wantFire = false;
      p.firePressed = false;
    }
  }

  private updatePhones(): void {
    const next = this.quests.nextStoryQuest();
    for (const ph of this.payphones) ph.ringing = !this.quests.active && !!next && next.id === ph.questId;
  }

  /** Where the GPS arrow points: mission objective → custom waypoint → ringing phone. */
  gpsTarget(): (QuestMarker & { label: string }) | null {
    const m = this.quests.marker();
    if (m) return { ...m, label: 'OBJECTIVE' };
    if (this.waypoint) return { x: this.waypoint.x, y: this.waypoint.y, radius: 0, kind: 'place', label: 'WAYPOINT' };
    if (!this.quests.active) {
      const ph = this.payphones.find((q) => q.ringing);
      if (ph) return { x: ph.x, y: ph.y, radius: 0, kind: 'place', label: 'PAYPHONE' };
    }
    return null;
  }

  private updateGps(dt: number): void {
    this.gpsTimer -= dt;
    this.streetTimer -= dt;
    const f = this.focus();
    if (this.streetTimer <= 0) {
      this.streetTimer = 0.4;
      this.streetName = this.world.streetNameAt(f.x, f.y);
    }
    if (this.waypoint && dist(f.x, f.y, this.waypoint.x, this.waypoint.y) < 12 * M) {
      this.waypoint = null;
      this.notify('Waypoint reached', '#28e0ff');
    }
    if (this.gpsTimer > 0) return;
    this.gpsTimer = 0.7;
    const t = this.gpsTarget();
    this.gpsPath = [];
    if (!t) return;
    const nav = this.world.nav;
    const a = nav.nearestCore(f.x, f.y, 150 * M),
      b = nav.nearestCore(t.x, t.y, 150 * M);
    if (!a || !b) return;
    const path = nav.findPath(a, b);
    if (!path || path.length < 2) return;
    this.gpsPath = [{ x: f.x, y: f.y }, ...path.map((n) => ({ x: n.x, y: n.y })), { x: t.x, y: t.y }];
  }

  private updatePager(): void {
    if (this.pager && this.uiTime - this.pager.born > this.pager.life) this.pager = null;
    if (!this.pager && this.pagerQueue.length && !this.dialog.active && this.state === 'playing') {
      const next = this.pagerQueue.shift()!;
      this.pager = { ...next, born: this.uiTime, life: 3.2 + next.text.length * 0.05 };
      this.audio.pager();
    }
  }

  private updateCamera(dt: number): void {
    const p = this.player;
    const cam = this.camera;
    if (this.state === 'menu') {
      // slow orbit over the neighbourhood behind the title
      this.menuAngle += dt * 0.07;
      cam.update(dt, p.x + Math.cos(this.menuAngle) * 26 * M, p.y + Math.sin(this.menuAngle) * 18 * M, 0, 0, 0.72);
      return;
    }
    const v = p.vehicle;
    if (v) {
      const sp = clamp01(Math.abs(v.speed) / (40 * M));
      cam.update(dt, v.x, v.y, v.vx, v.vy, lerp(1.12, 0.66, Math.pow(sp, 0.8)));
    } else {
      // peek toward the crosshair
      let lx = (p.aimX - p.x) * 0.16,
        ly = (p.aimY - p.y) * 0.16;
      const l = Math.hypot(lx, ly),
        max = 5 * M;
      if (l > max) {
        lx *= max / l;
        ly *= max / l;
      }
      const zoom = p.dead ? 2.0 : this.dialog.active ? 1.85 : 1.6;
      cam.update(dt, p.x, p.y, p.vx * 0.5, p.vy * 0.5, zoom, this.dialog.active || p.dead ? 0 : lx, this.dialog.active || p.dead ? 0 : ly);
    }
  }

  private updateAudio(): void {
    const a = this.audio;
    if (!a.ready) return;
    const f = this.focus();
    a.setListener(f.x, f.y);
    const v = this.player.vehicle;
    if (this.state !== 'playing') {
      a.quiet();
      return;
    }
    if (v && !v.wreck) {
      a.setEngine(true, v.rpm, Math.abs(v.input.throttle), v.def.engine);
      a.setSkid(v.skid * clamp01(Math.hypot(v.vx, v.vy) / (8 * M)));
    } else {
      a.setEngine(false);
      a.setSkid(0);
    }
    let ring = 0;
    if (!this.dialog.active) for (const ph of this.payphones) if (ph.ringing) ring = Math.max(ring, clamp01(1 - dist(ph.x, ph.y, f.x, f.y) / (42 * M)));
    a.setPhoneRing(ring * ring);
  }

  // ============================================================== QuestHost
  resolveAnchor(spec: AnchorSpec): ResolvedAnchor {
    return this.world.resolveAnchor(spec);
  }
  wantedLevel(): number {
    return this.wanted.level;
  }
  questPlayer(): { x: number; y: number; speed: number; vehicleTag: string; vehicleType: string } {
    const v = this.player.vehicle;
    const b = v ?? this.player;
    return { x: b.x, y: b.y, speed: Math.hypot(b.vx, b.vy), vehicleTag: v ? v.tag : '', vehicleType: v ? v.def.id : '' };
  }
  tagged(tag: string): TaggedState {
    if (tag) {
      for (const v of this.vehicles) if (v.tag === tag && v.alive && !v.brain) return { exists: true, alive: !v.wreck, x: v.x, y: v.y, hostile: false };
      for (const n of this.npcs) if (n.tag === tag && n.alive) return { exists: true, alive: !n.dead, x: n.x, y: n.y, hostile: n.hostile };
      for (const pk of this.pickups) if (pk.tag === tag && pk.active) return { exists: true, alive: true, x: pk.x, y: pk.y, hostile: false };
    }
    return { exists: false, alive: false, x: 0, y: 0, hostile: false };
  }
  aliveTargets(tags: string[]): { x: number; y: number }[] {
    return this.npcs.filter((n) => n.alive && !n.dead && n.tag !== '' && tags.includes(n.tag));
  }
  passengerTags(): string[] {
    return (this.player.vehicle?.passengers ?? []).filter((n) => n.alive && !n.dead).map((n) => n.tag);
  }
  claimPlayerVehicle(tag: string): void {
    const v = this.player.vehicle;
    if (v) {
      v.tag = tag;
      v.persistent = true;
    }
  }

  runQuestAction(action: QuestAction, quest: QuestDef): void {
    QUEST_ACTIONS[action.do](this, action as never, quest);
  }

  questEnded(def: QuestDef, result: 'completed' | 'failed', reward: number, reason: string): void {
    const tags = QuestSystem.tagsOf(def);
    for (const v of this.vehicles) {
      if (!tags.includes(v.tag)) continue;
      v.persistent = false;
      if (v.brain?.kind === 'pursuit') v.brain.state = v.brain.state === 'deployed' ? 'deployed' : 'leaving';
      v.tag = '';
    }
    for (const n of this.npcs) {
      if (!tags.includes(n.tag)) continue;
      if (n.vehicle) {
        n.vehicle.passengers = n.vehicle.passengers.filter((o) => o !== n);
        n.vehicle = null;
      }
      n.tag = '';
      if (!n.hostile) {
        n.brain = 'civilian';
        n.fading = true;
      } else if (result === 'failed') n.fading = true;
    }
    this.pickups = this.pickups.filter((pk) => !pk.tag || !tags.includes(pk.tag));
    this.intel = [];
    if (!reason && result === 'failed') return; // silent reset (new game)
    const giver = getCharacter(def.giver);
    if (result === 'completed') {
      this.stats.missionsCompleted++;
      this.addCash(reward);
      if (def.rewardWeapon) {
        const fresh = this.player.giveWeapon(def.rewardWeapon.weapon, def.rewardWeapon.ammo);
        this.notify(`${getWeapon(def.rewardWeapon.weapon).name} ${fresh ? 'unlocked' : 'ammo'}`, '#ffc233');
      }
      this.showBanner('MISSION PASSED', `${def.title}   +$${reward.toLocaleString('en-US')}`, '#7ee081', 5);
      this.audio.chime();
      this.pagerMessage(def.giver, def.completeText);
      if (this.quests.completed.size >= QUESTS.length && !this.flags.finished) {
        this.flags.finished = true;
        this.pagerMessage('player', 'Every phone in Poligona has gone quiet. The district is yours — any payphone will replay its job.');
      }
    } else {
      this.showBanner('MISSION FAILED', reason, '#ff4d5e', 4.5);
      this.pagerMessage(giver.id, def.failText);
    }
    this.save();
  }

  // ============================================================= DialogHost
  applyDialogEffect(fx: DialogEffect): void {
    switch (fx.type) {
      case 'startQuest':
        this.pendingQuest = fx.quest;
        break;
      case 'bonus':
        this.quests.setBonus(fx.quest, fx.mult);
        this.notify(`Payout +${Math.round((fx.mult - 1) * 100)}%`, '#7ee081');
        break;
      case 'intel': {
        const a = this.world.resolveAnchor(fx.at);
        this.intel.push({ x: a.x, y: a.y, label: fx.label });
        this.notify(`Map updated: ${fx.label}`, '#28e0ff');
        break;
      }
      case 'cash':
        this.addCash(fx.amount);
        break;
      case 'setFlag':
        this.talkFlags[fx.flag] = fx.value;
        break;
      case 'action':
        this.runQuestAction(fx.action, this.quests.active?.def ?? QUESTS[0]!);
        break;
      case 'outcome':
        break;
    }
  }
  getFlag(flag: string): unknown {
    return this.talkFlags[flag] ?? this.flags[flag];
  }
  dialogBlip(speaker: string): void {
    this.audio.blip(0.75 + (hashStr(speaker) % 7) * 0.09);
  }
  dialogStarted(id: string): void {
    this.talkFlags = {};
    this.pager = null;
    // a fresh call renegotiates from scratch
    for (const q of QUESTS) if (q.offer === id) this.quests.resetBonus(q.id);
    const p = this.player;
    p.wantFire = false;
    this.bus.emit('DIALOG_STARTED', { dialog: id });
  }
  dialogEnded(id: string, outcome: string): void {
    this.bus.emit('DIALOG_ENDED', { dialog: id, outcome });
    if (this.pendingQuest) {
      const q = this.pendingQuest;
      this.pendingQuest = '';
      if (this.quests.start(q)) {
        const def = this.quests.byId(q)!;
        this.showBanner(def.title.toUpperCase(), def.tagline, getCharacter(def.giver).color, 4.6);
        this.audio.missionStart();
        this.waypoint = null;
        this.gpsTimer = 0;
      }
    }
  }
}

type ActionOf<K extends QuestAction['do']> = Extract<QuestAction, { do: K }>;

/**
 * QUEST ACTION REGISTRY — what each `{ do: ... }` in quests.ts / dialogs.ts does
 * to the world. Add a function here to give quests a new verb.
 */
export const QUEST_ACTIONS: { [K in QuestAction['do']]: (g: Game, a: ActionOf<K>, quest: QuestDef) => void } = {
  spawnVehicle(g, a) {
    const at = g.world.resolveAnchor(a.at);
    // make room: quest cars must not spawn inside ambient ones
    for (const o of g.vehicleGrid.queryRadius(at.x, at.y, 8 * M)) if (dist(o.x, o.y, at.x, at.y) < 5.5 * M && o.driver !== 'player' && !o.persistent) o.alive = false;
    const v = g.spawnVehicle(a.vehicle, at.x, at.y, at.angle, { color: a.color, tag: a.tag });
    v.persistent = true;
  },
  spawnNpc(g, a) {
    const at = g.world.resolveAnchor(a.at);
    const count = a.count ?? 1;
    for (let i = 0; i < count; i++) {
      // loose huddle around the anchor
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (count > 1 ? 0.6 : 0),
        r = count > 1 ? rnd(1.6, 3.2) * M : 0;
      const n = g.spawnNpc(a.npc, at.x + Math.cos(ang) * r, at.y + Math.sin(ang) * r, { tag: a.tag, character: i === 0 ? a.character : undefined });
      n.hostile = !!a.hostile;
      // scripted people wait where they are put until the quest gives them a role
      if (n.brain === 'civilian' || n.brain === 'follower') n.brain = 'contact';
    }
  },
  spawnPickup(g, a) {
    const at = g.world.resolveAnchor(a.at);
    g.spawnPickup(a.pickup, at.x, at.y, { tag: a.tag });
  },
  ambush(g, a) {
    // hostile crews pull out of side streets around the player
    const p = g.playerTarget();
    const nav = g.world.nav;
    let made = 0;
    for (let tries = 0; tries < 40 && made < a.count; tries++) {
      const ang = rnd(0, Math.PI * 2),
        r = rnd(60, 95) * M;
      const hitEdge = nav.nearestEdge(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r, 30 * M, (e) => e.road.cls !== 'track' && e.from.core && e.to.core);
      if (!hitEdge || dist(hitEdge.x, hitEdge.y, p.x, p.y) < 45 * M || g.camera.isVisible(hitEdge.x, hitEdge.y, 6 * M)) continue;
      const e = hitEdge.edge;
      const v = g.spawnVehicle(a.vehicle, hitEdge.x, hitEdge.y, Math.atan2(e.dirY, e.dirX), { tag: a.tag });
      v.driver = 'ai';
      v.driverType = v.def.driver;
      v.persistent = true;
      v.brain = makeBrain('pursuit', 'gang');
      v.brain.crewLeft = Math.max(1, v.def.crew.length);
      made++;
    }
  },
  setWanted(g, a) {
    g.wanted.setLevel(a.level, a.mode ?? 'set', a.hold ?? 0);
  },
  makeHostile(g, a) {
    for (const n of g.npcs) {
      if (n.tag !== a.tag || n.dead) continue;
      n.brain = 'hostile';
      n.hostile = true;
      // they still have to draw: a beat to dive for cover
      n.fireCooldown = Math.max(n.fireCooldown, rnd(1.3, 2.4));
    }
  },
  dismiss(g, a) {
    for (const n of g.npcs) {
      if (n.tag !== a.tag || n.dead) continue;
      if (n.vehicle) {
        const v = n.vehicle;
        v.passengers = v.passengers.filter((o) => o !== n);
        const q = g.world.pushOutOfBuildings(v.x - Math.sin(v.angle) * (v.halfW + 14), v.y + Math.cos(v.angle) * (v.halfW + 14), n.radius + 2);
        n.vehicle = null;
        n.place(q.x, q.y, v.angle);
      }
      n.tag = '';
      n.hostile = false;
      n.brain = 'civilian';
      n.state = 'walk';
      n.fading = true;
    }
  },
  follow(g, a) {
    for (const n of g.npcs) if (n.tag === a.tag && !n.dead) n.brain = 'follower';
  },
  despawn(g, a) {
    for (const n of g.npcs) if (n.tag === a.tag) n.alive = false;
    for (const v of g.vehicles) if (v.tag === a.tag && v.driver !== 'player') v.alive = false;
    g.pickups = g.pickups.filter((pk) => pk.tag !== a.tag);
  },
  message(g, a) {
    g.pagerMessage(a.from, a.text);
  },
  setTime(g, a) {
    g.setTime(a.preset);
  },
  giveWeapon(g, a) {
    g.player.giveWeapon(a.weapon, a.ammo);
  },
  giveArmor(g, a) {
    g.player.armor = Math.max(g.player.armor, a.amount);
  },
  giveCash(g, a) {
    g.addCash(a.amount);
  },
};
