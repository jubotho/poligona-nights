import { readFileSync } from 'node:fs';

/** Real people: the hero and the people near them are rigged, animated bodies; the people lab opens. */
export async function peopleChecks(run) {
  const { browser, watch, game0, outDir, check, url, shut } = run;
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
  await retriedPeopleCheck(run);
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
async function retriedPeopleCheck({ root, browser, game0, check, shut }) {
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
