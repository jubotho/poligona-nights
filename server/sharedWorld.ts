/**
 * The shared world: one `Game` for everyone who plays together (never rooms), run by the
 * game server at 60 Hz. A browser opens `/ws`, joins with a name and its save, gets a
 * `Seat` (a slot in the game), sends commands and is sent snapshots of the world around
 * it (`src/net/`). The world stands still while nobody plays.
 */
import type { WebSocket } from 'ws';
import { NET } from '../src/data/net';
import { SIGHTS } from '../src/data/sightsData';
import type { SightsTold } from '../src/world/Sights';
import { Game } from '../src/Game';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import type { WorldNews } from '../src/net/snapshot';
import { SoundCues } from '../src/net/SoundCues';
import { WorldMap } from '../src/world/WorldMap';
import { Collector } from './collector';
import { readMap } from './mapFiles';
import { Metrics, watchGame } from './metrics';
import { Pace, STEP, TICK_BUDGET_MS } from './pace';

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
  private lastPing = 0;
  private lastError = 0;
  /** The full collection of memory, kept for when nobody plays. */
  private readonly collector = new Collector();
  /** What the world costs and how it keeps its pace (the server's log, `/health`). */
  readonly metrics: Metrics;
  /** How many sights there are, for every page (`WorldTold.sights`). */
  private readonly told: SightsTold;

  constructor(
    world: WorldMap,
    seed: number,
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
    this.game.bus.on('EXPLOSION', (e) => this.news.booms.push([Math.round(e.x), Math.round(e.y), Math.round(e.radius)]));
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
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const c of this.clients) c.ws.close(1001);
  }

  /** A browser opened `/ws`. */
  connect(ws: WebSocket): void {
    if (this.clients.size >= NET.maxPlayers * 2 + 8) {
      ws.close(1013);
      return;
    }
    const now = performance.now();
    const c: Client = { ws, seat: new Seat(), lastHeard: now, born: now, lastMsg: now, tokens: BURST, pinged: 0, rtt: -1, backlog: 0 };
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
        const taken = new Set(this.game.slots.map((s) => s.name.toLowerCase()));
        const r = c.seat.receive(this.game, msg, taken);
        if (r === 'joined' && c.seat.slot) {
          this.send(c, { t: 'welcome', you: c.seat.slot.id, name: c.seat.slot.name, map: this.mapId, build: __BUILD__, told: { payphones: this.game.payphones, rooms: this.game.rooms.told(), sights: this.told } });
          console.log(`joined: ${c.seat.slot.name} (${this.players} playing)`);
        } else if (r === 'refused' || r === 'name') {
          this.send(c, { t: 'refused', reason: r === 'name' ? 'name' : 'full' });
          ws.close(1000);
        }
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

  private drop(c: Client): void {
    if (!this.clients.delete(c)) return;
    const name = c.seat.slot?.name;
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
