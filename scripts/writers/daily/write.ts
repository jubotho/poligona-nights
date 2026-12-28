/**
 * Claude writes an issue of the daily paper: one conversation with two tools, a look-up of
 * the city's places and the handing in, which answers with everything the program and the
 * editor (a second Claude, who sees only the finished text) find wrong, until nothing is.
 * An issue sent back is mended by handing in only the missions that change (`mended`): what
 * the writer types is most of what a night costs.
 * What it spends is counted after every answer, and it stops at the night's limit. Every
 * answer's tokens and price go into the log, and the issue's bill says who was paid what.
 */
import Anthropic from '@anthropic-ai/sdk';
import { DAILY_CITY, DAILY_KINDS } from '../../../src/data/daily';
import type { DailyIssue } from '../../../src/data/daily';
import { PEACEFUL } from '../../../src/data/peaceful';
import { issueProblems } from '../../../src/game/issueCheck';
import { recalled } from '../../../src/systems/quest/memory';
import { questWays } from '../../../src/systems/quest/ways';
import { AT_WORK, BRANCHING, EDITOR, WRITER, newsList } from './brief';
import type { City, Wanted } from './city';
import { kindsOf, mended, toIssue } from './draft';
import type { Handed } from './draft';
import type { News } from './feeds';
import type { Ledger } from './ledger';
import { playThrough } from './play';
import { cityLines, linesOf, wordProblems } from './words';

/** The models the paper may be written or read by, each with its price: dollars a million tokens. */
const MODELS = {
  'claude-opus-5-6': { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  'claude-sonnet-5-6': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
};
type Price = (typeof MODELS)[keyof typeof MODELS];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
/** Who does one of the paper's jobs: the model, and how hard it tries. */
export interface Hand {
  model: keyof typeof MODELS;
  effort: (typeof EFFORTS)[number];
}
/** Who an answer is paid for: the writer's conversation, or the editor's reading of a hand-in. */
type Who = 'writer' | 'editor';
/** The paper's own hands. Nearly all the money is the writer's; the editor reads only the finished text. */
export const HANDS: Record<Who, Hand> = { writer: { model: 'claude-opus-5-6', effort: 'high' }, editor: { model: 'claude-opus-5-6', effort: 'high' } };
/** A hand as a trial names it, `<model>:<effort>` (`DAILY_WRITER`, `DAILY_EDITOR`); the paper's own when none is named. */
export function handOf(who: Who, named?: string): Hand {
  if (!named) return HANDS[who];
  const [model, effort] = named.split(':');
  const hand = { model, effort } as Hand;
  if (!(hand.model in MODELS) || !EFFORTS.includes(hand.effort)) throw new Error(`the ${who} "${named}": one of ${Object.keys(MODELS).join(', ')}, then ":" and one of ${EFFORTS.join(', ')}`);
  return hand;
}
/** Turns of the conversation, issues handed in, and problems told at once. */
const MOST = { turns: 60, handed: 10, told: 40 };
// a request the model's safeguards decline is answered by another model instead of ending the night
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } satisfies Partial<Anthropic.Beta.Messages.MessageCreateParams>;

/** What an issue cost, by who was asked: dollars, and how many answers. */
export type Bill = Record<Who, { cost: number; answers: number }>;
export interface Written {
  issue: DailyIssue;
  /** How many times it was handed in. */
  handed: number;
  bill: Bill;
}
export interface Desk {
  client: Anthropic;
  city: City;
  date: string;
  news: News[];
  /** The headlines and titles of the last issues, not to be told again. */
  before: string[];
  /** The issue of the day before, whose missions this one may recall. */
  yesterday?: DailyIssue;
  /** The points the city needs for its goal of this issue (`cityGoalFor`). */
  goal: number;
  /** Other hands than the paper's own, for a trial. */
  hands?: Partial<Record<Who, Hand>>;
  money: Pick<Ledger, 'reserve'>;
  log(line: string): void;
}

type Tokens = Pick<Anthropic.Beta.Messages.BetaUsage, 'input_tokens' | 'output_tokens' | 'cache_creation_input_tokens' | 'cache_read_input_tokens'>;
const priced = (u: Tokens, p: Price): number =>
  (u.input_tokens * p.input + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite + (u.cache_read_input_tokens ?? 0) * p.cacheRead + u.output_tokens * p.output) / 1e6;

const TOOLS: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: 'find_places',
    description: 'Looks places of the city up by part of their name, their kinds, their neighbourhood, or round another place. Call it before you use any place: it gives the numbers. Several searches in one call; at most 25 places each, only ones a player can come to. An empty answer: try a shorter part of the name or other kinds.',
    input_schema: {
      type: 'object',
      properties: {
        searches: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'part of the name as on the map (бл. 50, Майчин дом, Женски пазар)' },
              kinds: { type: 'array', items: { type: 'string' } },
              district: { type: 'string', description: 'the neighbourhood (Младост 1, Лозенец)' },
              near: { type: 'integer', description: 'the number of a place: only places round it, the nearest first' },
              within: { type: 'integer', description: 'metres from near (1500 when left out)' },
            },
          },
        },
      },
      required: ['searches'],
    },
  },
  {
    name: 'submit_issue',
    description: "Hands in the issue: the first time all five missions and the city's goal. It answers with what must be mended, or that the issue is accepted. After that hand in only the missions you change, each one whole: a mission takes the place of the one of its kind, the others are kept as you handed them in, and so is city when you leave it out.",
    input_schema: {
      type: 'object',
      properties: {
        missions: { type: 'array', items: { type: 'object' } },
        city: { type: 'object', description: "The city's goal of the day.", properties: { title: { type: 'string' }, text: { type: 'string' }, doneText: { type: 'string' } }, required: ['title', 'text', 'doneText'] },
      },
      required: ['missions'],
    },
  },
];

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const words = (x: unknown): string[] | undefined => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : undefined);
const whole = (x: unknown): number | undefined => (Number.isInteger(x) ? (x as number) : undefined);
const text = (x: unknown): string | undefined => (typeof x === 'string' && x ? x : undefined);

function lookUp(input: unknown, city: City): string {
  const list = isObj(input) && Array.isArray(input.searches) ? input.searches.filter(isObj).slice(0, 20) : [];
  if (!list.length) return 'searches: a list of searches';
  return JSON.stringify(
    list.map((q) => {
      const wanted: Wanted = { name: text(q.name), kinds: words(q.kinds), district: text(q.district), near: whole(q.near), within: whole(q.within) };
      return !wanted.name && !wanted.kinds?.length && wanted.near === undefined && !wanted.district ? 'say a name, kinds, a district or near' : city.find(wanted);
    }),
  );
}

const told = (problems: string[]): string => `Not accepted. Mend this and hand in only the missions you change, each one whole (and city only if it changes); the others are kept as they are:\n${problems.slice(0, MOST.told).map((p) => `- ${p}`).join('\n')}`;

/** An answer's cost: of every model that ran for it, one that declined it too (counted at the asked model's price). */
const cost = (u: Anthropic.Beta.Messages.BetaUsage, p: Price): number => {
  const runs = (u.iterations ?? []) as Tokens[];
  return Math.max(priced(u, p), runs.reduce((sum, r) => sum + priced(r, p), 0));
};
/** The most a request may cost: all of its text written to the cache anew, and every token it may answer. */
const worst = (params: { max_tokens: number }, p: Price): number => ((JSON.stringify(params).length / 2) * p.cacheWrite + params.max_tokens * p.output) / 1e6;

/** The hand that does a job at this desk. */
export const handAt = (desk: Pick<Desk, 'hands'>, who: Who): Hand => desk.hands?.[who] ?? HANDS[who];

/** One answer of the API, whole, from the hand whose job it is; its cost is counted before anything is made of it, and told in the log. */
async function ask(desk: Desk, bill: Bill, who: Who, params: Omit<Anthropic.Beta.Messages.MessageCreateParamsStreaming, 'model' | 'stream' | 'betas' | 'fallbacks'>): Promise<Anthropic.Beta.Messages.BetaMessage> {
  const { model, effort } = handAt(desk, who),
    price = MODELS[model];
  const settle = desk.money.reserve(worst(params, price));
  const m = await desk.client.beta.messages.stream({ model, ...FALLBACK, ...params, output_config: { ...params.output_config, effort } }).finalMessage();
  const u = m.usage,
    paid = cost(u, price);
  settle(paid);
  bill[who].cost += paid;
  bill[who].answers++;
  desk.log(`  ${who} ${bill[who].answers}: $${paid.toFixed(3)} (read ${u.input_tokens} new, ${u.cache_creation_input_tokens ?? 0} into the cache, ${u.cache_read_input_tokens ?? 0} from it; wrote ${u.output_tokens}, ${u.output_tokens_details?.thinking_tokens ?? 0} of them thinking)`);
  return m;
}

/** An issue's bill in a line: who was paid what, for how many answers. */
export const billed = (bill: Bill): string => (Object.keys(bill) as Who[]).map((who) => `the ${who} $${bill[who].cost.toFixed(2)} for ${bill[who].answers} answers`).join(', ');

/** The editor's word on a mission each: what must change (nothing: it may come out). */
async function edit(desk: Desk, bill: Bill, issue: DailyIssue): Promise<string[]> {
  const pages = issue.missions.map((m) => {
    const from = desk.news.find((n) => n.url === m.source.url);
    return { kind: m.kind, item: { headline: from?.title, summary: from?.about }, giver: m.quest.giver, ...(m.quest.recalls ? { recalls: recallsOf(m, desk.yesterday) } : {}), reads: linesOf(m).map(([where, line]) => `${where}: ${line}`), steps: m.quest.steps.map((s) => `${s.type}${s.if ? ` if ${s.if}` : ''}${s.unless ? ` unless ${s.unless}` : ''}`), answers: answersOf(m), speakers: (m.dialogs ?? []).map((d) => Object.values(d.nodes)[0]?.speaker) };
  });
  const m = await ask(desk, bill, 'editor', {
    max_tokens: 24_000,
    system: EDITOR,
    output_config: {
      format: {
        type: 'json_schema',
        schema: {
          type: 'object', additionalProperties: false, required: ['missions', 'city'],
          properties: {
            city: { type: 'object', additionalProperties: false, required: ['ok', 'why'], properties: { ok: { type: 'boolean' }, why: { type: 'string' } } },
            missions: {
              type: 'array',
              items: { type: 'object', additionalProperties: false, required: ['kind', 'ok', 'why'], properties: { kind: { type: 'string', enum: [...DAILY_KINDS] }, ok: { type: 'boolean' }, why: { type: 'string' } } },
            },
          },
        },
      },
    },
    messages: [{ role: 'user', content: JSON.stringify({ missions: pages, city: Object.fromEntries(cityLines(issue).map(([where, line]) => [where, line])) }) }],
  });
  if (m.stop_reason !== 'end_turn') throw new Error(`the editor stopped: ${m.stop_reason}`);
  const said = JSON.parse(m.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')) as { missions: { kind: string; ok: boolean; why: string }[]; city: { ok: boolean; why: string } };
  // a mission the editor said nothing of is not passed
  return [
    ...DAILY_KINDS.flatMap((kind) => {
      const v = said.missions.find((o) => o.kind === kind);
      return v?.ok ? [] : [`${kind}, the editor: ${v?.why || 'not judged'}`];
    }),
    ...(said.city?.ok ? [] : [`city, the editor: ${said.city?.why || 'not judged'}`]),
  ];
}

/** The answers of a mission's talks that note something, for the editor: what is said, and what it notes. */
const answersOf = (m: DailyIssue['missions'][number]): string[] =>
  (m.dialogs ?? []).flatMap((d) => Object.values(d.nodes).flatMap((n) => (n.choices ?? []).flatMap((c) => (c.effects ?? []).flatMap((a) => (a.do === 'note' ? [`"${c.label}" notes ${a.fact}`] : [])))));

/** What a mission recalls of yesterday, for the editor: the fact, and what the player did for it. */
const recallsOf = (m: DailyIssue['missions'][number], yesterday?: DailyIssue): string[] =>
  Object.entries(m.quest.recalls ?? {}).map(([f, key]) => {
    const { id, ending } = recalled(key);
    const was = yesterday?.missions.find((o) => o.quest.id === id);
    return `${f}: they completed yesterday's „${was?.quest.title ?? id}“ (${was?.quest.tagline ?? ''})${ending === undefined ? '' : `, which ended: „${(ending ? was?.quest.endings?.find((e) => e.if === ending)?.completeText : was?.quest.completeText) ?? ending}“`}`;
  });

/** Yesterday's missions as the writer is told them: what each was, who gave it, how it could end. */
export const yesterdayList = (y: DailyIssue | undefined): string =>
  y ? y.missions.map((m) => `- ${m.kind}: „${m.quest.title}“, ${m.quest.tagline} (${m.quest.giver}). It ended "" (the plain way): „${m.quest.completeText}“${(m.quest.endings ?? []).map((e) => `; "${e.if}": „${e.completeText}“`).join('')}`).join('\n') : 'there was none: nothing can be recalled';

/**
 * The points the city needs today, from what it made the day before (`made`: its points then,
 * left out when nobody knows): a little more than that, so the same people playing as much
 * come close, and never less than one player's own day nor more than the issue allows.
 */
export const cityGoalFor = (made?: number): number =>
  made === undefined ? DAILY_CITY.goal : Math.min(DAILY_CITY.goals[1], Math.max(DAILY_CITY.goals[0], Math.ceil(made * 1.2)));

/** How many of an issue's missions the player's own doing takes more than one way (what they did yesterday is not a choice of today). */
export const branching = (issue: DailyIssue): number =>
  issue.missions.filter((m) => questWays(m.quest, Object.fromEntries((m.dialogs ?? []).map((d) => [d.id, d])), BRANCHING.ways).ways.filter((w) => !w.recalled.length).length > 1).length;

/** The vehicles at work a mission is done with: what its steps ask for by `inVehicle`. */
export function workVehicles(m: DailyIssue['missions'][number]): string[] {
  const asked = new Set(m.quest.steps.map((s) => s.inVehicle));
  const put = m.quest.steps.flatMap((s) => [...(s.onStart ?? []), ...(s.onDone ?? []), ...(s.orElse ?? [])]);
  return [...new Set(put.flatMap((a) => (a.do === 'spawnVehicle' && asked.has(a.tag) && PEACEFUL.service.includes(a.vehicle) ? [a.vehicle] : [])))];
}

/** Whether an issue has its few missions with a vehicle at work, each with another; what to change (nothing: it has). */
export function workProblems(issue: DailyIssue): string[] {
  const used = issue.missions.map(workVehicles).filter((v) => v.length);
  const all = used.flat();
  const twice = all.find((v, i) => all.indexOf(v) !== i);
  return [
    ...(used.length < AT_WORK.least || used.length > AT_WORK.most ? [`${used.length} of the five missions are done with a vehicle at work (inVehicle): ${AT_WORK.least} to ${AT_WORK.most}`] : []),
    ...(twice ? [`${twice} is in two missions: another vehicle at work in one of them`] : []),
  ];
}

/** A mission of an issue before, in a line for the writer: what not to tell again, and what it was done with. */
export function toldBefore(date: string, m: DailyIssue['missions'][number]): string {
  const work = workVehicles(m);
  return `${date}: ${m.headline} → „${m.quest.title}“, ${m.quest.tagline} (${m.quest.giver}${work.length ? `; with ${work.join(', ')}` : ''})`;
}

/** Everything wrong with what stands handed in, the cheap checks first; the issue once there is nothing. */
async function judge(desk: Desk, bill: Bill, handed: Handed): Promise<{ issue: DailyIssue | null; problems: string[] }> {
  const made = toIssue(handed.missions, desk.date, desk.news, desk.city, desk.yesterday);
  if (!made.issue) return made;
  const face = isObj(handed.city) ? handed.city : null;
  if (!face || ![face.title, face.text, face.doneText].every((x) => typeof x === 'string' && x.trim())) return { issue: null, problems: ['city: { title, text, doneText }: what the whole city does together today'] };
  // its numbers are the program's: how many points, and what each who helped is paid
  const issue: DailyIssue = { ...made.issue, city: { title: face.title as string, text: face.text as string, doneText: face.doneText as string, goal: desk.goal, reward: DAILY_CITY.reward } };
  let problems = issueProblems(issue);
  if (!problems.length) problems = wordProblems(issue);
  if (!problems.length && branching(issue) < BRANCHING.least) problems = [`only ${branching(issue)} of the five missions branch: at least ${BRANCHING.least} give the player a choice (answers that note a fact) or forgive a slip (orElse), with endings of their own`];
  if (!problems.length) problems = workProblems(issue);
  if (!problems.length) problems = issue.missions.flatMap((m) => {
      try {
        return playThrough(m, desk.city);
      } catch (e) {
        return [`${m.kind}: the game broke while playing it (${e instanceof Error ? e.message : String(e)}): make it simpler`];
      }
    });
  if (!problems.length) problems = await edit(desk, bill, issue);
  return { issue: problems.length ? null : issue, problems };
}

export async function writeIssue(desk: Desk): Promise<Written> {
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{
    role: 'user',
    content: `The issue of ${desk.date}. What happened the day before:\n<items>\n${newsList(desk.news)}\n</items>\n\nAlready told in the last issues (other news, other stories, other people this time):\n${desk.before.join('\n') || 'nothing'}\n\nYesterday's missions, which a player may have completed (one of today's may recall one of them):\n${yesterdayList(desk.yesterday)}`,
  }];
  const bill: Bill = { writer: { cost: 0, answers: 0 }, editor: { cost: 0, answers: 0 } };
  let handed = 0;
  // the issue as it stands: every hand-in laid over the ones before it
  let stands: Handed = { missions: [] };
  for (let turn = 0; turn < MOST.turns; turn++) {
    const m = await ask(desk, bill, 'writer', {
      max_tokens: 40_000,
      cache_control: { type: 'ephemeral' },
      system: WRITER,
      tools: TOOLS,
      messages,
    });
    messages.push({ role: 'assistant', content: m.content });
    if (m.stop_reason !== 'tool_use') throw new Error(`the writer stopped with nothing accepted: ${m.stop_reason}`);
    const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
    for (const b of m.content) {
      if (b.type !== 'tool_use') continue;
      let content: string;
      if (b.name === 'submit_issue') {
        stands = mended(stands, b.input);
        const r = await judge(desk, bill, stands);
        handed++;
        // which missions came this time, and how long they were: what a mending cost is read from this
        const what = `handed in ${handed} (${kindsOf(b.input)}; ${JSON.stringify(b.input).length} letters)`;
        if (r.issue) {
          desk.log(`${what}: accepted`);
          return { issue: r.issue, handed, bill };
        }
        desk.log(`${what}: ${r.problems.length} to mend\n${r.problems.map((p) => `  ${p}`).join('\n')}`);
        if (handed >= MOST.handed) throw new Error(`nothing accepted after ${handed} times`);
        content = told(r.problems);
      } else content = lookUp(b.input, desk.city);
      results.push({ type: 'tool_result', tool_use_id: b.id, content });
    }
    messages.push({ role: 'user', content: results });
  }
  throw new Error(`nothing accepted after ${MOST.turns} turns`);
}
