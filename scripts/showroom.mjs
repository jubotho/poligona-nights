#!/usr/bin/env node
/**
 * Showroom: lines vehicles up on a quiet street and photographs them in 3D (side,
 * front three-quarter, rear three-quarter) and top-down. For tuning how cars look.
 *
 *   npm run showroom -- octavia,golf,xtrail        screenshots in .smoke/showroom/
 *   npm run showroom -- octavia,golf 6 paint        closer, in their own colours
 *
 * Without "paint" every car is silver so shapes are easy to compare.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
const root = new URL('..', import.meta.url).pathname;
const [ids = 'xtrail', zoomArg, paint] = process.argv.slice(2);
const out = `${root}.smoke/showroom`;
mkdirSync(out, { recursive: true });
const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(server.resolvedUrls.local[0]);
await page.waitForFunction(() => window.__game);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.__game);
await page.keyboard.press('n'); await page.waitForTimeout(1200);
const zoom = Number(zoomArg ?? 3.2);
const setup = async (angle) => page.evaluate(({ ids, zoom, angle, paint }) => {
  const g = window.__game;
  const home = g.vehicleUse.homeCar;
  for (const v of g.vehicles) if (v !== home) v.alive = false;
  for (const n of g.npcs) n.alive = false;
  g.vehicles = g.vehicles.filter((v) => v.alive);
  const list = ids.split(',');
  const x0 = home.x, y0 = home.y;
  g.player.place(x0, y0 - 60);
  if (!ids.split(',').includes('xtrail')) home.place(x0 + 4000, y0 + 4000);
  list.forEach((id, i) => {
    const v = id === 'xtrail' ? home : g.spawnVehicle(id, 0, 0, 0);
    const col = i % 4, row = Math.floor(i / 4);
    const across = (col - (Math.min(list.length, 4) - 1) / 2) * 3.0 * 14, along = row * 6.5 * 14;
    v.place(x0 - Math.sin(angle) * across + Math.cos(angle) * along, y0 + Math.cos(angle) * across + Math.sin(angle) * along, angle);
    v.vx = v.vy = 0;
    if (!paint && id !== 'xtrail') v.color = '#b1b6bb';
  });
  g.traffic.update = () => {}; g.peds.update = () => {};
  g.presentation.update = () => {};
  g.camera.snapTo(x0 + Math.cos(angle) * (Math.ceil(list.length / 4) - 1) * 3.25 * 14, y0 + Math.sin(angle) * (Math.ceil(list.length / 4) - 1) * 3.25 * 14, zoom);
  for (let k = 0; k < 2; k++) g.step(1 / 60);
}, { ids, zoom, angle, paint: paint === 'paint' });
for (const [name, angle] of [['side', 0], ['front', 0.9], ['rear', -2.3]]) {
  await setup(angle);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/show-${name}-3d.png` });
}
await page.evaluate(() => window.__game.views.next('2d')); await page.waitForTimeout(300);
await setup(-0.6); await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/show-2d.png` });
await page.evaluate(() => window.__game.views.next('top3d'));
console.log(errors.length ? `errors: ${errors.join(' | ')}` : `ok, screenshots in ${out}`);
process.exitCode = errors.length ? 1 : 0;
await browser.close(); await server.close();
