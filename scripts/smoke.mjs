#!/usr/bin/env node
/**
 * Browser smoke test: starts the dev server, opens the game in headless Chromium and
 * plays the core loop with real key presses, in first and third person, then on a
 * phone with real touches (on-screen controls, third person only). Fails on any
 * console error, page error or broken step. Screenshots go to .smoke/ (git-ignored).
 * Runs without Google's city (`?google=off`): no billed session, no outside requests.
 *
 *   npm run smoke            all checks
 *   npm run smoke -- --headed  watch it run
 *
 * Needs the Chromium build that matches playwright-core (`npx playwright-core install chromium`).
 */
import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = `${root}.smoke`;
const headed = process.argv.includes('--headed');

// two runs at once (other sessions, other worktrees) fail each other's timing steps: wait for any other to end
for (let told = false; ; ) {
  const others = execSync('ps -axo pid=,command=', { encoding: 'utf8' })
    .split('\n')
    .map((l) => l.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/))
    .filter((m) => m && Number(m[1]) !== process.pid && /(^|\/)node$/.test(m[2]) && /scripts\/smoke\.mjs/.test(m[3]));
  if (!others.length) break;
  if (!told) console.log(`smoke: waiting for another smoke run to end (pid ${others.map((m) => m[1]).join(', ')})`);
  told = true;
  await new Promise((r) => setTimeout(r, 15_000));
}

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
  const s = spawn(process.execPath, [`${root}dist-server/main.js`], { env: { ...process.env, PORT: String(gamePort), FILES_PORT: String(gamePort + 2000), SITE_DIR: `${root}public`, TILES_CACHE_DIR: `${outDir}/tiles`, PLAYERS_DIR: `${outDir}/players` }, stdio: ['ignore', 'pipe', 'pipe'] });
  s.stdout.on('data', (d) => (gameLog += d));
  s.stderr.on('data', (d) => (gameLog += d));
  return s;
};
let gameServer = startServer();

const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
// the game alone (`solo=1`: never offered to a player) for the steps that drive it step by step;
// the page as a player opens it offers only the shared world (`sharedChecks`)
const game0 = `${url}?google=off&solo=1`;
const shared0 = `${url}?google=off`;
const browser = await chromium.launch({ headless: !headed, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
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

try {
  await page.goto(game0);
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
  await game(() => localStorage.clear());
  await reloaded(page);
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
  const boot = await game(() => ({ state: window.__me.state, view: window.__me.views.current.id }));
  check('boots to the menu, in third person', boot.state === 'menu' && boot.view === 'shoulder', `view ${boot.view}`);

  // ---- new game: behind the wheel of your car on Tsarigradsko shose
  await page.keyboard.press('n');
  await until(() => window.__me.state === 'playing');
  await page.waitForTimeout(500);
  const start = await game(() => {
    const g = window.__game, me = window.__me;
    const car = me.vehicleUse.homeCar;
    return {
      state: me.state,
      inCar: me.player.vehicle === car,
      street: g.world.streetNameAt(me.player.x, me.player.y),
      car: car?.def.id,
      carName: car?.def.name,
      toCar: car ? Math.hypot(me.player.x - car.x, me.player.y - car.y) / 14 : -1,
    };
  });
  check('new game starts playing', start.state === 'playing');
  check('starts behind the wheel on Tsarigradsko shose', start.inCar && /Цариградско/.test(start.street ?? ''), `${start.car} on ${start.street}`);
  // the menu's background traffic is replaced on a new game: none of it may linger in 3D
  const ghosts = await game(() => {
    const a = window.__renderer.scene.actors;
    const live = new Set([...window.__game.vehicles, ...window.__game.npcs]);
    return [...a.vehicles.keys(), ...a.people.keys()].filter((e) => !live.has(e)).length;
  });
  check('no ghost cars or people in 3D after a new game', ghosts === 0, `${ghosts} stale views`);
  // real people: the clips and the hero's body, by the names peopleModels.json gives them
  await until(() => { const r = window.__renderer.scene.actors.real; return !r || r.failed || r.stats.bodies > 0; }, 20000);
  const real = await game(() => { const r = window.__renderer.scene.actors.real; return r && { ready: r.ready, bodies: r.stats.bodies, failed: r.failed }; });
  check('real people load: their clips and bodies, by their hashed names', !!real && real.ready && real.bodies > 0 && !real.failed, JSON.stringify(real));
  await shot('1-start');
  // (after the ghost check: these steps run without drawing, the 3D views catch up later)
  // the boulevard is never empty (WORLD_CONFIG.ambient.busyRoads)
  const boulevard = await game(() => {
    const g = window.__game, me = window.__me;
    const p = me.player;
    const on = () => g.vehicles.filter((v) => v.alive && v.brain?.kind === 'traffic' && /Цариградско/.test(v.brain.edge?.road.name ?? '') && Math.hypot(v.x - p.x, v.y - p.y) < 220 * 14).length;
    const now = on();
    for (let i = 0; i < 600; i++) g.step(1 / 60);
    return { now, later: on() };
  });
  check('Tsarigradsko is busy', boulevard.now >= 8 && boulevard.later >= 8, `${boulevard.now} cars at the start, ${boulevard.later} ten seconds later`);

  // ---- step out of it (real key)
  await page.keyboard.press('f');
  await until(() => !window.__me.player.vehicle);
  check('steps out of the car', true);

  // ---- walk to the car and drive it (real keys), on a street cleared of random traffic
  // so a chance collision cannot raise the heat and derail the steps after it
  await game(() => {
    const g = window.__game, me = window.__me, v = me.vehicleUse.homeCar;
    for (const o of g.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 90 * 14) o.alive = false;
    for (const n of g.npcs) if (!n.tag && Math.hypot(n.x - v.x, n.y - v.y) < 90 * 14) n.alive = false;
    me.player.place(v.x - Math.sin(v.angle) * (v.halfW + 14), v.y + Math.cos(v.angle) * (v.halfW + 14), 0);
  });
  await steps(3);
  const prompt = await game(() => window.__me.interaction.prompt);
  check('[F] prompt for the car', prompt.includes(start.carName), prompt);
  await page.keyboard.press('f');
  await until(() => !!window.__me.player.vehicle);
  // hold the key, but advance the simulation directly: headless frames are slow
  await page.keyboard.down('w');
  await page.waitForTimeout(100);
  await steps(90);
  await page.keyboard.up('w');
  const drive = await game(() => ({ inCar: window.__me.player.vehicle?.def.id, km: window.__me.stats.n.drive ?? 0, stolen: window.__me.stats.n.taken ?? 0, wanted: window.__me.wanted.level }));
  check('drives your car', drive.inCar === start.car && drive.km > 2, `${drive.km.toFixed(1)} m`);
  check('own car is no theft', drive.stolen === 0, `wanted ${drive.wanted}`);
  // H blows the car's own horn, a recording
  await page.keyboard.press('h');
  const honked = await until(() => window.__me.player.vehicle?.hornTimer > 0, 3000).then((h) => !!h);
  const horn = await game(() => window.__me.player.vehicle?.def.horn);
  const heard = [...soundsHeard];
  check('H blows the car\'s own horn, a real recording', honked && heard.some((f) => f.startsWith(`/sounds/horns/${horn}.`)), `${horn} ${honked ? 'blown' : 'silent'}; fetched ${heard.length} sounds`);
  // its engine is a recording (loops of a real engine held at steady revs), once loaded
  const engine = await game(() => window.__me.player.vehicle?.def.engine.recorded);
  const revved = !engine || (await until(`window.__me.audio.heard.has('engine:${engine}')`, 8000).then((h) => !!h));
  check('the car\'s engine is a real recording', !!engine && revved, `${engine ?? 'synthesised'} ${revved ? 'heard' : 'silent'}`);
  // a car driving by is heard too, its own recorded engine
  await game(() => {
    const g = window.__game, v = window.__me.player.vehicle, M = 14;
    const o = g.spawnVehicle('golf', v.x - Math.sin(v.angle) * 6 * M, v.y + Math.cos(v.angle) * 6 * M, v.angle);
    o.driver = 'ai';
    o.input.throttle = 1;
    o.vx = Math.cos(v.angle) * 8 * M;
    o.vy = Math.sin(v.angle) * 8 * M;
    window.__passer = o;
  });
  const passed = await until(`window.__me.audio.heard.has('traffic-engine')`, 8000).then((h) => !!h);
  await game(() => { window.__passer.alive = false; });
  check('a car driving by is heard, its own recorded engine', passed, passed ? 'heard' : 'silent');

  // another player somewhere in the city: a grey arrow points to them, with their name
  const other = await game(() => {
    const g = window.__game, me = window.__me, f = me.focus(), M = 14;
    const o = g.addSlotAsIs({ input: new me.input.constructor(null), audio: me.audio, name: 'Мария' });
    o.state = 'playing';
    o.player.x = f.x + 120 * M;
    o.player.y = f.y - 60 * M;
    window.__other = o;
    return me.gps.players().map((a) => `${a.label} ${Math.round(a.metres)} m`);
  });
  await page.waitForTimeout(300);
  await shot('2-driving');
  await game(() => { window.__game.slots.splice(window.__game.slots.indexOf(window.__other), 1); });
  check('another player: a grey arrow points to them, with their name', other.length === 1 && other[0].startsWith('Мария'), JSON.stringify(other));

  // ---- a peaceful game: your car passes through people like ghosts, nobody falls or gets hurt
  const ghost = await game(() => {
    const g = window.__game, me = window.__me, v = me.player.vehicle;
    const n = g.spawnNpc('civilian', v.x + Math.cos(v.angle) * 4 * 14, v.y + Math.sin(v.angle) * 4 * 14, { tag: 'smoke_ghost' });
    n.brain = 'contact';
    const x0 = n.x, y0 = n.y;
    v.vx = Math.cos(v.angle) * 12 * 14;
    v.vy = Math.sin(v.angle) * 12 * 14;
    let through = false;
    for (let i = 0; i < 40; i++) {
      g.step(1 / 60);
      if (Math.hypot(v.x - n.x, v.y - n.y) < 1.2 * 14) through = true;
    }
    const out = { through, alive: n.alive, moved: Math.hypot(n.x - x0, n.y - y0) / 14, wanted: me.wanted.level };
    n.alive = false;
    return out;
  });
  check('your car passes through people', ghost.through && ghost.alive && ghost.moved < 0.3 && ghost.wanted === 0, `moved ${ghost.moved.toFixed(2)} m, wanted ${ghost.wanted}`);
  // brake to a stop with the real key (held only until the car stands: held longer it reverses), then step out
  await page.keyboard.down('s');
  await page.waitForTimeout(100);
  await game(() => {
    const g = window.__game, me = window.__me;
    for (let i = 0; i < 240 && Math.abs(me.player.vehicle?.speed ?? 0) > 0.5 * 14; i++) g.step(1 / 60);
  });
  await page.keyboard.up('s');
  await page.waitForTimeout(100);
  const stopped = await game(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) / 14);
  await page.keyboard.press('f');
  await until(() => !window.__me.player.vehicle);
  check('gets out of the car', await game(() => !window.__me.player.vehicle), `at ${stopped.toFixed(1)} m/s`);

  // ---- on foot: W walks, Shift + W runs, Space jumps
  const footSpeed = () => game(() => {
    let top = 0;
    for (let i = 0; i < 40; i++) {
      window.__game.step(1 / 60);
      top = Math.max(top, Math.hypot(window.__me.player.vx, window.__me.player.vy) / 14);
    }
    return top;
  });
  await page.keyboard.down('w');
  await page.waitForTimeout(100);
  const walkSpeed = await footSpeed();
  // the hero's steps and the city around are real recordings
  const stepped = await until(() => window.__me.audio.heard.has('steps-walk'), 4000).then((h) => !!h);
  const city = await game(() => [...window.__me.audio.heard]);
  check('the street sounds real: steps, and the city around by the hour', stepped && city.some((id) => /traffic|city|birds|crickets/.test(id)), city.join(', '));
  await page.keyboard.down('Shift');
  await page.waitForTimeout(100);
  const runSpeed = await footSpeed();
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  check('W walks, Shift runs', walkSpeed > 2.5 && runSpeed > walkSpeed * 1.6, `walk ${walkSpeed.toFixed(1)} m/s, run ${runSpeed.toFixed(1)} m/s`);
  await page.keyboard.press('Space');
  await until(() => window.__me.player.z > 0, 3000);
  const jump = await game(() => {
    const p = window.__me.player;
    let top = p.z;
    for (let i = 0; i < 90; i++) {
      window.__game.step(1 / 60);
      top = Math.max(top, p.z);
    }
    return { top: top / 14, landed: p.z === 0 };
  });
  check('Space jumps and lands again', jump.top > 0.3 && jump.landed, JSON.stringify(jump));

  // ---- money comes by itself, $5 a second up to $5000
  const income = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, low = p.cash;
    for (let i = 0; i < 120; i++) g.step(1 / 60);
    const gained = p.cash - low;
    p.cash = 4998;
    for (let i = 0; i < 180; i++) g.step(1 / 60);
    return { gained, capped: p.cash };
  });
  check('$5 a second by itself, never past $5000', income.gained === 10 && income.capped === 5000, JSON.stringify(income));

  // ---- the police only arrest: an officer at arm's length puts the cuffs on, nobody shoots; they take half your money
  const arrest = await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    p.cash = 1000;
    me.wanted.setLevel(2);
    g.spawnNpc('cop', p.x + 14, p.y, { owner: me.id }); // an officer after this player
    let busted = false;
    for (let i = 0; i < 480 && !busted; i++) {
      g.step(1 / 60);
      busted = me.life.downKind === 'busted';
    }
    const hp = p.health, held = p.cash;
    for (let i = 0; i < 300 && me.life.downKind; i++) g.step(1 / 60);
    const left = p.cash;
    for (let i = 0; i < 60; i++) g.step(1 / 60);
    return { busted, hp, held, left, after: me.life.downKind, wanted: me.wanted.level };
  });
  check('police arrest you, unhurt', arrest.busted && arrest.hp === 100 && arrest.after === '' && arrest.wanted === 0, JSON.stringify(arrest));
  check('an arrest takes half your money', arrest.left === arrest.held - Math.round(arrest.held / 2), JSON.stringify(arrest));

  // ---- out of a car the officers nearly had (F), a moment to run: the bar holds, drawn over everything
  const outOfCar = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14;
    p.invuln = 0;
    const v = g.spawnVehicle('golf', p.x + 3 * M, p.y, 0);
    window.__outCar = v;
    me.vehicleUse.enter(v);
    me.wanted.setLevel(2);
    const cop = g.spawnNpc('cop', v.x + 1.2 * M, v.y, { owner: me.id });
    for (let i = 0; i < 600 && me.wanted.bustProgress < 0.8; i++) {
      v.input.throttle = 0;
      v.input.brake = 1;
      cop.x = v.x + 1.2 * M;
      cop.y = v.y;
      g.step(1 / 60);
    }
    const inCar = me.wanted.bustProgress;
    me.controls.intend({ do: 'interact' }); // what F gives
    g.step(1 / 60);
    const out = !p.vehicle;
    const from = g.time;
    const off = me.bus.on('PLAYER_BUSTED', () => {
      window.__bustedAfter = g.time - from;
      off();
    });
    for (let i = 0; i < 40; i++) g.step(1 / 60);
    return { inCar, out, held: me.wanted.bustProgress, near: Math.hypot(cop.x - p.x, cop.y - p.y) / M };
  });
  await shot('4-arrest-out-of-car');
  const busted = await game(() => {
    const g = window.__game, me = window.__me;
    for (let i = 0; i < 300 && me.life.downKind !== 'busted'; i++) g.step(1 / 60);
    for (let i = 0; i < 300 && me.life.downKind; i++) g.step(1 / 60);
    window.__outCar.alive = false;
    return window.__bustedAfter ?? 0;
  });
  check('out of a car the police nearly had, a moment to run', outOfCar.out && outOfCar.inCar >= 0.8 && Math.abs(outOfCar.held - outOfCar.inCar) < 0.01 && busted > 1, `${outOfCar.out ? 'out' : 'still in'}: bar ${outOfCar.inCar.toFixed(2)} in the car, ${outOfCar.held.toFixed(2)} on foot 0.7 s later with the officer ${outOfCar.near.toFixed(1)} m away, arrested ${busted.toFixed(2)} s after stepping out`);

  // ---- a car thrown into a wall is dented where it hit, and drawn so (looks only)
  const crash = await game(() => {
    const g = window.__game, me = window.__me, w = g.world, M = 14, p = me.player;
    const near = [...w.buildings].filter((b) => !b.canopy).sort((a, b) => Math.hypot(a.bbox.minX - p.x, a.bbox.minY - p.y) - Math.hypot(b.bbox.minX - p.x, b.bbox.minY - p.y));
    for (const b of near.slice(0, 200)) {
      for (let i = 0; i < b.pts.length; i++) {
        const a = b.pts[i], c = b.pts[(i + 1) % b.pts.length], len = Math.hypot(c.x - a.x, c.y - a.y);
        if (len < 12 * M) continue;
        const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2;
        let nx = -(c.y - a.y) / len, ny = (c.x - a.x) / len;
        if (w.isInsideBuilding(mx + nx * M, my + ny * M)) { nx = -nx; ny = -ny; }
        const contact = { nx: 0, ny: 0, depth: 0, building: null };
        let clear = true;
        for (let d = 2; d <= 12 && clear; d += 0.5) if (w.circleVsBuildings(mx + nx * d * M, my + ny * d * M, 1.6 * M, contact)) clear = false;
        if (!clear) continue;
        const v = g.spawnVehicle('golf', mx + nx * 6 * M, my + ny * 6 * M, Math.atan2(-ny, -nx));
        v.color = '#c9ced3';
        v.vx = -nx * 16 * M;
        v.vy = -ny * 16 * M;
        for (let k = 0; k < 90; k++) {
          for (const o of g.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 25 * M) o.alive = false;
          g.step(1 / 60);
        }
        // stand off its front corner, looking at the crushed nose
        const f = v.localToWorld(0.6 * M, 4 * M), nose = v.localToWorld(v.halfL, 0);
        p.place(f.x, f.y, 0);
        p.lookYaw = Math.atan2(nose.y - f.y, nose.x - f.x);
        p.lookPitch = -0.25;
        window.__dented = v;
        window.__wall = { mx, my, nx, ny };
        return { dents: v.dents.length, depth: v.dents[0]?.depth ?? 0, front: (v.dents[0]?.x ?? 0) > v.def.length / 2 - 0.3, health: v.health / v.def.health };
      }
    }
    return { dents: -1 };
  });
  // drawn once the car is in view: the body pressed in, the draw calls as they were
  await until(() => {
    const v = window.__dented, view = v && window.__renderer.scene.actors.vehicles.get(v);
    return !!view && view.dentRev === v.dentRev && view.dented?.stats.moved > 0;
  }, 10000);
  const drawn = await game(() => {
    const v = window.__dented, view = window.__renderer.scene.actors.vehicles.get(v);
    return view?.dented ? { ...view.dented.stats, meshes: view.group.children.length } : null;
  });
  await page.waitForTimeout(400);
  await shot('2b-dent');
  check(
    'a car thrown into a wall is dented at its nose, and its body is drawn dented',
    crash.dents > 0 && crash.front && crash.depth > 0.05 && !!drawn && drawn.moved > 50 && drawn.vertices > drawn.base && drawn.most <= 0.3,
    JSON.stringify({ crash, drawn }),
  );
  // ---- thrown at the wall again, harder: the bumper that hung loose comes off and lies on the road
  const lost = await game(() => {
    const g = window.__game, M = 14, v = window.__dented;
    if (!v) return null;
    const before = v.parts, a = v.angle, back = v.localToWorld(-5 * M, 0);
    v.place(back.x, back.y, a);
    v.vx = Math.cos(a) * 21 * M;
    v.vy = Math.sin(a) * 21 * M;
    for (let k = 0; k < 90; k++) g.step(1 / 60);
    return { before, parts: v.parts };
  });
  await until(() => {
    const v = window.__dented, a = window.__renderer.scene.actors, view = v && a.vehicles.get(v);
    return !!view && view.dentRev === v.dentRev && a.debris.count > 0;
  }, 10000);
  const fell = await game(() => {
    const v = window.__dented, a = window.__renderer.scene.actors, view = a.vehicles.get(v);
    return view?.dented ? { loose: view.dented.stats.loose, gone: view.dented.stats.gone, ms: view.dented.stats.ms, debris: a.debris.count, plates: view.plates.filter((p) => p.userData.off).length } : null;
  });
  await page.waitForTimeout(1500);
  await shot('2c-parts');
  check(
    'a harder crash knocks the loose bumper off: cut out of the body, its plate with it, lying on the road',
    !!lost && (lost.before & 3) >= 1 && (lost.parts & 3) === 2 && !!fell && fell.gone >= 1 && fell.debris >= 1 && fell.plates >= 1,
    JSON.stringify({ lost, fell }),
  );
  await game(() => { if (window.__dented) window.__dented.alive = false; });

  // ---- a superbike: ridden at the same wall, its rider thrown off as fast as they went, the bike down; unhurt, they get up
  const thrown = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14, w = window.__wall;
    if (!w) return { why: 'no wall' };
    const v = g.spawnVehicle('r1', w.mx + w.nx * 9 * M, w.my + w.ny * 9 * M, Math.atan2(-w.ny, -w.nx));
    p.place(v.x, v.y, 0);
    me.vehicleUse.enter(v);
    if (p.vehicle !== v) return { why: 'not on the bike' };
    v.vx = -w.nx * 18 * M;
    v.vy = -w.ny * 18 * M;
    v.speed = 18 * M;
    const health = p.health;
    let k = 0;
    for (; k < 120 && !p.fling; k++) {
      for (const o of g.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 25 * M) o.alive = false;
      g.step(1 / 60);
    }
    window.__bike = v;
    return { k, phase: p.fling?.phase ?? null, off: !p.vehicle, fallen: v.fallen, vx: Math.hypot(p.vx, p.vy) / M, z: p.z / M, health };
  });
  await until(() => {
    const v = window.__bike, view = v && window.__renderer.scene.actors.vehicles.get(v);
    return !!view?.bike && view.bike.shownLean < -0.9;
  }, 10000);
  await shot('2d-bike');
  const up = await game(() => {
    const g = window.__game, p = window.__me.player, v = window.__bike, view = window.__renderer.scene.actors.vehicles.get(v);
    let k = 0;
    for (; k < 60 * 10 && p.fling; k++) g.step(1 / 60);
    return { k, standing: !p.fling && !p.dead && !p.vehicle, health: p.health, lean: view?.bike?.shownLean ?? 0, stand: view?.bike?.stand.visible ?? true };
  });
  check(
    'a superbike ridden into a wall throws its rider off as fast as they went, lies down on its side, and the rider gets up unhurt',
    !thrown.why && thrown.off && thrown.fallen && thrown.vx > 8 && up.standing && up.health === thrown.health && up.lean < -0.9 && !up.stand,
    JSON.stringify({ thrown, up }),
  );
  await game(() => { if (window.__bike) window.__bike.alive = false; });

  // ---- a plane: taken up into the air, flown with the keys (W more throttle, Space the nose up), not left in the air, landed
  const aloft = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14;
    if (p.vehicle) me.vehicleUse.leave(true);
    const v = g.spawnVehicle('c172', p.x, p.y, p.angle);
    me.vehicleUse.enter(v);
    if (p.vehicle !== v) return { why: 'not in the plane' };
    // already flying: 150 m up at 180 km/h, half throttle
    v.flight.z = v.flight.pz = 150 * M;
    v.vx = Math.cos(v.angle) * 50 * M;
    v.vy = Math.sin(v.angle) * 50 * M;
    v.speed = 50 * M;
    v.flight.lever = 0.5;
    window.__plane = v;
    return { z: v.flight.z / M };
  });
  await page.keyboard.down('w');
  await page.keyboard.down('Space');
  await page.waitForTimeout(1800);
  await page.keyboard.up('Space');
  await page.keyboard.up('w');
  await page.waitForTimeout(600);
  await shot('2e-plane');
  const flying = await game(() => {
    const me = window.__me, v = window.__plane, M = 14, sc = window.__renderer.scene, view = sc.actors.vehicles.get(v);
    return { z: v.flight.z / M, lever: v.flight.lever, drawn: view?.group.position.y ?? 0, camera: sc.camera.position.y, fog: sc.fog.far, gear: view?.plane?.gear.visible, inPlane: me.player.vehicle === v };
  });
  await page.keyboard.press('f');
  await page.waitForTimeout(300);
  const stayed = await game(() => window.__me.player.vehicle === window.__plane);
  const landed = await game(() => {
    const g = window.__game, me = window.__me, v = window.__plane, M = 14;
    // brought down to just over the ground, gently, at 110 km/h, throttle closed
    v.flight.z = 0.5 * M;
    v.flight.vz = -1 * M;
    v.flight.lever = 0;
    v.vx = Math.cos(v.angle) * 30 * M;
    v.vy = Math.sin(v.angle) * 30 * M;
    let k = 0, health = -1;
    for (; k < 60 * 60 && (v.flight.z > 0 || Math.abs(v.speed) > 1 * M); k++) {
      v.input.throttle = v.flight.z > 0 ? 0 : -1;
      g.step(1 / 60);
      // how it took the touchdown (rolling out, it may meet a wall of the district)
      if (health < 0 && v.flight.z === 0) health = v.health;
    }
    const out = me.vehicleUse.leave();
    return { k, z: v.flight.z, health, full: v.def.health, out };
  });
  check(
    'a plane flies on the keys: more throttle, the nose pulled up climbs; drawn up there, the view reaches far, the wheels folded; nobody gets out in the air; a gentle landing, then out',
    !aloft.why && flying.inPlane && flying.z > aloft.z + 3 && flying.lever > 0.6 && flying.drawn > 120 && flying.camera > 120 && flying.fog > 420 * 1.5 && flying.gear === false && stayed && landed.z === 0 && landed.health === landed.full && landed.out,
    JSON.stringify({ aloft, flying, stayed, landed }),
  );
  await game(() => { if (window.__plane) window.__plane.alive = false; });

  // ---- a fire engine: in at the wheel, R held sprays where the view looks and puts a burning car out; the horn is its siren
  const fireEngine = await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    if (p.vehicle) me.vehicleUse.leave(true);
    const v = g.spawnVehicle('firetruck', p.x, p.y, p.angle);
    me.vehicleUse.enter(v);
    window.__engine = v;
    return { in: p.vehicle === v, hose: !!v.hose };
  });
  await page.keyboard.down('r');
  await page.waitForTimeout(700);
  // a car burning where the water lands
  const lit = await game(() => {
    const g = window.__game, v = window.__engine, M = 14;
    const n = v.localToWorld(v.def.hose.at * M, 0), a = v.angle + v.hose.yaw;
    let r = v.hose.reach;
    const wall = g.world.raycast(n.x, n.y, n.x + Math.cos(a) * r, n.y + Math.sin(a) * r);
    if (wall) r *= wall.t;
    const w = g.spawnVehicle('octavia', n.x + Math.cos(a) * r, n.y + Math.sin(a) * r, 0);
    w.wreck = true;
    w.fire = 1;
    w.persistent = true;
    window.__burning = w;
    return { on: v.hose.on, reach: r / M };
  });
  await page.waitForTimeout(800);
  const waterDrawn = await game(() => window.__renderer.scene.water.drops.count);
  await shot('2f-fire-engine');
  // R still held: the game stepped on (a headless page draws slower than the game runs)
  const doused = await game(() => {
    for (let i = 0; i < 60 * 4 && window.__burning.fire > 0; i++) window.__game.step(1 / 60);
    return window.__burning.fire;
  });
  await page.keyboard.up('r');
  await page.waitForTimeout(200);
  await page.keyboard.press('h');
  await page.waitForTimeout(200);
  const hoseOff = await game(() => ({ on: window.__engine.hose.on, siren: window.__engine.sirenOn }));
  check(
    'a fire engine: R sprays where the view looks, the water is drawn and puts a burning car out; let go, it stops; the horn is its siren',
    fireEngine.in && fireEngine.hose && lit.on && waterDrawn > 50 && doused === 0 && !hoseOff.on && hoseOff.siren,
    JSON.stringify({ fireEngine, lit, waterDrawn, doused, hoseOff }),
  );
  // ---- the fire brigade: two cars burning near each other, out of sight; an engine comes and puts them out
  const brigade = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    me.vehicleUse.leave(true);
    window.__engine.alive = false;
    window.__burning.alive = false;
    const p = me.player;
    const hit = g.world.nav.nearestEdge(p.x - Math.cos(p.lookYaw) * 140 * M, p.y - Math.sin(p.lookYaw) * 140 * M, 120 * M, (e) => e.from.core && e.to.core);
    if (!hit) return { why: 'no road' };
    const cars = [-4, 4].map((s) => {
      const c = g.spawnVehicle('octavia', hit.x + hit.edge.dirX * s * M, hit.y + hit.edge.dirY * s * M, Math.atan2(hit.edge.dirY, hit.edge.dirX));
      g.carDamage.explode(c);
      return c;
    });
    let sent = 0, sprayed = false, k = 0, last = '';
    for (; k < 60 * 120 && cars.some((c) => c.fire > 0); k++) {
      g.step(1 / 60);
      const e = g.vehicles.filter((v) => v.alive && v.brain?.kind === 'brigade');
      sent = Math.max(sent, e.length);
      if (e.some((v) => v.hose.on)) sprayed = true;
      if (e[0]) last = `${e[0].brain.state} ${Math.round(Math.hypot(e[0].x - cars[0].x, e[0].y - cars[0].y) / M)} m at ${Math.round(e[0].x)},${Math.round(e[0].y)} ${Math.round(e[0].speed / M)} m/s; fire at ${Math.round(cars[0].x)},${Math.round(cars[0].y)}`;
    }
    return { sent, sprayed, s: Math.round(k / 60), out: cars.every((c) => c.fire === 0), last, from: Math.round(Math.hypot(hit.x - p.x, hit.y - p.y) / M) };
  });
  check('two cars burning near each other bring the fire brigade: an engine drives there and puts them out', !brigade.why && brigade.sent === 1 && brigade.sprayed && brigade.out, JSON.stringify(brigade));

  // ---- frost: on foot, R held throws snowballs at a passer-by where the view looks; they freeze, unhurt, and the ice is drawn
  const frostAt = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14;
    if (p.vehicle) me.vehicleUse.leave(true);
    // a way to look that is clear of walls and of parked cars (a car between catches the ball)
    const clear = (a) => {
      const tx = p.x + Math.cos(a) * 9 * M, ty = p.y + Math.sin(a) * 9 * M;
      if (!g.world.lineOfSight(p.x, p.y, tx, ty) || g.world.isInsideBuilding(tx, ty)) return false;
      return !g.vehicles.some((v) => {
        if (!v.alive) return false;
        const t = Math.max(0, Math.min(1, ((v.x - p.x) * (tx - p.x) + (v.y - p.y) * (ty - p.y)) / (81 * M * M)));
        return Math.hypot(v.x - p.x - (tx - p.x) * t, v.y - p.y - (ty - p.y) * t) < 2.2 * M;
      });
    };
    let a = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => p.lookYaw + (i * Math.PI) / 6).find(clear);
    if (a === undefined) {
      const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
      p.place(home.x, home.y, 0);
      a = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (i * Math.PI) / 6).find(clear) ?? 0;
    }
    p.lookYaw = a;
    p.angle = a;
    const n = g.spawnNpc('pedestrian', p.x + Math.cos(a) * 9 * M, p.y + Math.sin(a) * 9 * M);
    n.brain = 'contact';
    g.rebuildGrids();
    window.__iced = n;
    return { open: g.world.lineOfSight(p.x, p.y, n.x, n.y) };
  });
  await page.keyboard.down('r');
  let snowFlying = 0;
  for (let i = 0; i < 20 && !snowFlying; i++) {
    await page.waitForTimeout(60);
    snowFlying = await game(() => window.__renderer.scene.frost.balls.count);
  }
  const iced = await game(() => {
    for (let i = 0; i < 60 * 3 && window.__iced.frost.frozen <= 0; i++) window.__game.step(1 / 60);
    return { frozen: window.__iced.frost.frozen, alive: window.__iced.alive, thrown: window.__me.stats.n['frost.thrown'] ?? 0 };
  });
  await page.keyboard.up('r');
  await page.waitForTimeout(300);
  const shells = await game(() => window.__renderer.scene.frost.shells.count);
  await shot('2g-frost');
  check(
    'frost: R on foot throws snowballs where the view looks; a passer-by hit freezes, unhurt, the balls and the ice are drawn',
    frostAt.open && iced.frozen > 0 && iced.alive && iced.thrown >= 2 && snowFlying > 0 && shells > 0,
    JSON.stringify({ frostAt, iced, snowFlying, shells }),
  );
  await game(() => { window.__iced.alive = false; window.__me.wanted.clear(); });
  // a blaster bought is in hand and drawn there; Q takes the next one they have
  const armed = await game(() => {
    const me = window.__me;
    me.arsenal.give('blizzard');
    return { held: me.arsenal.held, owned: me.arsenal.owned.join(',') };
  });
  await page.waitForTimeout(300);
  const blaster = await game(() => window.__renderer.scene.frost.bodies.count);
  await page.keyboard.press('q');
  await page.waitForTimeout(300);
  const switched = await game(() => window.__me.arsenal.held);
  check(
    'frost: a blaster bought is in hand and drawn there; Q switches to the next one',
    armed.held === 'blizzard' && armed.owned === 'snowball,blizzard' && blaster > 0 && switched === 'snowball',
    JSON.stringify({ armed, blaster, switched }),
  );
  // frozen with a cup of hot cocoa: G drinks it and thaws them at once
  const cupFrozen = await game(() => {
    const me = window.__me;
    me.arsenal.giveGear('cocoa');
    const f = me.player.frost;
    f.immune = 0;
    f.cold = 1;
    f.frozen = 4;
    return { cups: me.arsenal.cups, frozen: f.frozen };
  });
  await page.keyboard.press('g');
  await page.waitForTimeout(300);
  const cupAfter = await game(() => ({ cups: window.__me.arsenal.cups, frozen: window.__me.player.frost.frozen }));
  check('frost: frozen, G drinks a cup of hot cocoa and thaws them at once', cupFrozen.cups === 1 && cupAfter.cups === 0 && cupAfter.frozen === 0, JSON.stringify({ cupFrozen, cupAfter }));
  // a snow bomb on the road leaves a patch of ice, drawn on the ground
  const iced2 = await game(() => {
    const g = window.__game, me = window.__me, p = me.player, M = 14;
    me.arsenal.give('snowbomb');
    // along the way found clear above, a few metres off
    const a = p.lookYaw;
    g.shots.fire(me.arsenal.def, p.x, p.y, p.x + Math.cos(a) * 7 * M, p.y + Math.sin(a) * 7 * M, me.id, 0);
    for (let i = 0; i < 60 * 3 && !g.ice.list.length; i++) g.step(1 / 60);
    return { patches: g.ice.list.length, thrown: window.__me.stats.n['frost.thrown'] ?? 0 };
  });
  await page.waitForTimeout(300);
  const drawnIce = await game(() => window.__renderer.scene.frost.patches.count);
  await shot('2h-ice');
  check('frost: a snow bomb on the ground leaves a patch of ice, drawn there', iced2.patches > 0 && drawnIce > 0, JSON.stringify({ iced2, drawnIce }));
  await game(() => { window.__game.ice.reset(); window.__me.arsenal.held = 'snowball'; });

  // ---- payphone → dialog → mission
  await game(() => { const g = window.__game, me = window.__me, ph = g.payphones.find((p) => me.interaction.rings.has(p.id)); me.player.place(ph.x + 10, ph.y, 0); });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.active);
  check('payphone opens a dialog', await game(() => window.__me.dialog.active));
  await shot('3-dialog');
  for (let i = 0; i < 40 && (await game(() => window.__me.dialog.active)); i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    await page.keyboard.press('1');
    await page.waitForTimeout(150);
  }
  const quest = await game(() => ({ id: window.__me.quests.active?.def.id ?? '', gps: window.__me.gps.target()?.label ?? '' }));
  check('mission starts', quest.id !== '', quest.id);
  check('GPS points at the objective', quest.gps === 'ЦЕЛ');

  // ---- the projection: screen ↔ world
  const aim = await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    // a spot 10 m ahead, where the hero looks
    const tx = p.x + Math.cos(p.lookYaw) * 140, ty = p.y + Math.sin(p.lookYaw) * 140;
    const s = me.camera.worldToScreen(tx, ty);
    const w = me.camera.screenToWorld(s.x, s.y);
    return Math.hypot(w.x - tx, w.y - ty) / 14;
  });
  check('screen ↔ world round trip', aim < 0.2, `${aim.toFixed(3)} m`);

  // ---- a trip to hospital fails the mission, then you come round
  const death = await game(() => {
    const g = window.__game, me = window.__me;
    me.player.invuln = 0;
    me.life.damage(999, 'smoke');
    const down = me.life.downKind;
    for (let i = 0; i < 300; i++) g.step(1 / 60);
    return { down, after: me.life.downKind, hp: me.player.health, quest: me.quests.active?.def.id ?? '', banner: me.messages.banner?.title ?? '' };
  });
  check('hospital → back on the street', death.down === 'dead' && death.after === '' && death.hp > 0);
  check('hospital fails the mission', death.quest === '' && death.banner === 'МИСИЯТА СЕ ПРОВАЛИ');

  // ---- the taxi job on the real map: steal the cab, pick Doncho up at Gabco, then park at
  // „Лигурия“ and get out (F): Doncho climbs out with you and that is the drop-off
  const back = await game(() => ({ x: window.__me.player.x, y: window.__me.player.y }));
  const cabRun = await game(() => {
    const g = window.__game, me = window.__me, qs = me.quests;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const park = (x, y, angle) => Object.assign(me.player.vehicle, { x, y, px: x, py: y, angle, pangle: angle, vx: 0, vy: 0, speed: 0 });
    qs.completed.add('tsarigradsko_boost');
    if (!qs.start('yellow_cab_hustle')) return { stage: 'start' };
    run(5);
    const cab = g.vehicles.find((v) => v.tag === 'cab_spare');
    me.player.place(cab.x + 3 * 14, cab.y, 0);
    me.vehicleUse.enter(cab);
    run(30);
    if (qs.active?.index !== 1) return { stage: 'steal' };
    const gabco = g.world.resolveAnchor(qs.active.def.steps[1].at);
    park(gabco.x, gabco.y, gabco.angle);
    for (let i = 0; i < 1200 && !me.player.vehicle.passengers.length; i++) run(1);
    if (qs.active?.index !== 2 || !me.player.vehicle.passengers.length) return { stage: 'pick up' };
    const drop = g.world.resolveAnchor(qs.active.def.steps[3].at);
    park(drop.x, drop.y, drop.angle);
    run(3);
    return { stage: 'parked', drop: drop.label };
  });
  check('taxi job: cab stolen, Doncho on board, parked at the drop-off', cabRun.stage === 'parked', JSON.stringify(cabRun));
  await page.keyboard.press('f');
  await until(() => !window.__me.player.vehicle);
  const dropOff = await game(() => {
    const g = window.__game, me = window.__me;
    me.quests.active.timer = 0.05; // the gang cars' 40 s chase, skipped
    for (let i = 0; i < 10; i++) g.step(1 / 60);
    return { done: me.quests.completed.has('yellow_cab_hustle'), banner: me.messages.banner?.title ?? '', quest: me.quests.active?.def.id ?? '' };
  });
  check('taxi job: getting out at „Лигурия“ drops Doncho off', dropOff.done && dropOff.banner === 'МИСИЯТА Е ИЗПЪЛНЕНА', JSON.stringify(dropOff));
  // back where the hospital left you, nobody after you (the stolen cab put the police on you)
  await game((p) => { window.__me.wanted.clear(); window.__me.player.place(p.x, p.y, 0); }, back);

  // ---- into Пламен's shop through its real door, buy a medkit, back out to the street
  await game(() => {
    const g = window.__game, me = window.__me, r = g.rooms.list[0];
    me.player.place(r.outside.x, r.outside.y, r.outside.angle + Math.PI);
    me.player.health = 30;
    me.player.cash = Math.max(me.player.cash, 1000);
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.player.indoor !== '');
  const inShop = await game(() => ({ room: window.__me.player.indoor, seller: window.__game.npcs.some((n) => n.alive && n.indoor && n.talk) }));
  check('a door leads into the shop, the seller behind the counter', inShop.room !== '' && inShop.seller, JSON.stringify(inShop));
  await game(() => {
    const g = window.__game, me = window.__me, s = g.npcs.find((n) => n.alive && n.indoor && n.talk);
    // up to the counter, in front of the seller
    me.player.place(s.x + (me.indoors.here.ix * -1.6 * 14), s.y + (me.indoors.here.iy * -1.6 * 14), s.angle + Math.PI);
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.active);
  await shot('3b-shop');
  const cash0 = await game(() => window.__me.player.cash);
  const earned0 = await game(() => [...(window.__me.stats.seen.achievement ?? [])]);
  // each key waits for the game to take it (headless frames can be slow)
  const ready = () => until(() => window.__me.dialog.awaitingChoice);
  // talks on (Space) until the answer whose label starts with `label` is offered, then presses its number
  const pick = async (label) => {
    const find = () => game((label) => (window.__me.dialog.awaitingChoice ? window.__me.dialog.choices.findIndex((c) => c.label.startsWith(label)) + 1 : 0), label);
    let n = await find();
    for (let i = 0; i < 12 && n < 1; i++) {
      await page.keyboard.press('Space');
      await page.waitForTimeout(150);
      n = await find();
    }
    if (n < 1) throw new Error(`no answer «${label}»`);
    await page.keyboard.press(String(n));
  };
  await page.keyboard.press('Space');
  await ready();
  await pick('Животи');
  await until(() => window.__me.dialog.nodeId === 'g_lives');
  await page.keyboard.press('Space');
  await ready();
  await pick('Аптечка');
  await until(() => window.__me.player.health === 100);
  // an achievement earned meanwhile (a street, a neighbourhood) pays its cash too
  const bought = await game((before) => ({
    hp: window.__me.player.health, cash: window.__me.player.cash,
    paid: (window.__me.stats.seen.achievement ?? []).filter((id) => !before.includes(id)).reduce((sum, id) => sum + (window.__game.achievements.get(id)?.cash ?? 0), 0),
  }), earned0);
  check('the seller sells a medkit: money for health', bought.hp === 100 && bought.cash === cash0 - 100 + bought.paid, JSON.stringify({ cash0, ...bought }));
  // a sports car: back to the counters, the sports cars, the cheapest one
  await game(() => { window.__me.player.cash = 20000; });
  await pick('Спортни коли');
  await until(() => window.__me.dialog.nodeId === 'g_sport');
  await page.keyboard.press('Space');
  await ready();
  const sports = await game(() => window.__me.dialog.choices.filter((c) => c.price).map((c) => c.label));
  await pick(sports[0]);
  await until(() => window.__me.player.cash < 20000);
  const sold = await game(() => ({ cash: window.__me.player.cash, cars: window.__game.vehicles.filter((v) => v.alive).map((v) => v.def.name) }));
  check('the seller sells a sports car, parked outside', sports.length >= 5 && sold.cars.includes(sports[0]), JSON.stringify({ sports: sports.length, first: sports[0], cash: sold.cash }));
  for (let i = 0; i < 12 && (await game(() => window.__me.dialog.active)); i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    if (await game(() => window.__me.dialog.awaitingChoice)) {
      // «Довиждане» is the last answer at the counter
      await page.keyboard.press(String(await game(() => window.__me.dialog.choices.length)));
      await page.waitForTimeout(150);
    }
  }
  await until(() => !window.__me.dialog.active);
  await game(() => { const g = window.__game, me = window.__me, r = me.indoors.here; me.player.place(r.inside.x, r.inside.y, r.inside.angle + Math.PI); });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.player.indoor === '');
  check('back out on the street', (await game(() => window.__me.player.indoor)) === '' && !(await game(() => window.__me.dialog.active)));

  // ---- a burger restaurant on Цариградско: in, a cone at the till, out again
  await game(() => {
    const g = window.__game, me = window.__me, r = g.rooms.room('shose_south');
    me.player.place(r.outside.x, r.outside.y, r.outside.angle + Math.PI);
    me.player.health = 50;
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.player.indoor === 'shose_south');
  const inDiner = await game(() => ({ people: window.__game.npcs.filter((n) => n.alive && n.indoor === 'shose_south').length }));
  check('a burger restaurant: in through its door, its crew and guests inside', inDiner.people >= 5, JSON.stringify(inDiner));
  await game(() => {
    const g = window.__game, me = window.__me, r = me.indoors.here, s = g.npcs.find((n) => n.alive && n.indoor === r.def.id && n.talk);
    me.player.place(s.x - r.ix * 1.6 * 14, s.y - r.iy * 1.6 * 14, s.angle + Math.PI);
  });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.active);
  await shot('3c-diner');
  const cash1 = await game(() => window.__me.player.cash);
  await page.keyboard.press('Space');
  await until(() => window.__me.dialog.awaitingChoice);
  await page.keyboard.press('5');
  await until(() => window.__me.dialog.nodeId === 'g_desserts');
  await page.keyboard.press('Space');
  await until(() => window.__me.dialog.awaitingChoice);
  await page.keyboard.press('1');
  await until(() => window.__me.player.health > 50);
  const ate = await game(() => ({ hp: window.__me.player.health, cash: window.__me.player.cash }));
  check('orders at the till: a cone for $2, a little health', ate.hp > 50 && ate.cash === cash1 - 2, JSON.stringify({ cash1, ...ate }));
  for (let i = 0; i < 12 && (await game(() => window.__me.dialog.active)); i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    if (await game(() => window.__me.dialog.awaitingChoice)) {
      await page.keyboard.press(String(await game(() => window.__me.dialog.choices.length)));
      await page.waitForTimeout(150);
    }
  }
  await until(() => !window.__me.dialog.active);
  await game(() => { const g = window.__game, me = window.__me, r = me.indoors.here; me.player.place(r.inside.x, r.inside.y, r.inside.angle + Math.PI); });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__me.player.indoor === '');
  check('out of the restaurant onto Цариградско', (await game(() => window.__me.player.indoor)) === '');

  // ---- someone on the street with a job: a mark over their head; F, yes, find what they
  // lost in the yard, bring it back (the job is made up from src/data/jobs.ts on the real map)
  const met = await game(() => {
    const g = window.__game, me = window.__me;
    me.wanted.clear();
    const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
    me.player.place(home.x, home.y, 0);
    me.encounters.reset();
    const job = me.encounters.meet(8, 60, false, 'lost_thing');
    const n = job && g.npcs.find((o) => o.alive && o.hails === me.id);
    if (!n) return { job: !!job };
    // the blue arrow leads to them from afar
    me.player.place(n.x + 60 * 14, n.y, Math.PI);
    const far = me.gps.side();
    const arrow = far?.label === 'ПОРЪЧКА' && Math.hypot(far.x - n.x, far.y - n.y) < 1;
    me.player.place(n.x + 2 * 14, n.y, Math.PI);
    me.player.lookYaw = Math.PI;
    return { job: true, id: job.quest.id, giver: n.character, talk: n.talk, arrow };
  });
  await steps(3);
  const hail = await game(() => window.__me.interaction.prompt);
  check('someone with a job stands on the street, a mark over their head, a blue arrow to them', met.job && met.arrow && /Говори/.test(hail), `${JSON.stringify(met)} ${hail}`);
  await page.waitForTimeout(400);
  await shot('3d-job');
  await page.keyboard.press('f');
  await until(() => window.__me.dialog.awaitingChoice);
  await page.keyboard.press('1');
  for (let i = 0; i < 10 && (await game(() => window.__me.dialog.active)); i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
  }
  const took = await game(() => {
    const g = window.__game, me = window.__me, q = me.quests.active, m = me.quests.marker(), pk = g.pickups.find((p) => p.active && p.tag.startsWith(q?.def.id ?? '-'));
    const side = me.gps.side(), main = me.gps.main();
    return { id: q?.def.id ?? '', step: q?.def.steps[q.index].type ?? '', ring: m ? m.radius / 14 : 0, item: !!pk, blue: !!side?.side && side.x === m?.x, red: !!main };
  });
  check('saying yes starts the job: a ring to search, the thing somewhere in it', took.id === met.id && took.step === 'FIND_ITEM' && took.ring > 10 && took.item && took.blue && !took.red, JSON.stringify(took));
  const found = await game(() => {
    const g = window.__game, me = window.__me, q = me.quests.active, pk = g.pickups.find((p) => p.active && p.tag.startsWith(q.def.id));
    me.player.place(pk.x, pk.y, 0);
    for (let i = 0; i < 20; i++) g.step(1 / 60);
    const n = g.npcs.find((o) => o.alive && o.tag === q.def.id + '.giver');
    if (n) me.player.place(n.x + 1.5 * 14, n.y, Math.PI);
    for (let i = 0; i < 20; i++) g.step(1 / 60);
    return { done: !me.quests.active, banner: me.messages.banner?.title ?? '', jobs: me.stats.n.jobs ?? 0, hails: g.npcs.some((o) => o.alive && o.hails === me.id) };
  });
  check('found and brought back: the job is done and paid', found.done && found.banner === 'ПОРЪЧКАТА Е ИЗПЪЛНЕНА' && found.jobs === 1 && !found.hails, JSON.stringify(found));

  // ---- the newer kinds of job: a car found in a search ring (with its keys: no theft), a wait
  // in the pharmacy, places looked at on a night round
  const more = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const begin = (template) => {
      if (me.player.vehicle) me.vehicleUse.leave(true);
      me.wanted.clear();
      const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
      me.player.place(home.x, home.y, 0);
      me.encounters.reset();
      const job = me.encounters.meet(8, 60, false, template);
      return job && me.quests.start(job.quest.id) ? job : null;
    };
    const type = () => me.quests.active?.def.steps[me.quests.active.index].type ?? '';
    const out = {};
    // Sasho's car, parked somewhere in the ring
    let job = begin('lost_car');
    const ring = me.quests.marker();
    const car = job && g.vehicles.find((v) => v.tag === job.quest.id + '.car');
    out.car = { ring: ring ? ring.radius / M : 0, hidden: !!car && Math.hypot(car.x - ring.x, car.y - ring.y) > 1 };
    if (car) {
      me.player.place(car.x + 3 * M, car.y, 0);
      me.vehicleUse.enter(car);
      run(5);
      out.car.wanted = me.wanted.level;
      out.car.next = type();
      const back = me.quests.marker();
      car.x = back.x; car.y = back.y; car.vx = car.vy = 0;
      run(10);
      out.car.done = !me.quests.active;
    }
    // Bobi's syrup: get there, wait at the till, bring it back
    job = begin('night_pharmacy');
    if (job) {
      let m = me.quests.marker();
      me.player.place(m.x, m.y, 0);
      run(5);
      out.pharmacy = { wait: type() };
      run(60 * 4.5);
      out.pharmacy.back = type();
      m = me.quests.marker();
      me.player.place(m.x, m.y, 0);
      run(5);
      out.pharmacy.done = !me.quests.active;
    }
    // Zhoro's night round: stand near each place and look at it
    job = begin('street_check');
    if (job) {
      out.round = { looked: 0 };
      for (let k = 0; k < 3 && type() === 'LOOK_AT'; k++) {
        const m = me.quests.marker();
        me.player.place(m.x - 12 * M, m.y, 0);
        me.player.lookYaw = Math.PI; // away from it: nothing
        run(60 * 2.5);
        const stuck = type() === 'LOOK_AT' && me.quests.active.index === k;
        me.player.lookYaw = 0; // at it
        run(60 * 2.5);
        if (stuck) out.round.looked++;
      }
      const m = me.quests.marker();
      me.player.place(m.x, m.y, 0);
      run(5);
      out.round.done = !me.quests.active;
    }
    return out;
  });
  check('a lost car: a ring to search, its keys (no theft), driven back to its owner', more.car?.ring > 20 && more.car.hidden && more.car.wanted === 0 && more.car.next === 'DELIVER_VEHICLE' && more.car.done, JSON.stringify(more.car));
  check('the night pharmacy: a wait at the till, then back with the syrup', more.pharmacy?.wait === 'WAIT_AT' && more.pharmacy.back === 'GO_TO_LOCATION' && more.pharmacy.done, JSON.stringify(more.pharmacy));
  check('the night round: three places looked at (not looked away from), then reported', more.round?.looked === 3 && more.round.done, JSON.stringify(more.round));

  // ---- the places store (the game server's, faked here): a pharmacy open at 23:00 by its
  // hours (the odd ones; the even ones are shut), its photo pinned to the offer
  const store = await game(() => {
    const g = window.__game, me = window.__me;
    const nights = Array.from({ length: 7 }, () => [[1200, 1560]]);
    g.places.facts = { get: (id) => (id.startsWith('n') ? { id, name: 'Аптека ' + id, hours: Number(id.slice(1)) % 2 ? nights : [[], [], [], [], [], [], []], phone: null, address: null, photo: { small: '/icon.svg', large: '/icon.svg', author: 'Смоук' } } : null) };
    g.clock.set(23, true);
    if (me.player.vehicle) me.vehicleUse.leave(true);
    const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
    me.player.place(home.x, home.y, 0);
    me.encounters.reset();
    const job = me.encounters.meet(8, 60, false, 'night_pharmacy');
    const to = job?.quest.steps[0].at;
    const shown = job ? me.dialog.start(job.offer.id) : false;
    const photo = me.dialog.node?.photo;
    return { job: !!job, open: !!to && to.id % 2 === 1, shown, photo: photo?.src ?? '', caption: photo?.caption ?? '', text: me.dialog.node?.text ?? '' };
  });
  await page.waitForTimeout(600);
  await shot('7-job-photo');
  await game(() => {
    const g = window.__game, me = window.__me;
    me.dialog.end();
    me.encounters.reset();
    g.places.facts = null;
  });
  check('a job from the places store: a place open then, its photo pinned to the offer', store.job && store.open && store.shown && store.photo === '/icon.svg' && store.caption.startsWith('Аптека') && !store.text.includes('{'), JSON.stringify(store));
  // ---- the real neighbourhoods: walk into the one next door and it is named
  const hood = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    if (me.player.vehicle) me.vehicleUse.leave(true);
    const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
    me.player.place(home.x, home.y, 0);
    run(120);
    const start = g.world.districtAt(home.x, home.y);
    let other = null;
    for (let r = 150; r <= 1200 && !other; r += 150) {
      for (let a = 0; a < 16 && !other; a++) {
        const x = home.x + Math.cos((a / 16) * Math.PI * 2) * r * M, y = home.y + Math.sin((a / 16) * Math.PI * 2) * r * M;
        const n = g.world.districtAt(x, y);
        if (n && n !== start && g.world.inBounds(x, y)) {
          const p = g.world.findSafeSpawn(x, y);
          if (g.world.districtAt(p.x, p.y) === n) other = { p, n };
        }
      }
    }
    if (!other) return { start, other: '' };
    me.messages.clear();
    me.player.place(other.p.x, other.p.y, 0);
    run(150);
    return { start, other: other.n, told: me.messages.toasts.map((t) => t.text) };
  });
  check('the real neighbourhoods: walking into the next one names it', !!hood.start && !!hood.other && hood.told?.includes(hood.other), JSON.stringify(hood));

  // ---- jobs further out (to 3 km): a ride into another neighbourhood; an errand to one chain's shop
  const further = await game(() => {
    const g = window.__game, me = window.__me;
    const meet = (template) => {
      if (me.player.vehicle) me.vehicleUse.leave(true);
      const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
      me.player.place(home.x, home.y, 0);
      me.encounters.reset();
      return me.encounters.meet(8, 60, false, template);
    };
    g.clock.set(12, true);
    const ride = meet('cross_town');
    const to = ride && g.world.resolveAnchor(ride.quest.steps[0].at, false);
    const out = { ride: !!ride, from: ride ? g.world.districtAt(ride.giver.at.x, ride.giver.at.y) : '', to: to ? g.world.districtAt(to.x, to.y) : '' };
    const shop = meet('chain_errand');
    out.shop = shop ? shop.quest.steps[0].at.label ?? shop.quest.steps[0].at.name : '';
    me.encounters.reset();
    return out;
  });
  check('jobs further out: a ride into another neighbourhood, an errand to one chain\'s shop', further.ride && !!further.to && further.to !== further.from && /Фантастико|Kaufland|Billa|Lidl|Еконт|Спиди|Speedy|Econt|easybox|Box/i.test(further.shop), JSON.stringify(further));

  // ---- games on the street (the newer steps): a riddle with no marker, two pictures, posters
  // round three stops on foot, a lost cat asked after, a taxi followed to where it stops, a race
  const games = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
    const step = () => (me.quests.active ? me.quests.active.def.steps[me.quests.active.index] : null);
    const at = (spec) => g.world.resolveAnchor(spec);
    const hint = () => me.quests.active?.hint ?? '';
    const begin = (template) => {
      if (me.player.vehicle) me.vehicleUse.leave(true);
      me.wanted.clear();
      if (me.quests.active) me.quests.fail('');
      const lm = g.world.findLandmark('кв. Полигона'), home = g.world.findSafeSpawn(lm.x, lm.y);
      for (let k = 0; k < 6; k++) {
        me.player.place(home.x, home.y, 0);
        me.encounters.reset();
        const job = me.encounters.meet(8, 60, false, template);
        if (job && me.quests.start(job.quest.id)) return job;
      }
      return null;
    };
    // a car of the player's own to drive (one taken off the street would be a theft, and the police would come)
    const ownCar = (x, y, angle) => {
      const car = g.spawnVehicle('golf', x, y, angle);
      car.playerOwned = true;
      me.vehicleUse.enter(car);
      return car;
    };
    const out = {};
    // the riddle: no marker and no arrow, how warm you are; on foot at the place it is solved
    if (begin('riddle_hunt')) {
      run(2);
      const to = at(step().at);
      out.riddle = { marker: !!me.quests.marker(), side: !!me.gps.side(), hint: hint(), text: me.quests.objectiveText() };
      me.player.place(to.x, to.y, 0);
      run(5);
      out.riddle.done = !me.quests.active;
    }
    // two pictures: one the wrong way is not it, one facing it is
    if (begin('photo_course')) {
      out.photo = { shots: 0, missed: false };
      const w = g.world;
      for (let k = 0; k < 2 && step()?.type === 'PHOTO_OF'; k++) {
        const t = at(step().at);
        const spot = (a, d) => ({ x: t.x - Math.cos(a) * d * M, y: t.y - Math.sin(a) * d * M });
        const clear = (a) => [15, 10].every((d) => !w.isInsideBuilding(spot(a, d).x, spot(a, d).y)) && !w.raycast(spot(a, 18).x, spot(a, 18).y, t.x, t.y);
        const yaw = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4).find(clear);
        if (yaw === undefined) break;
        const p = spot(yaw, 15);
        me.player.place(p.x, p.y, yaw);
        run(2);
        me.sightseeing.snap(yaw + Math.PI, -0.1, 3);
        run(1);
        if (hint() === 'Не се вижда на снимката — приближи се и го хвани в средата') out.photo.missed = true;
        me.sightseeing.snap(yaw, -0.1, 3);
        run(2);
        out.photo.shots++;
      }
      out.photo.done = !me.quests.active;
    }
    // posters: by car a stop does not count; on foot, all three in any order
    if (begin('concert_posters')) {
      const stops = step().stops.map(at).reverse();
      const car = ownCar(stops[0].x, stops[0].y, 0);
      run(3);
      out.posters = { byCar: hint(), counts: [] };
      me.vehicleUse.leave(true);
      car.alive = false;
      for (const s of stops) {
        me.player.place(s.x, s.y, 0);
        run(3);
        out.posters.counts.push(me.quests.active ? hint() : 'done');
      }
      out.posters.done = !me.quests.active;
    }
    // the lost cat: two neighbours asked (each says their line), then found and brought back
    if (begin('lost_cat')) {
      out.cat = { talks: [] };
      for (let k = 0; k < 2 && step()?.type === 'TALK_TO_NPC'; k++) {
        const n = g.npcs.find((o) => o.alive && o.tag === step().tag && o.owner === me.id);
        if (!n) break;
        // beside them, from another side if someone else stood nearer and no conversation opened
        for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
          me.player.place(n.x + Math.cos(a) * 1.2 * M, n.y + Math.sin(a) * 1.2 * M, a + Math.PI);
          run(2);
          me.interaction.interact();
          if (me.dialog.active) break;
          run(1);
        }
        const talk = { who: n.character, dialog: me.dialog.tree?.id ?? '', text: '' };
        // when no conversation opened: what stood in its way
        if (!talk.dialog) talk.why = { prompt: me.interaction.prompt, d: Math.round(Math.hypot(n.x - me.player.x, n.y - me.player.y) / M * 10) / 10, car: !!me.player.vehicle, dead: me.player.dead, frozen: me.player.frost.frozen, state: me.state, indoor: me.player.indoor, npc: { active: n.active, frozen: n.frost.frozen, state: n.state, brain: n.brain } };
        for (let i = 0; i < 600 && me.dialog.active; i++) {
          talk.text = me.dialog.node?.text ?? talk.text;
          if (me.dialog.awaitingChoice) me.dialog.choose(0);
          else me.dialog.advance();
          run(1);
        }
        out.cat.talks.push(talk);
        run(2);
      }
      out.cat.search = step()?.type ?? '';
      const pk = g.pickups.find((o) => o.active && o.tag === step()?.tag && o.owner === me.id);
      if (pk) me.player.place(pk.x, pk.y, 0);
      run(20);
      const back = me.quests.marker();
      if (back) me.player.place(back.x + 1.5 * M, back.y, 0);
      run(20);
      out.cat.done = !me.quests.active;
    }
    // the taxi: it waits for someone behind a wheel, then drives itself off; kept up with, it stops where it was going
    if (begin('taxi_suitcase')) {
      const taxi = g.vehicles.find((v) => v.alive && v.tag === step().tag && v.owner === me.id);
      out.taxi = { spawned: !!taxi };
      if (taxi) {
        const goal = at(step().at);
        const from = { x: taxi.x, y: taxi.y };
        run(60);
        out.taxi.waited = Math.hypot(taxi.x - from.x, taxi.y - from.y) / M < 2 && hint() === 'Качи се в кола и се приближи — още не е тръгнала' && taxi.driver === 'ai';
        const car = ownCar(taxi.x - Math.cos(taxi.angle) * 12 * M, taxi.y - Math.sin(taxi.angle) * 12 * M, taxi.angle);
        // kept up with: the player's car stood 14 m behind it every half second (never rammed into it;
        // a police car it is put onto is no crime of the player's)
        const behind = () => {
          Object.assign(car, { x: taxi.x - Math.cos(taxi.angle) * 14 * M, y: taxi.y - Math.sin(taxi.angle) * 14 * M, angle: taxi.angle, vx: 0, vy: 0, health: car.def.health });
          car.onFire = false;
          me.wanted.clear();
        };
        // the way it still has to go, along its route
        const ahead = () => {
          const b = taxi.brain;
          if (!b?.path.length) return Infinity;
          let d = 0, x = taxi.x, y = taxi.y;
          for (const n of b.path.slice(b.pathI)) [d, x, y] = [d + Math.hypot(n.x - x, n.y - y), n.x, n.y];
          return (d + Math.hypot(goal.x - x, goal.y - y)) / M;
        };
        run(30);
        behind();
        let t = 0;
        for (; t < 20 && !taxi.brain?.path.length; t += 0.5) [run(30), behind()];
        const first = ahead();
        // 30 s of it from when its route is known (asked of `g.routes`, a little each step: it may take a while)
        out.taxi.routeAt = t;
        for (const end = t + 30; t < end && step()?.type === 'FOLLOW'; t += 0.5) [run(30), behind()];
        out.taxi.drove = Math.round(first - ahead());
        // the rest of a long way round is skipped: it is put on its route's last stretch
        const b = taxi.brain;
        const last = b?.path[b.path.length - 2] ?? b?.path[0];
        if (last && step()?.type === 'FOLLOW') {
          Object.assign(taxi, { x: last.x, y: last.y, vx: 0, vy: 0 });
          b.pathI = Math.max(0, b.path.length - 1);
        }
        for (; t < 120 && step()?.type === 'FOLLOW'; t += 0.5) [run(30), behind()];
        out.taxi.left = Math.round(Math.hypot(taxi.x - goal.x, taxi.y - goal.y) / M);
        out.taxi.secs = t;
        out.taxi.next = step()?.type ?? 'none';
      }
    }
    // the race: the count beside the rival, it drives off; the player at the finish first wins
    const race = begin('street_race');
    if (race) {
      const rival = g.vehicles.find((v) => v.alive && v.tag === step().tag && v.owner === me.id);
      out.race = { spawned: !!rival };
      if (rival) {
        const goal = at(step().at);
        const car = ownCar(rival.x + Math.cos(rival.angle + Math.PI / 2) * 4 * M, rival.y + Math.sin(rival.angle + Math.PI / 2) * 4 * M, rival.angle);
        run(30);
        out.race.count = hint();
        for (let i = 0; i < 600 && !me.quests.active?.started; i++) run(1);
        // what it drives in 8 s (along the streets: it may have to turn round first)
        let off = 0;
        for (let i = 0; i < 60 * 8; i++) {
          const x = rival.x, y = rival.y;
          run(1);
          off += Math.hypot(rival.x - x, rival.y - y) / M;
        }
        out.race.off = Math.round(off);
        car.x = goal.x;
        car.y = goal.y;
        car.vx = car.vy = 0;
        run(5);
        out.race.won = !me.quests.active && me.messages.banner?.title === 'ПОРЪЧКАТА Е ИЗПЪЛНЕНА';
      }
    }
    // the sleeping baby: over 40 km/h with them aboard, a warning (the next times, the end)
    if (begin('sleeping_baby')) {
      const giver = g.npcs.find((o) => o.alive && o.tag === step().withNpc && o.owner === me.id);
      out.baby = { limit: step().maxKmh, warned: '', giver: !!giver };
      // the car beside them, as after the talk, facing a way with 40 m clear of walls
      const w = g.world, from = giver ?? me.player;
      const yaw = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4).find((a) => !w.raycast(from.x, from.y, from.x + Math.cos(a) * 40 * M, from.y + Math.sin(a) * 40 * M)) ?? 0;
      const start = { x: from.x + Math.cos(yaw) * 3 * M, y: from.y + Math.sin(yaw) * 3 * M };
      const car = ownCar(start.x, start.y, yaw);
      // no other car on that way (a parked one there would stop it, a crash at 60 set it on fire)
      const clearCars = () => {
        for (const o of g.vehicles) if (o !== car && Math.hypot(o.x - car.x, o.y - car.y) < 60 * M) o.alive = false;
      };
      clearCars();
      // fast before they are aboard: nothing yet
      car.vx = Math.cos(car.angle) * (60 / 3.6) * M;
      car.vy = Math.sin(car.angle) * (60 / 3.6) * M;
      run(120);
      out.baby.early = me.quests.active?.strikes ?? -1;
      // back to pick them up: the car stands 3 m from them, on their way to it (else where it stood first), whole
      const a = Math.atan2(car.y - from.y, car.x - from.x);
      const back = { x: from.x + Math.cos(a) * 3 * M, y: from.y + Math.sin(a) * 3 * M };
      Object.assign(car, w.isInsideBuilding(back.x, back.y) ? start : back, { angle: yaw, vx: 0, vy: 0, health: car.def.health });
      car.onFire = false;
      // they climb in
      for (let i = 0; i < 900 && !car.passengers.length; i++) {
        car.vx = car.vy = 0;
        run(1);
      }
      out.baby.aboard = car.passengers.length;
      // over the limit with them aboard, along that clear way again
      Object.assign(car, start, { angle: yaw, vx: 0, vy: 0 });
      clearCars();
      for (let i = 0; i < 360 && !out.baby.warned; i++) {
        car.vx = Math.cos(car.angle) * (60 / 3.6) * M;
        car.vy = Math.sin(car.angle) * (60 / 3.6) * M;
        g.step(1 / 60);
        if (/40 км\/ч/.test(hint())) out.baby.warned = hint();
      }
      out.baby.going = !!me.quests.active;
      me.quests.fail('');
    }
    if (me.player.vehicle) me.vehicleUse.leave(true);
    return out;
  });
  check('a sleeping baby: fast before they are aboard is nothing; over 40 km/h with them a warning, not yet the end', games.baby?.limit === 40 && games.baby.early === 0 && games.baby.aboard === 1 && !!games.baby.warned && games.baby.going, JSON.stringify(games.baby));
  check('a riddle: no marker, no arrow, how warm you are; on foot at the place it is solved', games.riddle && !games.riddle.marker && !games.riddle.side && /Студено|Хладно|Топло|Горещо/.test(games.riddle.hint) && games.riddle.done, JSON.stringify(games.riddle));
  check('two pictures for the course: one facing away does not count, one facing the place does', games.photo?.missed && games.photo.shots === 2 && games.photo.done, JSON.stringify(games.photo));
  check('posters round three stops: by car they do not count, on foot in any order they do', /Слез от колата/.test(games.posters?.byCar ?? '') && games.posters.counts.join() === '1 от 3,2 от 3,done' && games.posters.done, JSON.stringify(games.posters));
  check('the lost cat: two neighbours asked, each saying their line, then found and brought back', games.cat?.talks.length === 2 && games.cat.talks.every((t) => t.dialog.includes('.say') && t.text.length > 20) && games.cat.search === 'FIND_ITEM' && games.cat.done, JSON.stringify(games.cat));
  check('a taxi to follow: it waits for a driver, then drives itself to where it was going', games.taxi?.waited && games.taxi.drove > 100 && games.taxi.left < 15 && games.taxi.next === 'GO_TO_LOCATION', JSON.stringify(games.taxi));
  check('a race: the count beside the rival, it drives off, the first at the finish wins', /^\d…$/.test(games.race?.count ?? '') && games.race.off > 20 && games.race.won, JSON.stringify(games.race));

  // ---- a lorry with its trailer: take the wheel of a tractor unit, pull away and turn (real keys), the trailer follows
  await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const f = me.focus();
    const tractor = g.spawnVehicle('actros', f.x, f.y, 0);
    for (const o of g.vehicles) if (o !== tractor && o.towedById !== tractor.id && Math.hypot(o.x - tractor.x, o.y - tractor.y) < 40 * M) o.alive = false;
    if (me.player.vehicle) me.vehicleUse.leave(true);
    me.vehicleUse.enter(tractor);
    window.__artic = { tractor, trailerId: tractor.trailerId, from: { x: f.x, y: f.y }, worst: 0, bend: 0 };
  });
  const haul = (n) => game((n) => {
    const g = window.__game, me = window.__me, M = 14, a = window.__artic, t = a.tractor;
    const trailer = g.vehicles.find((v) => v.towedById === t.id);
    for (let i = 0; i < n && trailer; i++) {
      g.step(1 / 60);
      const h = t.localToWorld(-t.def.tows.at * M, 0), p = trailer.localToWorld(trailer.halfL - trailer.def.towed.kingpin * M, 0);
      a.worst = Math.max(a.worst, Math.hypot(h.x - p.x, h.y - p.y) / M);
      a.bend = Math.max(a.bend, Math.abs(Math.atan2(Math.sin(t.angle - trailer.angle), Math.cos(t.angle - trailer.angle))));
    }
    return !!trailer;
  }, n);
  await page.keyboard.down('w');
  await page.waitForTimeout(100);
  await haul(150);
  await page.keyboard.down('d');
  await page.waitForTimeout(100);
  const hasTrailer = await haul(200);
  await page.keyboard.up('d');
  await page.keyboard.up('w');
  await page.waitForTimeout(400);
  await shot('2d-lorry');
  const artic = await game(() => {
    const g = window.__game, me = window.__me, a = window.__artic, t = a.tractor;
    const out = { driving: me.player.vehicle === t, metres: Math.hypot(t.x - a.from.x, t.y - a.from.y) / 14, worst: a.worst, bend: a.bend };
    me.vehicleUse.leave(true);
    t.alive = false;
    return out;
  });
  artic.trailer = hasTrailer;
  await steps(2);
  const trailerGone = await game(() => !window.__game.vehicles.some((v) => v.id === window.__artic.trailerId));
  check('drives an articulated lorry: the trailer follows round the corner', artic.driving && artic.trailer && artic.metres > 10 && artic.worst < 0.1 && artic.bend > 0.15, JSON.stringify(artic));
  check('the trailer goes with its tractor', trailerGone);

  // ---- a police car: H switches its siren on and off, the car ahead pulls over to the kerb for it
  const lane = await game(() => {
    const g = window.__game, me = window.__me, M = 14;
    const civ = g.vehicles.find((v) => v.alive && v.brain?.kind === 'traffic' && v.brain.faction === 'civ' && v.brain.edge && v.speed > 3 * M && !v.def.towed && !v.def.tows);
    if (!civ) return null;
    const c = Math.cos(civ.angle), s = Math.sin(civ.angle);
    const unit = g.spawnVehicle('police', civ.x - c * 14 * M, civ.y - s * 14 * M, civ.angle);
    unit.playerOwned = true;
    me.vehicleUse.enter(unit);
    window.__siren = { unit, civ, speed: civ.speed };
    return civ.id;
  });
  await page.keyboard.press('h');
  const sirenOn = await until(() => window.__siren?.unit.sirenOn, 3000).then((h) => !!h);
  await steps(150);
  const yielded = await game(() => {
    const { unit, civ, speed } = window.__siren;
    return { on: unit.sirenOn, heard: window.__me.audio.sirenLevel, aside: civ.brain?.aside ?? -1, slowed: civ.speed < speed * 0.6, horn: unit.hornTimer };
  });
  await page.keyboard.press('h');
  const sirenOff = await until(() => window.__siren && !window.__siren.unit.sirenOn, 3000).then((h) => !!h);
  await game(() => {
    window.__me.vehicleUse.leave(true);
    window.__siren.unit.alive = false;
    // a knock the street gave the police car meanwhile (a star, an arrest) is no part of what comes next
    window.__me.wanted.clear();
  });
  check('a police car: H switches the siren on (heard, no horn) and off again', lane !== null && sirenOn && yielded.on && yielded.heard > 0.5 && yielded.horn <= 0 && sirenOff, JSON.stringify({ lane, sirenOn, sirenOff, ...yielded }));
  check('the car ahead pulls over and slows for the siren', yielded.aside > 0.5 && yielded.slowed, JSON.stringify(yielded));

  // ---- the views, map, pause. V: third person ⇄ first person
  await page.keyboard.press('v');
  await until(() => window.__me.views.current.id === 'eye');
  // the mouse turns the view; W walks where you look (yaw set directly: no pointer lock headless)
  const walk = await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    p.lookYaw = p.angle + 1.1;
    p.lookPitch = 0;
    return { x: p.x, y: p.y, yaw: p.lookYaw };
  });
  await page.keyboard.down('w');
  await page.waitForTimeout(100);
  await steps(45);
  await page.keyboard.up('w');
  await page.waitForTimeout(400);
  const walked = await game(() => ({ x: window.__me.player.x, y: window.__me.player.y }));
  const off = Math.abs(Math.atan2(Math.sin(Math.atan2(walked.y - walk.y, walked.x - walk.x) - walk.yaw), Math.cos(Math.atan2(walked.y - walk.y, walked.x - walk.x) - walk.yaw)));
  const metres = Math.hypot(walked.x - walk.x, walked.y - walk.y) / 14;
  check('first person: W walks where you look', metres > 1 && off < 0.35, `${metres.toFixed(1)} m, ${((off * 180) / Math.PI).toFixed(0)}° off`);
  await shot('4-first-person');
  await page.keyboard.press('v');
  await until(() => window.__me.views.current.id === 'shoulder');
  await page.waitForTimeout(600);
  check('V switches back to third person', (await game(() => window.__me.views.current.id)) === 'shoulder');
  await shot('4-third-person');
  await page.keyboard.press('Tab');
  await until(() => window.__me.mapOpen);
  check('Tab opens the map', await game(() => window.__me.mapOpen));
  await shot('5-map');
  await page.keyboard.press('Tab');
  await until(() => !window.__me.mapOpen);
  await page.keyboard.press('Escape');
  await until(() => window.__me.state === 'paused' && window.__me.session.hasSave);
  const pause = await game(() => ({ state: window.__me.state, saved: window.__me.session.hasSave }));
  check('Esc pauses and saves', pause.state === 'paused' && pause.saved);
  await shot('5a-pause');
  // the diagnostics panel: ДАННИ on the pause screen shows it (kept in the browser), its first reading a second later, F3 hides it
  const diagBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'diag')?.rect);
  if (diagBtn) await page.mouse.click(diagBtn.x + diagBtn.w / 2, diagBtn.y + diagBtn.h / 2);
  await until(() => window.__renderer.diag.reading !== null, 5000);
  const diag = await game(() => {
    const r = window.__renderer.diag.reading;
    return { on: window.__renderer.diag.on, kept: localStorage.getItem('poligona.diag'), fps: r?.fps ?? 0, calls: r?.draws.calls ?? 0, frameMs: r?.frameMs ?? 0, requests: !!r?.requests };
  });
  await shot('5e-diagnostics');
  await page.keyboard.press('F3');
  await until(() => !window.__renderer.diag.on);
  const diagOff = await game(() => ({ on: window.__renderer.diag.on, kept: localStorage.getItem('poligona.diag'), reading: window.__renderer.diag.reading }));
  check('the diagnostics panel: ДАННИ shows it with a reading a second (kept in the browser), F3 hides it', !!diagBtn && diag.on && diag.kept === '1' && diag.fps > 0 && diag.calls > 0 && diag.requests && !diagOff.on && diagOff.kept === '0' && diagOff.reading === null, JSON.stringify({ diag, diagOff: { ...diagOff, reading: !!diagOff.reading } }));
  // every few seconds the page tells our server of itself: the reading, the device, the player; the server takes it
  const told = await game(() => ({ sent: window.__renderer.report.sent, status: window.__renderer.report.answered, line: window.__renderer.report.last }));
  const tl = told.line;
  check(
    "the page tells our server of itself every few seconds: the reading, the device and the player, and the server takes it",
    told.sent > 0 && told.status === 204 && tl?.v === 1 && typeof tl.session === 'string' && tl.fps > 0 && tl.draws?.calls > 0 && !!tl.device?.gpu && tl.device.cores > 0 && !!tl.requests && typeof tl.at?.x === 'number' && ['playing', 'paused'].includes(tl.state),
    JSON.stringify({ lines: told.sent, status: told.status, line: tl && { v: tl.v, fps: tl.fps, state: tl.state, gpu: tl.device?.gpu, cores: tl.device?.cores, seconds: tl.seconds, keys: Object.keys(tl).length } }),
  );
  // achievements: the neighbourhood the game starts in is earned within moments, paid and kept in the save
  const earned = await game(() => ({ ids: window.__me.stats.seen.achievement ?? [], kept: JSON.parse(localStorage.getItem('poligona-nights-save-v1') ?? '{}').stats?.seen?.achievement ?? [], book: window.__game.achievements.list.length }));
  // (the district's map: its neighbourhoods have streets, the rest of Sofia only its parks and monuments)
  check('achievements: one is earned as soon as its stat gets there, and kept in the save', earned.ids.some((id) => id.startsWith('hood.in.')) && earned.kept.some((id) => id.startsWith('hood.in.')) && earned.kept.every((id) => earned.ids.includes(id)) && earned.book > 500, JSON.stringify({ earned: earned.ids.length, kept: earned.kept.length, book: earned.book, ids: earned.ids.slice(0, 8) }));
  // the stats page: its button on the pause screen, Esc back to the pause screen
  const statsBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'stats')?.rect);
  if (statsBtn) await page.mouse.click(statsBtn.x + statsBtn.w / 2, statsBtn.y + statsBtn.h / 2);
  await until(() => window.__me.page.open === 'stats' && window.__me.ui.buttons.some((b) => b.id === 'page_back'));
  const statsPage = await game(() => ({ open: window.__me.page.open === 'stats', drive: window.__me.stats.n.drive ?? 0, districts: window.__me.stats.seen.district?.length ?? 0 }));
  await shot('5b-stats');
  check('the pause screen opens the stats page, with the km driven and the neighbourhood counted', statsPage.open && statsPage.drive > 2 && statsPage.districts >= 1, JSON.stringify(statsPage));
  await page.keyboard.press('Escape');
  await until(() => !window.__me.page.open);
  check('Esc on the stats page goes back to the pause screen', await game(() => !window.__me.page.open && window.__me.state === 'paused'));
  // the achievements page: its button on the pause screen, a tab, a page on, НАЗАД
  const achBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'achievements')?.rect);
  if (achBtn) await page.mouse.click(achBtn.x + achBtn.w / 2, achBtn.y + achBtn.h / 2);
  await until(() => window.__me.page.open === 'achievements' && window.__me.ui.buttons.some((b) => b.id === 'ach_tab_6'));
  await shot('5c-achievements');
  const hoodTab = await game(() => window.__me.ui.buttons.find((b) => b.id === 'ach_tab_6')?.rect);
  if (hoodTab) await page.mouse.click(hoodTab.x + hoodTab.w / 2, hoodTab.y + hoodTab.h / 2);
  await until(() => window.__me.page.tab === 6 && window.__me.ui.buttons.some((b) => b.id === 'page_next'));
  // an earned one's row makes its name the player's title; the save keeps it
  const wear = await game(() => window.__me.ui.buttons.find((b) => b.id.startsWith('title:hood.in.')));
  if (wear) await page.mouse.click(wear.rect.x + wear.rect.w / 2, wear.rect.y + wear.rect.h / 2);
  await until(() => !!window.__me.title);
  await shot('5c-achievements-title');
  const worn = await game(() => {
    window.__me.session.save();
    return { title: window.__me.title, kept: JSON.parse(localStorage.getItem('poligona-nights-save-v1') ?? '{}').title ?? '' };
  });
  check('an earned achievement chosen on its page is the player\'s title, kept in the save', !!wear && worn.title === wear.id.slice('title:'.length) && worn.kept === worn.title, JSON.stringify(worn));
  const nextBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'page_next')?.rect);
  if (nextBtn) await page.mouse.click(nextBtn.x + nextBtn.w / 2, nextBtn.y + nextBtn.h / 2);
  await until(() => window.__me.page.first > 0);
  await shot('5d-achievements-hoods');
  const achPage = await game(() => ({ open: window.__me.page.open, tab: window.__me.page.tab, first: window.__me.page.first, rows: window.__me.page.rows }));
  const backBtn = await game(() => window.__me.ui.buttons.find((b) => b.id === 'page_back')?.rect);
  if (backBtn) await page.mouse.click(backBtn.x + backBtn.w / 2, backBtn.y + backBtn.h / 2);
  await until(() => !window.__me.page.open);
  check('the pause screen opens the achievements page: a tab, a page on, НАЗАД back', achPage.open === 'achievements' && achPage.tab === 6 && achPage.first === achPage.rows && (await game(() => !window.__me.page.open && window.__me.state === 'paused')), JSON.stringify(achPage));
  await page.keyboard.press('Escape');
  await until(() => window.__me.state === 'playing');

  // ---- photo mode: C, the mouse turns the camera round the hero, Space takes a sharper picture (downloaded), Esc gives the view back
  await photoChecks();
  // ---- a monument: its red column, a steady prompt near it, photo mode saying it is in the picture, a picture of it counts it and tells who it is for, ОК
  await monumentChecks();

  // ---- the day: T jumps to the next part of the day; a sunset over the west
  const day0 = await game(() => window.__game.clock.phase.id);
  await page.keyboard.press('t');
  // polled by hand: the game's frames take the key (a software GPU makes them slow)
  for (let i = 0; i < 50 && (await game(() => window.__game.clock.phase.id)) === day0; i++) await page.waitForTimeout(200);
  const day1 = await game(() => window.__game.clock.phase.id);
  check('T jumps to the next part of the day', day1 !== day0, `${day0} → ${day1}`);
  await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    g.clock.set(21.92);
    p.lookYaw = Math.PI;
    p.lookPitch = 0.12;
  });
  await page.waitForTimeout(600);
  await shot('4-sunset');
  // night: the street lamps come on and light the street round the player
  await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    g.clock.set(23.6);
    p.lookYaw = Math.PI / 2;
    p.lookPitch = 0.25;
  });
  await page.waitForTimeout(1500);
  const lamps = await game(() => {
    const u = window.__renderer.scene.lamps.uniforms;
    return { lit: u.uLampCount.value, on: u.uLampOn.value };
  });
  await shot('4-night');
  check('street lamps light the night', lamps.lit > 4 && lamps.on > 0.9, JSON.stringify(lamps));
  // ... and so do the headlights of the cars round the player (their own car, whatever else is about); by day nothing does
  await game(() => {
    const g = window.__game, me = window.__me, p = me.player;
    const mine = p.vehicle;
    if (mine && !mine.wreck && !mine.onFire) return;
    if (mine) me.vehicleUse.leave(true);
    const f = me.focus();
    me.vehicleUse.enter(g.spawnVehicle(g.vehicles.find((v) => v.alive && !v.def.towed && !v.def.tows).def.id, f.x, f.y, 0));
  });
  await page.waitForFunction(() => window.__renderer.scene.beams.count > 0, null, { timeout: 5000, polling: 100 }).catch(() => {});
  const beamsNight = await game(() => window.__renderer.scene.beams.count);
  await game(() => window.__game.clock.set(12));
  await page.waitForFunction(() => window.__renderer.scene.beams.count === 0, null, { timeout: 5000, polling: 100 }).catch(() => {});
  const beamsDay = await game(() => window.__renderer.scene.beams.count);
  check('headlights light the street ahead of the cars at night, and not by day', beamsNight > 0 && beamsDay === 0, `${beamsNight} cars at night, ${beamsDay} by day`);

  // ---- a minute of simulation with the street running (and the clock: 16 hours of day in 9 minutes)
  const soak = await game(() => {
    const g = window.__game, me = window.__me;
    const t0 = performance.now();
    g.clock.set(9);
    for (let i = 0; i < 3600; i++) g.step(1 / 60);
    return { ms: performance.now() - t0, vehicles: g.vehicles.length, npcs: g.npcs.length, hour: g.clock.hour };
  });
  check('60 s of simulation', soak.vehicles > 5 && soak.npcs > 5, `${(soak.ms / 3600).toFixed(2)} ms/step, ${soak.vehicles} cars, ${soak.npcs} people`);
  check('the clock runs: a minute is 1 h 47 min of day', Math.abs(soak.hour - (9 + 16 / 9)) < 0.05, `09:00 → ${soak.hour.toFixed(2)} h`);

  // ---- far from Poligona life still spawns round the player
  await game(() => {
    const g = window.__game, me = window.__me;
    const b = g.world.bounds;
    const hit = g.world.nav.nearestEdge(b.minX + (b.maxX - b.minX) * 0.12, b.minY + (b.maxY - b.minY) * 0.82, 6000);
    const p = me.player;
    if (p.vehicle) p.vehicle = null;
    p.x = p.px = hit.x;
    p.y = p.py = hit.y;
    for (let i = 0; i < 30; i++) g.step(1 / 60);
  });
  // let the camera follow (people the old view still sees are not taken away)
  await page.waitForTimeout(600);
  const far = await game(() => {
    const g = window.__game, me = window.__me;
    const p = me.player;
    for (let i = 0; i < 600; i++) g.step(1 / 60);
    const near = (e) => Math.hypot(e.x - p.x, e.y - p.y) < 120 * 14;
    return { x: Math.round(p.x / 14), y: Math.round(p.y / 14), cars: g.vehicles.filter(near).length, people: g.npcs.filter(near).length };
  });
  await page.waitForTimeout(800);
  await shot('6-far-edge');
  check('life at the far edge of the map', far.cars > 2 && far.people > 2, `at ${far.x},${far.y} m: ${far.cars} cars, ${far.people} people`);

  // ---- without the aerial photos (how a public build looks): the maps fall back to OSM
  await page.goto(`${game0}&imagery=off`);
  await until(() => window.__game && window.__renderer, 60000);
  await page.keyboard.press('n');
  await until(() => window.__me.state === 'playing');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Tab');
  await until(() => window.__me.mapOpen);
  await page.waitForTimeout(500);
  const plain = await game(() => ({ imagery: window.__game.world.imagery, state: window.__me.state, map: window.__me.mapOpen }));
  await shot('7-no-imagery-map');
  check('plays without aerial photos', plain.imagery === null && plain.state === 'playing' && plain.map);
  await page.waitForTimeout(500);
  // the phone gets the (software) GPU to itself
  await shut(page);
  await peopleChecks();
  await phoneChecks();
  await sharedChecks();
  check('no console errors', errors.length === 0, [...errors.slice(0, 5), ...(errors.length ? loadsFailed.slice(0, 5).map((f) => `failed: ${f}`) : [])].join(' | '));
} catch (err) {
  check('smoke run', false, String(err?.stack ?? err));
} finally {
  await browser.close();
  await server.close();
  gameServer?.kill();
}

/**
 * A JPEG's size, how much its pixels differ (a blank picture: almost not at all), and, drawn
 * in `tiles` × `tiles` tiles, whether it breaks along their edges: across each edge pixels may
 * differ no more than across the lines beside it (a tile lighter, darker or blended otherwise
 * than its neighbour shows up there; on the flat ground and fog of `?google=off` it stands out).
 */
function picture(bytes, tiles = 1) {
  const img = jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 2048 });
  const { width: W, height: H, data: d } = img;
  let n = 0, sum = 0, sq = 0;
  for (let i = 0; i < d.length; i += 4 * 101) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    sum += l;
    sq += l * l;
    n++;
  }
  const mean = sum / n;
  const L = (x, y) => { const i = (y * W + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  const across = {
    x: (x) => { let s = 0, k = 0; for (let y = 0; y < H; y += 2, k++) s += Math.abs(L(x, y) - L(x - 1, y)); return s / k; },
    y: (y) => { let s = 0, k = 0; for (let x = 0; x < W; x += 2, k++) s += Math.abs(L(x, y) - L(x, y - 1)); return s / k; },
  };
  const seams = [];
  for (const [axis, size] of [['x', W], ['y', H]]) {
    for (let k = 1; k < tiles; k++) {
      const at = Math.round((k * size) / tiles);
      let beside = 0;
      for (let o = 2; o <= 12; o++) beside = Math.max(beside, across[axis](at - o), across[axis](at + o));
      const edge = across[axis](at);
      if (edge > beside * 2 + 0.3) seams.push(`${axis}=${at}: ${edge.toFixed(2)} (beside ${beside.toFixed(2)})`);
    }
  }
  return { w: W, h: H, mean: +mean.toFixed(1), spread: +Math.sqrt(sq / n - mean * mean).toFixed(1), seams };
}

/** Where the camera is (from the hero or their car) and looks, and the view the player picked: photo mode must give them back as they were. */
function viewOf() {
  const me = window.__me, c = window.__renderer.scene.camera, p = me.player, f = me.focus();
  const d = c.getWorldDirection(c.position.clone());
  return { id: me.views.current.id, yaw: p.lookYaw, pitch: p.lookPitch, x: c.position.x - f.x / 14, y: c.position.y, z: c.position.z - f.y / 14, dx: d.x, dy: d.y, dz: d.z, fov: c.fov };
}
function sameView(a, b) {
  return a.id === b.id && Math.abs(a.yaw - b.yaw) < 0.01 && Math.abs(a.pitch - b.pitch) < 0.01 && a.fov === b.fov && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.1 && Math.hypot(a.dx - b.dx, a.dy - b.dy, a.dz - b.dz) < 0.02;
}

/** Photo mode on a computer: the main page, on foot in third person. */
async function photoChecks() {
  await page.waitForTimeout(400);
  const before = await game(viewOf);
  await page.keyboard.press('c');
  await until(() => window.__me.photo.open);
  await page.waitForTimeout(400);
  const opened = await game(() => ({ open: window.__me.photo.open, halted: window.__me.halted, minimap: window.__me.ui.minimapRect, buttons: window.__me.ui.buttons.map((b) => b.id).join() }));
  check('C opens photo mode: the HUD gives way to a shutter and ✕, the player is out of the action', opened.open && opened.halted && !opened.minimap && opened.buttons === 'shutter,close_photo', JSON.stringify(opened));
  // a drag turns the camera round the hero; the wheel takes it further
  const o0 = await game(() => ({ yaw: window.__me.photo.yaw, dist: window.__me.photo.dist, x: window.__renderer.scene.camera.position.x, z: window.__renderer.scene.camera.position.z }));
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.waitForTimeout(250);
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(400 + i * 30, 300 - i * 4);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(250);
  await page.mouse.up();
  await page.mouse.wheel(0, 300);
  await until((d) => window.__me.photo.dist > d * 1.1, 5000, o0.dist);
  await page.waitForTimeout(400);
  const o1 = await game(() => ({ yaw: window.__me.photo.yaw, dist: window.__me.photo.dist, x: window.__renderer.scene.camera.position.x, z: window.__renderer.scene.camera.position.z }));
  check('photo mode: a drag turns the camera round the hero, the wheel takes it further', o1.yaw - o0.yaw > 0.5 && o1.dist > o0.dist * 1.1 && Math.hypot(o1.x - o0.x, o1.z - o0.z) > 1, `${(o1.yaw - o0.yaw).toFixed(2)} rad, ${o0.dist.toFixed(1)} → ${o1.dist.toFixed(1)} m`);
  await shot('11-photo-mode');
  // Space: the picture, sharper than the screen, downloaded under a name of its own
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }).catch(() => null), page.keyboard.press('Space')]);
  const name = download?.suggestedFilename() ?? '';
  if (download) await download.saveAs(`${outDir}/11-photo.jpg`);
  const taken = await game(() => {
    const l = window.__renderer.photos.last;
    return l && { w: l.w, h: l.h, tiles: l.tiles, drawMs: Math.round(l.drawMs), encodeMs: Math.round(l.encodeMs), fate: l.fate, toast: window.__me.messages.toasts.at(-1)?.text ?? '' };
  });
  const file = download ? picture(readFileSync(`${outDir}/11-photo.jpg`), taken?.tiles) : null;
  check(
    'photo mode: Space takes a picture sharper than the screen (3× its pixels a side), not blank, downloaded with a notice',
    /^poligona-\d{4}-\d\d-\d\d-\d{6}\.jpg$/.test(name) && !!file && file.w === taken?.w && file.h === taken?.h && file.w > 3830 && file.w <= 3840 && Math.abs(file.w / file.h - 1280 / 800) < 0.01 && file.spread > 6 && taken.fate === 'downloaded' && /запазена/.test(taken.toast),
    `${name} ${JSON.stringify(file)} ${JSON.stringify(taken)}`,
  );
  // Esc leaves: the view is back as it was
  await page.keyboard.press('Escape');
  await until(() => !window.__me.photo.open);
  await page.waitForTimeout(500);
  const after = await game(viewOf);
  check('photo mode: the picture is drawn in tiles, and is seamless along their edges', taken?.tiles > 1 && !!file && file.seams.length === 0, `${taken?.tiles}×${taken?.tiles} tiles ${file?.seams.join('; ') ?? ''}`);
  check('Esc leaves photo mode and gives the view back as it was', !(await game(() => window.__me.photo.open)) && sameView(before, after), JSON.stringify({ before, after }));
}

/**
 * Puts the hero on foot `metres` before Димитър Списаревски's monument (in the district), on a
 * side the camera sees it from with no wall between, facing it (a page function: its game alone).
 */
function beforeMonument(metres) {
  const g = window.__game, me = window.__me, M = 14, w = g.world;
  const m = [...g.sights.byId.values()].find((s) => s.kind === 'monument' && s.name === 'Димитър Списаревски');
  if (!m) return null;
  const at = (a, d) => ({ x: m.x - Math.cos(a) * d * M, y: m.y - Math.sin(a) * d * M });
  const open = (a, d) => !w.isInsideBuilding(at(a, d).x, at(a, d).y);
  const clear = (a) => open(a, 10) && open(a, 6) && !w.raycast(at(a, 10).x, at(a, 10).y, m.x, m.y);
  const yaw = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4).find(clear);
  if (yaw === undefined) return null;
  if (me.player.vehicle) me.vehicleUse.leave(true);
  me.wanted.clear();
  const d = [metres, 20, 12, 6].find((d) => d <= metres && open(yaw, d)) ?? 6;
  const p = at(yaw, d);
  me.player.place(p.x, p.y, yaw);
  me.player.lookYaw = yaw;
  me.player.lookPitch = 0.08;
  return { id: m.id, yaw, d, seen: (me.stats.seen.monument ?? []).includes(m.id) };
}

/** Of the card a photographed monument opened: what it says, and whether photo mode gave way to it. */
function monumentCard() {
  const d = window.__me.dialog;
  const c = d.node?.card;
  return c ? { title: c.title, kind: c.kind, from: c.from, text: d.node.text.slice(0, 80), photo: window.__me.photo.open } : null;
}

/** Димитър Списаревски's monument: the red column over it, the notice near it, a picture of it, its card, ОК. */
async function monumentChecks() {
  const far = await game(beforeMonument, 30);
  await page.waitForTimeout(900);
  const column = await game(() => window.__renderer.scene.sightMarks.mesh.count);
  await shot('11b-monument-column');
  check('a red column stands over a monument not yet photographed', !!far && !far.seen && column > 0, JSON.stringify({ far, column }));
  const near = await game(beforeMonument, 6);
  await until(() => window.__me.sightHint.now()?.name === 'Димитър Списаревски', 5000);
  await page.waitForTimeout(300);
  await shot('11b-monument-prompt');
  const urged = await game(() => window.__me.sightHint.now()?.name === 'Димитър Списаревски');
  // C, the camera turned to it, Space: the picture (downloaded), the monument found, its card
  await page.keyboard.press('c');
  await until(() => window.__me.photo.open);
  await game((yaw) => {
    window.__me.photo.yaw = yaw;
    window.__me.photo.pitch = -0.15;
  }, near?.yaw ?? 0);
  await page.waitForTimeout(400);
  const framed = await game(() => window.__me.sightHint.now()?.framed === true);
  await shot('11b-monument-framed');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }).catch(() => null), page.keyboard.press('Space')]);
  await until(() => !!window.__me.dialog.node?.card, 10000);
  await until(() => !window.__me.photo.open, 3000);
  await page.keyboard.press('Space');
  await until(() => window.__me.dialog.awaitingChoice, 15000);
  const card = await game(monumentCard);
  await shot('11c-monument-card');
  await page.keyboard.press('1');
  await until(() => !window.__me.dialog.active);
  const after = await game((id) => ({ seen: (window.__me.stats.seen.monument ?? []).includes(id), talking: window.__me.dialog.active, count: window.__renderer.scene.sightMarks.mesh.count }), near?.id ?? '');
  check(
    'a monument: near it the player is told to photograph it, photo mode says it is in the picture; its picture finds it and opens its card (who it is for), ОК closes it',
    !!near && urged && framed && !!download && card?.title === 'Димитър Списаревски' && /Списаревски \(1916/.test(card.text) && !card.photo && after.seen && !after.talking,
    JSON.stringify({ near, urged, framed, download: !!download, card, after }),
  );
}

/** Real people: the hero and the people near them are rigged, animated bodies; the people lab opens. */
async function peopleChecks() {
  const p = await browser.newPage({ viewport: { width: 960, height: 600 } });
  watch(p);
  const wait = (fn, ms = 20000) => p.waitForFunction(fn, null, { timeout: ms, polling: 100 }).catch(() => {});
  await p.goto(game0);
  await wait(() => window.__renderer?.scene.actors.real?.ready);
  await p.keyboard.press('n');
  await wait(() => window.__me.state === 'playing');
  await p.waitForTimeout(500);
  await p.keyboard.press('f');
  await wait(() => !window.__me.player.vehicle);
  // a body is loaded when someone near first wears it
  await wait(() => window.__renderer.scene.actors.real.stats.shown > 0, 10000);
  const real = await p.evaluate(() => ({ ...window.__renderer.scene.actors.real.stats, failed: window.__renderer.scene.actors.real.failed }));
  await p.screenshot({ path: `${outDir}/8-real-people.jpg`, type: 'jpeg', quality: 80 });
  check('real people: the hero is a rigged, animated body', real.shown > 0 && !real.failed, `${real.shown} shown, ${Math.round(real.bytes / 1024)} KB ${real.failed}`);
  await retriedPeopleCheck();
  await p.goto(`${url}peoplelab.html`);
  await p.waitForTimeout(3000);
  const lab = await p.evaluate(() => ({ cards: document.querySelectorAll('.card').length, groups: document.querySelectorAll('#groups button').length }));
  await p.screenshot({ path: `${outDir}/9-people-lab.jpg`, type: 'jpeg', quality: 80 });
  check('people lab: the bodies by group, each with a note field', lab.cards >= 4 && lab.groups >= 10, `${lab.groups} groups, ${lab.cards} cards`);
  await shut(p);
}

/**
 * A clip and the hero's body that would not load the first time (a dropped line, a browser
 * busy loading the city) are asked for again, and the hero is a real body all the same.
 * A page of its own, not watched: the failed loads and their warnings are this check's.
 */
async function retriedPeopleCheck() {
  const q = await browser.newPage({ viewport: { width: 960, height: 600 } });
  // REAL_PEOPLE.hero and one of the clips (src/data/people.ts), by the names they are served by
  const models = JSON.parse(readFileSync(`${root}src/data/peopleModels.json`, 'utf8'));
  const failOnce = new Set([`/people/${models.clips.m_walk.file}`, `/people/${models.bodies.male_adult_01.files.glb}`]);
  await q.route('**/people/*.glb', (r) => (failOnce.delete(new URL(r.request().url()).pathname) ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  const wait = (fn, ms = 20000) => q.waitForFunction(fn, null, { timeout: ms, polling: 100 }).catch(() => {});
  await q.goto(game0);
  await wait(() => window.__me?.state === 'menu');
  await q.keyboard.press('n');
  await wait(() => window.__me.state === 'playing');
  await q.waitForTimeout(500);
  await q.keyboard.press('f');
  await wait(() => !window.__me.player.vehicle);
  await wait(() => window.__renderer.scene.actors.real.stats.shown > 0, 25000);
  const real = await q.evaluate(() => ({ ...window.__renderer.scene.actors.real.stats, failed: window.__renderer.scene.actors.real.failed }));
  check('real people: a clip or a body that would not load is asked for again, and comes', failOnce.size === 0 && real.shown > 0, `${[...failOnce].join(', ') || 'both failed once'}; ${real.shown} shown ${real.failed}`);
  await shut(q);
}

/** The shared world: two players join by name from the menu, see each other, and one drives while the other watches. */
async function sharedChecks() {
  if (!gameServer) return check('shared world: the game server is built', false, 'no dist-server/main.js (npm run check builds it)');
  const health = async () => {
    try {
      return await (await fetch(`http://127.0.0.1:${gamePort}/health`)).json();
    } catch {
      return null;
    }
  };
  for (let i = 0; i < 100 && !(await health()); i++) await new Promise((r) => setTimeout(r, 100));
  /** The server stops as a deploy stops it (SIGTERM: it writes what everyone has first) and starts again. */
  const restartServer = async () => {
    const old = gameServer;
    const gone = new Promise((done) => old.once('exit', done));
    old.kill('SIGTERM');
    const code = await Promise.race([gone, new Promise((done) => setTimeout(() => done('still running'), 30000))]);
    gameServer = startServer();
    for (let i = 0; i < 600 && !(await health()); i++) await new Promise((r) => setTimeout(r, 100));
    return code;
  };
  /** Where this page's player is (their car, if they are in one) as the server last told it. */
  const placeOf = () => {
    const p = window.__me.player, v = p.vehicle, b = v ?? p;
    return { x: b.x, y: b.y, car: v?.def.id ?? '' };
  };
  /** `placeOf` once the server has told this page where its player is (until then they stand at the origin), near `was` if given. */
  const toldPlace = async (p, was = null) => {
    await p
      .waitForFunction((was) => {
        const b = window.__me.player.vehicle ?? window.__me.player;
        return (b.x !== 0 || b.y !== 0) && (!was || Math.hypot(b.x - was.x, b.y - was.y) < 6 * 14);
      }, was, { timeout: 15000, polling: 100 })
      .catch(() => {});
    return p.evaluate(placeOf);
  };
  const apart = (p, q) => (p && q ? Math.hypot(p.x - q.x, p.y - q.y) / 14 : Infinity);
  /** A browser of its own (another device) on the menu, its name form open. */
  const opened = async (before, arg) => {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
    if (before) await ctx.addInitScript(before, arg);
    const p = await ctx.newPage();
    watch(p);
    await p.goto(shared0);
    // a page of its own loads the menu's game afresh: on a slow machine (a laptop saving its battery) that takes a while
    await p.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 60000 });
    const b = await p.evaluate(() => {
      const b = window.__me.ui.buttons.find((b) => b.id === 'shared');
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    });
    if (b) await p.mouse.click(b.x, b.y);
    return { ctx, p, ok: !!b };
  };
  /**
   * ВХОД (or НОВ ИГРАЧ: `make`, the password typed twice, the second `again`), the name and the
   * password, and Enter: 'in', or what the form says is wrong when it comes back. An empty
   * password: this device's key for the name, as a player's own device comes in.
   */
  const ask = async (p, name, password, make = false, again = password) => {
    await p.waitForSelector('form input[name=password]', { timeout: 5000 }).catch(() => {});
    await p.click(`form [data-side=${make ? 'make' : 'login'}]`).catch(() => {});
    await p.fill('form input[name=name]', name).catch(() => {});
    await p.fill('form input[name=password]', password).catch(() => {});
    if (make) await p.fill('form input[name=repeat]', again).catch(() => {});
    await p.keyboard.press('Enter');
    return p
      .waitForFunction(() => {
        if (window.__game.shared && window.__me.state === 'playing') return 'in';
        const note = document.querySelector('form [data-note]');
        return note?.dataset.wrong === 'true' ? note.textContent : null;
      }, null, { timeout: 20000, polling: 100 })
      .then((h) => h.jsonValue(), () => 'nothing');
  };
  /** `ask`, again after the wait the server says while wrong passwords from here slow it down. */
  const askIn = async (p, ...how) => {
    let said = await ask(p, ...how);
    for (let i = 0; i < 4 && /Много грешни пароли/.test(said); i++) {
      await p.waitForTimeout((Number(said.match(/(\d+) с/)?.[1] ?? 1) + 0.3) * 1000);
      said = await ask(p, ...how);
    }
    return said;
  };
  const join = async (name, before, password = 'kotkata') => {
    const { ctx, p, ok } = await opened(before);
    await askIn(p, name, password, true);
    await p.waitForFunction(() => window.__game.shared && window.__me.state === 'playing' && !!window.__me.player.vehicle, null, { timeout: 20000, polling: 100 }).catch(() => {});
    const banner = await p.evaluate(() => window.__me.messages.banner?.title ?? '');
    return { ctx, p, banner, ok: ok && (await p.evaluate(() => window.__game.shared && !!window.__me.player.vehicle)) };
  };
  // the page as a player opens it: one way in, the shared world, and Enter takes it
  {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(shared0);
    await p.waitForFunction(() => window.__game && window.__renderer && window.__me.ui.buttons.length > 0, null, { timeout: 30000 }).catch(() => {});
    const ids = await p.evaluate(() => window.__me.ui.buttons.map((b) => b.id).join());
    await p.screenshot({ path: `${outDir}/8-menu.jpg`, type: 'jpeg', quality: 80 });
    await p.keyboard.press('Enter');
    const form = await p.waitForSelector('form input', { timeout: 5000 }).then(() => true, () => false);
    check('menu: a player is offered only the shared world, and Enter asks the name', ids === 'shared' && form, ids);
    // a phone lying sideways with its keyboard up leaves a strip this high: the field and ВЛЕЗ fit
    // in it, and the field keeps its focus (losing it puts the keyboard away the moment it comes up)
    await p.focus('form input');
    await p.setViewportSize({ width: 960, height: 90 });
    const fits = await p
      .waitForFunction(() => {
        const inside = (el) => { const r = el?.getBoundingClientRect(); return !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; };
        return inside(document.querySelector('form input')) && inside(document.querySelector('form button[type=submit]'));
      }, null, { timeout: 5000, polling: 100 })
      .then(() => true, () => false);
    const focused = await p.evaluate(() => document.activeElement === document.querySelector('form input'));
    check('name form: fits the strip a sideways phone keyboard leaves, and the field keeps its focus', fits && focused, `fits ${fits}, focused ${focused}`);
    await shut(ctx);
  }
  // ИГРАЙ КАТО ГОСТ: in with one press, under a name the server gives; the same browser,
  // back on the title screen, comes back in as the same guest with the button that names it
  {
    const { ctx, p, ok } = await opened();
    const guestIn = async () => {
      await p.waitForSelector('form [data-guest]', { timeout: 5000 }).catch(() => {});
      const label = await p.textContent('form [data-guest]').catch(() => '');
      await p.click('form [data-guest]').catch(() => {});
      const name = await p
        .waitForFunction(() => window.__game.shared && window.__me.state === 'playing' && window.__me.name, null, { timeout: 20000, polling: 100 })
        .then((h) => h.jsonValue(), () => '');
      return { label, name };
    };
    const first = await guestIn();
    const banner = await p.evaluate(() => window.__me.messages.banner?.title ?? '');
    await reloaded(p);
    await p.waitForFunction(() => window.__game && window.__renderer && window.__me.ui.buttons.length > 0, null, { timeout: 60000 }).catch(() => {});
    const b = await p.evaluate(() => {
      const b = window.__me.ui.buttons.find((b) => b.id === 'shared');
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    });
    if (b) await p.mouse.click(b.x, b.y);
    const again = await guestIn();
    check(
      'guest: in with one press as „Гост …“, and back from the title screen as the same guest',
      ok && /^Гост \d+$/.test(first.name) && first.label === 'ИГРАЙ КАТО ГОСТ' && banner === 'ИГРАЕШ КАТО ГОСТ' && again.name === first.name && again.label.includes(first.name.toLocaleUpperCase('bg')),
      `${first.label} → ${first.name} (${banner}); ${again.label} → ${again.name}`,
    );
    await shut(ctx);
  }

  // Ана's browser holds the note of a page that was playing and ended without a goodbye (a phone killed the tab)
  const a = await join('Ана', () => {
    if (!sessionStorage.getItem('smoke.crumb')) localStorage.setItem('poligona.crumb', JSON.stringify({ since: Date.now() - 95000, at: Date.now() - 5000, shown: true, playing: true, bye: false, note: { step: 3, fps: 24, touch: true } }));
    sessionStorage.setItem('smoke.crumb', '1');
  });
  // every banner Ана's page shows, as the server tells it (an achievement's says what was done)
  await a.p.evaluate(() => {
    window.__smokeBanners = [];
    setInterval(() => {
      const m = window.__me.messages.banner;
      if (m && !window.__smokeBanners.some((x) => x.title === m.title && x.subtitle === m.subtitle)) window.__smokeBanners.push({ title: m.title, subtitle: m.subtitle, detail: m.detail });
    }, 100);
  });
  // Боби's password has digits in it
  const b = await join('Боби', null, 'zelen42');
  check('shared world: the menu offers it, НОВ ИГРАЧ with a name and a password (letters, or letters and digits) and you are in your car', a.ok && b.ok, gameLog.trim().split('\n').slice(-2).join(' | '));
  check('players: НОВ ИГРАЧ makes the name with its password, and says so', a.banner === 'НОВ ИГРАЧ' && /joined: Ана \(new\)/.test(gameLog), JSON.stringify({ banner: a.banner }));
  // what the form says when something is wrong: every case its own words
  {
    const t = await opened();
    const playing = await ask(t.p, 'боби', 'zelen42');
    const unknown = await ask(t.p, 'Никой', 'kotkata');
    const easy = await ask(t.p, 'Цеци', 'qwerty', true);
    const easyDigits = await ask(t.p, 'Цеци', 'qwerty123', true);
    const digits = await ask(t.p, 'Цеци', '20112012', true);
    const short = await ask(t.p, 'Цеци', 'kotka', true);
    const latin = await ask(t.p, 'Цеци', 'котката', true);
    const twice = await ask(t.p, 'Цеци', 'kotkata', true, 'kotkatx');
    const taken = await ask(t.p, 'АНА', 'plovdivski', true);
    const said = { playing, unknown, easy, easyDigits, digits, short, latin, twice, taken };
    check(
      'players: the form says plainly what is wrong: the name plays now, no such player, a password too easy (with digits too), digits alone, too short, not Latin, not the same twice, the name taken',
      /„боби“ вече играе/i.test(playing) && /Няма играч „Никой“/.test(unknown) && /познава лесно/.test(easy) && /познава лесно/.test(easyDigits) && /добави и букви/.test(digits) && /от 6 до 12/.test(short) && /латински/.test(latin) && /не са еднакви/.test(twice) && /„АНА“ е заето/.test(taken),
      JSON.stringify(said),
    );
    await shut(t.ctx);
  }
  const goneLine = gameLog.split('\n').find((l) => l.startsWith('[gone]')) ?? '';
  check('a page that ended without a word (a phone killed the tab): the next one tells the server, once', /"step":3/.test(goneLine) && /"played":90/.test(goneLine) && gameLog.split('[gone]').length === 2, goneLine);
  check('shared world: the server counts both players', (await health())?.players === 2, JSON.stringify(await health()));
  // the tiles, the places and the map are answered by a process of their own (server/files.ts), so they never stop the world
  const mapFrom = async (port) => fetch(`http://127.0.0.1:${port}/api/map/index.json`).then((r) => r.status, () => 0);
  const filesOwn = { own: await mapFrom(gamePort + 2000), world: await mapFrom(gamePort), says: (await health())?.files };
  check('the game server answers the map from a process of its own (and from the world\'s, should that be down)', filesOwn.own === 200 && filesOwn.world === 200 && filesOwn.says === 'own process', JSON.stringify(filesOwn));
  await b.p.waitForFunction(() => window.__game.slots.some((s) => s.name === 'Ана' && s.player.vehicle), null, { timeout: 5000 }).catch(() => {});
  const seen = await b.p.evaluate(() => {
    const ana = window.__game.slots.find((s) => s.name === 'Ана');
    return ana?.player.vehicle ? { x: ana.player.vehicle.x, y: ana.player.vehicle.y } : null;
  });
  check('shared world: each sees the other by name', !!seen && (await a.p.evaluate(() => window.__game.slots.some((s) => s.name === 'Боби'))));

  // the server counts a player's stats and tells their page what changed; the page saves them
  await a.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 1 && (window.__me.stats.seen.district?.length ?? 0) > 0 && (window.__me.stats.seen.region?.length ?? 0) > 0 && (window.__me.stats.seen.achievement?.length ?? 0) > 0, null, { timeout: 10000 }).catch(() => {});
  const told = await a.p.evaluate(() => {
    window.__me.session.save();
    const kept = JSON.parse(localStorage.getItem('poligona-nights-save-v1') ?? '{}').stats ?? {};
    return { time: window.__me.stats.n.time ?? 0, districts: window.__me.stats.seen.district?.length ?? 0, regions: window.__me.stats.seen.region?.length ?? 0, sights: window.__game.sights.count('monument'), kept: kept.n?.time ?? 0, earned: window.__me.stats.seen.achievement?.length ?? 0, book: window.__game.achievements.list.length };
  });
  check('shared world: the server counts the stats, the page is told them and saves them', told.time > 1 && told.districts > 0 && told.kept > 1, JSON.stringify(told));
  check("shared world: the server finds the sights round a player (the region they stand in), the page is told how many there are", told.regions > 0 && told.sights > 100, JSON.stringify(told));
  check('shared world: the server earns the achievements, the page is told them and knows the same book', told.earned > 0 && told.book > 500, JSON.stringify(told));
  // the banner of one earned names it and says, under it, what was done
  const achBanner = await a.p
    .waitForFunction(() => window.__smokeBanners.find((b) => (window.__me.stats.seen.achievement ?? []).some((id) => {
      const d = window.__game.achievements.get(id);
      return !!d && b.subtitle.startsWith(d.name) && b.detail === d.text;
    })), null, { timeout: 15000, polling: 200 })
    .then((h) => h.jsonValue(), async () => ({ none: await a.p.evaluate(() => window.__smokeBanners) }));
  check("shared world: an achievement's banner says under its name what was done", !!achBanner?.detail, JSON.stringify(achBanner));
  // Ана goes by one she earned: the server hears it, keeps it, and Боби sees it under her name
  {
    const id = await a.p.evaluate(() => {
      const id = window.__me.stats.seen.achievement?.find((a) => a.startsWith('hood.in.')) ?? '';
      window.__me.controls.intend({ do: 'title', id });
      return id;
    });
    await a.p.waitForFunction((id) => window.__me.title === id, id, { timeout: 5000 }).catch(() => {});
    await b.p.waitForFunction((id) => window.__game.slots.find((s) => s.name === 'Ана')?.title === id, id, { timeout: 5000 }).catch(() => {});
    const her = await b.p.evaluate(() => {
      const ana = window.__game.slots.find((s) => s.name === 'Ана');
      return { title: ana?.title ?? '', words: ana ? (window.__game.achievements.get(ana.title)?.name ?? '') : '' };
    });
    const mine = await a.p.evaluate(() => window.__me.title);
    // one not earned is refused
    await a.p.evaluate(() => window.__me.controls.intend({ do: 'title', id: 'air.ceiling' }));
    await a.p.waitForTimeout(400);
    const still = await a.p.evaluate(() => window.__me.title);
    check('shared world: a title chosen is the server\'s, told back, and seen by the others under the name', !!id && mine === id && her.title === id && !!her.words && still === id, JSON.stringify({ id, mine, her, still }));
  }
  // the players page: Ана pauses, ИГРАЧИТЕ lists both of them, Боби's row opens his profile as the server tells it, НАЗАД back
  {
    const click = async (p, id) => {
      const r = await p.evaluate((id) => window.__me.ui.buttons.find((b) => b.id === id)?.rect, id);
      if (r) await p.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
      return !!r;
    };
    const bobiId = await b.p.evaluate(() => window.__me.id);
    await a.p.keyboard.press('Escape');
    await a.p.waitForFunction(() => window.__me.state === 'paused' && window.__me.ui.buttons.some((b) => b.id === 'players'), null, { timeout: 5000 }).catch(() => {});
    await click(a.p, 'players');
    await a.p.waitForFunction((id) => window.__me.page.open === 'players' && window.__me.ui.buttons.some((b) => b.id === `player:${id}`), bobiId, { timeout: 5000 }).catch(() => {});
    const listed = await a.p.evaluate(() => window.__me.ui.buttons.filter((b) => b.id.startsWith('player:')).length);
    await a.p.screenshot({ path: `${outDir}/9a-players.jpg`, type: 'jpeg', quality: 80 });
    await click(a.p, `player:${bobiId}`);
    await a.p.waitForFunction((id) => window.__me.page.who === id, bobiId, { timeout: 5000 }).catch(() => {});
    await a.p.waitForTimeout(300);
    await a.p.screenshot({ path: `${outDir}/9b-profile.jpg`, type: 'jpeg', quality: 80 });
    const his = await a.p.evaluate((id) => window.__game.slots.find((s) => s.id === id)?.profile.read() ?? null, bobiId);
    const own = await b.p.evaluate(() => window.__me.profile.read());
    await click(a.p, 'page_back');
    await a.p.waitForFunction(() => !window.__me.page.who, null, { timeout: 5000 }).catch(() => {});
    const back = await a.p.evaluate(() => ({ open: window.__me.page.open, who: window.__me.page.who }));
    await click(a.p, 'page_back');
    await a.p.waitForFunction(() => !window.__me.page.open, null, { timeout: 5000 }).catch(() => {});
    await a.p.keyboard.press('Escape');
    await a.p.waitForFunction(() => window.__me.state === 'playing' && !window.__me.halted, null, { timeout: 5000 }).catch(() => {});
    const playing = await a.p.evaluate(() => window.__me.state === 'playing' && !window.__me.halted);
    check(
      "shared world: the players page lists everyone, a row opens that player's profile as the server tells it, НАЗАД back to the list",
      listed === 2 && !!his && his.earned > 0 && his.counts.length === own.counts.length && his.newest[0] === own.newest[0] && back.open === 'players' && back.who === 0 && playing,
      JSON.stringify({ listed, his, own: { earned: own.earned, newest: own.newest }, back, playing }),
    );
  }

  // a player's page holds only the map round them (the server holds it all), and is told what the server placed on it
  const part = await a.p.evaluate(async () => {
    const g = window.__game, w = g.world, f = window.__me.focus();
    const all = (await (await fetch('api/map/index.json')).json()).cells.length;
    return {
      partial: w.partial, held: [...w.cellKeys].length, all, roads: w.roads.length, allRoads: w.stats.roads,
      walls: w.buildingGrid.queryRadius(f.x, f.y, 200 * 14).length, lamps: w.lampsNear(f.x, f.y, 200 * 14).length,
      phones: g.payphones.length, rooms: g.rooms.list.length, street: window.__me.gps.streetName,
      // the whole map from far off, for the Tab map: more main streets than this page holds cells of
      far: w.overview ? w.overview.roads.filter((r) => !w.holds(r.id)).length : -1,
    };
  });
  check(
    'shared world: the page holds only the cells round its player, with their walls and lamps; phones, rooms and the street name come from the server',
    part.partial && part.held > 4 && part.held < part.all / 2 && part.roads < part.allRoads && part.walls > 5 && part.lamps > 5 && part.phones > 0 && part.rooms > 0 && !!part.street && part.far > 0,
    JSON.stringify(part),
  );
  // the map follows a point: two kilometres on, the cells there are held and the ones left behind are let go
  const moved = await a.p.evaluate(async () => {
    const w = window.__game.world, s = window.__stream, f = window.__me.focus();
    const asks = w.asks;
    const before = new Set(w.cellKeys);
    const x = Math.min(w.bounds.maxX - 300 * 14, f.x + 2000 * 14), y = f.y;
    // the page's own frames keep the map round the player: for this check the point is ours
    const update = s.update.bind(s);
    s.update = () => {};
    const tick = async () => {
      update(x, y);
      await new Promise((r) => setTimeout(r, 16));
    };
    for (let i = 0; i < 600 && !(s.ready(x, y) && s.pending === 0); i++) await tick();
    // a cell left behind goes one a frame
    for (let i = 0; i < 60; i++) await tick();
    const there = { ready: s.ready(x, y), held: [...w.cellKeys].length, kept: [...w.cellKeys].filter((k) => before.has(k)).length, walls: w.buildingGrid.queryRadius(x, y, 200 * 14).length };
    // and back to the player, where the page's own frames keep it
    s.update = update;
    for (let i = 0; i < 900 && !(s.ready(f.x, f.y) && s.pending === 0); i++) await new Promise((r) => setTimeout(r, 16));
    await new Promise((r) => setTimeout(r, 500));
    // playing on, nothing on the page asks for a route or a pavement: the road graphs (the server's work) are never built here
    // nor does it look for a place by its name (it holds part of the map: the server tells it where things are)
    return { ...there, before: before.size, back: s.ready(f.x, f.y), graphs: w.navs !== null, asked: w.asks - asks };
  });
  check(
    'shared world: the map follows the player, loading what comes into reach and letting go of what is left behind; the page builds no road graph and looks for no place by name',
    moved.ready && moved.walls > 0 && moved.kept < moved.before && moved.held < moved.before * 2 && moved.back && !moved.graphs && moved.asked === 0,
    JSON.stringify(moved),
  );

  // Ана drives into Боби's standing car: on her screen it moves in the step they touch, not a round trip later.
  // Counted in steps of the simulation (a headless page's frames are slow and uneven), on the cars as they are drawn.
  const knock = await a.p.evaluate(async () => {
    const g = window.__game, inp = window.__me.input, physics = g.physics;
    const bobi = g.slots.find((s) => s.name === 'Боби')?.player.vehicle, v = window.__me.player.vehicle;
    if (!bobi || !v) return { why: 'no cars' };
    const box = (o, grow = 0) => ({ x: o.x + o.ox, y: o.y + o.oy, angle: o.angle + o.oa, halfL: o.halfL + grow, halfW: o.halfW + grow });
    const depth = (grow = 0) => {
      const m = { nx: 0, ny: 0, depth: 0 };
      return physics.obbOverlap(box(v, grow), box(bobi, grow), m) ? m.depth : 0;
    };
    const drawn = () => ({ x: bobi.x + bobi.ox, y: bobi.y + bobi.oy });
    const far = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) / 14;
    // where Боби's car was drawn at each step of the present
    const trail = [];
    let step = 0, touched = -1, pushed = -1, deepest = 0, base = null, stoodStill = 0;
    // Sample after the live step, including the glides and contact correction.
    const client = window.__client, advance = client.step;
    client.step = (dt) => {
      advance.call(client, dt);
      trail[step] = drawn();
      deepest = Math.max(deepest, depth());
      if (touched < 0 && step > 40 && depth(0.05 * 14) > 0) {
        touched = step;
        // shoved from where it stood a moment before the touch; and it did stand there, well before
        base = trail[step - 4];
        stoodStill = far(trail[step - 10], trail[step - 40]);
        for (let k = step - 3; k < step && pushed < 0; k++) if (far(trail[k], base) > 0.03) pushed = k;
      }
      if (touched >= 0 && pushed < 0 && far(trail[step], base) > 0.03) pushed = step;
      step++;
    };
    // back off to a run-up with the nose on Боби's car, then drive straight into it
    let stuck = 0, charge = false, since = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 40000) {
      await new Promise((r) => requestAnimationFrame(r));
      const t = performance.now() - t0;
      let d = Math.atan2(bobi.y - v.y, bobi.x - v.x) - v.angle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const dist = Math.hypot(bobi.x - v.x, bobi.y - v.y) / 14;
      if (!charge && ((dist > 22 && Math.abs(d) < 0.2) || t - since > 7000)) [charge, since] = [true, t];
      // held against a wall, or driven past: the other way for a while
      stuck = touched < 0 && Math.abs(v.speed) < 0.5 * 14 ? stuck + 1 : 0;
      if (touched < 0 && (stuck > 60 || (charge && Math.abs(d) > 1.5 && t - since > 1500))) [charge, since, stuck] = [!charge, t, 0];
      const go = touched < 0 || step - touched < 18;
      inp.hold('down', go && !charge);
      // a knock, not a wreck: the cars start as random top cars, and one flat out from 22 m can catch fire
      inp.hold('up', go && charge && v.speed < 15 * 14);
      inp.hold('left', go && (charge ? d < -0.03 : d > 0.03));
      inp.hold('right', go && (charge ? d > 0.03 : d < -0.03));
      if (touched >= 0 && step - touched > 90) break;
    }
    for (const k of ['up', 'down', 'left', 'right']) inp.hold(k, false);
    client.step = advance;
    if (touched < 0) return { why: "Ана never reached Боби's car" };
    return { lagSteps: pushed < 0 ? null : pushed - touched, deep: +(deepest / 14).toFixed(3), shoved: +far(drawn(), base).toFixed(2), stoodStill: +stoodStill.toFixed(3) };
  });
  check(
    'shared world: a knock shoves the other car on your screen in the step they touch, and they are never drawn inside each other',
    // shoved no more than 3 steps after the touch (the old way: 9 to 19 steps late), really shoved, and never
    // drawn deep in the other car. Early is no fault here: a headless page with a software GPU makes some 35
    // steps a second, so the server (60) drives on with the keys last held and is ahead of it; how exact the
    // browser is on a line that keeps up is tests/rollback.test.ts and tests/net.test.ts
    !knock.why && knock.lagSteps !== null && knock.lagSteps >= -12 && knock.lagSteps <= 3 && knock.shoved > 0.3 && knock.deep < 0.6,
    JSON.stringify(knock),
  );

  const from = await b.p.evaluate(() => {
    const v = window.__game.slots.find((s) => s.name === 'Ана')?.player.vehicle;
    return v ? { x: v.x, y: v.y } : null;
  });
  // backing away from the crash
  await a.p.evaluate(() => window.__me.input.hold('down'));
  // the name is read while the car is still near (a name is not drawn from far off)
  await a.p.waitForTimeout(700);
  const tags = await b.p.evaluate(() => window.__renderer.scene.tags.group.children.filter((c) => c.visible).length);
  await a.p.waitForTimeout(2300);
  await a.p.evaluate(() => window.__me.input.hold('down', false));
  await b.p.waitForTimeout(500);
  const watched = await b.p.evaluate(({ from, tags }) => {
    const ana = window.__game.slots.find((s) => s.name === 'Ана');
    const v = ana?.player.vehicle;
    return { moved: v && from ? Math.hypot(v.x - from.x, v.y - from.y) / 14 : 0, tags };
  }, { from, tags });
  await b.p.screenshot({ path: `${outDir}/9-shared-world.jpg`, type: 'jpeg', quality: 80 });
  check('shared world: one drives, the other sees the car go, with the name over it', watched.moved > 8 && watched.tags >= 1, `${watched.moved.toFixed(1)} m, ${watched.tags} names`);
  // the line to the server is told on screen, faintly, after the frames a second
  const line = await b.p.evaluate(() => window.__me.ui.line && { answer: Math.round(window.__me.ui.line.answer * 1000), gap: Math.round(window.__me.ui.line.gap * 1000) });
  check('shared world: the page tells how its line to the server is doing', !!line && line.answer >= 0 && line.answer < 2000 && line.gap > 0, JSON.stringify(line));

  // photo mode in the shared world: Боби is out of the action as on the map (the server is told only `halt`):
  // his car stands while he holds the gas, as Ана sees it, and drives again once he leaves
  const bobiCar = () => a.p.evaluate(() => {
    const v = window.__game.slots.find((s) => s.name === 'Боби')?.player.vehicle;
    return v ? { x: v.x, y: v.y } : null;
  });
  const own = () => b.p.evaluate(() => {
    const v = window.__me.player.vehicle;
    return { open: window.__me.photo.open, halted: window.__me.halted, throttle: v?.input.throttle ?? -1, brake: v?.input.brake ?? -1 };
  });
  await b.p.keyboard.press('c');
  await b.p.waitForFunction(() => window.__me.photo.open, null, { timeout: 5000 }).catch(() => {});
  await b.p.waitForTimeout(500);
  const bFrom = await bobiCar();
  await b.p.keyboard.down('w');
  await b.p.waitForTimeout(1500);
  const inPhoto = await own();
  const bTo = await bobiCar();
  await b.p.keyboard.press('c');
  await b.p.waitForFunction(() => !window.__me.photo.open && window.__me.player.vehicle?.input.throttle === 1, null, { timeout: 5000 }).catch(() => {});
  const afterPhoto = await own();
  await b.p.keyboard.up('w');
  const stood = bFrom && bTo ? Math.hypot(bTo.x - bFrom.x, bTo.y - bFrom.y) / 14 : -1;
  check(
    'shared world: in photo mode the car stands while its driver holds the gas, and drives again after',
    inPhoto.open && inPhoto.halted && inPhoto.throttle === 0 && inPhoto.brake === 1 && stood >= 0 && stood < 0.3 && !afterPhoto.open && afterPhoto.throttle === 1,
    JSON.stringify({ inPhoto, stood: +stood.toFixed(2), afterPhoto }),
  );

  // riding along: Боби gets out, walks up to Ана's standing car and gets in beside her (F);
  // she drives and he only rides, then once it stands he gets out again
  const anaCar = () => window.__game.slots.find((s) => s.name === 'Ана')?.player.vehicle;
  // F until it is done (a press may land while the page is busy): `until` is checked in the page
  const pressUntil = async (page, key, until, ms = 12000) => {
    for (const end = Date.now() + ms; Date.now() < end; ) {
      if (await page.evaluate(until)) return true;
      await page.keyboard.press(key);
      await page.waitForTimeout(400);
    }
    return page.evaluate(until);
  };
  await b.p.waitForFunction(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) < 14, null, { timeout: 5000 }).catch(() => {});
  const outOwn = await pressUntil(b.p, 'f', () => !window.__me.player.vehicle);
  const why = await b.p.evaluate(() => ({ speed: +((window.__me.player.vehicle?.speed ?? 0) / 14).toFixed(1), toasts: window.__me.messages.toasts.map((t) => t.text), photo: window.__me.photo.open, halted: window.__me.halted, state: window.__me.state, dialog: window.__me.dialog.active }));
  const walked = await Promise.resolve(outOwn).then(async (out) => out && b.p.waitForFunction((src) => {
    const me = window.__me, p = me.player, v = eval(src)();
    if (!v) return false;
    const c = Math.cos(v.angle), s = Math.sin(v.angle), dx = p.x - v.x, dy = p.y - v.y;
    const d = Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - v.halfL), Math.max(0, Math.abs(-dx * s + dy * c) - v.halfW)) / 14;
    // running at it; stuck on something (a parked car, a wall) for a moment, round it to one side
    const w = (window.__walk ??= { x: p.x, y: p.y, t: performance.now(), off: 0 });
    if (performance.now() - w.t > 1000) {
      w.off = Math.hypot(p.x - w.x, p.y - w.y) < 0.8 * 14 ? (w.off ? 0 : 1.1) : 0;
      Object.assign(w, { x: p.x, y: p.y, t: performance.now() });
    }
    p.lookYaw = Math.atan2(v.y - p.y, v.x - p.x) + w.off;
    me.input.hold('up', d > 1);
    me.input.hold('run', d > 3);
    return d <= 1;
  }, anaCar.toString(), { timeout: 30000, polling: 50 }).then(() => true, () => false));
  await b.p.evaluate(() => (window.__me.input.hold('up', false), window.__me.input.hold('run', false)));
  await pressUntil(b.p, 'f', () => !!window.__me.player.vehicle);
  const inBeside = await a.p.waitForFunction(() => {
    const v = window.__me.player.vehicle;
    return !!v && window.__game.slots.find((s) => s.name === 'Боби')?.player.vehicle === v;
  }, null, { timeout: 5000 }).then(() => true, () => false);
  const rideFrom = await a.p.evaluate(() => ({ x: window.__me.player.vehicle.x, y: window.__me.player.vehicle.y }));
  // he holds the gas and the wheel, she drives: the car goes her way, with him in it
  await b.p.keyboard.down('a');
  await a.p.keyboard.down('w');
  await a.p.waitForTimeout(2000);
  await a.p.keyboard.up('w');
  await b.p.keyboard.up('a');
  const riding = await b.p.evaluate(() => ({ driving: !!window.__me.driving, inCar: !!window.__me.player.vehicle }));
  await b.p.keyboard.press('f');
  await b.p.waitForTimeout(300);
  const heldIn = await b.p.evaluate(() => !!window.__me.player.vehicle);
  await a.p.keyboard.down(' ');
  await a.p.waitForFunction(() => Math.abs(window.__me.player.vehicle.speed) < 0.5 * 14, null, { timeout: 8000 }).catch(() => {});
  await a.p.keyboard.up(' ');
  const rode = await a.p.evaluate((from) => {
    const v = window.__me.player.vehicle, bobi = window.__game.slots.find((s) => s.name === 'Боби');
    return { moved: Math.hypot(v.x - from.x, v.y - from.y) / 14, with: bobi ? Math.hypot(bobi.player.x - v.x, bobi.player.y - v.y) / 14 : -1 };
  }, rideFrom);
  const gotOff = await pressUntil(b.p, 'f', () => !window.__me.player.vehicle);
  check(
    'shared world: one gets into another\'s car beside them and only rides, out again once it stands',
    walked && inBeside && !riding.driving && riding.inCar && heldIn && rode.moved > 2.5 && rode.with >= 0 && rode.with < 1.5 && gotOff,
    JSON.stringify({ why, walked, inBeside, riding, heldIn, moved: +rode.moved.toFixed(1), with: +rode.with.toFixed(2), gotOff }),
  );
  // together, as the server counted it and told each page: they met, she carried him, he rode with her, her car bumped his
  await a.p.waitForFunction(() => (window.__me.stats.n.carry ?? 0) > 0 && (window.__me.stats.seen.player?.length ?? 0) > 0, null, { timeout: 5000 }).catch(() => {});
  await b.p.waitForFunction(() => (window.__me.stats.n.ride ?? 0) > 0, null, { timeout: 5000 }).catch(() => {});
  const two = {
    ana: await a.p.evaluate(() => ({ met: window.__me.stats.seen.player ?? [], carry: +((window.__me.stats.n.carry ?? 0)).toFixed(1), aboard: window.__me.stats.best.aboard ?? 0, bump: window.__me.stats.n.bump ?? 0, meet: window.__me.stats.seen.achievement?.includes('two.meet1') })),
    bobi: await b.p.evaluate(() => ({ met: window.__me.stats.seen.player ?? [], ride: +((window.__me.stats.n.ride ?? 0)).toFixed(1), carry: window.__me.stats.n.carry ?? 0 })),
  };
  check(
    'shared world: together counts: the players met, one carried and how many at once, the km ridden, a car bumped into another player\'s',
    two.ana.met.includes('боби') && two.bobi.met.includes('ана') && two.ana.carry > 2 && two.ana.aboard === 1 && two.bobi.ride > 2 && two.bobi.carry === 0 && two.ana.bump >= 1 && two.ana.meet,
    JSON.stringify(two),
  );

  // playing with ice together: both switch ЛЕД on on the pause screen, one starts freeze tag, each is on a team
  {
    const click = async (p, id) => {
      const r = await p.evaluate((id) => window.__me.ui.buttons.find((b) => b.id === id)?.rect, id);
      if (r) await p.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
      return !!r;
    };
    const pause = async (p, want) => {
      await p.keyboard.press('Escape');
      await p.waitForFunction((id) => window.__me.state === 'paused' && window.__me.ui.buttons.some((b) => b.id === id), want, { timeout: 5000 }).catch(() => {});
    };
    const resume = async (p) => {
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => window.__me.state === 'playing' && !window.__me.halted, null, { timeout: 5000 }).catch(() => {});
    };
    // a round is for players on foot: Ана gets out of her car
    for (let k = 0; k < 20 && (await a.p.evaluate(() => !!window.__me.player.vehicle)); k++) {
      await a.p.keyboard.press('f');
      await a.p.waitForTimeout(400);
    }
    for (const p of [a.p, b.p]) {
      await pause(p, 'ice');
      await click(p, 'ice');
      await p.waitForFunction(() => window.__me.icePlay, null, { timeout: 5000 }).catch(() => {});
      if (p === b.p) await resume(p);
    }
    await a.p.waitForFunction(() => window.__me.ui.buttons.some((b) => b.id === 'tag'), null, { timeout: 5000 }).catch(() => {});
    const offered = await click(a.p, 'tag');
    await a.p.waitForTimeout(500);
    const said = await a.p.evaluate(() => ({ toasts: window.__me.messages.toasts.map((t) => t.text), banner: window.__me.messages.banner?.subtitle ?? '' }));
    await resume(a.p);
    const team = (p) => p.waitForFunction(() => window.__me.tagTeam > 0, null, { timeout: 8000 }).then(() => p.evaluate(() => window.__me.tagTeam)).catch(() => 0);
    const teams = [await team(a.p), await team(b.p)];
    const aId = await a.p.evaluate(() => window.__me.id);
    const flake = await b.p.evaluate((id) => !!window.__game.slots.find((s) => s.id === id)?.icePlay, aId);
    await a.p.screenshot({ path: `${outDir}/9c-freeze-tag.jpg`, type: 'jpeg', quality: 80 });
    // both off again: out of the round, which ends
    for (const p of [a.p, b.p]) {
      await pause(p, 'ice');
      await click(p, 'ice');
      await p.waitForFunction(() => !window.__me.icePlay && !window.__me.tagTeam, null, { timeout: 5000 }).catch(() => {});
      await resume(p);
    }
    const after = [await a.p.evaluate(() => window.__me.tagTeam), await b.p.evaluate(() => window.__me.tagTeam)];
    check(
      'shared world: ЛЕД on the pause screen, a snowflake by the name; ГОНЕНИЦА puts both on opposite teams; ЛЕД off ends it',
      offered && teams[0] > 0 && teams[1] > 0 && teams[0] !== teams[1] && flake && after[0] === 0 && after[1] === 0,
      JSON.stringify({ offered, said, teams, flake, after }),
    );
  }

  /** Where Ана was when she closed her last page. */
  let anaLeft = null;
  // Ана's line goes quiet (a phone changing networks): the same device on a new line takes her name over, with what she has
  {
    const kept = await a.p.evaluate(() => localStorage.getItem('poligona-nights-devices'));
    const cash = await a.p.evaluate(() => window.__me.player.cash);
    await a.p.evaluate(() => (window.__client.frame = () => {}));
    const t = await opened((devices) => localStorage.setItem('poligona-nights-devices', devices), kept);
    let said = '';
    // no password typed: the device's own key for the name
    for (let i = 0; i < 8 && said !== 'in'; i++) {
      await t.p.waitForTimeout(1000);
      said = await ask(t.p, 'Ана', '');
    }
    await t.p.waitForFunction(() => window.__me.player.cash > 0, null, { timeout: 10000 }).catch(() => {});
    const now = await t.p.evaluate(() => ({ name: window.__me.name, cash: window.__me.player.cash }));
    const one = (await health())?.players;
    check('players: the same device on a new line takes over its name from a line gone quiet, with what the player has', said === 'in' && now.name === 'Ана' && now.cash >= cash && one === 2 && /Ана came back on a new line/.test(gameLog), JSON.stringify({ said, ...now, was: cash, players: one, kept: !!kept }));
    anaLeft = await toldPlace(t.p);
    await shut(t.ctx);
  }
  await shut(a.ctx);
  await shut(b.ctx);

  // Ана comes back on another device: a wrong password is refused, the right one (once this machine has waited) brings what the server kept of her
  /** What this device keeps of Ана, for a player who comes after her on it. */
  let anaDevice = null;
  {
    const t = await opened();
    const wrong = await ask(t.p, 'ана', 'kotkatx');
    // two more wrong ones at once, straight over the line: the second is not even checked, this machine waits (the name is not shut)
    const raw = await t.p.evaluate(async () => {
      const once = (msg) =>
        new Promise((done) => {
          const ws = new WebSocket(new URL('ws', location.href).href.replace(/^http/, 'ws'));
          ws.onopen = () => ws.send(JSON.stringify(msg));
          ws.onmessage = (e) => {
            const m = JSON.parse(e.data);
            if (m.t === 'refused' || m.t === 'welcome') (done(m), ws.close());
          };
          ws.onerror = () => done({ t: 'error' });
        });
      const out = [];
      for (const password of ['kotkaty', 'kotkatz']) out.push(await once({ t: 'join', name: 'Ана', password, touch: false }));
      return out;
    });
    let slowed = '';
    const right = await (async () => {
      let said = await ask(t.p, 'ана', 'kotkata');
      for (let i = 0; i < 4 && /Много грешни пароли/.test(said); i++) {
        slowed = said;
        await t.p.waitForTimeout((Number(said.match(/(\d+) с/)?.[1] ?? 1) + 0.3) * 1000);
        said = await ask(t.p, 'ана', 'kotkata');
      }
      return said;
    })();
    check(
      'players: wrong passwords slow down the machine they come from, a little more each time, and the form says how long; the name is never shut',
      raw.some((r) => r.reason === 'slow' && r.wait >= 1) && /Много грешни пароли оттук\. Опитай пак след \d+ с/.test(slowed) && right === 'in',
      JSON.stringify({ raw, slowed, right }),
    );
    await t.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 0, null, { timeout: 10000 }).catch(() => {});
    const back = await t.p.evaluate(() => ({
      name: window.__me.name, time: window.__me.stats.n.time ?? 0, earned: window.__me.stats.seen.achievement?.length ?? 0, banner: window.__me.messages.banner?.title ?? '',
      devices: localStorage.getItem('poligona-nights-devices') ?? '',
      // the password itself is never kept in the browser
      kept: Object.keys(localStorage).some((k) => localStorage.getItem(k)?.includes('kotkata')),
    }));
    const files = existsSync(`${outDir}/players`) ? readdirSync(`${outDir}/players`).length : 0;
    const kept = (await health())?.kept;
    check(
      'players: ВХОД with a wrong password is refused; the right one, on another device, brings the progress the server kept, and the device keeps a key for it, never the password',
      /Грешна парола за „ана“/.test(wrong) && right === 'in' && back.name === 'Ана' && back.time >= told.time && back.earned >= told.earned && back.banner !== 'НОВ ИГРАЧ' && /^\{"ана":"[\w-]{10,}"\}$/.test(back.devices) && !back.kept && files >= 2 && kept?.failed === 0,
      JSON.stringify({ wrong, right, ...back, files, kept }),
    );
    anaDevice = { name: await t.p.evaluate(() => localStorage.getItem('poligona-nights-name')), devices: back.devices, time: back.time };
    // she closed her page in her car somewhere in the city: she comes back there, in the same car (not at the start)
    const here = await toldPlace(t.p, anaLeft);
    check('players: closing the page and coming back, a player is where they were, in the same car', (anaLeft?.x || anaLeft?.y) && apart(here, anaLeft) < 6 && here.car === anaLeft?.car, JSON.stringify({ left: anaLeft, here, metres: +apart(here, anaLeft).toFixed(1) }));
    // she drives on a little, then the server stops (as a deploy stops it) and starts again: it wrote where she was as it stopped
    // (on until she is a few metres on: a page just come back may take a moment before the car answers)
    await t.p.evaluate(() => window.__me.input.hold('up', true));
    await t.p
      .waitForFunction((was) => { const b = window.__me.player.vehicle ?? window.__me.player; return Math.hypot(b.x - was.x, b.y - was.y) > 4 * 14; }, here, { timeout: 6000, polling: 100 })
      .catch(() => {});
    await t.p.evaluate(() => window.__me.input.hold('up', false));
    await t.p.waitForTimeout(3000);
    const moved = await toldPlace(t.p);
    // her line goes with the server: what this page says meanwhile is no error of the game
    closing.add(t.p);
    await t.p.evaluate(() => (window.__before = true));
    const stopped = await restartServer();
    // the page that lost its line loads again by itself once the server answers, and goes straight back in under her name
    const again = await t.p
      .waitForFunction(() => !window.__before && window.__client && window.__me?.name === 'Ана' && !document.querySelector('form'), null, { timeout: 30000, polling: 200 })
      .then(() => 'in', () => 'not back');
    const after = await toldPlace(t.p, moved);
    check(
      'players: the server stops and starts again: the page comes back in by itself with its key (never slowed by the wrong passwords from here), where the player was when it stopped, in the same car',
      stopped === 0 && again === 'in' && apart(moved, here) > 2 && apart(after, moved) < 6 && after.car === moved.car,
      JSON.stringify({ stopped, again, drove: +apart(moved, here).toFixed(1), metres: +apart(after, moved).toFixed(1), car: [moved.car, after.car] }),
    );
    await shut(t.ctx);
  }

  // a new player on the device Ана played on: the form opens on ВХОД for her, and НОВ ИГРАЧ starts from nothing
  {
    const t = await opened(({ name, devices }) => {
      localStorage.setItem('poligona-nights-name', name);
      localStorage.setItem('poligona-nights-devices', devices);
    }, anaDevice);
    await t.p.waitForSelector('form input[name=password]', { timeout: 5000 }).catch(() => {});
    const form = await t.p.evaluate(() => ({
      login: document.querySelector('form [data-side=login]')?.getAttribute('aria-pressed') === 'true',
      name: document.querySelector('form input[name=name]')?.value,
      password: document.querySelector('form input[name=password]')?.placeholder,
    }));
    const said = await askIn(t.p, 'Вики', 'plovdivski', true);
    await t.p.waitForFunction(() => (window.__me.stats.n.time ?? 0) > 0, null, { timeout: 10000 }).catch(() => {});
    const viki = await t.p.evaluate(() => ({ name: window.__me.name, banner: window.__me.messages.banner?.title ?? '', time: window.__me.stats.n.time ?? 0, earned: window.__me.stats.seen.achievement ?? [], met: window.__me.stats.seen.player ?? [], quests: window.__me.quests.completed.size }));
    check(
      'players: a device Ана played on opens on ВХОД for her, no password asked; a new player on it starts from nothing (none of her stats or achievements)',
      form.login && form.name === 'Ана' && form.password === 'запомнена тук' && said === 'in' && viki.name === 'Вики' && viki.banner === 'НОВ ИГРАЧ' && viki.time < anaDevice.time / 2 && !viki.earned.includes('two.meet1') && viki.met.length === 0 && viki.quests === 0,
      JSON.stringify({ form, said, ...viki, earned: viki.earned.length, her: anaDevice.time }),
    );
    await shut(t.ctx);
  }

  // a phone lying sideways: the name is typed on the game's own keyboard (the phone's would cover the page)
  {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    watch(p);
    await p.goto(`${shared0}&touch=1`);
    await p.waitForFunction(() => window.__game && window.__renderer && window.__me.ui.buttons.length > 0, null, { timeout: 60000 }).catch(() => {});
    await p.evaluate(() => localStorage.removeItem('poligona-nights-name'));
    const play = await p.evaluate(() => {
      const b = window.__me.ui.buttons.find((b) => b.id === 'shared');
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    });
    if (play) await p.touchscreen.tap(play.x, play.y);
    const form = await p.waitForSelector('form [data-key]', { timeout: 5000 }).then(() => true, () => false);
    await p.evaluate(() => (document.querySelector('form input').value = ''));
    for (const k of ['д', 'и', 'space', 'layout', 'b', 'erase', '7']) await p.tap(`form [data-key="${k}"]`).catch(() => {});
    const typed = await p.evaluate(() => {
      const f = document.querySelector('form input');
      const keys = [...document.querySelectorAll('form [data-key]')];
      const g = document.querySelector('form [data-guest]')?.getBoundingClientRect();
      return {
        value: f?.value, readOnly: !!f?.readOnly, fits: keys.length > 30 && keys.every((k) => { const r = k.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height >= 28; }),
        guest: !!g && g.height >= 24 && g.top >= 0 && g.bottom <= innerHeight,
      };
    });
    await p.screenshot({ path: `${outDir}/10-phone-name.jpg`, type: 'jpeg', quality: 80 });
    check('phone: the name is typed on the game\'s own keyboard, which fits a sideways screen, ИГРАЙ КАТО ГОСТ over it', form && typed.value === 'Ди 7' && typed.readOnly && typed.fits && typed.guest, JSON.stringify(typed));
    // the password on the same keyboard, turned to digits and small Latin letters, and again in the field under it
    const make = await p.evaluate(() => document.querySelector('form [data-side=make]')?.getAttribute('aria-pressed') === 'true');
    await p.tap('form input[name=password]').catch(() => {});
    for (const k of [...'kotka7']) await p.tap(`form [data-key="${k}"]`).catch(() => {});
    await p.tap('form input[name=repeat]').catch(() => {});
    for (const k of [...'kotka7']) await p.tap(`form [data-key="${k}"]`).catch(() => {});
    const pad = await p.evaluate(() => {
      const f = document.querySelector('form input[name=password]');
      const keys = [...document.querySelectorAll('form [data-key]')];
      return {
        password: f?.value, again: document.querySelector('form input[name=repeat]')?.value, readOnly: !!f?.readOnly, masked: f?.type === 'password',
        keys: keys.length, letters: keys.every((k) => /^[a-z0-9]$/.test(k.dataset.key) || k.dataset.key === 'erase'),
        fits: keys.every((k) => { const r = k.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height >= 28; }),
      };
    });
    await p.screenshot({ path: `${outDir}/10b-phone-password.jpg`, type: 'jpeg', quality: 80 });
    check('phone: a new player (no name kept: НОВ ИГРАЧ) types the password twice on the same keyboard, digits and small Latin letters only, hidden, and it fits', make && pad.password === 'kotka7' && pad.again === 'kotka7' && pad.readOnly && pad.masked && pad.keys === 37 && pad.letters && pad.fits, JSON.stringify({ make, ...pad }));
    await p.tap('form button[type=submit]').catch(() => {});
    const joined = await p
      .waitForFunction(() => window.__game.shared && window.__me.state === 'playing' && window.__me.name === 'Ди 7', null, { timeout: 20000, polling: 100 })
      .then(() => true, () => false);
    check('phone: СЪЗДАЙ takes a new player into the shared world under that name', joined);
    // the players page by touch: ❚❚, ИГРАЧИТЕ, their own row opens their profile, НАЗАД back to the list, НАЗАД to the pause screen
    const tapOn = async (id) => {
      const r = await p.evaluate((id) => (window.__me.ui.buttons.find((b) => b.id === id) ?? window.__me.ui.touch?.buttons.find((b) => b.def.id === id))?.rect, id);
      if (r) await p.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2);
      return !!r;
    };
    const waitOn = (fn, arg = null) => p.waitForFunction(fn, arg, { timeout: 10000, polling: 50 }).catch(() => {});
    const meId = await p.evaluate(() => window.__me.id);
    await waitOn(() => window.__me.ui.touch?.buttons.some((b) => b.def.id === 'pause'));
    // a tap in the moments after joining may land before the pad listens: again until it pauses
    for (let i = 0; i < 8 && !(await p.evaluate(() => window.__me.state === 'paused')); i++) {
      await tapOn('pause');
      await p.waitForFunction(() => window.__me.state === 'paused', null, { timeout: 1500, polling: 50 }).catch(() => {});
    }
    await waitOn(() => window.__me.state === 'paused' && window.__me.ui.buttons.some((b) => b.id === 'players'));
    const listed = await tapOn('players');
    await waitOn((id) => window.__me.page.open === 'players' && window.__me.ui.buttons.some((b) => b.id === `player:${id}`), meId);
    await tapOn(`player:${meId}`);
    await waitOn((id) => window.__me.page.who === id, meId);
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${outDir}/10c-phone-profile.jpg`, type: 'jpeg', quality: 80 });
    const shown = await p.evaluate(() => ({ open: window.__me.page.open, who: window.__me.page.who }));
    await tapOn('page_back');
    await waitOn(() => window.__me.page.open === 'players' && !window.__me.page.who);
    const list = await p.evaluate(() => window.__me.page.open);
    await tapOn('page_back');
    await waitOn(() => !window.__me.page.open);
    check('phone: the pause screen opens the players page, a row its profile, НАЗАД back to the list and the pause screen', listed && shown.open === 'players' && shown.who === meId && list === 'players' && !(await p.evaluate(() => window.__me.page.open)), JSON.stringify({ listed, shown, list }));
    await shut(ctx);
  }
}

/** A landscape phone: only third person, on-screen controls, fingers (touches sent through CDP). */
async function phoneChecks() {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  // the phone's share sheet, as a phone's browser offers it (headless has none): it notes what it was given
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => !!d?.files?.length });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (d) => {
        const f = d.files[0];
        window.__shared = { name: f.name, type: f.type, size: f.size, n: (window.__shared?.n ?? 0) + 1 };
      },
    });
  });
  const phone = await ctx.newPage();
  watch(phone);
  await phone.bringToFront();
  const cdp = await ctx.newCDPSession(phone);
  const finger = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const tap = async (p, id) => {
    await finger('touchStart', [{ ...p, id }]);
    await finger('touchEnd', []);
  };
  const pg = (fn, arg) => phone.evaluate(fn, arg);
  const wait = (fn, ms = 10000) => phone.waitForFunction(fn, null, { timeout: ms, polling: 50 }).catch(() => {});
  const button = (id) =>
    pg((id) => {
      const b = window.__me.ui.touch?.buttons.find((b) => b.def.id === id);
      return b ? { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2, label: b.label } : null;
    }, id);
  const speed = () => pg(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) / 14);

  // the step this phone settled on last time: the view starts there
  await ctx.addInitScript(() => localStorage.setItem('poligona.quality.phone', '2'));
  await phone.goto(`${game0}&touch=1`);
  await wait(() => window.__game && window.__renderer, 60000);
  const boot = await pg(() => ({ touch: window.__me.input.touch, views: window.__me.views.list.map((v) => v.id).join() }));
  check('phone: on-screen controls, third person only', boot.touch && boot.views === 'phone', boot.views);
  check('phone: the view starts at the quality step the device last settled on', (await pg(() => window.__renderer.qualityStep)) === 2);
  const start = await pg(() => {
    const b = window.__me.ui.buttons.find((b) => b.id === 'new');
    return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
  });
  await tap(start, 1);
  await wait(() => window.__me.state === 'playing' && window.__me.ui.touch?.mode === 'car');
  const gas = await button('gas');
  await finger('touchStart', [{ ...gas, id: 2 }]);
  await wait(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) > 4 * 14);
  const right = await button('steer_right');
  await finger('touchStart', [{ ...gas, id: 2 }, { ...right, id: 3 }]);
  await wait(() => window.__me.player.vehicle?.input.steer === 1, 3000);
  const driving = { kmh: (await speed()) * 3.6, steer: await pg(() => window.__me.player.vehicle?.input.steer) };
  await phone.screenshot({ path: `${outDir}/8-phone-driving.jpg`, type: 'jpeg', quality: 80 });
  await finger('touchEnd', []);
  check('phone: GAS and ▶ drive and steer', driving.kmh > 10 && driving.steer === 1, `${driving.kmh.toFixed(0)} km/h, steer ${driving.steer}`);
  // the camera while driving: the shared world does not stop for a picture, so the car must stand first
  const moving = (await speed()) * 3.6;
  await tap(await button('photo'), 19);
  await wait(() => /Спри/.test(window.__me.messages.toasts.at(-1)?.text ?? ''), 3000);
  const refused = await pg(() => ({ open: window.__me.photo.open, toast: window.__me.messages.toasts.at(-1)?.text }));
  check('phone: photo mode is not offered while the car drives, a notice says to stop', !refused.open && /Спри/.test(refused.toast ?? ''), `${moving.toFixed(0)} km/h: ${refused.toast}`);
  const brake = await button('brake');
  await finger('touchStart', [{ ...brake, id: 4 }]);
  await wait(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) < 1 * 14, 15000);
  await finger('touchEnd', []);
  // the page is covered with a thumb still down (a call, the app switcher): no lift will come, so it lets go by itself
  await finger('touchStart', [{ ...right, id: 5 }]);
  await wait(() => window.__me.input.isDown('right'), 3000);
  const heldBefore = await pg(() => window.__me.input.isDown('right'));
  await pg(() => window.dispatchEvent(new Event('pagehide')));
  await wait(() => !window.__me.input.isDown('right'), 3000);
  check('phone: a page that is covered lets go of the held buttons', heldBefore && !(await pg(() => window.__me.input.isDown('right'))));
  await finger('touchEnd', []);
  // the wheel is the ◀ ▶ on screen alone: a phone turned like a wheel steers nothing
  await pg(() => (window.__smokeTilt = setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 30, gamma: 25 })), 30)));
  await new Promise((r) => setTimeout(r, 600));
  const wheel = await pg(() => {
    const ids = window.__me.ui.touch.buttons.map((b) => b.def.id);
    return { ids, steer: window.__me.player.vehicle?.input.steer, stick: window.__me.input.stick.x };
  });
  await pg(() => clearInterval(window.__smokeTilt));
  check('phone: steering is only the ◀ ▶ on screen, turning the phone steers nothing', wheel.ids.includes('steer_left') && wheel.ids.includes('steer_right') && !wheel.ids.includes('tilt') && wheel.steer === 0 && wheel.stick === 0, JSON.stringify(wheel));
  await phonePhoto(phone, finger, tap, pg, wait, button);
  const out = await button('get_out');
  check('phone: a GET OUT button while driving', out?.label === 'СЛЕЗ');
  await tap(out, 5);
  await wait(() => !window.__me.player.vehicle);
  await wait(() => window.__me.ui.touch?.buttons.some((b) => b.def.id === 'act'), 3000);
  const act = await button('act');
  check('phone: GET OUT leaves the car, the action button offers it back', !(await pg(() => !!window.__me.player.vehicle)) && /ВЛЕЗ/.test(act?.label ?? ''), act?.label);
  await tap(act, 6);
  await wait(() => !!window.__me.player.vehicle);
  check('phone: the action button gets back in', await pg(() => !!window.__me.player.vehicle));
  await tap(await button('get_out'), 7);
  await wait(() => !window.__me.player.vehicle && window.__me.ui.touch?.mode === 'foot');
  // walk: a thumb on the stick, pushed forward
  const stick = await pg(() => window.__me.ui.touch.stick);
  const p0 = await pg(() => (window.__smokeFrom = { x: window.__me.player.x, y: window.__me.player.y }));
  await finger('touchStart', [{ x: stick.x, y: stick.y, id: 8 }]);
  await finger('touchMove', [{ x: stick.x, y: stick.y - stick.r, id: 8 }]);
  await wait(() => Math.hypot(window.__me.player.x - window.__smokeFrom.x, window.__me.player.y - window.__smokeFrom.y) > 3 * 14, 5000);
  await phone.screenshot({ path: `${outDir}/9-phone-walking.jpg`, type: 'jpeg', quality: 80 });
  const ran = await pg(() => window.__me.player.wantRun);
  await finger('touchEnd', []);
  const walked = await pg((p0) => Math.hypot(window.__me.player.x - p0.x, window.__me.player.y - p0.y) / 14, p0);
  check('phone: the stick walks', walked > 2, `${walked.toFixed(1)} m`);
  // the stick pushed to its edge runs; СКОК jumps
  check('phone: the stick pushed to its edge runs', ran === true);
  const jumpBtn = await button('jump');
  check('phone: a JUMP button on foot', jumpBtn?.label === 'СКОК', jumpBtn?.label);
  await tap(jumpBtn, 13);
  await wait(() => window.__me.player.z > 0, 3000);
  check('phone: JUMP jumps', await pg(() => window.__me.player.z > 0 || window.__me.player.vz !== 0));
  // someone with a job: the action button offers to talk to them
  const metPhone = await pg(() => {
    const g = window.__game, me = window.__me;
    const job = me.encounters.meet(6, 40, false);
    const n = job && g.npcs.find((o) => o.alive && o.hails === me.id);
    if (n) me.player.place(n.x + 2 * 14, n.y, Math.PI);
    return !!n;
  });
  await wait(() => /говори/i.test(window.__me.ui.touch?.buttons.find((b) => b.def.id === 'act')?.label ?? ''), 3000);
  const talkBtn = await button('act');
  check('phone: someone with a job, the action button talks to them', metPhone && /говори/i.test(talkBtn?.label ?? ''), talkBtn?.label);
  if (talkBtn) await tap(talkBtn, 14);
  await wait(() => window.__me.dialog.active, 3000);
  check('phone: ... and their offer opens', await pg(() => window.__me.dialog.active));
  await pg(() => window.__me.dialog.end());
  // look: a drag on the right turns the view
  const yaw0 = await pg(() => window.__me.player.lookYaw);
  await finger('touchStart', [{ x: 600, y: 150, id: 9 }]);
  for (let i = 1; i <= 4; i++) await finger('touchMove', [{ x: 600 + i * 25, y: 150, id: 9 }]);
  await phone.waitForTimeout(400);
  await finger('touchEnd', []);
  const turned = (await pg(() => window.__me.player.lookYaw)) - yaw0;
  check('phone: a drag turns the view', turned > 0.3, `${turned.toFixed(2)} rad`);
  // the minimap opens the map, ✕ closes it, ❚❚ pauses
  const mm = await pg(() => window.__me.ui.minimapRect);
  await tap({ x: mm.x + mm.w / 2, y: mm.y + mm.w / 2 }, 10);
  await wait(() => window.__me.mapOpen);
  const opened = await pg(() => window.__me.mapOpen);
  await tap(await button('close_map'), 11);
  await wait(() => !window.__me.mapOpen);
  check('phone: the minimap opens the map, ✕ closes it', opened && !(await pg(() => window.__me.mapOpen)));
  // on foot, far from the car from here on
  await phoneMonument(phone, tap, pg, wait, button);
  await tap(await button('pause'), 12);
  await wait(() => window.__me.state === 'paused');
  check('phone: ❚❚ pauses', (await pg(() => window.__me.state)) === 'paused');
  // the pause screen fits the sideways screen, its buttons above the map data's credits
  const pauseFits = await pg(() => {
    const ids = ['resume', 'stats', 'achievements', 'mute', 'diag'];
    const bs = window.__me.ui.buttons.filter((b) => ids.includes(b.id));
    return { n: bs.length, bottom: Math.max(...bs.map((b) => b.rect.y + b.rect.h)), h: window.innerHeight };
  });
  await phone.screenshot({ path: `${outDir}/11a-phone-pause.jpg`, type: 'jpeg', quality: 80 });
  check('phone: the pause screen fits the screen', pauseFits.n === 5 && pauseFits.bottom <= pauseFits.h - 24, JSON.stringify(pauseFits));
  const menuButton = (id) =>
    pg((id) => {
      const b = window.__me.ui.buttons.find((b) => b.id === id);
      return b && { x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 };
    }, id);
  const statsAt = await menuButton('stats');
  if (statsAt) await tap(statsAt, 13);
  await wait(() => window.__me.page.open === 'stats' && window.__me.ui.buttons.some((b) => b.id === 'page_back'));
  const phoneStats = await pg(() => window.__me.page.open === 'stats');
  await phone.screenshot({ path: `${outDir}/11b-phone-stats.jpg`, type: 'jpeg', quality: 80 });
  const backAt = await menuButton('page_back');
  if (backAt) await tap(backAt, 14);
  await wait(() => !window.__me.page.open);
  check('phone: the pause screen opens the stats page and НАЗАД closes it', phoneStats && !(await pg(() => window.__me.page.open)) && (await pg(() => window.__me.state)) === 'paused');
  const achAt = await menuButton('achievements');
  if (achAt) await tap(achAt, 15);
  await wait(() => window.__me.page.open === 'achievements' && window.__me.ui.buttons.some((b) => b.id === 'ach_tab_1'));
  const tabAt = await menuButton('ach_tab_1');
  if (tabAt) await tap(tabAt, 16);
  await wait(() => window.__me.page.tab === 1);
  await phone.screenshot({ path: `${outDir}/11c-phone-achievements.jpg`, type: 'jpeg', quality: 80 });
  const phoneAch = await pg(() => ({ open: window.__me.page.open, tab: window.__me.page.tab }));
  const achBack = await menuButton('page_back');
  if (achBack) await tap(achBack, 17);
  await wait(() => !window.__me.page.open);
  check('phone: the pause screen opens the achievements page, a tab, and НАЗАД closes it', phoneAch.open === 'achievements' && phoneAch.tab === 1 && !(await pg(() => window.__me.page.open)), JSON.stringify(phoneAch));
  // the diagnostics panel by touch: ДАННИ on the pause screen, then back to play with it on screen
  const diagAt = await menuButton('diag');
  if (diagAt) await tap(diagAt, 18);
  await wait(() => window.__renderer.diag.on);
  const resumeAt = await menuButton('resume');
  if (resumeAt) await tap(resumeAt, 19);
  await wait(() => window.__me.state === 'playing' && window.__renderer.diag.reading !== null, 5000);
  await phone.waitForTimeout(1200);
  await phone.screenshot({ path: `${outDir}/11d-phone-diagnostics.jpg`, type: 'jpeg', quality: 80 });
  const phoneDiag = await pg(() => ({ on: window.__renderer.diag.on, state: window.__me.state, fps: window.__renderer.diag.reading?.fps ?? 0 }));
  check('phone: ДАННИ on the pause screen shows the diagnostics panel over the game', !!diagAt && phoneDiag.on && phoneDiag.state === 'playing' && phoneDiag.fps > 0, JSON.stringify(phoneDiag));
  await shut(ctx);
}

/** Photo mode on a phone, in the stopped car: the camera button, a drag, a pinch, the shutter (the share sheet), ✕. */
async function phonePhoto(phone, finger, tap, pg, wait, button) {
  await wait(() => Math.abs(window.__me.player.vehicle?.speed ?? 0) < 0.05 * 14, 8000);
  await phone.waitForTimeout(600);
  const before = await pg(viewOf);
  await tap(await button('photo'), 20);
  await wait(() => window.__me.photo.open && window.__me.ui.touch?.mode === 'photo');
  await phone.waitForTimeout(300);
  const ids = await pg(() => window.__me.ui.touch?.buttons.map((b) => b.def.id).join());
  check('phone: the camera button opens photo mode, with only a shutter and ✕ on screen', (await pg(() => window.__me.photo.open)) && ids === 'shutter,close_photo', ids);
  // one finger turns the camera round the car, two pinch it nearer
  const o0 = await pg(() => ({ yaw: window.__me.photo.yaw, dist: window.__me.photo.dist }));
  await finger('touchStart', [{ x: 300, y: 200, id: 21 }]);
  for (let i = 1; i <= 5; i++) {
    await finger('touchMove', [{ x: 300 + i * 30, y: 200, id: 21 }]);
    await phone.waitForTimeout(60);
  }
  await finger('touchEnd', []);
  await phone.waitForTimeout(200);
  const turned = (await pg(() => window.__me.photo.yaw)) - o0.yaw;
  await finger('touchStart', [{ x: 360, y: 200, id: 22 }]);
  await phone.waitForTimeout(150);
  await finger('touchStart', [{ x: 360, y: 200, id: 22 }, { x: 440, y: 200, id: 23 }]);
  await phone.waitForTimeout(150);
  for (let i = 1; i <= 5; i++) {
    await finger('touchMove', [{ x: 360 - i * 20, y: 200, id: 22 }, { x: 440 + i * 20, y: 200, id: 23 }]);
    await phone.waitForTimeout(60);
  }
  await finger('touchEnd', []);
  await phone.waitForTimeout(200);
  const o1 = await pg(() => ({ yaw: window.__me.photo.yaw, dist: window.__me.photo.dist }));
  check('phone: in photo mode a drag turns the camera, two fingers bring it nearer (without turning it)', turned > 0.4 && o1.dist < o0.dist * 0.8 && Math.abs(o1.yaw - o0.yaw - turned) < 0.05, `${turned.toFixed(2)} rad, ${o0.dist.toFixed(1)} → ${o1.dist.toFixed(1)} m`);
  await phone.screenshot({ path: `${outDir}/12-phone-photo-mode.jpg`, type: 'jpeg', quality: 80 });
  // the shutter: the picture goes to the share sheet (at the next tap, if making it outlasted the tap's own)
  await tap(await button('shutter'), 24);
  await wait(() => ['shared', 'waiting', 'downloaded', 'failed'].includes(window.__renderer.photos.last?.fate), 60000);
  const path = await pg(() => window.__renderer.photos.last?.fate);
  if (path === 'waiting') await tap({ x: 420, y: 330 }, 25);
  await wait(() => !!window.__shared, 5000);
  const shared = await pg(async () => {
    const l = window.__renderer.photos.last;
    if (!l?.blob) return null;
    const bytes = new Uint8Array(await l.blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { w: l.w, h: l.h, tiles: l.tiles, drawMs: Math.round(l.drawMs), encodeMs: Math.round(l.encodeMs), fate: l.fate, given: window.__shared ?? null, jpeg: btoa(bin) };
  });
  let file = null;
  if (shared) {
    writeFileSync(`${outDir}/12-photo-phone.jpg`, Buffer.from(shared.jpeg, 'base64'));
    file = picture(readFileSync(`${outDir}/12-photo-phone.jpg`), shared.tiles);
    delete shared.jpeg;
  }
  check(
    'phone: the shutter makes a picture twice the screen\'s pixels a side, seamless and not blank, and hands it to the share sheet',
    !!shared && shared.fate === 'shared' && /^poligona-.*\.jpg$/.test(shared.given?.name ?? '') && shared.given?.type === 'image/jpeg' && shared.given.size > 30000 && file.w === shared.w && file.h === shared.h && file.w > 2390 && file.w <= 2400 && Math.abs(file.w / file.h - 844 / 390) < 0.01 && file.spread > 6 && shared.tiles > 1 && file.seams.length === 0,
    `${path} first; ${JSON.stringify(shared)} ${JSON.stringify(file)}`,
  );
  // ✕ leaves: the view is back as it was
  await tap(await button('close_photo'), 26);
  await wait(() => !window.__me.photo.open);
  await phone.waitForTimeout(500);
  const after = await pg(viewOf);
  check('phone: ✕ leaves photo mode and gives the view back as it was', !(await pg(() => window.__me.photo.open)) && sameView(before, after), JSON.stringify({ before, after }));
}

/** A monument on a phone: told to photograph it by the camera button (no key named), the shutter, the card, its ОК tapped. */
async function phoneMonument(phone, tap, pg, wait, button) {
  const near = await pg(beforeMonument, 6);
  await wait(() => window.__me.sightHint.now()?.name === 'Димитър Списаревски', 5000);
  // the plate names it, the camera button glows (it is on screen to glow)
  const urged = await pg(() => (window.__me.sightHint.now()?.name === 'Димитър Списаревски' && window.__me.ui.touch?.buttons.some((b) => b.def.glows === 'sight') ? 'glows' : ''));
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: `${outDir}/14-phone-monument.jpg`, type: 'jpeg', quality: 80 });
  await tap(await button('photo'), 30);
  await wait(() => window.__me.photo.open && window.__me.ui.touch?.mode === 'photo');
  await pg((yaw) => {
    window.__me.photo.yaw = yaw;
    window.__me.photo.pitch = -0.15;
  }, near?.yaw ?? 0);
  await phone.waitForTimeout(300);
  await tap(await button('shutter'), 31);
  await wait(() => !!window.__me.dialog.node?.card, 20000);
  // a tap on the card: the rest of its words at once (one may first go to the picture's share sheet)
  for (let i = 0; i < 6 && !(await pg(() => window.__me.dialog.awaitingChoice)); i++) {
    const r = await pg(() => window.__me.ui.dialogRect);
    if (r) await tap({ x: r.x + r.w / 2, y: r.y + 30 }, 32 + i);
    await phone.waitForTimeout(500);
  }
  const card = await pg(monumentCard);
  await phone.screenshot({ path: `${outDir}/12b-phone-monument-card.jpg`, type: 'jpeg', quality: 80 });
  const ok = await pg(() => window.__me.ui.choiceRects[0]);
  if (ok) await tap({ x: ok.x + ok.w / 2, y: ok.y + ok.h / 2 }, 40);
  await wait(() => !window.__me.dialog.active);
  // play again: the on-screen buttons back (the next step taps one)
  await wait(() => window.__me.ui.touch?.buttons.some((b) => b.def.id === 'pause'), 5000);
  const seen = await pg((id) => (window.__me.stats.seen.monument ?? []).includes(id), near?.id ?? '');
  check('phone: near a monument the camera button glows, its picture opens its card, a tap on ОК closes it', !!near && urged === 'glows' && card?.title === 'Димитър Списаревски' && !!ok && seen && !(await pg(() => window.__me.dialog.active)), JSON.stringify({ near, urged, card, ok: !!ok, seen }));
}

console.log(results.join('\n'));
console.log(failed ? '\nSMOKE FAILED (screenshots in .smoke/)' : '\nsmoke ok (screenshots in .smoke/)');
process.exit(failed ? 1 : 0);
