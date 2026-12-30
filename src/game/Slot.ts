import { DailyPaper } from './DailyPaper';
import { DistrictNotice } from './DistrictNotice';
import type { AudioSynth } from '../core/AudioSynth';
import { Camera, viewCone } from '../core/Camera';
import { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import { emptyStats } from '../core/SaveSystem';
import type { SaveStats } from '../core/SaveSystem';
import type { Vec2 } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import type { IntelMarker } from '../entities/Entity';
import { letGo, letGoPerson, ownedBy } from '../entities/ownership';
import { Player } from '../entities/Player';
import type { Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';
import { DialogSystem } from '../systems/DialogSystem';
import { QuestSystem } from '../systems/QuestSystem';
import { allDialogs } from '../systems/shopDialog';
import { WantedSystem } from '../systems/WantedSystem';
import { PoliceRadio } from './PoliceRadio';
import { CarRadio } from './CarRadio';
import { Encounters } from './Encounters';
import { Garage } from './Garage';
import { Home } from './Home';
import { Inventory } from './Inventory';
import { Gps } from './Gps';
import { Hints } from './Hints';
import { Income } from './Income';
import { Indoors } from './Indoors';
import { Interaction } from './Interaction';
import { Line } from './Line';
import { Messages } from './Messages';
import { PlayerControls } from './PlayerControls';
import { PhotoMode } from './PhotoMode';
import { SightHint } from './SightHint';
import { Sightseeing } from './Sightseeing';
import { PlayerLife } from './PlayerLife';
import { Presentation } from './Presentation';
import { Session } from './Session';
import { StoryHost } from './StoryHost';
import { Tally } from './Tally';
import { Achievements } from './Achievements';
import { AlbumBook } from './Album';
import { Arsenal } from './Arsenal';
import { Eating } from './Eating';
import { PausePage } from './PausePage';
import { Profile } from './Profile';
import { Wardrobe } from './Wardrobe';
import { Whereabouts } from './Whereabouts';
import { TouchControls } from './TouchControls';
import type { GameState, PlayerTarget, UiState } from './types';
import { VehicleUse } from './VehicleUse';
import { Views } from './Views';

export interface SlotOptions {
  /** Where this player's commands come from (keys and fingers, later the network). */
  input: InputManager;
  /** Where this player's own sounds go (chimes, the pager, their engine); the device's in the browser. */
  audio: AudioSynth;
  /** The name over their hero and their car. */
  name?: string;
  /**
   * Their id, when it is given (a browser in the shared world takes the server's for its
   * own player and the others, so a car's `driverSlot` and `owner` mean the same there).
   */
  id?: number;
}

/**
 * One player in the shared world (`Game`): their hero, commands, camera, police heat,
 * quests and conversations, GPS, messages, money and saving. Everything here is about
 * this player alone; the world they share is `g`. Their events go on their own `bus`
 * (their quests listen there), the world's are broadcast to every player's.
 */
export class Slot {
  /** Unique within the game (`Game.newId`): cars, units and people name their player by it. */
  readonly id: number;
  name: string;
  /** This player's events (and the world's, broadcast): their quests listen here. */
  readonly bus = new EventBus<GameEvents>();
  readonly input: InputManager;
  readonly audio: AudioSynth;
  /** This player's view: its shake and, in the browser, the 3D view's projector. */
  readonly camera = new Camera();
  player: Player;

  readonly story: StoryHost;
  readonly quests: QuestSystem;
  readonly dialog: DialogSystem;
  /** Each player has their own police heat. */
  readonly wanted: WantedSystem;
  /** People on the street who have a small job for this player (made up from src/data/jobs.ts). */
  readonly encounters: Encounters;
  /** The daily paper: its five missions, which of them they did, their stamps. */
  readonly daily: DailyPaper;
  /** Naming the neighbourhood they come into. */
  readonly districtNotice: DistrictNotice;
  readonly controls: PlayerControls;
  /** A phone's on-screen controls (fingers → commands); idle on a computer. */
  readonly touchControls: TouchControls;
  readonly vehicleUse: VehicleUse;
  /** Rooms behind real doors (shops): going in and out. */
  readonly indoors: Indoors;
  /** The cars the player bought. */
  readonly garage: Garage;
  /** Their home: the money in its safe. */
  readonly home: Home;
  readonly interaction: Interaction;
  /** The line between the phone booths that are their own: its card, the jump. */
  readonly line: Line;
  readonly life: PlayerLife;
  readonly income: Income;
  readonly gps: Gps;
  readonly messages: Messages;
  readonly session: Session;
  /** The view the player picked (V): first or third person; the views offered depend on the device. */
  readonly views: Views;
  readonly presentation: Presentation;
  /** The radio of the car they are in. */
  readonly radio: CarRadio;
  /** The police radio, heard in the car while they are chased. */
  readonly policeRadio: PoliceRadio;
  /** Photo mode: the camera round the hero, the shutter (the view and the commands only). */
  readonly photo: PhotoMode;
  /** The monuments in their pictures: found, and told of (`game/Sightseeing.ts`). */
  readonly sightseeing: Sightseeing;
  /** The sight the HUD urges this player to photograph (view only). */
  readonly sightHint: SightHint;
  /** What they are shown of what the game can do: the keys for now, a tip at a time (view only). */
  readonly hints: Hints;
  /** Counting what they do into `stats`: km, cars, stars, neighbourhoods… */
  readonly tally: Tally;
  /** Their achievements: earned from `stats` as they change, paid and told (`game/Achievements.ts`). */
  readonly achievements: Achievements;
  /** The page open over the pause screen: the stats, the achievements, the players. */
  readonly page: PausePage;
  /** Their album of pictures, as its page shows it (the view only; kept by `render/Album.ts`). */
  readonly album: AlbumBook;
  /** What everyone may see of them (pause → ИГРАЧИТЕ): from their stats, or as told of another player. */
  readonly profile: Profile;
  /** Where they are, for the save, and back there from one. */
  readonly whereabouts: Whereabouts;
  /** What they have and keep: throwers of frost, what they wear, supplies (`game/Inventory.ts`). */
  readonly inventory: Inventory;
  /** What they are seen wearing, of the clothes they have (`game/Wardrobe.ts`). */
  readonly wardrobe: Wardrobe;
  /** The thrower of frost in hand, and what the warm things they wear do (`game/Arsenal.ts`). */
  readonly arsenal: Arsenal;
  /** What they eat, and what it does for them for a while (`game/Eating.ts`). */
  readonly eating: Eating;
  /** They play with ice with other players: another who does may freeze them, and they them (pause → ЛЕД; kept in the save's flags). */
  get icePlay(): boolean {
    return this.flags['icePlay'] === true;
  }
  set icePlay(on: boolean) {
    if (on) this.flags['icePlay'] = true;
    else delete this.flags['icePlay'];
  }
  /** Their team in a round of freeze tag (0: in none; `systems/FreezeTag.ts`), and the round's score as told (a browser). */
  tagTeam = 0;
  tagScore: [number, number, number, number, number, number] | null = null;
  /** How much of a hit's cold gets through to them (a warm jacket: less). */
  coldTaken = 1;

  state: GameState = 'menu';
  mapOpen = false;
  /** The stats page is open over the pause screen (the view only). */
  stats: SaveStats = emptyStats();
  flags: Record<string, string | number | boolean> = {};
  /**
   * The title they go by, one for a whole tab of achievements or one given to them (`game/Titles.ts`; `''`: none): its name stands under theirs
   * over their hero (`render/three/NameTags3D.ts`). Chosen on the achievements page (the
   * `title` intent), kept in the save.
   */
  title = '';
  /** When it last changed (`g.time`): at most once a `TITLE_EVERY`. */
  titledAt = -Infinity;
  /** Markers dialogs revealed on this player's map. */
  intel: IntelMarker[] = [];
  /** Layout written by the HUD each frame so input can hit-test it. */
  readonly ui: UiState = { choiceRects: [], choiceMarks: [], dialogRect: null, buttons: [], mapCx: 0, mapCy: 0, mapZoom: 0.06, mapDrag: null, minimapRect: null, touch: null, line: null, diag: null, cap: null, artShut: '' };
  /** Cash counter shown in the HUD, easing toward the real amount. */
  displayCash = 0;
  private target: PlayerTarget = { x: 0, y: 0, vx: 0, vy: 0, inVehicle: false, level: 0 };

  constructor(
    readonly g: Game,
    opts: SlotOptions,
  ) {
    this.id = opts.id ?? g.newId();
    this.name = opts.name ?? '';
    this.input = opts.input;
    this.audio = opts.audio;
    this.player = new Player(g.newId());
    // with no 3D view (the game server) the camera sees a cone along where the player looks
    this.camera.projector = viewCone(() => {
      const f = this.focus();
      return { x: f.x, y: f.y, yaw: this.player.lookYaw };
    });
    this.views = new Views(this.input.touch ? 'touch' : 'computer');
    this.messages = new Messages(this);
    this.gps = new Gps(this);
    this.life = new PlayerLife(this);
    this.income = new Income(this);
    this.vehicleUse = new VehicleUse(this);
    this.indoors = new Indoors(this);
    this.garage = new Garage(this);
    this.home = new Home(this);
    this.interaction = new Interaction(this);
    this.line = new Line(this);
    this.controls = new PlayerControls(this);
    this.touchControls = new TouchControls(this);
    this.session = new Session(this);
    this.presentation = new Presentation(this);
    this.radio = new CarRadio(this);
    this.policeRadio = new PoliceRadio(this);
    this.photo = new PhotoMode(this);
    this.sightseeing = new Sightseeing(this);
    this.sightHint = new SightHint(this);
    this.hints = new Hints(this);
    this.story = new StoryHost(this);
    this.wanted = new WantedSystem(this);
    this.quests = new QuestSystem(this.story, g.story);
    this.dialog = new DialogSystem(this.story, allDialogs());
    this.encounters = new Encounters(this);
    this.daily = new DailyPaper(this);
    this.districtNotice = new DistrictNotice(this);
    this.tally = new Tally(this);
    this.achievements = new Achievements(this);
    this.page = new PausePage(this);
    this.album = new AlbumBook(this);
    this.profile = new Profile(this);
    this.whereabouts = new Whereabouts(this);
    this.inventory = new Inventory(this);
    this.wardrobe = new Wardrobe(this, this.inventory);
    this.arsenal = new Arsenal(this);
    this.eating = new Eating(this);
  }

  /** Paused, looking at the map or taking a picture: this player is out of the action. */
  get halted(): boolean {
    return this.state === 'paused' || this.mapOpen || this.photo.open;
  }

  // ============================================================== lifecycle
  /** Put this player at the start, fresh: a new hero, nothing chasing them, their own car parked. */
  reset(): void {
    const g = this.g;
    if (this.quests.active) this.quests.fail('');
    this.release();
    this.encounters.reset();
    this.daily.reset();
    this.districtNotice.reset();
    this.wanted.clear();
    this.messages.clear();
    this.gps.clear();
    this.life.reset();
    this.income.reset();
    this.garage.reset();
    this.home.reset();
    this.whereabouts.reset();
    this.arsenal.reset();
    this.eating.reset();
    this.interaction.reset();
    this.line.reset();
    this.intel = [];

    const p = (this.player = new Player(g.newId()));
    const start = g.world.resolveAnchor(WORLD_CONFIG.playerStart);
    p.place(start.x, start.y, start.angle);
    p.lookYaw = start.angle;
    p.lookPitch = 0;
    p.aimX = start.x + Math.cos(start.angle) * 50;
    p.aimY = start.y + Math.sin(start.angle) * 50;
    p.cash = WORLD_CONFIG.startingCash;
    this.displayCash = p.cash;
    this.ui.mapCx = p.x;
    this.ui.mapCy = p.y;
    this.vehicleUse.parkHomeCar();
    if (WORLD_CONFIG.starterVehicle.startInside && this.vehicleUse.homeCar) this.vehicleUse.enter(this.vehicleUse.homeCar);
    this.vehicleUse.besideCar = null;
    this.vehicleUse.parkBesideCar();
  }

  /**
   * Let go of what is this player's in the world: the car they drive stops being driven,
   * their own cars and their quest's people and things go, the units after them drive off.
   */
  release(): void {
    const g = this.g;
    const v = this.player.vehicle;
    if (v && v.driverSlot === this.id) {
      v.driver = 'none';
      v.driverSlot = 0;
      if (v.hose) v.hose.on = false;
      this.player.vehicle = null;
    }
    for (const o of g.vehicles) {
      if (!ownedBy(o, this)) continue;
      letGo(o);
      if (o.brain?.kind === 'pursuit') o.brain.state = o.brain.state === 'deployed' ? 'deployed' : 'leaving';
      else if (o.driver !== 'player') o.alive = false;
      o.persistent = false;
    }
    for (const n of g.npcs) {
      if (n.hails === this.id) n.hails = 0;
      if (!ownedBy(n, this)) continue;
      letGoPerson(n);
      n.talk = '';
      n.state = 'walk';
    }
    g.pickups = g.pickups.filter((pk) => !ownedBy(pk, this));
  }

  // =================================================================== step
  /** In the world's step, before anything moves: this player's commands become movement. */
  drive(dtFixed: number): void {
    const p = this.player;
    if (this.state === 'playing' && !this.halted) {
      this.tally.add('time', dtFixed);
      this.dialog.update(dtFixed);
      this.controls.drive();
    } else {
      // out of the action (the menu; paused, on the map or taking a picture in a shared world): the hero stands, the car brakes to a stop
      p.moveX = p.moveY = 0;
      p.wantFire = p.wantRise = false;
      const v = this.driving;
      if (v) {
        v.input.throttle = v.input.steer = v.input.pitch = 0;
        v.input.brake = 1;
        if (v.hose) v.hose.on = false;
      }
    }
  }

  /** The hero moves (a driver sits in their car). */
  move(dt: number): void {
    const p = this.player;
    p.update(dt);
    if (p.vehicle) {
      p.x = p.vehicle.x;
      p.y = p.vehicle.y;
      p.angle = p.vehicle.angle;
    }
  }

  /** After the physics: the driver goes where their car went. */
  follow(): void {
    const p = this.player;
    if (p.vehicle) {
      p.x = p.vehicle.x;
      p.y = p.vehicle.y;
    }
    this.vehicleUse.update();
    this.garage.update();
  }

  /**
   * This player's side of the world's step: police, quests, jobs, pickups, GPS, life, money,
   * saving. In a shared world it runs while they are paused too: the world does not wait.
   */
  update(dt: number, dtFixed: number): void {
    if (this.state === 'menu') return;
    this.wanted.update(dt);
    this.quests.update(dt);
    this.encounters.update(dt);
    this.daily.update(dt);
    this.districtNotice.update(dt);
    this.eating.update(dt);
    this.arsenal.update(dt);
    this.interaction.collectPickups();
    this.line.update(dt);
    this.interaction.updatePrompt();
    this.interaction.updatePhones();
    this.gps.update(dt);
    this.life.update(dtFixed);
    this.income.update(dtFixed);
    this.home.update();
    this.session.update(dtFixed);
    this.tally.update(dt);
    this.sightseeing.update();
    this.achievements.update(dt);
  }

  /** What this player hears and sees of the step: messages, camera shake, the sound mix, the cash counter. */
  present(dtFixed: number): void {
    this.messages.update();
    this.line.present(dtFixed);
    this.presentation.update(dtFixed);
    const p = this.player;
    this.displayCash += (p.cash - this.displayCash) * 0.14;
    if (Math.abs(p.cash - this.displayCash) < 0.6) this.displayCash = p.cash;
  }

  // ================================================================ helpers
  /** The car this player drives: null on foot, and when they ride in someone else's. */
  get driving(): Vehicle | null {
    const v = this.player.vehicle;
    return v && v.driverSlot === this.id ? v : null;
  }

  /** The player's body: the vehicle being driven, or the player on foot. */
  focus(): Vec2 {
    return this.player.vehicle ?? this.player;
  }

  /** Where the police, crews and this player's camera aim. */
  playerTarget(): PlayerTarget {
    const b = this.player.vehicle ?? this.player;
    const t = this.target;
    t.x = b.x;
    t.y = b.y;
    t.vx = b.vx;
    t.vy = b.vy;
    t.inVehicle = this.player.vehicle !== null;
    t.level = b.level;
    return t;
  }

  /** `quiet`: no popup over the player (money that trickles in by itself). */
  addCash(amount: number, x?: number, y?: number, quiet = false): void {
    if (amount === 0) return;
    const p = this.player;
    p.cash = Math.max(0, p.cash + amount);
    if (amount > 0) this.tally.add('cash', amount);
    const f = this.focus();
    if (!quiet) this.g.fx.popup((amount > 0 ? '+$' : '-$') + Math.abs(amount), x ?? f.x, (y ?? f.y) - 18, amount > 0 ? '#7ee081' : '#ff4d5e', 15);
    this.bus.emit('CASH_CHANGED', { cash: p.cash, delta: amount });
  }

  reportCrime(crime: string, x: number, y: number): void {
    if (this.state === 'playing') this.wanted.report(crime, x, y);
  }
}
