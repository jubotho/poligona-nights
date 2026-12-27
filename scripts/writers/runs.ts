/**
 * The writers' room's runs, as kept on this machine (scripts/.cache/writers/runs): what each
 * stage asked, what came back, and what the program and the owner made of every job. Read by
 * the command (`main.ts`) and by the review page's server side (`lab.ts`); no game code here.
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CharacterDef } from '../../src/data/characters';
import type { JobTemplate } from '../../src/data/jobs';
import type { Ask } from './claude';
import type { Issue } from './check';
import type { Made, Sample } from './onMap';

/** The main checkout (a worktree's too): its `.env.local` holds the key, its cache the paid answers, the runs and the month's ledger, one for every worktree. */
export function mainCheckout(): string {
  try {
    return dirname(execSync('git rev-parse --path-format=absolute --git-common-dir', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
  } catch {
    return process.cwd();
  }
}
export const CACHE = join(mainCheckout(), 'scripts/.cache/writers');
export const RUNS = join(CACHE, 'runs');

export interface Verdict {
  keep: boolean;
  score: number;
  note: string;
}

/** What the review page shows of one job. */
export interface Review {
  id: string;
  kind: string;
  template: JobTemplate;
  /** The new people it brings. */
  characters: CharacterDef[];
  pitch: string;
  verdict: Verdict | null;
  issues: Issue[];
  made: Made[];
  samples: Sample[];
  shape: string;
  /** The owner's: in the game, or not. */
  decision?: 'yes' | 'no';
}

export interface Run {
  id: string;
  created: string;
  kinds: string[];
  per: number;
  stage: 'writing' | 'editing' | 'review';
  /** The requests of each stage, as they were sent (a resumed run collects the same). */
  asks: { writer: Ask[]; editor: Ask[] };
  batches: { writer?: string; editor?: string };
  review: Review[];
  /** The drafts the editor dropped, and why. */
  dropped: { id: string; kind: string; note: string }[];
}

const runFile = (id: string): string => join(RUNS, `${id}.json`);
export const loadRun = (id: string): Run => JSON.parse(readFileSync(runFile(id), 'utf8')) as Run;
export const hasRun = (id: string): boolean => /^[0-9]{12}$/.test(id) && existsSync(runFile(id));
export function saveRun(r: Run): void {
  mkdirSync(RUNS, { recursive: true });
  writeFileSync(runFile(r.id), JSON.stringify(r, null, 1));
}
/** Every run, newest first. */
export const runIds = (): string[] =>
  existsSync(RUNS)
    ? readdirSync(RUNS)
        .filter((f) => /^[0-9]{12}\.json$/.test(f))
        .map((f) => f.slice(0, -5))
        .sort()
        .reverse()
    : [];
