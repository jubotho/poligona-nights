// Players who are not there: opens lines to a game server's shared world, drives about, and
// tells how the world reached them: how evenly the snapshots came, whether the world's
// clock kept pace with the wall's, how long a command waited for its answer.
//
//   npm run bots -- [--url ws://127.0.0.1:8080/ws] [--players 6] [--seconds 60] [--far] [--unpaced]
//
// --far      every player drops a waypoint across the map now and then (a long route to plan)
// --unpaced  the bots step by their own clocks alone, never by the server's word (`net/Pacing.ts`,
//            which `npm run bots` builds for them: a browser's own)
//
// The server's own side of the same minutes is in its log (`world:` lines, server/metrics.ts).
import WebSocket from 'ws';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'ws://127.0.0.1:8080/ws');
const players = Number(arg('players', '6'));
const seconds = Number(arg('seconds', '60'));
const far = process.argv.includes('--far');
const STEP = 1000 / 60;
// a browser's pacing, built by `npm run bots`; without it (run by hand, or --unpaced) the bots keep their own time
const Pacing = process.argv.includes('--unpaced')
  ? null
  : await import('../.cache/bots/Pacing.js').then((m) => m.Pacing, () => null);
if (!Pacing) console.log('the bots step by their own clocks (unpaced)');

let rnd = 123456789;
const rand = () => (rnd = (rnd * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const q = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))] ?? 0;

function bot(k) {
  const b = { k, ws: null, joined: false, seq: 1, at: 0, acc: 0, pacing: Pacing ? new Pacing() : null, keys: ['up'], gaps: [], lag: [], lastSnap: 0, first: null, last: null, snaps: 0, bytes: 0, me: null, closed: '' };
  line(b, false);
  return b;
}

/** A bot's line: in by ВХОД, and the first time its name is no player's, made by НОВ ИГРАЧ on a new line. */
function line(b, make) {
  const ws = new WebSocket(url);
  b.ws = ws;
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: `бот ${b.k + 1}`, ...(make ? { make } : {}), password: 'robotsdrive', touch: false })));
  ws.on('message', (data) => {
    const text = String(data);
    const msg = JSON.parse(text);
    const now = performance.now();
    if (msg.t === 'welcome') {
      b.joined = true;
      b.at = now;
    } else if (msg.t === 'refused' && msg.reason === 'unknown' && !make) {
      ws.removeAllListeners('close');
      line(b, true);
    } else if (msg.t === 'refused') b.closed = `refused: ${msg.reason}`;
    else if (msg.t === 'snap') {
      if (b.lastSnap) b.gaps.push(now - b.lastSnap);
      b.lastSnap = now;
      b.first ??= { at: now, time: msg.time };
      b.last = { at: now, time: msg.time };
      b.snaps++;
      b.bytes += text.length;
      b.me = msg.me.body;
      // steps sent and not yet answered: the round trip and the wait in the server's queue
      b.lag.push((b.seq - 1 - msg.ack) * STEP);
      if (typeof msg.lead === 'number') b.pacing?.heard(msg.lead, now / 1000, Math.max(0, b.seq - 1 - msg.ack) / 60);
      else b.pacing?.reset();
    }
  });
  ws.on('close', (code) => b.ws === ws && (b.closed ||= `closed (${code})`));
  ws.on('error', (err) => b.ws === ws && (b.closed ||= String(err.message)));
}

const bots = Array.from({ length: players }, (_, k) => bot(k));
const t0 = performance.now();
const timer = setInterval(() => {
  const now = performance.now();
  for (const b of bots) {
    if (!b.joined || b.ws.readyState !== WebSocket.OPEN) continue;
    // as a browser: one step of commands for every 1/60 s gone by (a little more or less while it
    // makes up what it is behind or ahead of the server), sent together each frame
    const real = (now - b.at) / 1000;
    b.at = now;
    b.acc += b.pacing ? b.pacing.advance(real, now / 1000) : real;
    const steps = [];
    const intents = [];
    while (b.acc >= 1 / 60 && steps.length < 30) {
      b.acc -= 1 / 60;
      const i = b.seq + steps.length;
      if (i % 45 === (b.k * 7) % 45) {
        const r = rand();
        b.keys = r < 0.55 ? ['up'] : r < 0.7 ? ['up', 'left'] : r < 0.85 ? ['up', 'right'] : r < 0.93 ? ['down'] : [];
      }
      if (far && b.me && i % 900 === (b.k * 97) % 900) intents.push([i, { do: 'waypoint', x: b.me[1] + (rand() - 0.5) * 2e5, y: b.me[2] + (rand() - 0.5) * 2e5, r: 0 }]);
      steps.push({ held: b.keys, stick: [0, 0], look: [0, 0, 0, 0] });
    }
    if (!steps.length) continue;
    b.ws.send(JSON.stringify({ t: 'cmd', seq: b.seq, steps, intents }));
    b.seq += steps.length;
  }
  if (now - t0 > seconds * 1000) {
    clearInterval(timer);
    for (const b of bots) {
      const span = b.first && b.last ? (b.last.at - b.first.at) / 1000 : 0;
      const pace = span > 0 ? (b.last.time - b.first.time) / span : 0;
      console.log(
        `бот ${b.k + 1}: ${b.closed || 'ok'}; ${b.snaps} snapshots (${(b.snaps / Math.max(1, span)).toFixed(1)}/s, ${Math.round(b.bytes / Math.max(1, b.snaps))} bytes each)` +
          `; gaps p50 ${q(b.gaps, 0.5).toFixed(0)} p99 ${q(b.gaps, 0.99).toFixed(0)} max ${q(b.gaps, 1).toFixed(0)} ms, ${b.gaps.filter((g) => g > 100).length} over 100 ms` +
          `; the world's clock ran at ${(pace * 100).toFixed(1)}% of the wall's` +
          `; a command waited p50 ${q(b.lag, 0.5).toFixed(0)} p99 ${q(b.lag, 0.99).toFixed(0)} max ${q(b.lag, 1).toFixed(0)} ms`,
      );
      b.ws.close();
    }
  }
}, 8);
