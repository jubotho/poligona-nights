import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

export { waitForOtherRuns } from './queue.mjs';

/**
 * The game server, the dev server, the browser and its main page: the context every scenario
 * is given, and `stop`, which closes them. `root` ends with a slash. What was started is
 * stopped again if a later part fails to start.
 */
export async function startRun({ root, outDir, headed }) {
  const results = [];
  let failed = false;
  function check(name, ok, detail = '') {
    results.push(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!ok) failed = true;
  }

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  // the game server of the shared world (built by `check`), on a port of its own; the page reaches it through Vite's /ws
  const gamePort = 18000 + Math.floor(Math.random() * 2000);
  process.env.GAME_SERVER_PORT = String(gamePort);
  let gameLog = '';
  /** The game server, started again on the same port and with the same players' store (`restartServer`). */
  const startServer = () => {
    if (!existsSync(`${root}dist-server/main.js`)) return null;
    const s = spawn(process.execPath, [`${root}dist-server/main.js`], { env: { ...process.env, PORT: String(gamePort), FILES_PORT: String(gamePort + 2000), SITE_DIR: `${root}public`, TILES_CACHE_DIR: `${outDir}/tiles`, PLAYERS_DIR: `${outDir}/players`, ALBUM_DIR: `${outDir}/album` }, stdio: ['ignore', 'pipe', 'pipe'] });
    s.stdout.on('data', (d) => (gameLog += d));
    s.stderr.on('data', (d) => (gameLog += d));
    return s;
  };
  let gameServer = startServer();
  let server = null;
  let browser = null;
  const launch = () => chromium.launch({ headless: !headed, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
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
  /** Closes the browsers, then the dev server, then the game server last started: each even if the one before would not close. */
  const stop = async () => {
    try {
      await Promise.allSettled([...devices, ...(browser ? [browser] : [])].map((b) => b.close()));
    } finally {
      try {
        await server?.close();
      } finally {
        gameServer?.kill();
      }
    }
  };

  try {
    server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false } });
    await server.listen();
    const url = server.resolvedUrls.local[0];
    // the game alone (`solo=1`: never offered to a player) for the steps that drive it step by step;
    // the page as a player opens it offers only the shared world (`sharedChecks`)
    const game0 = `${url}?google=off&live=off&solo=1`;
    const shared0 = `${url}?google=off&live=off`;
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
      p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      p.on('console', (m) => {
        // the software GL used headless reports its own performance notes; those are not ours
        if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message') && !closing.has(p)) errors.push(`${m.type()}: ${m.text()} [on ${new URL(p.url()).pathname}${new URL(p.url()).search}, after ${Math.round((Date.now() - began) / 1000)} s, ${results.length} checks done]`);
      });
      p.on('request', (r) => {
        if (!r.url().startsWith(url.replace(/\/$/, ''))) errors.push(`outside request: ${r.url()}`);
      });
      // which load failed, next to the error it caused
      p.on('requestfailed', (r) => {
        loadsFailed.push(`${r.url().replace(url.replace(/\/$/, ''), '')} (${r.failure()?.errorText ?? '?'})`);
      });
    }
    watch(page);
    // the recorded sounds this page has fetched (horns, engines), by path
    const soundsHeard = new Set();
    page.on('response', (r) => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith('/sounds/') && r.ok()) soundsHeard.add(path);
    });

    const game = (fn, arg) => page.evaluate(fn, arg);
    const steps = (n) => game((k) => { for (let i = 0; i < k; i++) window.__game.step(1 / 60); }, n);
    // keys are read by the game's own frames, which a software GPU can make slow: wait for the
    // outcome (up to a limit) instead of a fixed time, and let the check report what happened
    const until = (fn, ms = 10000, arg = null) => page.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).catch(() => {});
    const shot = (name) => page.screenshot({ path: `${outDir}/${name}.jpg`, type: 'jpeg', quality: 80 });

    /**
     * The daily paper lies open as a player comes in, its first mission marked as theirs: give
     * that one up and close the paper, so that nothing starts by itself in the steps that follow.
     * Answers what the paper showed.
     */
    const putPaperAway = async (p) => {
      await p.waitForFunction(() => window.__me.page.greeting, null, { timeout: 20000, polling: 50 }).catch(() => {});
      const shown = await p.evaluate(() => {
        const me = window.__me;
        const had = { greeting: me.page.greeting, open: me.page.open, state: me.state, next: me.daily.next };
        if (had.greeting) {
          if (had.next) me.page.choose(`daily:${had.next}`);
          me.page.choose('page_back');
        }
        return had;
      });
      await p.waitForFunction(() => window.__me.state === 'playing' && !window.__me.daily.next, null, { timeout: 10000, polling: 50 }).catch(() => {});
      return shown;
    };

    const ctx = {
      putPaperAway, page, game, steps, until, shot, check, reloaded, soundsHeard, browser, device, watch, shut, closing,
      root, outDir, url, game0, shared0, gamePort, startServer,
      // these change during the run: read them from the context each time, never destructure them
      get gameLog() { return gameLog; },
      get gameServer() { return gameServer; },
      set gameServer(child) { gameServer = child; },
    };
    return { ctx, stop, results, errors, loadsFailed, hasFailed: () => failed };
  } catch (err) {
    // the first failure is the one to tell
    await stop().catch(() => {});
    throw err;
  }
}
