import { spawn } from 'node:child_process';
import { createServer as createSocket } from 'node:net';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

export { waitForOtherRuns } from './queue.mjs';

/**
 * What moves a page of the game alone (`steps=hand`: it draws, and takes keys and touches, but
 * its world stands until a step here moves it). So how fast this machine draws, and what else
 * runs on it, changes nothing of what happens: the same seed plays the same run. For that, what
 * comes by the clock (a file loading, a worker, a sound) is waited for with `drawn`, never with
 * `until`: the world would go on for as long as the disk took. In a page of the shared world,
 * where the server keeps the time, all three only wait.
 */
export function hands(p) {
  const run = (how) => patient(how.ms + 60000, p.evaluate(async ({ src, text, arg, steps, ms, every, exact }) => {
    // a key pressed is taken by the next frame, and the view follows the world by frames (the timeout: a page left undrawn)
    const frame = () => new Promise((next) => { requestAnimationFrame(next); setTimeout(next, 1000); });
    const byHand = new URLSearchParams(location.search).get('steps') === 'hand';
    const test = src === null ? () => false : text ? () => (0, eval)(src) : (0, eval)(`(${src})`);
    const holds = () => { try { return !!test(arg); } catch { return false; } };
    const began = performance.now();
    let left = byHand ? steps : 0;
    for (;;) {
      await frame();
      if (holds()) return true;
      for (let i = 0; i < every && left > 0 && window.__game; i++, left--) {
        window.__game.step(1 / 60);
        if (holds()) return true;
      }
      if (left <= 0 && ((exact && byHand) || performance.now() - began >= ms)) break;
    }
    // what the last steps changed, drawn
    await frame();
    await frame();
    return holds() || undefined;
  }, how));
  const source = (fn) => ({ src: typeof fn === 'string' ? fn : fn.toString(), text: typeof fn === 'string' });
  const steps = (ms) => Math.ceil((ms * 60) / 1000);
  return {
    /** `ms` of the world go by, and are drawn. */
    play: (ms) => run({ src: null, text: false, arg: null, steps: steps(ms), ms, every: 6, exact: true }),
    /** The world goes on until `fn` holds in the page (true), for `ms` of its time at most (undefined: never held). */
    until: (fn, ms = 10000, arg = null) => run({ ...source(fn), arg, steps: steps(ms), ms, every: 3 }).catch(() => undefined),
    /** The world stands while the view catches up with it (a body pressed by a worker, a model loading), `ms` of the wall at most. */
    drawn: (fn, ms = 30000, arg = null) => run({ ...source(fn), arg, steps: 0, ms, every: 0 }).catch(() => undefined),
  };
}

/** The page draws a frame: what was just done to it is taken by that one, alone. */
const framed = (p) => p.evaluate(() => new Promise((next) => { requestAnimationFrame(() => next()); setTimeout(next, 1000); })).catch(() => {});

/**
 * Every key is taken by a frame of its own. Two pressed one right after the other fell into one
 * frame or into two as the machine pleased, and a conversation went on by one line or by two.
 */
function keyByKey(p) {
  for (const how of ['press', 'down', 'up']) {
    const plain = p.keyboard[how].bind(p.keyboard);
    p.keyboard[how] = async (...key) => {
      await plain(...key);
      await framed(p);
    };
  }
}

/** What a page answers, or a failure once it has been silent for `ms` (a step that never ends would hold the whole run, and every run queued behind it). */
function patient(ms, answer) {
  let timer;
  const silent = new Promise((_, fail) => (timer = setTimeout(() => fail(new Error(`the page did not answer for ${Math.round(ms / 1000)} s`)), ms)));
  return Promise.race([answer, silent]).finally(() => clearTimeout(timer));
}

/**
 * A port nobody listens on now, never given twice. Below the range the system itself takes ports
 * from for outgoing lines (from 32768 or 49152): the game server binds its port seconds later,
 * and by then a browser could be on one of those.
 */
const given = new Set();
async function freePort() {
  for (;;) {
    const port = 18000 + Math.floor(Math.random() * 12000);
    if (given.has(port)) continue;
    given.add(port);
    const free = await new Promise((done) => {
      const s = createSocket().once('error', () => done(false)).listen(port, '127.0.0.1', () => s.close(() => done(true)));
    });
    if (free) return port;
  }
}

/**
 * The page server, the browser and its main page: the context every scenario is given, and
 * `stop`, which closes them. `root` ends with a slash. What was started is stopped again if a
 * later part fails to start, and if the run is ended from outside.
 */
export async function startRun({ root, outDir, headed, seed }) {
  let failed = false;
  let done = 0;
  /** How long each check took from the one before it (ms), and its name. */
  const took = [];
  /** A list of results of its own, and what adds to it: the scenarios that play side by side each keep theirs. */
  function report() {
    const results = [];
    let from = Date.now();
    const check = (name, ok, detail = '') => {
      took.push([Date.now() - from, name]);
      from = Date.now();
      results.push(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
      done++;
      if (!ok) failed = true;
    };
    return { results, check };
  }

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  /** Everything this run started, to be closed in the end: the dev servers, the game servers. */
  const servers = [], games = new Set();
  /** Where the dev servers answer: what a page asks of anyone else is an error. */
  const pages = [];
  let browser = null;
  /**
   * A dev server of the game's page. `gamePort`: where its `/ws` leads, read from the
   * environment as the server is made (`vite.config.ts`), so they are made one after the other.
   */
  let making = Promise.resolve();
  const pageServer = (gamePort) => (making = making.then(async () => {
    process.env.GAME_SERVER_PORT = String(gamePort);
    const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false } });
    servers.push(server);
    await server.listen();
    pages.push(server.resolvedUrls.local[0]);
    return pages.at(-1);
  }));
  /**
   * A shared world of its own: a game server (built by `check`; null without it) with its own
   * players' store, and a page server that leads to it. Scenarios that play side by side each
   * open one, so that nobody is in another's way, or slowed down by another's wrong passwords.
   */
  const openWorld = async (name) => {
    if (!existsSync(`${root}dist-server/main.js`)) return null;
    const port = await freePort(), files = await freePort();
    const home = `${outDir}/${name}`;
    const world = { port, files, players: `${home}/players`, log: '', url: '' };
    let child = null;
    const start = () => {
      child = spawn(process.execPath, [`${root}dist-server/main.js`], { env: { ...process.env, SEED: String(seed), PORT: String(port), FILES_PORT: String(files), SITE_DIR: `${root}public`, TILES_CACHE_DIR: `${home}/tiles`, PLAYERS_DIR: world.players, DAILY_DIR: `${home}/daily`, ALBUM_DIR: `${home}/album` }, stdio: ['ignore', 'pipe', 'pipe'] });
      games.add(child);
      child.stdout.on('data', (d) => (world.log += d));
      child.stderr.on('data', (d) => (world.log += d));
    };
    world.health = () => fetch(`http://127.0.0.1:${port}/health`).then((r) => r.json()).catch(() => null);
    const up = async () => {
      for (let i = 0; i < 600; i++) {
        if (await world.health()) return;
        if (child.exitCode !== null) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`the game server of ${name} did not come up (exit code ${child.exitCode}): ${world.log.slice(-600)}`);
    };
    /** The server stops as a deploy stops it (SIGTERM: it writes what everyone has first) and starts again, on the same port with the same players. Its exit code. */
    world.restart = async () => {
      const gone = new Promise((done) => child.once('exit', done));
      child.kill('SIGTERM');
      const code = await Promise.race([gone, new Promise((done) => setTimeout(() => done('still running'), 30000))]);
      start();
      await up();
      return code;
    };
    start();
    const [page] = await Promise.all([pageServer(port), up()]);
    world.url = `${page}?google=off&live=off`;
    return world;
  };
  // the machine's own graphics where headless Chromium can have them (a Mac): drawn by the processor instead, a page
  // takes four cores and makes 4 frames a second, too few to keep up with the shared world (`MAX_STEPS` in main.ts)
  const graphics = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const launch = () => chromium.launch({ headless: !headed, args: graphics });
  /** The browsers of `device`, still open. */
  const devices = new Set();
  /**
   * A player's own device: a context in a browser of its own, which goes when the context is
   * closed. Pages of one browser share one graphics process, and with software graphics a page
   * loading beside one that plays waited half a minute for it, long enough for the game server
   * to let the silent player go.
   */
  const device = async (options) => {
    const own = await launch();
    devices.add(own);
    const context = await own.newContext(options);
    context.on('close', () => {
      devices.delete(own);
      own.close().catch(() => {});
    });
    return context;
  };
  /** Closes the browsers, then the page servers, then the game servers: each even if the one before would not close. */
  const stop = async () => {
    try {
      await Promise.allSettled([...devices, ...(browser ? [browser] : [])].map((b) => b.close()));
    } finally {
      try {
        await Promise.allSettled(servers.map((s) => s.close()));
      } finally {
        for (const g of games) g.kill();
      }
    }
  };
  // a run ended from outside (a time limit, Ctrl+C) leaves no game server behind either
  process.on('exit', () => {
    for (const g of games) g.kill();
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => void stop().finally(() => process.exit(1)));

  try {
    // (no game server behind it: the game alone asks for none)
    const url = await pageServer(await freePort());
    // the game alone (`solo=1`: never offered to a player) for the steps that drive it step by step;
    // the page as a player opens it offers only the shared world (`openWorld`)
    const game0 = `${url}?google=off&live=off&solo=1&steps=hand&seed=${seed}`;
    browser = await launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    // loads that failed (told with the console errors, to say which)
    const loadsFailed = [];
    const began = Date.now();
    /** Pages being closed: what they were still fetching (a body someone near began to wear) is cut off, which is no error of the game. */
    const closing = new WeakSet();
    /** Load a page again: what it was still fetching is cut off as it goes, no error of the game either. */
    async function reloaded(p) {
      closing.add(p);
      try {
        await p.reload();
      } finally {
        closing.delete(p);
      }
    }
    /** Close a page, or a context with its pages. */
    async function shut(x) {
      for (const p of typeof x.pages === 'function' ? x.pages() : [x]) closing.add(p);
      await x.close();
    }
    /** Collect a page's console errors, page errors and outside requests: every page a scenario opens is watched. */
    function watch(p) {
      keyByKey(p);
      p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      p.on('console', (m) => {
        // the software GL used headless reports its own performance notes; those are not ours
        if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message') && !closing.has(p)) errors.push(`${m.type()}: ${m.text()} [on ${new URL(p.url()).pathname}${new URL(p.url()).search}, after ${Math.round((Date.now() - began) / 1000)} s, ${done} checks done]`);
      });
      p.on('request', (r) => {
        if (!pages.some((at) => r.url().startsWith(at))) errors.push(`outside request: ${r.url()}`);
      });
      // which load failed, next to the error it caused
      p.on('requestfailed', (r) => {
        loadsFailed.push(`${r.url().replace(/^https?:\/\/[^/]+/, '')} (${r.failure()?.errorText ?? '?'})`);
      });
    }
    watch(page);
    // the recorded sounds this page has fetched (horns, engines), by path
    const soundsHeard = new Set();
    page.on('response', (r) => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith('/sounds/') && r.ok()) soundsHeard.add(path);
    });

    // (the frame after it sees what it did, before the next one does more)
    const game = async (fn, arg) => {
      const answer = await page.evaluate(fn, arg);
      await framed(page);
      return answer;
    };
    const steps = (n) => game((k) => { for (let i = 0; i < k; i++) window.__game.step(1 / 60); }, n);
    const { play, until, drawn } = hands(page);
    const shot = (name) => page.screenshot({ path: `${outDir}/${name}.jpg`, type: 'jpeg', quality: 80 });

    /**
     * The daily paper lies open as a player comes in, its first mission marked as theirs: give
     * that one up and close the paper, so that nothing starts by itself in the steps that follow.
     * Answers what the paper showed.
     */
    const putPaperAway = async (p) => {
      const { until } = hands(p);
      await until(() => window.__me.page.greeting, 20000);
      const shown = await p.evaluate(() => {
        const me = window.__me;
        const had = { greeting: me.page.greeting, open: me.page.open, state: me.state, next: me.daily.next };
        if (had.greeting) {
          if (had.next) me.page.choose(`daily:${had.next}`);
          me.page.choose('page_back');
          // the picture of the story mission they have come to is between the paper and play
          if (me.page.open === 'story') me.page.choose('page_back');
        }
        return had;
      });
      await until(() => window.__me.state === 'playing' && !window.__me.daily.next, 20000);
      return shown;
    };

    const ctx = {
      putPaperAway, page, game, steps, play, until, drawn, shot, reloaded, soundsHeard, browser, device, watch, shut, closing,
      root, outDir, url, game0, openWorld,
    };
    return { ctx, stop, report, took, errors, loadsFailed, hasFailed: () => failed };
  } catch (err) {
    // the first failure is the one to tell
    await stop().catch(() => {});
    throw err;
  }
}
