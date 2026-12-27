/**
 * WRITTEN JOBS — the jobs Claude wrote in the writers' room (`npm run write-jobs`, README
 * *The writers' room*) and the owner kept on its review page (`joblab.html`): job templates as
 * `src/data/jobs.ts` has them, and the people of the street they brought, with their faces.
 * The page writes `writtenJobs.json`; never edit it by hand while a review is open.
 */
import type { CharacterDef } from './characters';
import type { JobTemplate } from './jobs';
import data from './writtenJobs.json';

/** `runs`: the run of the writers' room each kept job came from, by its id (the page's, so two runs never replace each other's). */
export const WRITTEN = data as unknown as { templates: JobTemplate[]; characters: CharacterDef[]; runs?: Record<string, string> };
