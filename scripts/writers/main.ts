/**
 * The writers' room: Claude writes job templates for kinds of places, an editor (Claude again,
 * told what the program found) fixes or drops each, the program checks them on the real map,
 * and the review page (`joblab.html`, on `npm run dev`) shows them as a player would meet them
 * for the owner's yes or no. A yes puts the job in the game (`src/data/writtenJobs.json`).
 *
 *   npm run write-jobs -- plan                       the kinds of places, how many of each, their jobs so far
 *   npm run write-jobs -- write pharmacy,bakery      4 jobs a kind (--per 4), waits for the batches (--wait 60 minutes)
 *   npm run write-jobs -- resume <run>               goes on with a run whose batch was not done
 *   npm run write-jobs -- retry <run>                asks again what failed in the stage a run is at
 *   npm run write-jobs -- recheck <run>              checks a run's jobs again (after a change of the game)
 *
 * Every answer is kept in the main checkout's scripts/.cache/writers/raw and never asked again;
 * a run may spend at most --budget dollars (5) and a month at most --month (25), for every
 * worktree together.
 */
import { CHARACTER_BY_ID } from '../../src/data/characters';
import type { CharacterDef } from '../../src/data/characters';
import { JOB_TEMPLATES } from '../../src/data/jobs';
import type { JobTemplate } from '../../src/data/jobs';
import { PLACE_KINDS } from '../../src/data/placeKinds';
import { WRITTEN } from '../../src/data/written';
import { EDITOR, WRITER, editorAsk, editorAskBroken, gameBrief, writerAsk } from './brief';
import { answers, collect, spent, submit, worstCost } from './claude';
import type { Ask } from './claude';
import { WRITERS, checkCharacter, checkTemplate, shapeOf } from './check';
import type { Issue } from './check';
import { district, sampleOf, tryOnMap } from './onMap';
import type { District, Made, Sample } from './onMap';
import { hasRun, loadRun, runIds, saveRun } from './runs';
import type { Run, Verdict } from './runs';

/** A job counts once it is made in this share of the times someone could ask it (as the tests ask). */
const MADE = 0.7;
/** Tokens a request may write, its thinking with it. */
const MAX_TOKENS = 32000;

/** What the writer is nudged to try, a different few for each kind (so a batch is not all errands). */
const PLAYS = [
  'a riddle: the place hidden, how warm you are, clues (hidden + clues + onFoot)',
  'a photo of a place in photo mode (PHOTO_OF)',
  'a round of several places in any order (VISIT_ALL)',
  'people to ask, who send you on to the next (TALK_TO_NPC with say)',
  'something lost to search for in a ring (FIND_ITEM)',
  'a car to follow (FOLLOW)',
  'a race against someone of the street (RACE)',
  'someone to carry carefully: slowly (maxKmh) or with something that breaks (fragile)',
  'only on foot, or only in a van (onFoot / by)',
  'a twist in the middle: a message from the one who asked, and the plan changes',
  'a race against the clock, where the hurry is the fun (limit or leg)',
  'a look at something (LOOK_AT) or a wait somewhere (WAIT_AT) as part of a bigger errand',
];
const nudge = (i: number, per: number): string => {
  const picks = [...new Set(Array.from({ length: Math.min(per, 3) }, (_, k) => PLAYS[(i * 3 + k * 4) % PLAYS.length]!))];
  return `Among your ${per} jobs, at least these (one each, a different one for each job): ${picks.map((p) => `\n- ${p}`).join('')}\nThe others: anything that suits the place best, all different.`;
};

/** The one JSON object of an answer (from its first brace to its last), else why not. */
function readJson(text: string): Record<string, unknown> | string {
  const a = text.indexOf('{'),
    b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return 'no JSON object';
  try {
    return JSON.parse(text.slice(a, b + 1)) as Record<string, unknown>;
  } catch (e) {
    return (e as Error).message;
  }
}
const parseJson = (text: string): Record<string, unknown> | null => {
  const j = readJson(text);
  return typeof j === 'string' ? null : j;
};

/** Titles of the jobs the game has, and of the ones already written in runs: the writers must not repeat them. */
function taken(): string[] {
  const titles = new Set(JOB_TEMPLATES.map((t) => t.title[0]!));
  for (const id of runIds()) for (const r of loadRun(id).review) titles.add(r.template.title?.[0] ?? '');
  return [...titles].filter(Boolean).sort();
}

/** A template's id, made the game's: `w_<kind>_<its own>`, unique among `used`. */
function ownId(raw: string, kind: string, used: Set<string>): string {
  const mine = `w_${kind}_`;
  const tail = String(raw || 'job').toLowerCase().replace(/[^a-z0-9_]/g, '_');
  let base = (tail.startsWith(mine) ? tail : mine + tail.replace(/^w_/, '')).replace(/_+/g, '_').slice(0, 44);
  if (!/^[a-z]/.test(base)) base = `w_${base}`;
  let id = base,
    n = 2;
  while (used.has(id)) id = `${base}_${n++}`;
  used.add(id);
  return id;
}

/** The street's people have the street's colour (their name in a conversation): the game's rule, not the writer's choice. */
const STREET = '#ffd23a';
const onStreet = (c: CharacterDef): CharacterDef => ({ ...c, color: STREET });

/** Keys of a template that name a character. */
const PERSON_KEYS = new Set(['character', 'speaker', 'from']);
/** The characters a template names. */
const peopleOf = (t: unknown): string[] => {
  const out = new Set<string>();
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) PERSON_KEYS.has(k) && typeof v === 'string' ? out.add(v) : walk(v);
  };
  walk(t);
  return [...out];
};

interface Drafts {
  templates: (JobTemplate & { pitch?: string })[];
  characters: CharacterDef[];
  /** By the template's id as the answer had it. */
  verdicts: Map<string, Verdict>;
  /** The answer's id of each template. */
  was: string[];
}

/**
 * The templates and people of one answer, their ids made the game's: a template's `w_<kind>_…`,
 * a new person's unique (two kinds' writers may bring two people of one id, or one of the game's).
 */
function draftsOf(text: string, kind: string, used: Set<string>, people: Map<string, CharacterDef>, others: Map<string, CharacterDef>): Drafts | null {
  const j = parseJson(text);
  if (!j || !Array.isArray(j.templates)) return null;
  const rename = new Map<string, string>();
  const characters: CharacterDef[] = [];
  for (const c of (Array.isArray(j.characters) ? j.characters : []) as CharacterDef[]) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string') continue;
    // one of the game's own people, drawn again: the game's, as it is
    if (CHARACTER_BY_ID[c.id] && !WRITTEN_BY_ID.has(c.id)) continue;
    let id = c.id;
    const same = (other: CharacterDef | undefined): boolean => !other || JSON.stringify(other) === JSON.stringify(onStreet({ ...c, id }));
    for (let n = 2; !same(CHARACTER_BY_ID[id]) || !same(people.get(id)) || !same(others.get(id)); n++) id = `${c.id}_${n}`;
    rename.set(c.id, id);
    const def = onStreet({ ...c, id });
    people.set(id, def);
    characters.push(def);
  }
  const swap = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(swap);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, PERSON_KEYS.has(k) && typeof v === 'string' ? (rename.get(v) ?? v) : swap(v)]));
    return x;
  };
  const verdicts = new Map<string, Verdict>();
  for (const v of (Array.isArray(j.verdicts) ? j.verdicts : []) as Partial<Verdict & { id: string }>[]) {
    if (v && typeof v.id === 'string') verdicts.set(v.id, { keep: !!v.keep, score: Number(v.score) || 0, note: String(v.note ?? '') });
  }
  const was: string[] = [];
  const templates = (j.templates as unknown[])
    .filter((t): t is JobTemplate & { pitch?: string } => !!t && typeof t === 'object' && !Array.isArray(t))
    .map((t) => {
      was.push(String(t.id ?? ''));
      return { ...(swap(t) as JobTemplate & { pitch?: string }), id: ownId(String(t.id ?? ''), kind, used) };
    });
  return { templates, characters, verdicts, was };
}

/** What the program finds in a template: its own checks, its new people's, how often it is made on the map. */
function findings(t: JobTemplate & { pitch?: string }, people: Map<string, CharacterDef>, d: District): { issues: Issue[]; made: Made[]; samples: Sample[] } {
  // a draft may be anything: what the checks cannot read is one more thing found, never a crash
  const lent: CharacterDef[] = [];
  try {
    const { pitch: _pitch, ...bare } = t;
    const issues = checkTemplate(bare, Object.fromEntries(people));
    for (const id of peopleOf(bare)) {
      const c = people.get(id);
      if (c) for (const i of checkCharacter(c)) issues.push({ at: `characters.${id}.${i.at}`, what: i.what });
    }
    if (issues.length) return { issues, made: [], samples: [] };
    // tried on the map as the tests try it, its new people known to the game for a moment
    lent.push(...[...people.values()].filter((c) => !CHARACTER_BY_ID[c.id]));
    for (const c of lent) CHARACTER_BY_ID[c.id] = c;
    const { made, jobs } = tryOnMap(bare as JobTemplate, d);
    for (const m of made) {
      if (m.tries < d.centres.length * 3) issues.push({ at: 'giver.at', what: `someone could ask it only ${m.tries} times round the district's ${d.centres.length} centres: give the giver more kinds of places to stand at` });
      else if (m.made / m.tries <= MADE) issues.push({ at: `variants[${m.variant}]`, what: `made only ${m.made} times of ${m.tries} on the district's map: its places are too few or too far (give more kinds, or wider distances)` });
    }
    return { issues, made, samples: jobs.map((j) => sampleOf(j, d)) };
  } catch (e) {
    return { issues: [{ at: '', what: `the program could not read it or the game could not make it: ${(e as Error).message}` }], made: [], samples: [] };
  } finally {
    for (const c of lent) delete CHARACTER_BY_ID[c.id];
  }
}
const shapeOrNot = (t: JobTemplate): string => {
  try {
    return shapeOf(t);
  } catch {
    return '?';
  }
};

/** The people the game has from written jobs (a kept run's): a job that names one carries them. */
const WRITTEN_BY_ID = new Map(WRITTEN.characters.map((c) => [c.id, c]));

/** Ids no new job may take: the game's jobs, and every other run's (a yes of each must not replace the other's). */
function ids(than: string): Set<string> {
  const used = new Set(JOB_TEMPLATES.map((t) => t.id));
  for (const id of runIds()) if (id !== than) for (const r of loadRun(id).review) used.add(r.id);
  return used;
}
/** The new people of every other run: one of the same id here is a different person, and renamed. */
function othersOf(than: string): Map<string, CharacterDef> {
  const out = new Map<string, CharacterDef>();
  for (const id of runIds()) if (id !== than) for (const r of loadRun(id).review) for (const c of r.characters) out.set(c.id, c);
  return out;
}
const kindOf = (a: Ask): string => a.id.split('-').at(-1)!;

/** Writes what the writers wrote, then has it edited, then checks it for the review page; stops where a batch is not done. */
async function advance(run: Run, d: District, minutes: number): Promise<void> {
  if (run.stage === 'writing') {
    if (run.batches.writer && !(await collect(run.batches.writer, run.asks.writer, minutes))) return void console.log(`Still writing. Go on later: npm run write-jobs -- resume ${run.id}`);
    const used = ids(run.id);
    const people = new Map<string, CharacterDef>();
    const others = othersOf(run.id);
    const all = taken();
    run.asks.editor = [];
    answers(run.asks.writer).forEach((a, i) => {
      const ask = run.asks.writer[i]!;
      const kind = kindOf(ask);
      if (!a) return void console.warn(`  ${kind}: the writer gave no answer (npm run write-jobs -- retry ${run.id})`);
      const drafts = draftsOf(a.text, kind, used, people, others);
      if (!drafts) {
        // broken JSON: the editor repairs it while editing (its own answer is checked as any)
        const why = readJson(a.text);
        console.warn(`  ${kind}: the writer's answer is not valid JSON (${typeof why === 'string' ? why : 'no templates'}): the editor repairs it`);
        return void run.asks.editor.push({ ...ask, id: `${run.id}-e-${kind}`, system: EDITOR, user: editorAskBroken(kind, a.text, typeof why === 'string' ? why : 'no "templates"', all) });
      }
      const found = Object.fromEntries(drafts.templates.map((t) => [t.id, findings(t, people, d).issues.map((x) => `${x.at}: ${x.what}`)]));
      run.asks.editor.push({ ...ask, id: `${run.id}-e-${kind}`, system: EDITOR, user: editorAsk(kind, { characters: drafts.characters, templates: drafts.templates }, found, all) });
    });
    run.stage = 'editing';
    saveRun(run);
    run.batches.editor = (await submit(run.asks.editor)) ?? undefined;
    saveRun(run);
    console.log(`The editor is reading (batch ${run.batches.editor ?? 'kept'}).`);
  }
  if (run.stage === 'editing') {
    if (run.batches.editor && !(await collect(run.batches.editor, run.asks.editor, minutes))) return void console.log(`Still editing. Go on later: npm run write-jobs -- resume ${run.id}`);
    const used = ids(run.id);
    const people = new Map<string, CharacterDef>();
    const others = othersOf(run.id);
    run.review = [];
    run.dropped = [];
    answers(run.asks.editor).forEach((a, i) => {
      const kind = kindOf(run.asks.editor[i]!);
      const final = a && draftsOf(a.text, kind, used, people, others);
      if (!final) return void console.warn(`  ${kind}: the editor's answer could not be read (${a ? a.stop : `none: npm run write-jobs -- retry ${run.id}`})`);
      final.templates.forEach((t, k) => {
        const { pitch, ...template } = t;
        const f = findings(t, people, d);
        run.review.push({ id: t.id, kind, template, characters: carried(template, people), pitch: typeof pitch === 'string' ? pitch : '', verdict: final.verdicts.get(final.was[k]!) ?? final.verdicts.get(t.id) ?? null, issues: f.issues, made: f.made, samples: f.samples, shape: shapeOrNot(template) });
      });
      for (const [id, v] of final.verdicts) if (!v.keep) run.dropped.push({ id, kind, note: v.note });
    });
    run.stage = 'review';
    saveRun(run);
  }
  summary(run);
}

/** The people a job brings with it into the game: its new ones, and those of written jobs it names (a no to their job must not leave it naming no one). */
const carried = (t: unknown, people: Map<string, CharacterDef>): CharacterDef[] => peopleOf(t).flatMap((id) => {
  const c = people.get(id) ?? WRITTEN_BY_ID.get(id);
  return c ? [c] : [];
});

function summary(run: Run): void {
  const ok = run.review.filter((r) => !r.issues.length);
  const cost = [...answers(run.asks.writer), ...answers(run.asks.editor)].reduce((s, a) => s + (a?.cost ?? 0), 0);
  console.log(`\nRun ${run.id}: ${run.review.length} jobs kept by the editor (${ok.length} with nothing found), ${run.dropped.length} dropped; $${cost.toFixed(2)}.`);
  for (const r of run.review) {
    console.log(`  ${r.issues.length ? '✗' : '✓'} ${r.id}  ${r.template.title?.[0] ?? ''}  [${r.shape}]  ${r.verdict ? `${r.verdict.score}/5` : ''}`);
    for (const i of r.issues.slice(0, 3)) console.log(`      ${i.at}: ${i.what}`);
  }
  console.log(`\nReview them: npm run dev, then http://localhost:5173/joblab.html`);
}

function plan(d: District): void {
  const jobs = new Map<string, number>();
  for (const t of JOB_TEMPLATES) for (const k of new Set([...t.giver.at, ...Object.values(t.places).flatMap((p) => ('kinds' in p ? p.kinds : []))])) jobs.set(k, (jobs.get(k) ?? 0) + 1);
  const rows = Object.entries(d.counts)
    .filter(([k]) => PLACE_KINDS[k] && !PLACE_KINDS[k].avoid && !WRITERS.noKinds.includes(k))
    .sort((a, b) => b[1] - a[1]);
  console.log('kind                 places  jobs   word');
  for (const [k, n] of rows) console.log(`${k.padEnd(20)} ${String(n).padStart(6)} ${String(jobs.get(k) ?? 0).padStart(5)}   ${PLACE_KINDS[k]!.word}`);
  console.log(`\nThis month: $${spent().toFixed(2)} spent.`);
}

const flag = (args: string[], name: string, fallback: number): number => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const n = Number(args[i + 1]);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} takes a number above 0`);
  return n;
};

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const [cmd, what] = args;
  const minutes = flag(args, 'wait', 60);
  if (!cmd || (cmd !== 'plan' && !what)) {
    console.log('npm run write-jobs -- plan | write <kind,kind…> [--per 4] [--budget 5] [--month 25] [--wait 60] | resume <run> | retry <run> | recheck <run>');
    return;
  }
  console.log('Loading the district…');
  const d = district();
  if (cmd === 'plan') return plan(d);
  if (cmd !== 'write' && !hasRun(what!)) throw new Error(`No run "${what}"`);
  if (cmd === 'resume') return advance(loadRun(what!), d, minutes);
  if (cmd === 'retry') {
    // what failed in a batch (errored, expired) is asked again: the kept answers are not
    const run = loadRun(what!);
    if (run.stage === 'review') throw new Error(`Run ${run.id} is written and edited: nothing to ask again`);
    const stage = run.stage === 'writing' ? 'writer' : 'editor';
    run.batches[stage] = (await submit(run.asks[stage])) ?? undefined;
    saveRun(run);
    console.log(run.batches[stage] ? `Asked again (batch ${run.batches[stage]}).` : 'Nothing failed: going on.');
    return advance(run, d, minutes);
  }
  if (cmd === 'recheck') {
    const run = loadRun(what!);
    for (const r of run.review) r.characters = r.characters.map(onStreet);
    const people = new Map(run.review.flatMap((r) => r.characters.map((c) => [c.id, c] as const)));
    for (const r of run.review) Object.assign(r, findings(r.template, people, d), { characters: carried(r.template, people), shape: shapeOrNot(r.template) });
    saveRun(run);
    return summary(run);
  }
  if (cmd !== 'write') throw new Error(`No command "${cmd}"`);
  const kinds = what!.split(',').filter(Boolean);
  for (const k of kinds) if (!PLACE_KINDS[k] || PLACE_KINDS[k].avoid || WRITERS.noKinds.includes(k)) throw new Error(`No kind of place "${k}" a written job may use`);
  const per = flag(args, 'per', 4);
  const id = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  if (hasRun(id)) throw new Error(`A run ${id} was started this minute: wait a minute (its batch is paid; npm run write-jobs -- resume ${id})`);
  const brief = gameBrief(d.counts);
  const all = taken();
  const writer: Ask[] = kinds.map((kind, i) => ({ id: `${id}-w-${kind}`, shared: brief, system: WRITER, user: writerAsk(kind, per, all, nudge(i, per)), effort: 'high', maxTokens: MAX_TOKENS }));
  const run: Run = { id, created: new Date().toISOString(), kinds, per, stage: 'writing', asks: { writer, editor: [] }, batches: {}, review: [], dropped: [] };
  // the most it may cost: the writers' requests, and about as much again for the editor's (which read the drafts too)
  const worst = writer.reduce((s, a) => s + worstCost(a), 0) * 2.2;
  const budget = flag(args, 'budget', 5),
    month = flag(args, 'month', 25);
  console.log(`${kinds.length} kinds, ${per} jobs each: at most $${worst.toFixed(2)} (this month so far $${spent().toFixed(2)} of $${month}).`);
  if (worst > budget) throw new Error(`More than the run's budget of $${budget}: fewer kinds, or --budget`);
  if (spent() + worst > month) throw new Error(`Past the month's cap of $${month}: wait, or --month`);
  saveRun(run);
  run.batches.writer = (await submit(writer, worst)) ?? undefined;
  saveRun(run);
  console.log(`Run ${run.id}: the writers are writing (batch ${run.batches.writer ?? 'kept'}).`);
  await advance(run, d, minutes);
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
