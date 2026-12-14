#!/usr/bin/env node
/**
 * Browser smoke test: starts the dev server, opens the game in headless Chromium and
 * plays the core loop with real key presses, in both views. Fails on any console
 * error, page error or broken step. Screenshots go to .smoke/ (git-ignored).
 *
 *   npm run smoke            all checks
 *   npm run smoke -- --headed  watch it run
 *
 * Needs the Chromium build that matches playwright-core (`npx playwright-core install chromium`).
 */
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = `${root}.smoke`;
const headed = process.argv.includes('--headed');

const results = [];
let failed = false;
function check(name, ok, detail = '') {
  results.push(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ headless: !headed, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  // the software GL used headless reports its own performance notes; those are not ours
  if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) errors.push(`${m.type()}: ${m.text()}`);
});
page.on('request', (r) => {
  if (!r.url().startsWith(url.replace(/\/$/, ''))) errors.push(`outside request: ${r.url()}`);
});

const game = (fn, arg) => page.evaluate(fn, arg);
const steps = (n) => game((k) => { for (let i = 0; i < k; i++) window.__game.step(1 / 60); }, n);
// keys are read by the game's own frames, which a software GPU can make slow: wait for the
// outcome (up to a limit) instead of a fixed time, and let the check report what happened
const until = (fn, ms = 10000) => page.waitForFunction(fn, null, { timeout: ms, polling: 50 }).catch(() => {});
const shot = (name) => page.screenshot({ path: `${outDir}/${name}.jpg`, type: 'jpeg', quality: 80 });

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
  await game(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__game && window.__renderer, null, { timeout: 30000 });
  const boot = await game(() => ({ state: window.__game.state, mode: window.__renderer.mode }));
  check('boots to the menu', boot.state === 'menu', `view ${boot.mode}`);
  // the core loop below is played from the tilted top view; the other views are checked after it
  await game(() => window.__game.views.next('top3d'));

  // ---- new game: in front of бл. 55, family car by the kerb
  await page.keyboard.press('n');
  await until(() => window.__game.state === 'playing');
  await page.waitForTimeout(500);
  const start = await game(() => {
    const g = window.__game;
    // block numbers repeat across Sofia: Poligona's бл. 55 is the one nearest the origin
    const b = g.world.buildings.filter((o) => o.houseNumber === 'бл. 55').sort((p, q) => Math.hypot(p.center.x, p.center.y) - Math.hypot(q.center.x, q.center.y))[0];
    const car = g.vehicleUse.homeCar;
    return {
      state: g.state,
      fromBlock: b ? Math.hypot(g.player.x - b.center.x, g.player.y - b.center.y) / 14 : -1,
      car: car?.def.id,
      toCar: car ? Math.hypot(g.player.x - car.x, g.player.y - car.y) / 14 : -1,
    };
  });
  check('new game starts playing', start.state === 'playing');
  check('starts beside бл. 55', start.fromBlock > 0 && start.fromBlock < 40, `${start.fromBlock.toFixed(1)} m`);
  check('family car waits nearby', start.car === 'xtrail' && start.toCar < 12, `${start.car} at ${start.toCar.toFixed(1)} m`);
  // the menu's background traffic is replaced on a new game: none of it may linger in 3D
  const ghosts = await game(() => {
    const a = window.__renderer.scene3d?.actors;
    if (!a) return -1;
    const live = new Set([...window.__game.vehicles, ...window.__game.npcs]);
    return [...a.vehicles.keys(), ...a.people.keys()].filter((e) => !live.has(e)).length;
  });
  check('no ghost cars or people in 3D after a new game', ghosts === 0, `${ghosts} stale views`);
  await shot('1-start-3d');

  // ---- walk to the car and drive it (real keys), on a street cleared of random traffic
  // so a chance collision cannot raise the heat and derail the steps after it
  await game(() => {
    const g = window.__game, v = g.vehicleUse.homeCar;
    for (const o of g.vehicles) if (o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 90 * 14) o.alive = false;
    for (const n of g.npcs) if (!n.tag && Math.hypot(n.x - v.x, n.y - v.y) < 90 * 14) n.alive = false;
    g.player.place(v.x - Math.sin(v.angle) * (v.halfW + 14), v.y + Math.cos(v.angle) * (v.halfW + 14), 0);
  });
  await steps(3);
  const prompt = await game(() => window.__game.interaction.prompt);
  check('[F] prompt for the car', /X-Trail/.test(prompt), prompt);
  await page.keyboard.press('f');
  await until(() => !!window.__game.player.vehicle);
  // hold the key, but advance the simulation directly: headless frames are slow
  await page.keyboard.down('w');
  await page.waitForTimeout(100);
  await steps(90);
  await page.keyboard.up('w');
  const drive = await game(() => ({ inCar: window.__game.player.vehicle?.def.id, km: window.__game.stats.distanceDriven, stolen: window.__game.stats.vehiclesStolen, wanted: window.__game.wanted.level }));
  check('drives the family car', drive.inCar === 'xtrail' && drive.km > 2, `${drive.km.toFixed(1)} m`);
  // (traffic is random: bumping a pedestrian may still raise the wanted level)
  check('own car is no theft', drive.stolen === 0, `wanted ${drive.wanted}`);
  await shot('2-driving');
  // brake to a stop with the real key (held only until the car stands: held longer it reverses), then step out
  await page.keyboard.down('s');
  await page.waitForTimeout(100);
  await game(() => {
    const g = window.__game;
    for (let i = 0; i < 240 && Math.abs(g.player.vehicle?.speed ?? 0) > 0.5 * 14; i++) g.step(1 / 60);
  });
  await page.keyboard.up('s');
  await page.waitForTimeout(100);
  const stopped = await game(() => Math.abs(window.__game.player.vehicle?.speed ?? 0) / 14);
  await page.keyboard.press('f');
  await until(() => !window.__game.player.vehicle);
  check('gets out of the car', await game(() => !window.__game.player.vehicle), `at ${stopped.toFixed(1)} m/s`);

  // ---- payphone → dialog → mission
  await game(() => { const g = window.__game, ph = g.payphones.find((p) => p.ringing); g.player.place(ph.x + 10, ph.y, 0); });
  await steps(3);
  await page.keyboard.press('f');
  await until(() => window.__game.dialog.active);
  check('payphone opens a dialog', await game(() => window.__game.dialog.active));
  await shot('3-dialog');
  for (let i = 0; i < 40 && (await game(() => window.__game.dialog.active)); i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    await page.keyboard.press('1');
    await page.waitForTimeout(150);
  }
  const quest = await game(() => ({ id: window.__game.quests.active?.def.id ?? '', gps: window.__game.gps.target()?.label ?? '' }));
  check('mission starts', quest.id !== '', quest.id);
  check('GPS points at the objective', quest.gps === 'OBJECTIVE');

  // ---- aim and fire through the projection
  const aim = await game(() => {
    const g = window.__game, p = g.player;
    const s = g.camera.worldToScreen(p.x + 140, p.y);
    const w = g.camera.screenToWorld(s.x, s.y);
    return Math.hypot(w.x - p.x - 140, w.y - p.y) / 14;
  });
  check('screen ↔ world round trip', aim < 0.2, `${aim.toFixed(3)} m`);

  // ---- death fails the mission and respawns
  const death = await game(() => {
    const g = window.__game;
    g.player.invuln = 0;
    g.life.damage(999, 'smoke');
    const down = g.life.downKind;
    for (let i = 0; i < 300; i++) g.step(1 / 60);
    return { down, after: g.life.downKind, hp: g.player.health, quest: g.quests.active?.def.id ?? '', banner: g.messages.banner?.title ?? '' };
  });
  check('death → respawn', death.down === 'dead' && death.after === '' && death.hp > 0);
  check('death fails the mission', death.quest === '' && death.banner === 'MISSION FAILED');

  // ---- the views, map, pause. V: tilted 3D → behind the hero → first person → top-down → tilted 3D
  const view = () => game(() => window.__game.views.current.id);
  await page.keyboard.press('v');
  await until(() => window.__game.views.current.id === 'shoulder');
  // the mouse turns the view; W walks where you look (yaw set directly: no pointer lock headless)
  const walk = await game(() => {
    const g = window.__game, p = g.player;
    p.lookYaw = p.angle + 1.1;
    p.lookPitch = 0;
    return { x: p.x, y: p.y, yaw: p.lookYaw };
  });
  await page.keyboard.down('w');
  await page.waitForTimeout(100);
  await steps(45);
  await page.keyboard.up('w');
  await page.waitForTimeout(400);
  const walked = await game(() => ({ x: window.__game.player.x, y: window.__game.player.y }));
  const off = Math.abs(Math.atan2(Math.sin(Math.atan2(walked.y - walk.y, walked.x - walk.x) - walk.yaw), Math.cos(Math.atan2(walked.y - walk.y, walked.x - walk.x) - walk.yaw)));
  const metres = Math.hypot(walked.x - walk.x, walked.y - walk.y) / 14;
  check('behind the hero: W walks where you look', metres > 1 && off < 0.35, `${metres.toFixed(1)} m, ${((off * 180) / Math.PI).toFixed(0)}° off`);
  await shot('4-behind-the-hero');
  await page.keyboard.press('v');
  await until(() => window.__game.views.current.id === 'eye');
  await page.waitForTimeout(600);
  await shot('4-first-person');
  await page.keyboard.press('v');
  await until(() => window.__renderer.mode === '2d');
  await page.waitForTimeout(300);
  check('V steps through every view', (await view()) === '2d' && (await game(() => window.__renderer.mode)) === '2d');
  await shot('4-top-down');
  await page.keyboard.press('v');
  await until(() => window.__renderer.mode === '3d' && window.__game.views.current.id === 'top3d');
  await page.keyboard.press('Tab');
  await until(() => window.__game.mapOpen);
  check('Tab opens the map', await game(() => window.__game.mapOpen));
  await shot('5-map');
  await page.keyboard.press('Tab');
  await until(() => !window.__game.mapOpen);
  await page.keyboard.press('Escape');
  await until(() => window.__game.state === 'paused' && window.__game.session.hasSave);
  const pause = await game(() => ({ state: window.__game.state, saved: window.__game.session.hasSave }));
  check('Esc pauses and saves', pause.state === 'paused' && pause.saved);
  await page.keyboard.press('Escape');
  await until(() => window.__game.state === 'playing');

  // ---- a minute of simulation with the street running
  const soak = await game(() => {
    const g = window.__game;
    const t0 = performance.now();
    for (let i = 0; i < 3600; i++) g.step(1 / 60);
    return { ms: performance.now() - t0, vehicles: g.vehicles.length, npcs: g.npcs.length };
  });
  check('60 s of simulation', soak.vehicles > 5 && soak.npcs > 5, `${(soak.ms / 3600).toFixed(2)} ms/step, ${soak.vehicles} cars, ${soak.npcs} people`);

  // ---- the 3D world streams in cells: far from Poligona the buildings there are built
  // and Poligona's are taken down, with life spawning around the player
  await game(() => window.__game.views.next('top3d'));
  const streamed = (u, v) => game(([u, v]) => {
    const g = window.__game;
    const b = g.world.bounds;
    const hit = g.world.nav.nearestEdge(b.minX + (b.maxX - b.minX) * u, b.minY + (b.maxY - b.minY) * v, 6000);
    const p = g.player;
    if (p.vehicle) p.vehicle = null;
    p.x = p.px = hit.x;
    p.y = p.py = hit.y;
    for (let i = 0; i < 600; i++) g.step(1 / 60);
    return { x: Math.round(p.x / 14), y: Math.round(p.y / 14) };
  }, [u, v]);
  const far = await streamed(0.12, 0.82);
  await page.waitForTimeout(1500);
  const city = await game(() => {
    const c = window.__renderer.scene3d.city;
    const g = window.__game;
    const near = g.world.buildings.filter((b) => Math.hypot(b.center.x - g.player.x, b.center.y - g.player.y) < 120 * 14).length;
    return { built: c.builtBuildings, drawn: c.drawnBuildings, near, cars: g.vehicles.length, people: g.npcs.length, total: g.world.buildings.length };
  });
  await shot('6-far-edge');
  check('streams the far edge of the map', city.drawn > 0 && city.built < city.total / 2 && city.cars > 3 && city.people > 3,
    `at ${far.x},${far.y} m: ${city.built}/${city.total} buildings built, ${city.drawn} near, ${city.cars} cars, ${city.people} people`);

  // ---- without the aerial photos (how a public build looks): OSM ground, land use, trees
  await page.goto(`${url}?imagery=off`);
  await until(() => window.__game && window.__renderer, 60000);
  await page.keyboard.press('n');
  await until(() => window.__game.state === 'playing');
  await page.waitForTimeout(2500);
  const plain = await game(() => ({ imagery: window.__game.world.imagery, trees: window.__game.world.trees.length, state: window.__game.state }));
  await shot('7-no-imagery');
  check('plays without aerial photos', plain.imagery === null && plain.state === 'playing' && plain.trees > 1000, `${plain.trees} trees`);
  await page.waitForTimeout(500);
  check('no console errors', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (err) {
  check('smoke run', false, String(err?.stack ?? err));
} finally {
  await browser.close();
  await server.close();
}

console.log(results.join('\n'));
console.log(failed ? '\nSMOKE FAILED (screenshots in .smoke/)' : '\nsmoke ok (screenshots in .smoke/)');
process.exit(failed ? 1 : 0);
