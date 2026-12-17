/**
 * The shared world: one `Game` for everyone who plays together (never rooms), run by the
 * game server at 60 Hz. A browser opens `/ws`, joins with a name and its save, gets a
 * `Seat` (a slot in the game), sends commands and is sent snapshots of the world around
 * it (`src/net/`). The world stands still while nobody plays.
 */
import type { WebSocket } from 'ws';
import { NET } from '../src/data/net';
import { Game } from '../src/Game';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import type { WorldNews } from '../src/net/snapshot';
import { SoundCues } from '../src/net/SoundCues';
import { WorldMap } from '../src/world/WorldMap';
import { readMap } from './mapFiles';

const STEP = 1 / 60;
const MAX_STEPS = 5;

/**
 * The world the browsers load: the baked map (`npm run bake-map`), all of it. The tree
 * crowns and street lamps stay out: only a view asks for them.
 */
export function loadWorld(mapDir: string): WorldMap {
  const map = readMap(mapDir, { noView: true });
  if (!map) throw new Error(`no baked map in ${mapDir} (npm run bake-map)`);
  const world = WorldMap.fromData(map.data, 'baked');
  // what a world builds the first time it is asked, built now: not in the first player's first steps
  world.nav.warm();
  world.pedNav.warm();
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
  private acc = 0;
  private last = performance.now();
  private steps = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastPing = 0;
  private lastError = 0;

  constructor(
    world: WorldMap,
    seed: number,
    /** The id of the baked map this world is on: a browser must hold the same one. */
    private readonly mapId = '',
  ) {
    this.game = new Game(world, this.street, seed);
    this.game.shared = true;
    this.game.resetWorld();
    this.game.bus.on('EXPLOSION', (e) => this.news.booms.push([Math.round(e.x), Math.round(e.y), Math.round(e.radius)]));
    this.game.fx.onPopup = (p) => this.news.pops.push([p.text, Math.round(p.x), Math.round(p.y), p.color, p.size]);
  }

  get players(): number {
    return this.game.slots.length;
  }

  start(): void {
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), 1000 / 120);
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
    const c: Client = { ws, seat: new Seat(), lastHeard: now, born: now, lastMsg: now, tokens: BURST };
    this.clients.add(c);
    ws.on('pong', () => (c.lastHeard = performance.now()));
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
          this.send(c, { t: 'welcome', you: c.seat.slot.id, name: c.seat.slot.name, map: this.mapId, told: { payphones: this.game.payphones, rooms: this.game.rooms.told() } });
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

  private send(c: Client, msg: ServerMsg): void {
    if (c.ws.readyState !== c.ws.OPEN) return;
    // snapshots only tell what changed: one that cannot be sent would leave the browser wrong for good
    if (c.ws.bufferedAmount > BACKLOG) {
      c.ws.terminate();
      return;
    }
    c.ws.send(JSON.stringify(msg));
  }

  private tick(): void {
    const now = performance.now();
    const real = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    for (const c of this.clients) {
      if (now - c.lastHeard > NET.idleTimeout * 1000 || (!c.seat.slot && now - c.born > JOIN_WITHIN * 1000)) c.ws.terminate();
    }
    if (now - this.lastPing > PING_EVERY * 1000) {
      this.lastPing = now;
      for (const c of this.clients) if (c.ws.readyState === c.ws.OPEN) c.ws.ping();
    }
    if (this.players === 0) {
      this.acc = 0;
      return;
    }
    this.acc += real;
    let n = 0;
    const every = Math.max(1, Math.round(60 / NET.snapshotHz));
    while (this.acc >= STEP && n < MAX_STEPS) {
      this.acc -= STEP;
      n++;
      try {
        for (const c of this.clients) c.seat.beforeStep();
        this.game.uiTime += STEP;
        this.game.step(STEP);
        for (const c of this.clients) c.seat.afterStep();
        if (++this.steps % every === 0) this.broadcast();
      } catch (err) {
        // a bug must not stop the world for everyone: tell it (now and then) and go on
        if (now - this.lastError > 10000) console.error('a step of the shared world failed:', err);
        this.lastError = now;
      }
    }
    if (n === MAX_STEPS) this.acc = 0;
  }

  private broadcast(): void {
    this.news.cues = this.street.take();
    for (const c of this.clients) {
      const snap = c.seat.snapshot(this.game, this.news);
      if (snap) this.send(c, snap);
    }
    this.news = { cues: [], booms: [], pops: [] };
  }
}
