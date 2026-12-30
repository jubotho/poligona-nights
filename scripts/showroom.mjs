#!/usr/bin/env node
/**
 * Showroom: lines vehicles up on a quiet street and photographs them from eye height
 * (side, front three-quarter, rear three-quarter). For tuning how cars look. Runs
 * without Google's city (`?google=off`): a plain ground, no billed session.
 *
 *   npm run showroom -- octavia,golf,xtrail        screenshots in .smoke/showroom/
 *   npm run showroom -- octavia,golf 6 paint        6 m away, in their own colours
 *   npm run showroom -- octavia,golf 6 paint dent   each hit in a door, a front corner and the back
 *   npm run showroom -- octavia,golf 6 paint loose  every part a crash knocks off hanging loose ("gone": off)
 *   npm run showroom -- octavia 5 paint gone high   seen from above
 *   npm run showroom -- r1,mt09 5 paint ridden      motorbikes with their riders ("lean": leaning into a turn at speed, "wheelie", "fallen": down on its side)
 *
 *   npm run showroom -- dustcart 8 paint ridden    a working vehicle at work (its lamps, its lift)
 *   npm run showroom -- towtruck 8 paint lifting  a tow truck with a car half way up ("loaded": on its bed)
 *   npm run showroom -- dodgem 4 paint ridden      an open car with its driver
 *
 * Without "paint" every car is silver so shapes are easy to compare.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
const root = new URL('..', import.meta.url).pathname;
const [ids = 'xtrail', zoomArg, paint] = process.argv.slice(2);
const dent = process.argv.includes('dent');
const parts = process.argv.includes('loose') ? 1 : process.argv.includes('gone') ? 2 : 0;
const high = process.argv.includes('high');
const bikes = { ridden: process.argv.includes('ridden'), lean: process.argv.includes('lean'), wheelie: process.argv.includes('wheelie'), fallen: process.argv.includes('fallen'), lifting: process.argv.includes('lifting'), loaded: process.argv.includes('loaded') };
const out = `${root}.smoke/showroom`;
mkdirSync(out, { recursive: true });
const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${server.resolvedUrls.local[0]}?google=off&solo=1`);
await page.waitForFunction(() => window.__game);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.__game);
await page.evaluate(() => window.__me.views.next('eye'));
await page.keyboard.press('n'); await page.waitForTimeout(1200);
// the daily paper lies open: closed, with its first mission given up; then the picture of the
// story mission they have come to, which stands between the paper and play
await page.evaluate(() => {
  const me = window.__me;
  me.daily.drop();
  me.page.back();
  if (me.page.open === 'story') me.page.back();
});
const distance = Number(zoomArg ?? 9);
const setup = async (angle) => page.evaluate(({ ids, distance, angle, paint, dent, parts, high, bikes }) => {
  const g = window.__game, me = window.__me;
  const home = me.vehicleUse.homeCar;
  if (me.player.vehicle) me.vehicleUse.leave(true); // a new game starts behind the wheel
  for (const v of g.vehicles) if (v !== home) v.alive = false;
  for (const n of g.npcs) n.alive = false;
  g.vehicles = g.vehicles.filter((v) => v.alive);
  const list = ids.split(',');
  const x0 = home.x, y0 = home.y;
  me.player.place(x0, y0 - 60);
  if (!ids.split(',').includes('xtrail')) home.place(x0 + 4000, y0 + 4000);
  list.forEach((id, i) => {
    const v = id === 'xtrail' ? home : g.spawnVehicle(id, 0, 0, 0);
    const col = i % 4, row = Math.floor(i / 4);
    const across = (col - (Math.min(list.length, 4) - 1) / 2) * 3.0 * 14, along = row * 6.5 * 14;
    v.place(x0 - Math.sin(angle) * across + Math.cos(angle) * along, y0 + Math.cos(angle) * across + Math.sin(angle) * along, angle);
    v.vx = v.vy = 0;
    if (!paint && id !== 'xtrail') v.color = '#b1b6bb';
    if (dent) {
      // knocks as the physics gives them: a point on the car, the push (world), m/s
      const hit = (lx, ly, dx, dy, speed) => {
        const p = v.localToWorld(lx, ly), c = Math.cos(v.angle), s = Math.sin(v.angle);
        g.carDamage.dent(v, p.x, p.y, dx * c - dy * s, dx * s + dy * c, speed);
      };
      hit(0.2 * 14, v.halfW, 0, -1, 16); // the right-hand doors
      hit(v.halfL, v.halfW * 0.7, -0.75, -0.66, 15); // the front right corner
      hit(-v.halfL, -v.halfW * 0.3, 1, 0, 12); // the back
    }
    v.tag = 'showroom';
    if (v.def.bumper && bikes.ridden) v.driver = 'player';
    // a working vehicle at work: its lamps flash, its lift goes
    if (v.def.round && bikes.ridden) v.driver = 'ai';
    if (v.def.bike) {
      if (bikes.ridden || bikes.lean || bikes.wheelie) {
        v.driver = 'ai';
        v.driverType = 'civilian';
      }
      v.fallen = bikes.fallen;
      if (bikes.lean || bikes.wheelie) {
        // held as if riding: fast round a bend, or pulling away with the front up
        v.update = () => {};
        v.speed = (bikes.lean ? 22 : 6) * 14;
        v.steerAngle = bikes.lean ? 0.03 : 0;
        v.input.throttle = bikes.wheelie ? 1 : 0;
      }
    }
  });
  g.traffic.update = () => {}; g.peds.update = () => {};
  me.presentation.update = () => {};
  // stand south of the middle of the line-up, looking north at it
  const rows = Math.ceil(list.length / 4);
  const cx = x0 + Math.cos(angle) * (rows - 1) * 3.25 * 14, cy = y0 + Math.sin(angle) * (rows - 1) * 3.25 * 14;
  const across = Math.min(list.length, 4) * 3.0;
  me.player.place(cx, cy + (distance + across * 0.6) * 14);
  me.player.lookYaw = -Math.PI / 2;
  me.player.lookPitch = high ? -0.5 : -0.12;
  if (high) me.player.z = 2.4 * 14;
  // a tow truck with a car half way onto its bed, or on it
  if (bikes.lifting || bikes.loaded) {
    for (const v of g.vehicles.filter((o) => o.def.carries)) {
      v.driver = 'ai';
      const at = v.localToWorld(v.def.carries.at * 14, -3 * 14);
      g.hitches.load(v, g.spawnVehicle('octavia', at.x, at.y, v.angle));
    }
    for (let k = 0; k < (bikes.loaded ? 400 : 60); k++) g.step(1 / 60);
  }
  for (let k = 0; k < 2; k++) g.step(1 / 60);
}, { ids, distance, angle, paint: paint === 'paint', dent, parts, high, bikes });
for (const [name, angle] of [['side', 0], ['front', 0.9], ['rear', -2.3]]) {
  await setup(angle);
  await page.waitForTimeout(900);
  if (parts) {
    // every part in the same state (two bits each: `Vehicle.parts`), once the cars are in sight: what goes falls on the road
    await page.evaluate((state) => {
      for (const v of window.__game.vehicles) {
        if (v.tag !== 'showroom') continue;
        v.parts = 0;
        for (let i = 0; i < 15; i++) v.parts = (v.parts | (state << (i * 2))) >>> 0;
        v.dentRev++;
      }
    }, parts);
    await page.waitForTimeout(4000);
  }
  await page.screenshot({ path: `${out}/show-${name}.png` });
}
console.log(errors.length ? `errors: ${errors.join(' | ')}` : `ok, screenshots in ${out}`);
process.exitCode = errors.length ? 1 : 0;
await browser.close(); await server.close();
