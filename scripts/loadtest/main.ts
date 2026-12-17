/**
 * How heavy is the shared world? Steps the game server's own simulation (a `Game` and a
 * `Seat` a player, no sockets) with players who drive about, and times every step, its
 * parts and the snapshots, against the 16.7 ms a step may take.
 *
 *   npm run loadtest -- [--map DIR] [--players N] [--seconds S] [--spread METRES] [--waypoints]
 *
 * --map        the baked map to play on: public/map (the district); the city is
 *              scripts/.cache/map-baked/sofia
 * --players    how many play (6)
 * --seconds    how long, in the world's time (60)
 * --spread     players start this far from the start, in all directions (0: all together)
 * --waypoints  each player sets a GPS waypoint far away now and then
 * --slow       a step longer than this many ms is told, with its parts (30)
 * --routes     instead: what a route costs by how far it leads, from the start
 * --garbage F   write to F where the memory came from that outlived the young generation
 *              during the run and so waits for a full collection (a heap sampling profile
 *              that keeps what full collections freed: open it in the browser's dev tools)
 */
import { writeFileSync } from 'node:fs';
import { Session } from 'node:inspector';
import { resolve } from 'node:path';
import { M } from '../../src/core/math';
import type { Action } from '../../src/core/InputManager';
import { WORLD_CONFIG } from '../../src/data/world';
import { Game } from '../../src/Game';
import { Seat } from '../../src/net/Seat';
import { SoundCues } from '../../src/net/SoundCues';
import { WorldMap } from '../../src/world/WorldMap';
import { readMap } from '../../server/mapFiles';
import { watchGame } from '../../server/metrics';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}
const STEP = 1 / 60;
const players = Number(arg('players', '6'));
const seconds = Number(arg('seconds', '60'));
const spread = Number(arg('spread', '0')) * M;
const waypoints = process.argv.includes('--waypoints');
const slowMs = Number(arg('slow', '30'));
const dir = resolve(arg('map', 'public/map'));

let t0 = performance.now();
const map = readMap(dir, { noView: true });
if (!map) throw new Error(`no baked map in ${dir}`);
const world = WorldMap.fromData(map.data, 'baked');
// as the game server does before anyone plays (`loadWorld`, `SharedWorld`)
world.warm();
console.log(`map ${map.index.id}: read in ${Math.round(performance.now() - t0)} ms, heap ${Math.round(process.memoryUsage().heapUsed / 1e6)} MB`);

const g = new Game(world, new SoundCues(), 12345);
g.shared = true;
g.resetWorld();
g.places.warm();

if (process.argv.includes('--routes')) {
  const from = world.resolveAnchor(WORLD_CONFIG.playerStart);
  const a = world.nav.nearestCore(from.x, from.y, 500 * M)!;
  const time = (path: { edges: { to: unknown; length: number; road: { speed: number } }[] }[]): number => {
    let t = 0;
    for (let i = 0; i + 1 < path.length; i++) {
      const e = path[i]!.edges.filter((o) => o.to === path[i + 1]).sort((x, y) => x.length / x.road.speed - y.length / y.road.speed)[0]!;
      t += e.length / e.road.speed;
    }
    return t;
  };
  for (const weight of [1, 1.5, 2, 2.5, 3]) {
    console.log(`heuristic x${weight}`);
    for (const km of [0.5, 1, 2, 4, 8, 12]) {
      const ms: number[] = [];
      let found = 0,
        hops = 0,
        expanded = 0,
        worse = 0;
      for (let i = 0; i < 16; i++) {
        const b = world.nav.nearestCore(a.x + Math.cos((i / 16) * Math.PI * 2) * km * 1000 * M, a.y + Math.sin((i / 16) * Math.PI * 2) * km * 1000 * M, 400 * M);
        if (!b) continue;
        const best = world.nav.findPath(a, b, 1e9);
        const at = performance.now();
        const s = world.nav.search(a, b, 1e9, weight);
        s.step(Infinity);
        ms.push(performance.now() - at);
        expanded += s.expanded;
        if (s.path && best) {
          found++;
          hops += s.path.length;
          worse = Math.max(worse, time(s.path) / time(best));
        }
      }
      ms.sort((x, y) => x - y);
      console.log(`  ${km} km: ${found}/${ms.length} found, ${Math.round(hops / Math.max(1, found))} nodes, ${Math.round(expanded / Math.max(1, ms.length))} visited; mean ${(ms.reduce((x, y) => x + y, 0) / Math.max(1, ms.length)).toFixed(1)} ms, worst ${(ms[ms.length - 1] ?? 0).toFixed(1)} ms; at worst ${((worse - 1) * 100).toFixed(1)}% slower than the best way`);
    }
  }
  process.exit(0);
}

/** Time spent in each part, per step (the parts the server's own log tells of). */
const watch = watchGame(g);
const parts = new Map<string, number[]>();
let cur: Map<string, number> = new Map();

let rnd = 987654321;
const rand = (): number => ((rnd = (rnd * 1664525 + 1013904223) >>> 0) / 2 ** 32);

const seats: Seat[] = [];
for (let i = 0; i < players; i++) {
  const seat = new Seat();
  seat.receive(g, { t: 'join', name: `bot ${i + 1}`, save: null, touch: false }, new Set(g.slots.map((s) => s.name.toLowerCase())));
  const s = seat.slot!;
  if (spread > 0 && i > 0) {
    const a = (i / players) * Math.PI * 2;
    const node = world.nav.nearestCore(s.player.x + Math.cos(a) * spread, s.player.y + Math.sin(a) * spread, spread);
    const v = s.player.vehicle;
    if (node && v) {
      v.place(node.x, node.y, a);
      s.player.place(node.x, node.y, a);
    }
  }
  seats.push(seat);
}
g.rebuildGrids();

// what is allocated from here on and lives long enough to reach the old generation
const garbage = process.argv.includes('--garbage') ? new Session() : null;
if (garbage) {
  garbage.connect();
  garbage.post('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: false });
}

const stepMs: number[] = [];
const snapMs: number[] = [];
let snapBytes = 0,
  snaps = 0;
const news = { cues: [], booms: [], pops: [] };
const keys: Action[][] = seats.map(() => ['up']);
const total = Math.round(seconds * 60);
t0 = performance.now();
for (let i = 0; i < total; i++) {
  seats.forEach((seat, k) => {
    // a driver: mostly forward, now and then a turn or the brakes
    if (i % 45 === (k * 7) % 45) {
      const r = rand();
      keys[k] = r < 0.55 ? ['up'] : r < 0.7 ? ['up', 'left'] : r < 0.85 ? ['up', 'right'] : r < 0.93 ? ['down'] : [];
    }
    const intents: [number, { do: 'waypoint'; x: number; y: number; r: number }][] = [];
    if (waypoints && i % 600 === (k * 97) % 600) {
      const p = seat.slot!.player;
      intents.push([i + 1, { do: 'waypoint', x: p.x + (rand() - 0.5) * 8000 * M, y: p.y + (rand() - 0.5) * 8000 * M, r: 0 }]);
    }
    seat.receive(g, { t: 'cmd', seq: i + 1, steps: [{ held: keys[k]!, stick: [0, 0], look: [0, 0, 0, 0] }], intents: intents as never }, new Set());
  });
  watch.take();
  const at = performance.now();
  for (const seat of seats) seat.beforeStep();
  g.uiTime += STEP;
  g.step(STEP);
  for (const seat of seats) seat.afterStep();
  const took = performance.now() - at;
  cur = watch.take();
  stepMs.push(took);
  // a slow step: its parts, and when it ran on the clock a CPU profile keeps (--cpu-prof)
  if (took > slowMs) console.log(`slow step ${i}: ${took.toFixed(0)} ms (${[...cur].filter(([, v]) => v > 1).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}) at ${process.hrtime.bigint() / 1000n - BigInt(Math.round(took * 1000))} us`);
  for (const [k, v] of cur) {
    let list = parts.get(k);
    if (!list) parts.set(k, (list = []));
    list.push(v);
  }
  if (i % 2 === 1) {
    const sat = performance.now();
    for (const seat of seats) {
      const snap = seat.snapshot(g, news);
      if (snap) {
        snapBytes += JSON.stringify(snap).length;
        snaps++;
      }
    }
    snapMs.push(performance.now() - sat);
  }
}
const wall = (performance.now() - t0) / 1000;
if (garbage) {
  garbage.post('HeapProfiler.stopSampling', (_err, res) => writeFileSync(resolve(arg('garbage', 'garbage.heapprofile')), JSON.stringify(res.profile)));
  garbage.disconnect();
}

function line(name: string, list: number[]): string {
  const s = [...list].sort((a, b) => a - b);
  const q = (p: number): string => (s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0).toFixed(2).padStart(8);
  const mean = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length);
  return `${name.padEnd(14)} mean ${mean.toFixed(2).padStart(7)}  p50 ${q(0.5)}  p95 ${q(0.95)}  p99 ${q(0.99)}  max ${q(1)}  ms`;
}
// where everything ended up, as one number: the same seed and commands must give the same world,
// whatever was changed underneath (compare two builds with it)
let sum = 0;
for (const v of g.vehicles) sum = (sum * 31 + Math.round(v.x * 100) + Math.round(v.y * 100) * 7 + Math.round(v.angle * 1e4) * 13 + v.id) % 2147483647;
for (const n of g.npcs) sum = (sum * 31 + Math.round(n.x * 100) + Math.round(n.y * 100) * 7 + n.id) % 2147483647;
for (const s of g.slots) sum = (sum * 31 + Math.round(s.player.x * 100) + Math.round(s.player.y * 100) * 7 + Math.round(s.player.cash)) % 2147483647;
console.log(`the world's checksum: ${sum}`);
console.log(`${players} players, ${seconds} s of the world in ${wall.toFixed(1)} s (${(seconds / wall).toFixed(1)}x real time); ${g.vehicles.length} cars, ${g.npcs.length} people`);
console.log(line('step', stepMs));
for (const [k, v] of [...parts].sort((a, b) => b[1].reduce((x, y) => x + y, 0) - a[1].reduce((x, y) => x + y, 0))) console.log(line('  ' + k, v));
console.log(line('snapshots', snapMs), `(all players, each ${Math.round(snapBytes / Math.max(1, snaps))} bytes of JSON)`);
const slow = stepMs.filter((ms) => ms > 1000 * STEP).length;
console.log(`steps over ${(1000 * STEP).toFixed(1)} ms: ${slow} of ${total}; over 50 ms: ${stepMs.filter((ms) => ms > 50).length}; the worst at steps ${stepMs.map((ms, i) => [ms, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([ms, i]) => `${i}:${ms.toFixed(0)}ms`).join(' ')}`);
