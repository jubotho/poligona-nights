import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script of the smoke test
import { blockers, parseProcesses } from '../scripts/smoke/queue.mjs';

const NOW = 1_800_000_000_000;
const RUN = 'node scripts/smoke.mjs';
const OLD_LOOK = '/bin/sh -c ps -axo pid=,command=';

/** What the run `pid` waits for, given the process list and the marks (pid to time joined). */
function waits(pid: number, ps: string[], marks: Record<number, number>, idleBefore: number[] = []): number[] {
  const me = { pid, at: marks[pid] };
  return blockers({ me, processes: parseProcesses(ps.join('\n')), markOf: (p: number) => marks[p], now: NOW, idleBefore: new Set(idleBefore) }).pids;
}

describe('the queue of smoke runs (scripts/smoke/queue.mjs)', () => {
  it('reads every form of elapsed time and skips what is no process', () => {
    const list = parseProcesses(`  7     1       00:09 ${RUN}\n 8 7 01:02:03 ps\n 9 1 2-00:00:01 /bin/zsh -l\n\n`);
    expect(list.map((p: { age: number }) => p.age)).toEqual([9_000, 3_723_000, 172_801_000]);
    expect(list[0]).toMatchObject({ pid: 7, ppid: 1, command: RUN });
  });

  it('lets runs that start together go one at a time, first by time joined, then by pid', () => {
    const marks: Record<number, number> = { 30: NOW - 1000, 10: NOW - 900, 20: NOW - 900 };
    let left = [10, 20, 30];
    for (const next of [30, 10, 20]) {
      const ps = left.map((pid) => `${pid} 1 00:02 ${RUN}`);
      expect(left.filter((pid) => !waits(pid, ps, marks).length)).toEqual([next]);
      left = left.filter((pid) => pid !== next);
    }
  });

  it('passes idle runs of the older version, once two looks have found them idle', () => {
    const ps = [`10 1 01:00:00 ${RUN}`, `11 1 59:00 ${RUN}`, `12 1 58:00 ${RUN}`, `13 11 00:00 ${OLD_LOOK}`, `20 1 00:05 ${RUN}`];
    const marks = { 20: NOW - 4000 };
    expect(waits(20, ps, marks)).toEqual([10, 11, 12]);
    expect(waits(20, ps, marks, [10, 11, 12])).toEqual([]);
  });

  it('waits for a run of the older version that is at work, even if it was idle before', () => {
    const ps = [`10 1 01:00:00 ${RUN} --headed`, `11 10 00:30 /usr/local/bin/node /w/dist-server/main.js`, `20 1 00:05 ${RUN}`];
    expect(waits(20, ps, { 20: NOW - 4000 }, [10])).toEqual([10]);
  });

  it('waits for a marked run that is still in the queue, however often it was found idle', () => {
    const ps = [`10 1 00:40 ${RUN}`, `20 1 00:05 ${RUN}`];
    expect(waits(20, ps, { 10: NOW - 39_000, 20: NOW - 4000 }, [10])).toEqual([10]);
  });

  it('takes no mark left by an ended run with the same pid', () => {
    const ps = [`10 1 10:00 ${RUN}`, `20 1 00:05 ${RUN}`];
    expect(waits(20, ps, { 10: NOW - 86_400_000, 20: NOW - 4000 }, [10])).toEqual([]);
  });

  it('counts only the entry itself as a run', () => {
    const ps = [
      '10 1 00:40 npm run smoke',
      `11 10 00:40 sh -c ${RUN}`,
      '12 1 00:40 node /opt/agent/cli.js look at scripts/smoke.mjs',
      '13 1 00:40 vim scripts/smoke.mjs',
      '14 1 00:40 /opt/homebrew/bin/node --no-warnings /w/b/scripts/smoke.mjs',
      `20 11 00:40 ${RUN}`,
    ];
    expect(waits(20, ps, { 20: NOW - 39_000 })).toEqual([14]);
  });
});
