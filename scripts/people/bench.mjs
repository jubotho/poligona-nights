/**
 * How much real people cost: the same seeded street, a crowd
 * put round the hero, measured with boxes only and with real people, in headless
 * Chromium on this machine's GPU with the frame rate uncapped. `--phone` plays the phone
 * build (`?touch=1`: fewer real people, the small atlas) with the CPU slowed 4× by the
 * browser, as a stand-in for a phone. Needs a dev server (`npm run dev`).
 *
 *   node scripts/people/bench.mjs [--url http://localhost:5173] [--crowd 60] [--phone] [--secs 5]
 */
import { chromium } from 'playwright-core';

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? d : process.argv[i + 1];
};
const base = arg('--url', 'http://localhost:5173');
const crowd = Number(arg('--crowd', 60));
const secs = Number(arg('--secs', 5));
const phone = process.argv.includes('--phone');

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
});

async function run(people) {
  const page = await browser.newPage({ viewport: phone ? { width: 844, height: 390 } : { width: 1280, height: 800 }, deviceScaleFactor: phone ? 3 : 1 });
  const cdp = await page.context().newCDPSession(page);
  await page.goto(`${base}/?google=off&solo=1&seed=7${people ? '' : '&people=0'}${phone ? '&touch=1' : ''}`);
  await page.waitForFunction(() => window.__game && window.__renderer && window.__me, null, { timeout: 60000 });
  if (people) await page.waitForFunction(() => window.__renderer.scene.actors.real?.ready, null, { timeout: 60000 });
  const gpu = await page.evaluate(() => {
    const gl = window.__renderer.scene.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  await page.keyboard.press('n');
  // the daily paper lies open: closed, with its first mission given up
  await page.evaluate(() => { window.__me.daily.drop(); window.__me.page.back(); });
  await page.waitForFunction(() => window.__me.state === 'playing');
  await page.waitForTimeout(500);
  await page.keyboard.press('f');
  await page.waitForFunction(() => !window.__me.player.vehicle);
  // a crowd round the hero, half standing, half walking past
  await page.evaluate((k) => {
    const g = window.__game,
      p = window.__me.player;
    for (let i = 0; i < k; i++) {
      const a = i * 2.4,
        r = (3 + (i % 12) * 2.2) * 14;
      g.spawnNpc('civilian', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, { angle: a });
    }
  }, crowd);
  await page.waitForTimeout(1500);
  if (phone) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.waitForTimeout(500);
  const m = await page.evaluate(async (secs) => {
    const sc = window.__renderer.scene,
      a = sc.actors,
      gl = sc.renderer;
    const oS = a.sync,
      oR = gl.render;
    let syncMs = 0,
      renderMs = 0,
      n = 0,
      calls = 0,
      tris = 0,
      frames = 0;
    const gaps = [];
    a.sync = function (...args) {
      const t = performance.now();
      oS.apply(a, args);
      syncMs += performance.now() - t;
    };
    gl.render = function (s, c) {
      const t = performance.now();
      oR.call(gl, s, c);
      renderMs += performance.now() - t;
      n++;
      calls += gl.info.render.calls;
      tris += gl.info.render.triangles;
    };
    const t0 = performance.now();
    let last = t0;
    await new Promise((res) => {
      const f = (t) => {
        frames++;
        gaps.push(t - last);
        last = t;
        if (performance.now() - t0 < secs * 1000) requestAnimationFrame(f);
        else res();
      };
      requestAnimationFrame(f);
    });
    a.sync = oS;
    gl.render = oR;
    const el = (performance.now() - t0) / 1000;
    gaps.sort((x, y) => x - y);
    return {
      fps: +(frames / el).toFixed(1),
      p95FrameMs: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1),
      actorsMs: +(syncMs / n).toFixed(2),
      renderCpuMs: +(renderMs / n).toFixed(2),
      drawCalls: Math.round(calls / n),
      triangles: Math.round(tris / n),
      peopleOnScreen: a.stats.npcs,
      real: a.real ? { shown: a.real.stats.shown, animated: a.real.stats.animated, kb: Math.round(a.real.stats.bytes / 1024) } : null,
      gpuMemory: gl.info.memory,
    };
  }, secs);
  await page.close();
  return m;
}

const boxes = await run(false);
const real = await run(true);
console.log(JSON.stringify({ phone, crowd, boxes, real }, null, 1));
await browser.close();
