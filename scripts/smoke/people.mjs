import { readFileSync } from 'node:fs';
import { hands } from './setup.mjs';

/** Real people: the hero and the people near them are rigged, animated bodies; the people lab opens. */
export async function peopleChecks(run) {
  const { device, watch, game0, outDir, check, url, shut } = run;
  const ctx = await device({ viewport: { width: 960, height: 600 } });
  const p = await ctx.newPage();
  watch(p);
  const { play, until: wait, drawn } = hands(p);
  await p.goto(game0);
  await drawn(() => window.__renderer?.scene.actors.real?.ready);
  await p.keyboard.press('n');
  await run.putPaperAway(p);
  await play(500);
  await p.keyboard.press('f');
  await wait(() => !window.__me.player.vehicle);
  // a body is loaded when someone near first wears it
  await drawn(() => window.__renderer.scene.actors.real.stats.shown > 0);
  const real = await p.evaluate(() => ({ ...window.__renderer.scene.actors.real.stats, failed: window.__renderer.scene.actors.real.failed }));
  await p.screenshot({ path: `${outDir}/8-real-people.jpg`, type: 'jpeg', quality: 80 });
  check('real people: the hero is a rigged, animated body', real.shown > 0 && !real.failed, `${real.shown} shown, ${Math.round(real.bytes / 1024)} KB ${real.failed}`);
  // ---- someone near but behind the camera: their body is kept ready, and they are neither posed nor drawn
  const behind = await p.evaluate(async () => {
    const g = window.__game, me = window.__me, M = 14, pl = me.player;
    const A = window.__renderer.scene.actors, real = A.real;
    const n = g.npcs.filter((o) => o.alive).sort((a, b) => Math.hypot(a.x - pl.x, a.y - pl.y) - Math.hypot(b.x - pl.x, b.y - pl.y))[0];
    if (!n) return null;
    const yaw = pl.lookYaw, back = yaw + Math.PI;
    // held 12 m behind the player's back, whatever they would rather do
    const hold = () => {
      n.x = pl.x + Math.cos(back) * 12 * M;
      n.y = pl.y + Math.sin(back) * 12 * M;
      n.vx = n.vy = 0;
    };
    const frames = async (count, until = () => false) => {
      for (let i = 0; i < count && !until(); i++) {
        hold();
        await new Promise((next) => requestAnimationFrame(next));
      }
    };
    const cand = () => A.cands.slice(0, A.ncand).find((c) => c.key === n);
    const state = () => {
      const c = cand(), v = real.views.get(n);
      return { seen: !!c?.seen, real: !!c?.real, loaded: !!c && real.bodies.has(c.body), drawn: !!v?.root.visible, awake: !!v && v.root.userData.rests !== true, posed: !!v?.posed };
    };
    await frames(600, () => !!cand() && real.bodies.has(cand().body));
    await frames(5);
    const unseen = state();
    pl.lookYaw = back;
    await frames(3);
    const turned = state();
    pl.lookYaw = yaw;
    return { unseen, turned };
  });
  check(
    'real people: someone behind the camera is neither posed nor drawn, their body kept ready, and they stand there posed as it turns to them',
    !!behind && behind.unseen.loaded && !behind.unseen.seen && !behind.unseen.real && !behind.unseen.drawn && !behind.unseen.awake && behind.turned.real && behind.turned.drawn && behind.turned.awake && behind.turned.posed,
    JSON.stringify(behind),
  );
  await retriedPeopleCheck(run, ctx);
  await p.goto(`${url}peoplelab.html`);
  await p.waitForFunction(() => document.querySelectorAll('.card').length >= 4 && document.querySelectorAll('#groups button').length >= 10, null, { timeout: 30000, polling: 100 }).catch(() => {});
  const lab = await p.evaluate(() => ({ cards: document.querySelectorAll('.card').length, groups: document.querySelectorAll('#groups button').length }));
  await p.screenshot({ path: `${outDir}/9-people-lab.jpg`, type: 'jpeg', quality: 80 });
  check('people lab: the bodies by group, each with a note field', lab.cards >= 4 && lab.groups >= 10, `${lab.groups} groups, ${lab.cards} cards`);
  await shut(ctx);
}

/**
 * A clip and the hero's body that would not load the first time (a dropped line, a browser
 * busy loading the city) are asked for again, and the hero is a real body all the same.
 * A page of its own, not watched: the failed loads and their warnings are this check's.
 */
async function retriedPeopleCheck({ root, game0, check, shut, putPaperAway }, ctx) {
  const q = await ctx.newPage();
  // REAL_PEOPLE.hero and one of the clips (src/data/people.ts), by the names they are served by
  const models = JSON.parse(readFileSync(`${root}src/data/peopleModels.json`, 'utf8'));
  const failOnce = new Set([`/people/${models.clips.m_walk.file}`, `/people/${models.bodies.male_adult_01.files.glb}`]);
  await q.route('**/people/*.glb', (r) => (failOnce.delete(new URL(r.request().url()).pathname) ? r.fulfill({ status: 503, body: '' }) : r.continue()));
  const { play, until: wait, drawn } = hands(q);
  await q.goto(game0);
  await drawn(() => window.__me?.state === 'menu');
  await q.keyboard.press('n');
  await putPaperAway(q);
  await play(500);
  await q.keyboard.press('f');
  await wait(() => !window.__me.player.vehicle);
  await drawn(() => window.__renderer.scene.actors.real.stats.shown > 0, 60000);
  const real = await q.evaluate(() => ({ ...window.__renderer.scene.actors.real.stats, failed: window.__renderer.scene.actors.real.failed }));
  check('real people: a clip or a body that would not load is asked for again, and comes', failOnce.size === 0 && real.shown > 0, `${[...failOnce].join(', ') || 'both failed once'}; ${real.shown} shown ${real.failed}`);
  await shut(q);
}
