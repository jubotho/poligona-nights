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

const root = fileURLToPath(new URL('..', import.meta.url));

/** In this order: the first five play on one page, each from where the one before left it, and `views` closes it. */
const SCENARIOS = [street, vehicles, story, jobs, views, peopleChecks, phoneChecks, sharedChecks];

await waitForOtherRuns();
const { ctx, stop, results, errors, loadsFailed, hasFailed } = await startRun({ root, outDir: `${root}.smoke`, headed: process.argv.includes('--headed') });
const { check } = ctx;

try {
  for (const scenario of SCENARIOS) await scenario(ctx);
  check('no console errors', errors.length === 0, [...errors.slice(0, 5), ...(errors.length ? loadsFailed.slice(0, 5).map((f) => `failed: ${f}`) : [])].join(' | '));
} catch (err) {
  check('smoke run', false, String(err?.stack ?? err));
} finally {
  await stop();
}

console.log(results.join('\n'));
console.log(hasFailed() ? '\nSMOKE FAILED (screenshots in .smoke/)' : '\nsmoke ok (screenshots in .smoke/)');
process.exit(hasFailed() ? 1 : 0);
