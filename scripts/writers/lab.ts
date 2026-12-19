/**
 * The review page's server side (`joblab.html`, only on `npm run dev`): the writers' room's runs
 * for the page, and the owner's yes or no written where the game reads it. A yes puts the job
 * and the new people it brings in `src/data/writtenJobs.json` (refused while the program still
 * finds something in it, or another run's job or person has its id); a no takes them out again,
 * and a person no kept job names any more. Only this page may ask it: a request another site
 * sends from the owner's browser is refused.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { CharacterDef } from '../../src/data/characters';
import type { JobTemplate } from '../../src/data/jobs';
import { hasRun, loadRun, runIds, saveRun } from './runs';

const WRITTEN = join(process.cwd(), 'src/data/writtenJobs.json');
interface Written {
  templates: JobTemplate[];
  characters: CharacterDef[];
  /** The run each kept job came from. */
  runs?: Record<string, string>;
}
const readWritten = (): Written => JSON.parse(readFileSync(WRITTEN, 'utf8')) as Written;

/** The ids of the people a template names. */
const named = (t: unknown): Set<string> => new Set([...JSON.stringify(t).matchAll(/"(?:character|speaker|from)":"([a-z0-9_]+)"/g)].map((m) => m[1]!));

function send(res: ServerResponse, status: number, body: unknown): true {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
  return true;
}

const bodyOf = (req: IncomingMessage): Promise<string> =>
  new Promise((ok, fail) => {
    let s = '';
    req.on('data', (c: Buffer) => (s += c.toString('utf8')));
    req.on('end', () => ok(s));
    req.on('error', fail);
  });

/** Puts a job in the game, or takes it out; why not, in the owner's words, when it may not. */
function decide(runId: string, jobId: string, decision: 'yes' | 'no'): string {
  const run = loadRun(runId);
  const r = run.review.find((x) => x.id === jobId);
  if (!r) return 'няма такава задача';
  if (decision === 'yes' && r.issues.length) return 'програмата още намира нещо в нея';
  const w = readWritten();
  const runs = (w.runs ??= {});
  // a job of this id kept from another run is that run's: neither replaced nor taken out from here
  const theirs = runs[r.id] ?? (w.templates.some((t) => t.id === r.id) ? '?' : undefined);
  if (theirs && theirs !== runId) return `задача със същото име вече е в играта от друг рън (${theirs})`;
  if (decision === 'yes') {
    const clash = r.characters.find((c) => {
      const had = w.characters.find((x) => x.id === c.id);
      return had && JSON.stringify(had) !== JSON.stringify(c);
    });
    if (clash) return `друг човек с името ${clash.id} вече е в играта`;
  }
  w.templates = w.templates.filter((t) => t.id !== r.id);
  delete runs[r.id];
  if (decision === 'yes') {
    w.templates.push(r.template);
    runs[r.id] = runId;
    for (const c of r.characters) w.characters = [...w.characters.filter((x) => x.id !== c.id), c];
  }
  // a person only the jobs taken out named goes too
  const kept = new Set(w.templates.flatMap((t) => [...named(t)]));
  w.characters = w.characters.filter((c) => kept.has(c.id));
  writeFileSync(WRITTEN, `${JSON.stringify(w, null, 1)}\n`);
  r.decision = decision;
  saveRun(run);
  return '';
}

/** A request this page sent: JSON, from its own origin (a form or a text POST from another site is not). */
function ours(req: IncomingMessage): boolean {
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return false;
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return false;
  const origin = req.headers.origin;
  return !origin || origin === `http://${req.headers.host}` || origin === `https://${req.headers.host}`;
}

/** `/api/joblab`: the runs; `/api/joblab/<run>`: one, with which of its jobs are in the game; POST `/api/joblab/<run>/<job>` `{ decision }`. */
export async function handleJobLab(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = (req.url ?? '').split('?')[0]!;
  if (!path.startsWith('/api/joblab')) return false;
  const [, , , runId, jobId] = path.split('/');
  if (!runId) {
    return send(
      res,
      200,
      runIds().map((id) => {
        const r = loadRun(id);
        return { id, created: r.created, kinds: r.kinds, stage: r.stage, jobs: r.review.length, clean: r.review.filter((x) => !x.issues.length).length, decided: r.review.filter((x) => x.decision).length };
      }),
    );
  }
  if (!hasRun(runId)) return send(res, 404, { error: 'no such run' });
  if (!jobId) {
    const run = loadRun(runId);
    const runs = readWritten().runs ?? {};
    return send(res, 200, { ...run, asks: undefined, inGame: Object.keys(runs).filter((id) => runs[id] === runId) });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'POST' });
  if (!ours(req)) return send(res, 403, { error: 'само от тази страница' });
  const { decision } = JSON.parse((await bodyOf(req)) || '{}') as { decision?: string };
  if (decision !== 'yes' && decision !== 'no') return send(res, 400, { error: 'decision: yes or no' });
  const refused = decide(runId, decodeURIComponent(jobId), decision);
  return refused ? send(res, 409, { error: refused }) : send(res, 200, { ok: true });
}
