#!/usr/bin/env node
/**
 * Browser smoke test: starts the dev server, opens the game in headless Chromium and
 * plays the core loop with real key presses, in first and third person, then on a
 * phone with real touches (on-screen controls, third person only). Fails on any
 * console error, page error or broken step. Screenshots go to .smoke/ (git-ignored).
 * Runs without Google's city and the real radio stations (`?google=off&live=off`): no billed session, no outside requests.
 *
 *   npm run smoke            all checks
 *   npm run smoke -- --headed  watch it run
 *   npm run smoke -- --seed 7  another city: the same seed plays the same run (told at the start and the end)
 *   npm run smoke -- --only phone,shared  only these files of scripts/smoke/ (`street` goes before the ones that play on its page)
 *
 * Needs the Chromium build that matches playwright-core (`npx playwright-core install chromium`).
 * The servers, the browser and the context are scripts/smoke/setup.mjs, the steps the other
 * files there. How to add one: docs/architecture/commands.md, *Extending smoke*.
 */
import { fileURLToPath } from 'node:url';
import { startRun, waitForOtherRuns } from './smoke/setup.mjs';
import { street } from './smoke/street.mjs';
import { vehicles } from './smoke/vehicles.mjs';
import { story } from './smoke/story.mjs';
import { jobs } from './smoke/jobs.mjs';
import { views } from './smoke/views.mjs';
import { peopleChecks } from './smoke/people.mjs';
import { phoneChecks } from './smoke/phone.mjs';
import { sharedChecks } from './smoke/shared.mjs';
import { joiningChecks } from './smoke/joining.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** In this order: the first five play on one page, each from where the one before left it, and `views` closes it. The rest have pages of their own. */
const SCENARIOS = { street, vehicles, story, jobs, views, people: peopleChecks, phone: phoneChecks, shared: sharedChecks, joining: joiningChecks };
/** The ones that play on the page `street` opens. */
const ON_ITS_PAGE = ['vehicles', 'story', 'jobs', 'views'];
/** What plays side by side: none of these needs another's page or player. */
const LINES = [['street', ...ON_ITS_PAGE], ['people'], ['phone'], ['shared'], ['joining']];

const option = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const seed = Number(option('seed') ?? 1) >>> 0 || 1;
const only = option('only')?.split(',') ?? Object.keys(SCENARIOS);
const unknown = only.filter((name) => !SCENARIOS[name]);
if (unknown.length) {
  console.error(`smoke: no scenario ${unknown.join(', ')} (there are ${Object.keys(SCENARIOS).join(', ')})`);
  process.exit(2);
}
if (only.some((name) => ON_ITS_PAGE.includes(name)) && !only.includes('street')) only.push('street');

await waitForOtherRuns();
const { ctx, stop, report, took, errors, loadsFailed, hasFailed } = await startRun({ root, outDir: `${root}.smoke`, headed: process.argv.includes('--headed'), seed });
console.log(`smoke: seed ${seed}`);

/** Plays the scenarios of one line, one after the other; answers what they checked. */
async function play(names) {
  const { results, check } = report();
  // the context as it is (what changes in it is read through), with this line's own report
  const own = Object.create(ctx, { check: { value: check } });
  let broke = '';
  for (const name of names) {
    if (!only.includes(name)) continue;
    // on one page each goes on from where the one before left it: after one that broke there is nothing to go on from
    if (broke) {
      check(`${name}: played to its end`, false, `not played: ${broke} broke before it`);
      continue;
    }
    const began = Date.now();
    try {
      await SCENARIOS[name](own);
    } catch (err) {
      // the other lines still play: one step that broke does not hide what they have to say
      broke = name;
      check(`${name}: played to its end`, false, String(err?.stack ?? err));
    }
    // the mark of its world in the end: the same seed and the same code give the same one, on any machine
    const mark = names[0] === 'street' ? await ctx.game(() => `${window.__game.time.toFixed(2)}/${window.__game.rng.state.toString(16)}`).catch(() => '') : '';
    console.log(`smoke: ${name} ${Math.round((Date.now() - began) / 1000)} s${mark && `, world ${mark}`}`);
  }
  return results;
}

const lines = [];
try {
  lines.push(...(await Promise.all(LINES.map(play))).flat());
} finally {
  await stop();
}
const last = report();
last.check('no console errors', errors.length === 0, [...errors.slice(0, 5), ...(errors.length ? loadsFailed.slice(0, 5).map((f) => `failed: ${f}`) : [])].join(' | '));

console.log([...lines, ...last.results].join('\n'));
const slowest = took.sort((a, b) => b[0] - a[0]).slice(0, 8);
console.log(`\nthe slowest:\n${slowest.map(([ms, name]) => `${(ms / 1000).toFixed(1).padStart(5)} s  ${name.slice(0, 110)}`).join('\n')}`);
console.log(hasFailed() ? `\nSMOKE FAILED (seed ${seed}, screenshots in .smoke/)` : '\nsmoke ok (screenshots in .smoke/)');
process.exit(hasFailed() ? 1 : 0);
