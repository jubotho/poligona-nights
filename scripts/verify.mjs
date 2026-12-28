#!/usr/bin/env node
/**
 * `npm run verify`: `check` always, then the browser smoke test only when the change can
 * break the core loop in a way `check` cannot see. A small fix, a word, a box on the start
 * screen, data, docs or tests are done with `check` alone; smoke is for the loop itself.
 *
 *   npm run verify             check, then smoke if the change needs it (says why either way)
 *   npm run verify -- --smoke  check and smoke, whatever changed
 *   npm run verify -- --fast   check only
 *   npm run verify -- --why    only say whether smoke would run, and why
 *   npm run verify -- --wait   smoke even when another run is going on (it waits its turn)
 *
 * When another smoke run is going on on this machine (another session, another worktree),
 * smoke is skipped and the change goes to main on `check` alone: the run going on, or the
 * players, will meet what it breaks. Waiting for a turn cost more than it found (the
 * owner's rule, docs/decisions.md, 2026-12-24).
 *
 * The change is everything since the branch left origin/main: commits not pushed, the
 * working tree and new files. Why and when smoke runs: docs/decisions.md, 2026-12-20.
 */
import { execSync, spawnSync } from 'node:child_process';
import { runningSmoke } from './smoke/queue.mjs';

/** The core loop: the simulation, the shared world and its server, the page's frame loop, the smoke test itself, the packages. */
const LOOP = [
  /^src\/(Game|main)\.ts$/,
  /^src\/data\/vehicleProfile\.ts$/,
  /^src\/(game|systems|entities|net|world|core)\//,
  /^server\/(?!deploy\/)/,
  /^src\/render\/(Renderer|Diagnostics)\.ts$/,
  /^src\/render\/three\/(Scene3D|CameraRigs|GoogleTiles3D)\.ts$/,
  /^scripts\/smoke(?:\.mjs$|\/)/,
  /^vite\.config\.ts$/,
  /^package(-lock)?\.json$/,
];
/** Up to this many lines changed in the loop, with no file of it new or gone, is a small fix: `check` is enough. */
const SMALL = 40;

const args = process.argv.slice(2);
const run = (cmd) => spawnSync(cmd, { stdio: 'inherit', shell: true }).status ?? 1;
const git = (cmd) => {
  try {
    return execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
};

/** Whether the change needs smoke, and why. */
function decide() {
  if (args.includes('--smoke')) return [true, 'asked for (--smoke)'];
  if (args.includes('--fast')) return [false, 'asked not to (--fast)'];
  const base = git('merge-base HEAD origin/main');
  if (!base) return [true, 'no origin/main to compare with'];
  const changed = new Map();
  for (const line of (git(`diff --numstat ${base}`) ?? '').split('\n').filter(Boolean)) {
    const [add, del, file] = line.split('\t');
    changed.set(file, add === '-' ? SMALL + 1 : Number(add) + Number(del));
  }
  const fresh = new Set((git(`diff --name-only --diff-filter=AD ${base}`) ?? '').split('\n').filter(Boolean));
  for (const file of (git('ls-files --others --exclude-standard') ?? '').split('\n').filter(Boolean)) {
    if (file.startsWith('.claude/')) continue;
    changed.set(file, SMALL + 1);
    fresh.add(file);
  }
  const loop = [...changed].filter(([file]) => LOOP.some((re) => re.test(file)));
  if (!loop.length) return [false, 'nothing of the core loop changed'];
  const lines = loop.reduce((n, [, l]) => n + l, 0);
  const added = loop.filter(([file]) => fresh.has(file)).map(([file]) => file);
  if (added.length) return [true, `a file of the core loop is new or gone: ${added.join(', ')}`];
  if (lines > SMALL) return [true, `${lines} lines of the core loop changed (${loop.map(([f]) => f).join(', ')})`];
  return [false, `a small fix: ${lines} lines of the core loop (at most ${SMALL})`];
}

/** Every task is told in the game's Discord by a `Ново:` line (AGENTS.md): said when a branch with commits has none yet. */
function remindNews() {
  const log = git('log --no-merges --format=%B origin/main..HEAD');
  if (log && !/^Ново:\s*[^\s-]/m.test(log)) console.log('verify: no commit of this branch has a "Ново: <what is new>" line yet; every task needs one (AGENTS.md)');
}

const [smoke, why] = decide();
if (args.includes('--why')) {
  console.log(`verify: smoke ${smoke ? 'would run' : 'would be skipped'} — ${why}`);
  process.exit(0);
}
if (run('npm run --silent check') !== 0) process.exit(1);
remindNews();
if (!smoke) {
  console.log(`verify: check passed; smoke skipped — ${why}. Run it anyway: npm run verify -- --smoke`);
  process.exit(0);
}
const others = args.includes('--wait') ? [] : runningSmoke();
if (others.length) {
  console.log(`verify: check passed; smoke skipped — another smoke run is going on (pid ${others.join(', ')}), so merge on check alone. Wait for a turn anyway: npm run verify -- --wait`);
  process.exit(0);
}
console.log(`verify: check passed; smoke — ${why}`);
process.exit(run('npm run --silent smoke'));
