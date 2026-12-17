// Bench: N cars of given ids lined up in front of the third-person camera; uncapped frame rate on the real GPU.
// node scripts/bench-cars.mjs <url-query> <ids> <count> [cpuThrottle]   e.g. "&models=off" octavia,p911 40
// (a dev server on :5187: npx vite --port 5187)
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('playwright-core');
const [query = '', ids = 'octavia', countArg = '40', throttle = '1', headed] = process.argv.slice(2);
const browser = await chromium.launch({
  headless: headed !== 'headed',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
let bytes = 0;
page.on('response', async (r) => { if (r.url().includes('/models/')) { try { bytes += (await r.body()).length; } catch {} } });
await page.goto(`http://localhost:5187/?google=off&solo=1&seed=7&quality=0${query}`);
await page.waitForFunction(() => window.__game && window.__me);
await page.keyboard.press('n'); await page.waitForTimeout(800);
const gpu = await page.evaluate(() => {
  const gl = window.__renderer.scene.renderer.getContext();
  const e = gl.getExtension('WEBGL_debug_renderer_info');
  return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?';
});
await page.evaluate(({ ids, count }) => {
  const g = window.__game, me = window.__me;
  const home = me.vehicleUse.homeCar;
  if (me.player.vehicle) me.vehicleUse.leave(true);
  for (const v of g.vehicles) v.alive = false;
  for (const n of g.npcs) n.alive = false;
  g.vehicles = g.vehicles.filter((v) => v.alive);
  g.traffic.update = () => {}; g.peds.update = () => {};
  me.presentation.update = () => {};
  const list = ids.split(',');
  const x0 = home.x, y0 = home.y;
  const cols = 8;
  for (let i = 0; i < count; i++) {
    const v = g.spawnVehicle(list[i % list.length], 0, 0, 0);
    const col = i % cols, row = Math.floor(i / cols);
    v.place(x0 + (col - (cols - 1) / 2) * 3.2 * 14, y0 - row * 6.5 * 14, (i % 2) * Math.PI);
    v.vx = v.vy = 0;
  }
  me.player.place(x0, y0 + 14 * 14);
  me.player.lookYaw = -Math.PI / 2;
  me.player.lookPitch = -0.15;
  for (let k = 0; k < 2; k++) g.step(1 / 60);
}, { ids, count: Number(countArg) });
// models load on first sight; wait for them
await page.waitForTimeout(4000);
if (Number(throttle) > 1) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(throttle) });
}
const r = await page.evaluate(async () => {
  const s = window.__renderer.scene;
  const frames = [];
  let calls = 0, tris = 0, n = 0;
  const t0 = performance.now();
  await new Promise((done) => {
    let last = t0;
    const tick = (t) => {
      frames.push(t - last); last = t;
      calls += s.renderer.info.render.calls; tris += s.renderer.info.render.triangles; n++;
      if (t - t0 < 5000) requestAnimationFrame(tick); else done();
    };
    requestAnimationFrame(tick);
  });
  frames.sort((a, b) => a - b);
  const mem = s.renderer.info.memory;
  return {
    fps: Math.round(1000 / frames[Math.floor(frames.length / 2)]),
    fpsMean: Math.round(frames.length / 5),
    p95ms: +frames[Math.floor(frames.length * 0.95)].toFixed(1),
    calls: Math.round(calls / n), triangles: Math.round(tris / n),
    geometries: mem.geometries, textures: mem.textures,
    vehiclesDrawn: s.stats.vehicles, batchCalls: s.actors.batches.stats.calls,
    jsHeapMB: Math.round(performance.memory?.usedJSHeapSize / 1e6),
  };
});
await page.screenshot({ path: `.smoke/bench-${(query || 'code').replace(/[^a-z0-9]/gi, '')}-${ids.replace(/,/g, '_')}-${countArg}.png` });
console.log(JSON.stringify({ query: query || '(default)', ids, count: +countArg, throttle: +throttle, gpu, modelBytes: bytes, ...r, errors: errors.slice(0, 3) }));
await browser.close();
