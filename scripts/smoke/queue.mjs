import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A smoke run in the process list, of any worktree and any version: the entry stays scripts/smoke.mjs. */
const RUN = /^(?:\S*\/)?node(?:\s+-\S+)*\s+(?:\S*\/)?scripts\/smoke\.mjs(?:\s|$)/;
/** A waiting run's own look at the process list, by this version or an older one: a child, but no work. */
const LOOK = /\bps -ax(?:ww)?o pid=|^\((?:ps|sh|bash)\)$|<defunct>/;
/** How far a mark may seem to precede its process (whole seconds in `ps`, a clock set right) and still be its own. */
const SLACK = 60_000;
const EVERY = 5_000;

/** The lines of `ps -axwwo pid=,ppid=,etime=,command=`, with `age` in ms. */
export function parseProcesses(text) {
  return text.split('\n').flatMap((line) => {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)\s+(.*)$/);
    if (!m) return [];
    const [d, h, min, s] = m.slice(3, 7).map((n) => Number(n ?? 0));
    return [{ pid: Number(m[1]), ppid: Number(m[2]), age: (((d * 24 + h) * 60 + min) * 60 + s) * 1000, command: m[7].trim() }];
  });
}

/**
 * Which runs `me` ({ pid, at }) waits for: any at work (it has children), and any that joined
 * the queue before it, by the time in its mark, then by pid. A run with no mark is of an older
 * version, or still loading. Older ones wait for everyone, so an idle one is passed over, but
 * only once the look before found it idle too (`idleBefore`): it may be just about to start.
 * `markOf(pid)` is the time in a run's mark, if it has one.
 */
export function blockers({ me, processes, markOf, now, idleBefore = new Set() }) {
  const working = new Set(processes.filter((p) => !LOOK.test(p.command)).map((p) => p.ppid));
  const pids = [];
  const idle = new Set();
  for (const { pid, age, command } of processes) {
    if (pid === me.pid || !RUN.test(command)) continue;
    const at = markOf(pid);
    // a mark older than its process was left by an ended run that had the same pid
    const marked = at >= now - age - SLACK;
    if (working.has(pid)) pids.push(pid);
    else if (marked) {
      if (at < me.at || (at === me.at && pid < me.pid)) pids.push(pid);
    } else {
      idle.add(pid);
      if (!idleBefore.has(pid)) pids.push(pid);
    }
  }
  return { pids, idle };
}

/** The smoke runs going on on this machine now (any worktree, any version), by pid: what `npm run verify` does not wait for. */
export function runningSmoke() {
  const list = execFileSync('ps', ['-axwwo', 'pid=,ppid=,etime=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return parseProcesses(list)
    .filter((p) => p.pid !== process.pid && RUN.test(p.command))
    .map((p) => p.pid);
}

const markFile = (pid) => join(tmpdir(), `poligona-smoke-${pid}`);
function markOf(pid) {
  try {
    return Number(readFileSync(markFile(pid), 'utf8'));
  } catch {
    return undefined;
  }
}

/** Two runs at once (other sessions, other worktrees) fail each other's timing steps: join the queue and wait for the turn. */
export async function waitForOtherRuns() {
  const me = { pid: process.pid, at: Date.now() };
  // before the first look, so that of two runs starting together at least one sees the other's
  writeFileSync(markFile(me.pid), String(me.at));
  process.on('exit', () => rmSync(markFile(me.pid), { force: true }));
  let told = '';
  let idleBefore = new Set();
  for (;;) {
    const list = execFileSync('ps', ['-axwwo', 'pid=,ppid=,etime=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const { pids, idle } = blockers({ me, processes: parseProcesses(list), markOf, now: Date.now(), idleBefore });
    if (!pids.length) return;
    const who = pids.join(', ');
    if (who !== told) console.log(`smoke: waiting for another smoke run (pid ${who})`);
    told = who;
    idleBefore = idle;
    await new Promise((r) => setTimeout(r, EVERY));
  }
}
