import { CHARACTER_BY_ID } from '../data/characters';
import type { CharacterDef } from '../data/characters';
import { TEXT } from '../data/text';
import { drawPortrait } from './PortraitRenderer';

/**
 * The review page of the writers' room (joblab.html, only on `npm run dev`): the jobs Claude
 * wrote, as a player meets them (who asks and where, the ask, each step with its place and how
 * far, the lines said), with what the editor and the program thought, and the owner's yes or no.
 * The yes is written by the dev server (`scripts/writers/lab.ts`) into src/data/writtenJobs.json.
 */
const T = TEXT.jobLab;

interface Step {
  type: string;
  text: string;
  place: string;
  metres: number;
  said: string;
}
interface Sample {
  variant: number;
  title: string;
  tagline: string;
  who: string;
  at: string;
  ask: string;
  yes: string;
  no: string;
  thanks: string;
  reward: number;
  limit: string;
  steps: Step[];
  completeText: string;
  failText: string;
}
interface Review {
  id: string;
  kind: string;
  template: { title: string[]; giver: { who: { character: string }[] } } & Record<string, unknown>;
  characters: CharacterDef[];
  pitch: string;
  verdict: { score: number; note: string } | null;
  issues: { at: string; what: string }[];
  made: { variant: number; made: number; tries: number }[];
  samples: Sample[];
  shape: string;
  decision?: 'yes' | 'no';
}
interface RunRow {
  id: string;
  created: string;
  kinds: string[];
  stage: 'writing' | 'editing' | 'review';
  jobs: number;
  clean: number;
  decided: number;
}
interface Run {
  id: string;
  stage: RunRow['stage'];
  review: Review[];
  dropped: { id: string; kind: string; note: string }[];
  inGame: string[];
}

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const portrait = (ch: CharacterDef | undefined): HTMLCanvasElement => {
  const c = el('canvas', 'face');
  c.width = c.height = 96 * Math.min(2, devicePixelRatio);
  if (ch) drawPortrait(c.getContext('2d')!, ch, 0, 0, c.width, 0, 0);
  return c;
};

function sample(s: Sample, people: Map<string, CharacterDef>, giver: string): HTMLElement {
  const box = el('div', 'sample');
  const head = el('div', 'who');
  head.append(portrait(people.get(giver) ?? CHARACTER_BY_ID[giver]), el('div', '', `${s.who} · ${T.where} ${s.at}`));
  box.append(head, el('p', 'ask', s.ask));
  const answers = el('p', 'answers');
  answers.textContent = `${T.yes}: ${s.yes}   ${T.no}: ${s.no}`;
  box.append(answers, el('p', 'thanks', s.thanks));
  const ol = el('ol');
  for (const st of s.steps) {
    const li = el('li');
    li.append(el('b', '', st.text), el('span', 'nums', ` ${st.type}${st.metres ? ` · ${T.metres(st.metres)}` : ''}`));
    if (st.place) li.append(el('div', 'place', st.place));
    if (st.said) li.append(el('div', 'said', `„${st.said}“`));
    ol.append(li);
  }
  box.append(el('h4', '', T.steps), ol);
  box.append(el('p', 'nums', `${T.reward(s.reward)}${s.limit ? ` · ${T.limit} ${s.limit}` : ''}`), el('p', 'done', `✓ ${s.completeText}`), el('p', 'fail', `✗ ${s.failText}`));
  return box;
}

/** Keys of a template whose words the player reads (a message's and a step's `text`, an intel's `label`…). */
const SAID = new Set(['title', 'tagline', 'yes', 'no', 'thanks', 'bye', 'failText', 'items', 'ask', 'completeText', 'text', 'say', 'clues', 'label']);

/** Every line of a template the player may read, each with where it is: the samples show only one of each list. */
function linesOf(t: unknown): [string, string][] {
  const out: [string, string][] = [];
  const walk = (x: unknown, at: string, said: boolean): void => {
    if (typeof x === 'string') {
      if (said) out.push([at, x]);
    } else if (Array.isArray(x)) x.forEach((e, i) => walk(e, `${at}[${i}]`, said));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, at ? `${at}.${k}` : k, SAID.has(k));
  };
  walk(t, '', false);
  return out;
}

function allLines(r: Review): HTMLElement {
  const lines = linesOf(r.template);
  const box = el('details', 'lines');
  box.open = true;
  box.append(el('summary', '', T.lines(lines.length)));
  const ul = el('ul');
  for (const [at, s] of lines) {
    const li = el('li');
    li.append(el('span', 'nums', `${at}: `), document.createTextNode(s));
    ul.append(li);
  }
  if (r.characters.length) {
    ul.append(el('li', 'nums', T.people));
    for (const ch of r.characters) {
      const li = el('li', 'who');
      li.append(portrait(ch), el('div', '', `${ch.name} · ${ch.role}`));
      ul.append(li);
    }
  }
  box.append(ul);
  return box;
}

function card(run: Run, r: Review, people: Map<string, CharacterDef>): HTMLElement {
  const c = el('section', `card${r.issues.length ? ' bad' : ''}${run.inGame.includes(r.id) ? ' in' : ''}`);
  const first = r.samples[0];
  c.append(el('h3', '', first?.title ?? r.template.title[0] ?? r.id));
  if (first) c.append(el('p', 'tagline', first.tagline));
  c.append(el('p', 'nums', `${r.kind} · ${r.id} · ${r.shape}`));
  if (r.verdict) c.append(el('p', 'verdict', `${T.editor(r.verdict.score)} ${r.verdict.note}`));
  if (r.pitch) c.append(el('p', 'pitch', `${T.pitch}: ${r.pitch}`));
  c.append(el('p', 'nums', r.made.map((m) => T.made(m.variant, m.made, m.tries)).join(' · ')));
  if (r.issues.length) {
    const ul = el('ul', 'issues');
    for (const i of r.issues) ul.append(el('li', '', `${i.at}: ${i.what}`));
    c.append(el('h4', '', T.issues), ul);
  }
  for (const s of r.samples) {
    c.append(el('h4', '', T.variant(s.variant)), sample(s, people, r.template.giver.who[0]?.character ?? ''));
  }
  c.append(allLines(r));
  const row = el('div', 'row');
  const state = el('span', 'state', run.inGame.includes(r.id) ? T.inGame : r.decision === 'no' ? T.rejected : '');
  for (const [d, label] of [['yes', T.accept], ['no', T.reject]] as const) {
    const b = el('button', d, label);
    if (d === 'yes' && r.issues.length) b.disabled = true;
    b.onclick = async (): Promise<void> => {
      const res = await fetch(`/api/joblab/${run.id}/${encodeURIComponent(r.id)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: d }) });
      if (!res.ok) {
        state.textContent = T.refused(((await res.json().catch(() => ({}))) as { error?: string }).error ?? String(res.status));
        return;
      }
      await open(run.id);
    };
    row.append(b);
  }
  row.append(state);
  c.append(row);
  return c;
}

// the run and the filter are kept in the address: a yes rewrites writtenJobs.json, which this page imports, and the dev server reloads it
const [hashRun, hashFilter] = location.hash.slice(1).split('/');
let filter: 'all' | 'open' | 'in' = hashFilter === 'all' || hashFilter === 'in' ? hashFilter : 'open';

async function open(id: string): Promise<void> {
  history.replaceState(null, '', `#${id}/${filter}`);
  const run = (await (await fetch(`/api/joblab/${id}`)).json()) as Run;
  const people = new Map(run.review.flatMap((r) => r.characters.map((ch) => [ch.id, ch] as const)));
  const list = $('jobs');
  list.replaceChildren();
  if (run.stage !== 'review') list.append(el('p', 'hint', T.stage[run.stage]));
  const shown = run.review.filter((r) => filter === 'all' || (filter === 'in' ? run.inGame.includes(r.id) : !r.decision));
  for (const r of shown) list.append(card(run, r, people));
  if (run.dropped.length) {
    const ul = el('ul', 'dropped');
    for (const d of run.dropped) ul.append(el('li', '', `${d.kind} · ${d.id}: ${d.note}`));
    list.append(el('h3', '', T.dropped), ul);
  }
}

async function start(): Promise<void> {
  const res = await fetch('/api/joblab');
  if (!res.ok) {
    $('jobs').textContent = T.devOnly;
    return;
  }
  const runs = (await res.json()) as RunRow[];
  const pick = $('run') as HTMLSelectElement;
  if (!runs.length) {
    $('jobs').textContent = T.none;
    return;
  }
  for (const r of runs) pick.append(new Option(T.run(r.created.slice(0, 16).replace('T', ' '), r.kinds.join(', '), r.jobs, r.clean, r.decided), r.id));
  pick.onchange = (): void => void open(pick.value);
  const show = $('filter') as HTMLSelectElement;
  for (const [v, label] of Object.entries(T.filters)) show.append(new Option(label, v));
  show.value = filter;
  show.onchange = (): void => {
    filter = show.value as typeof filter;
    void open(pick.value);
  };
  const first = runs.find((r) => r.id === hashRun) ?? runs[0]!;
  pick.value = first.id;
  await open(first.id);
}

document.title = T.title;
$('title').textContent = T.title;
void start();
