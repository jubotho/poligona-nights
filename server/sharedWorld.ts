/**
 * The shared world: one `Game` for everyone who plays together (never rooms), run by the
 * game server at 60 Hz. A browser opens `/ws`, joins with a name and its PIN (the server
 * remembers its players and their progress: `server/players.ts`), gets a `Seat` (a slot in
 * the game), sends commands and is sent snapshots of the world around it (`src/net/`). The
 * world stands still while nobody plays.
 */
import type { WebSocket } from 'ws';
import { SAVE_VERSION } from '../src/core/SaveSystem';
import { NET, PLAYERS } from '../src/data/net';
import { SIGHTS } from '../src/data/sightsData';
import { TEXT } from '../src/data/text';
import type { SightsTold } from '../src/world/Sights';
import { Game } from '../src/Game';
import type { WorldTold } from '../src/Game';
import type { ClientMsg, Refusal, ServerMsg } from '../src/net/protocol';
import { nameKey } from '../src/net/names';
import { Seat, cleanName } from '../src/net/Seat';
import type { WorldNews } from '../src/net/snapshot';
import { SoundCues } from '../src/net/SoundCues';
import { WorldMap } from '../src/world/WorldMap';
import { Collector } from './collector';
import { readMap } from './mapFiles';
import { Metrics, watchGame } from './metrics';
import { Pace, STEP, TICK_BUDGET_MS } from './pace';
import { Guesses } from './guesses';
import { NewGuests } from './newGuests';
import type { Players } from './players';
import type { Slot } from '../src/game/Slot';

/** The world's timer: twice a step, so a step is never late by more than half of one. */
const TICK_MS = 1000 / 120;

/**
 * The world the browsers load: the baked map (`npm run bake-map`), all of it. The street
 * lamps stay out (only a view asks for them); the tree crowns come packed
 * (`world/CrownField.ts`): jobs keep their people out from under them.
 */
export function loadWorld(mapDir: string): WorldMap {
  const map = readMap(mapDir, { noView: true });
  if (!map) throw new Error(`no baked map in ${mapDir} (npm run bake-map)`);
  const world = WorldMap.fromData(map.data, 'baked');
  // what a world builds the first time it is asked, built now: not in the first player's first steps
  world.warm();
  return world;
}

interface Client {
  ws: WebSocket;
  seat: Seat;
  lastHeard: number;
  born: number;
  lastMsg: number;
  /** Messages it may still send (a bucket refilled `RATE` a second, up to `BURST`). */
  tokens: number;
  /** When the last ping left, the round trip of the last one answered (ms, -1: none yet), the most left unsent (bytes). */
  pinged: number;
  rtt: number;
  backlog: number;
  /** Its join is with the store of players: nothing more is taken until it is answered. */
  asking: boolean;
  /** When what its player has was last given to the store, and what of it is worth writing at once (`mark`). */
  keptAt: number;
  mark: string;
  /** Where it comes from, as the CDN tells (`viewerOf`): wrong passwords slow it down (`Guesses`). */
  address: string;
}

/** A browser sends about one message a frame: more than this is dropped. */
const RATE = 120;
const BURST = 240;
/** Seconds a line may stay open without joining. */
const JOIN_WITHIN = 15;
/** Snapshots piling up unsent past this (bytes): the line is too slow to follow the world. */
const BACKLOG = 2 * 1024 * 1024;
/** How often the server asks every line whether it is still there (a hidden page still answers). */
const PING_EVERY = 5;
/** A line quiet this long (ms) may be taken over by its player's device on a new one. */
const QUIET_MS = 1500;

/** What of a player's progress is written at once when it changes: an achievement, a mission, a car got or lost, money into or out of their safe. */
function markOf(s: Slot): string {
  return `${s.achievements.earned}|${s.quests.completed.size}|${s.garage.roster()}|${s.title}|${s.home.safe}`;
}

export class SharedWorld {
  readonly game: Game;
  /** Sounds of the street (crashes, blasts, doors, horns), sent to everyone with their place. */
  private readonly street = new SoundCues();
  private readonly clients = new Set<Client>();
  private news: WorldNews = { cues: [], booms: [], pops: [] };
  private readonly pace = new Pace();
  private last = performance.now();
  private steps = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private keeper: ReturnType<typeof setInterval> | null = null;
  /** Stopping: no one more is let in. */
  private stopped = false;
  private lastPing = 0;
  private lastError = 0;
  /** The full collection of memory, kept for when nobody plays. */
  private readonly collector = new Collector();
  /** What the world costs and how it keeps its pace (the server's log, `/health`). */
  readonly metrics: Metrics;
  /** How many sights there are, for every page (`WorldTold.sights`). */
  private readonly told: SightsTold;
  /** Wrong passwords, by the address they came from. */
  private readonly guesses = new Guesses();
  /** New guests, by the address they came from (`PLAYERS.guest.perAddress`). */
  private readonly newGuests = new NewGuests();

  constructor(
    world: WorldMap,
    seed: number,
    /** The players the server remembers, and their progress. */
    readonly known: Players,
    /** The id of the baked map this world is on: a browser must hold the same one. */
    private readonly mapId = '',
  ) {
    this.game = new Game(world, this.street, seed);
    this.game.shared = true;
    this.game.resetWorld();
    this.game.places.warm();
    // the sights a player can find, and what each neighbourhood holds: over the whole map, before anyone plays
    this.game.sights.load(SIGHTS, world.roads);
    this.told = this.game.sights.tell();
    this.game.achievements.warm();
    this.game.bus.on('EXPLOSION', (e) => this.news.booms.push([Math.round(e.x), Math.round(e.y), Math.round(e.radius), e.level]));
    this.game.fx.onPopup = (p) => this.news.pops.push([p.text, Math.round(p.x), Math.round(p.y), p.color, p.size]);
    this.metrics = new Metrics(this.game, watchGame(this.game));
  }

  get players(): number {
    return this.game.slots.length;
  }

  start(): void {
    // the garbage of loading the map and making the world: gone before anyone plays
    this.collector.now('the world is ready');
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    // what everyone playing has, written now and then (one player a second, so it never piles
    // into one moment), and at once after what matters: between two steps, never in one
    this.keeper = setInterval(() => this.keepSome(), 1000);
  }

  private keepSome(): void {
    const now = performance.now();
    let due: Client | null = null;
    for (const c of this.clients) {
      const s = c.seat.slot;
      if (!s) continue;
      if (markOf(s) !== c.mark) this.keep(c);
      else if (now - c.keptAt > PLAYERS.keepEvery * 1000 && (!due || c.keptAt < due.keptAt)) due = c;
    }
    if (due) this.keep(due);
  }

  /** The world stops (the server is stopping): what everyone has is written first (then `known.flush`). */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.keeper) clearInterval(this.keeper);
    this.timer = this.keeper = null;
    for (const c of this.clients) {
      this.keep(c);
      c.ws.close(1001);
    }
  }

  /** A browser opened `/ws`. */
  connect(ws: WebSocket, address = ''): void {
    if (this.clients.size >= NET.maxPlayers * 2 + 8) {
      ws.close(1013);
      return;
    }
    const now = performance.now();
    const c: Client = { ws, seat: new Seat(), lastHeard: now, born: now, lastMsg: now, tokens: BURST, pinged: 0, rtt: -1, backlog: 0, asking: false, keptAt: now, mark: '', address };
    this.clients.add(c);
    ws.on('pong', () => {
      c.lastHeard = performance.now();
      if (c.pinged) c.rtt = c.lastHeard - c.pinged;
    });
    ws.on('message', (data, binary) => {
      if (binary) return;
      const at = performance.now();
      c.tokens = Math.min(BURST, c.tokens + ((at - c.lastMsg) / 1000) * RATE) - 1;
      c.lastHeard = c.lastMsg = at;
      if (c.tokens < 0) return;
      try {
        const msg = JSON.parse(String(data)) as ClientMsg;
        if (msg && typeof msg === 'object' && msg.t === 'join') this.join(c, msg);
        else c.seat.receive(this.game, msg);
      } catch (err) {
        // a message the world could not take: that line goes, the world stays
        console.error('dropping a line after a bad message:', err);
        ws.terminate();
        this.drop(c);
      }
    });
    ws.on('close', () => this.drop(c));
    ws.on('error', () => this.drop(c));
  }

  /**
   * A browser asks in, as a new player (НОВ ИГРАЧ) or under its name (ВХОД), with the
   * password or the key of a device the name knows: they go to the store of players (off the
   * world's steps), and the answer lets it in with the progress kept there, or says why not.
   * A wrong password at ВХОД slows down the address it came from (`Guesses`), never the name.
   * A guest (ИГРАЙ КАТО ГОСТ) brings no name but the one the server gave this device, if any:
   * back in as it, else in as a new one, so many a while from one address only (`NewGuests`).
   */
  private join(c: Client, msg: Extract<ClientMsg, { t: 'join' }>): void {
    if (c.seat.slot || c.asking) return;
    // a page from before passwords (loaded before a deploy): told the build only, so that it loads the newest page
    const guest = msg.guest === true;
    if (msg.pin !== undefined || (!guest && msg.password === undefined && msg.device === undefined)) {
      this.send(c, { t: 'welcome', you: 0, name: '', map: this.mapId, build: __BUILD__, told: this.welcomeTold() });
      c.ws.close(1000);
      return;
    }
    if (this.stopped) return this.refuse(c, 'down');
    const name = cleanName(msg.name);
    if (!name && !guest) return this.refuse(c, 'name');
    if (this.game.slots.length >= NET.maxPlayers) return this.refuse(c, 'full');
    const make = !guest && msg.make === true;
    const password = typeof msg.password === 'string' ? msg.password.slice(0, 64) : undefined;
    const device = typeof msg.device === 'string' ? msg.device.slice(0, 64) : '';
    // a guest that may turn out new (no name, or its device forgotten) is held for its address
    // now, before the store is asked: many lines from one address at once are each counted
    let held = false,
      guestWait = 0;
    if (guest) {
      if (password !== undefined) return this.refuse(c, 'name');
      guestWait = this.newGuests.wait(c.address);
      if (guestWait > 0 && !(name && device)) return this.refuse(c, 'slow', { wait: guestWait });
      if (guestWait === 0) {
        this.newGuests.add(c.address);
        held = true;
      }
    }
    if (make && password === undefined) return this.refuse(c, 'weak');
    // in play now: only a device it was let in on before may take it over (its line went quiet: a phone's network changed)
    if (!make && this.lineOf(name) && !device) return this.refuse(c, 'here');
    // only a password checked against a name slows anyone down: ВХОД's (НОВ ИГРАЧ checks none)
    if (password !== undefined && !make) {
      const wait = this.guesses.wait(c.address);
      if (wait > 0) return this.refuse(c, 'slow', { wait });
      this.guesses.begin(c.address);
    }
    c.asking = true;
    const tried = (wrong: boolean): void => {
      if (password !== undefined && !make) this.guesses.tried(c.address, wrong);
    };
    this.known.open(name, { make, password, device, ...(guest ? { guest, mayMake: held } : {}) }).then(
      (r) => {
        c.asking = false;
        if (held && !(r.ok && r.guest && r.fresh)) this.newGuests.release(c.address);
        if (!r.ok && r.reason === 'slow') return this.refuse(c, 'slow', { wait: guestWait });
        tried(!r.ok && r.reason === 'password');
        if (!this.clients.has(c)) return;
        if (this.stopped) return this.refuse(c, 'down');
        if (!r.ok) {
          if (r.reason === 'password') console.log(`refused: a wrong password for "${name}"`);
          return this.refuse(c, r.reason);
        }
        try {
          let save = r.save;
          const old = this.lineOf(r.name);
          if (old) {
            if (!r.known || !old.seat.slot || performance.now() - old.lastHeard < QUIET_MS) return this.refuse(c, 'here');
            // the same device again on a new line: the old one goes, and what its player has comes over
            save = { ...old.seat.slot.session.data(), version: SAVE_VERSION, savedAt: Date.now() };
            console.log(`${r.name} came back on a new line: the old one is closed`);
            old.ws.terminate();
            this.drop(old);
          }
          if (this.game.slots.length >= NET.maxPlayers) return this.refuse(c, 'full');
          c.seat.join(this.game, r.name, save, msg.touch === true, new Set());
          const s = c.seat.slot;
          if (!s) return this.refuse(c, 'name');
          s.daily.enter(msg.back === true);
          c.keptAt = performance.now();
          c.mark = markOf(s);
          if (r.fresh && r.guest) s.messages.showBanner(TEXT.net.guestTitle, TEXT.net.guestFresh(s.name, PLAYERS.guest.days), '#28e0ff', 7);
          else if (r.fresh) s.messages.showBanner(TEXT.net.freshTitle, TEXT.net.fresh(s.name), '#28e0ff', 7);
          this.send(c, {
            t: 'welcome', you: s.id, name: s.name, map: this.mapId, build: __BUILD__, told: this.welcomeTold(), device: r.device,
            ...(r.fresh ? { fresh: true } : {}), ...(r.guest ? { guest: true } : {}),
          });
          console.log(`joined: ${s.name}${r.fresh ? ' (new)' : ''}${r.guest ? ' (guest)' : ''} (${this.players} playing)`);
        } catch (err) {
          // a player who cannot be let in: their line goes, the world stays
          console.error(`could not let "${r.name}" in:`, err);
          this.refuse(c, 'down');
        }
      },
      (err: unknown) => {
        c.asking = false;
        if (held) this.newGuests.release(c.address);
        tried(false);
        console.error(`players: could not let "${name}" in:`, err);
        if (this.clients.has(c)) this.refuse(c, 'down');
      },
    );
  }

  private welcomeTold(): WorldTold {
    return { booths: this.game.booths, story: this.game.story.map((q) => q.id), rooms: this.game.rooms.told(), sights: this.told };
  }

  private refuse(c: Client, reason: Refusal, more: { wait?: number } = {}): void {
    this.send(c, { t: 'refused', reason, ...more });
    c.ws.close(1000);
  }

  /** The line someone plays on under this name now. */
  private lineOf(name: string): Client | null {
    const key = nameKey(name);
    for (const c of this.clients) if (c.seat.slot && nameKey(c.seat.slot.name) === key) return c;
    return null;
  }

  /** What the player on this line has, to the store of players (only what changed is written). */
  private keep(c: Client): void {
    const s = c.seat.slot;
    if (!s) return;
    c.keptAt = performance.now();
    c.mark = markOf(s);
    this.known.keep(s.name, s.session.data());
  }

  private drop(c: Client): void {
    if (!this.clients.delete(c)) return;
    const name = c.seat.slot?.name;
    this.keep(c);
    if (name) this.known.gone(name);
    c.seat.leave(this.game);
    if (name) console.log(`left: ${name} (${this.players} playing)`);
  }

  /** Sends `msg`; how long it was (0: not sent). */
  private send(c: Client, msg: ServerMsg): number {
    if (c.ws.readyState !== c.ws.OPEN) return 0;
    // snapshots only tell what changed: one that cannot be sent would leave the browser wrong for good
    if (c.ws.bufferedAmount > BACKLOG) {
      console.log(`a line too slow to follow the world is closed: ${c.seat.slot?.name ?? '(not joined)'}`);
      c.ws.terminate();
      return 0;
    }
    if (c.ws.bufferedAmount > c.backlog) c.backlog = c.ws.bufferedAmount;
    const text = JSON.stringify(msg);
    c.ws.send(text);
    return text.length;
  }

  private tick(): void {
    const now = performance.now();
    const real = (now - this.last) / 1000;
    this.metrics.tick(now - this.last - TICK_MS);
    this.last = now;
    for (const c of this.clients) {
      if (now - c.lastHeard > NET.idleTimeout * 1000 || (!c.seat.slot && now - c.born > JOIN_WITHIN * 1000)) c.ws.terminate();
    }
    if (now - this.lastPing > PING_EVERY * 1000) {
      this.lastPing = now;
      for (const c of this.clients) {
        if (c.ws.readyState !== c.ws.OPEN) continue;
        c.pinged = now;
        c.ws.ping();
      }
    }
    this.metrics.report(() =>
      [...this.clients].filter((c) => c.seat.slot).map((c) => {
        const r = { name: c.seat.slot!.name, rtt: c.rtt, backlog: c.backlog, stats: c.seat.takeStats() };
        c.backlog = 0;
        return r;
      }),
    );
    this.collector.tick(this.players, now);
    if (this.players === 0) {
      this.pace.reset();
      return;
    }
    this.pace.add(real);
    const every = Math.max(1, Math.round(60 / NET.snapshotHz));
    let tell = false;
    while (this.pace.next()) {
      try {
        const at = performance.now();
        for (const c of this.clients) c.seat.beforeStep();
        this.game.uiTime += STEP;
        this.game.step(STEP);
        for (const c of this.clients) c.seat.afterStep();
        this.metrics.step(performance.now() - at);
        if (++this.steps % every === 0) tell = true;
      } catch (err) {
        // a bug must not stop the world for everyone: tell it (now and then) and go on
        if (now - this.lastError > 10000) console.error('a step of the shared world failed:', err);
        this.lastError = now;
      }
      // making up for a stall: not so long at a stretch that the lines go unheard
      if (performance.now() - now > TICK_BUDGET_MS) break;
    }
    const lost = this.pace.settle();
    if (lost) this.metrics.lost(lost);
    // once a tick, however many steps it made up: a browser goes by the newest snapshot only
    if (tell) this.broadcast();
  }

  private broadcast(): void {
    this.news.cues = this.street.take();
    const at = performance.now();
    let n = 0,
      bytes = 0;
    for (const c of this.clients) {
      const snap = c.seat.snapshot(this.game, this.news);
      if (!snap) continue;
      n++;
      bytes += this.send(c, snap);
    }
    this.metrics.snapshots(n, performance.now() - at, bytes);
    this.news = { cues: [], booms: [], pops: [] };
  }
}
