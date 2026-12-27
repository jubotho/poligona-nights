/**
 * The writers' room's line to Claude: requests sent as a Message Batch (half the price; most
 * end within the hour), every answer kept on this machine and never asked again, and what
 * they cost counted against a cap a run and a month. The key is read from `.env.local` (this
 * checkout's, else the main checkout's, for a worktree) and goes nowhere but Anthropic. The
 * answers, the runs and the ledger are the main checkout's, so every worktree shares one cap.
 */
import Anthropic from '@anthropic-ai/sdk';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CACHE, mainCheckout } from './runs';

export const MODEL = 'claude-opus-5-5';
/** Dollars a million tokens (Claude Opus 5.5; a cache write kept an hour costs twice the input), and what a batch takes off. */
const PRICE = { input: 4, output: 20, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2, batch: 0.5 };

/** The key, from the environment or `.env.local` (here, or in the checkout this worktree belongs to). */
export function apiKey(): string {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  for (const home of [...new Set([process.cwd(), mainCheckout()])]) {
    const file = join(home, '.env.local');
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split('\n').find((l) => l.startsWith('ANTHROPIC_API_KEY='));
    if (line) return line.slice('ANTHROPIC_API_KEY='.length).trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  throw new Error('No ANTHROPIC_API_KEY: put it in .env.local');
}

let client: Anthropic | null = null;
const api = (): Anthropic => (client ??= new Anthropic({ apiKey: apiKey() }));

export interface Ask {
  /** Names the request in the batch and its kept answer: a-z, 0-9, _ and -. */
  id: string;
  system: string;
  /** The part of the system every request shares (cached), then this request's own. */
  shared: string;
  user: string;
  effort: 'medium' | 'high' | 'xhigh';
  maxTokens: number;
}

export interface Answer {
  id: string;
  text: string;
  stop: string;
  usage: Anthropic.Usage;
  cost: number;
}

const params = (a: Ask): Anthropic.MessageCreateParamsNonStreaming => ({
  model: MODEL,
  max_tokens: a.maxTokens,
  thinking: { type: 'adaptive' },
  output_config: { effort: a.effort },
  system: [
    // the game's brief is the same in every request of a run (and the next): kept for an hour
    { type: 'text', text: a.shared, cache_control: { type: 'ephemeral', ttl: '1h' } },
    { type: 'text', text: a.system },
  ],
  messages: [{ role: 'user', content: a.user }],
});

/** The hash a request is kept under: the same question is never asked twice. */
const hashOf = (a: Ask): string => createHash('sha256').update(JSON.stringify(params(a))).digest('hex').slice(0, 16);
const keptAt = (a: Ask): string => join(CACHE, 'raw', `${a.id}.${hashOf(a)}.json`);

/** What an answer cost, in dollars (a batch's half price). */
export function costOf(u: Anthropic.Usage, batch: boolean): number {
  const w = u.cache_creation;
  // a write kept an hour costs more than one kept five minutes; an old answer knows only the sum
  const writes = w ? w.ephemeral_1h_input_tokens * PRICE.cacheWrite1h + w.ephemeral_5m_input_tokens * PRICE.cacheWrite5m : (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite1h;
  const d = (u.input_tokens * PRICE.input + writes + (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead + u.output_tokens * PRICE.output) / 1e6;
  return batch ? d * PRICE.batch : d;
}

/** The most a request may cost: its whole prompt written to the cache and every token it may write. */
export const worstCost = (a: Ask): number => ((((a.shared.length + a.system.length + a.user.length) / 2.5) * PRICE.cacheWrite1h + a.maxTokens * PRICE.output) / 1e6) * PRICE.batch;

// ---- what was spent, a month; a batch not collected yet counts as the most it may cost
interface Ledger {
  months: Record<string, number>;
  /** Batches sent and not collected: the month they were sent in and the most they may cost. */
  pending?: Record<string, { month: string; worst: number }>;
}
const LEDGER = join(CACHE, 'ledger.json');
const month = (): string => new Date().toISOString().slice(0, 7);
const ledger = (): Ledger => (existsSync(LEDGER) ? (JSON.parse(readFileSync(LEDGER, 'utf8')) as Ledger) : { months: {} });
function write(l: Ledger): void {
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(LEDGER, JSON.stringify(l, null, 1));
}
/** This month's spending, with what the batches still running may cost. */
export function spent(): number {
  const l = ledger();
  const waiting = Object.values(l.pending ?? {}).filter((p) => p.month === month());
  return (l.months[month()] ?? 0) + waiting.reduce((s, p) => s + p.worst, 0);
}
function spend(d: number): void {
  const l = ledger();
  l.months[month()] = Math.round(((l.months[month()] ?? 0) + d) * 10000) / 10000;
  write(l);
}
function pending(batchId: string, worst: number | null): void {
  const l = ledger();
  l.pending ??= {};
  if (worst === null) delete l.pending[batchId];
  else l.pending[batchId] = { month: month(), worst: Math.round(worst * 10000) / 10000 };
  write(l);
}

const kept = (a: Ask): Answer | null => (existsSync(keptAt(a)) ? (JSON.parse(readFileSync(keptAt(a), 'utf8')) as Answer) : null);

function keep(a: Ask, m: Anthropic.Message, batch: boolean): Answer {
  const text = m.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  const answer: Answer = { id: a.id, text, stop: m.stop_reason ?? '', usage: m.usage, cost: costOf(m.usage, batch) };
  mkdirSync(dirname(keptAt(a)), { recursive: true });
  writeFileSync(keptAt(a), JSON.stringify({ ...answer, message: m }, null, 1));
  spend(answer.cost);
  return answer;
}

/**
 * Sends what is not kept yet as one batch and returns its id (null: all were kept). The caller
 * waits for it with `collect`; until then the batch can be picked up again by its id.
 */
export async function submit(asks: Ask[], worst = 0): Promise<string | null> {
  const todo = asks.filter((a) => !kept(a));
  if (!todo.length) return null;
  const batch = await api().messages.batches.create({ requests: todo.map((a) => ({ custom_id: a.id, params: params(a) })) });
  // counted against the month at once, as the most it may cost, until its answers are in
  pending(batch.id, worst || todo.reduce((s, a) => s + worstCost(a), 0));
  return batch.id;
}

/** Waits for a batch (every `every` seconds, at most `minutes`), keeps its answers; false while it still runs. */
export async function collect(batchId: string, asks: Ask[], minutes: number, every = 30): Promise<boolean> {
  const until = Date.now() + minutes * 60_000;
  for (;;) {
    const b = await api().messages.batches.retrieve(batchId);
    const c = b.request_counts;
    process.stdout.write(`\r  batch ${batchId}: ${b.processing_status}, ${c.succeeded} done, ${c.processing} writing, ${c.errored} failed   `);
    if (b.processing_status === 'ended') break;
    if (Date.now() > until) {
      process.stdout.write('\n');
      return false;
    }
    await new Promise((r) => setTimeout(r, every * 1000));
  }
  process.stdout.write('\n');
  const byId = new Map(asks.map((a) => [a.id, a]));
  for await (const r of await api().messages.batches.results(batchId)) {
    const a = byId.get(r.custom_id);
    // an answer kept already was paid for already: collecting a batch again counts nothing again
    if (!a || kept(a)) continue;
    if (r.result.type === 'succeeded') keep(a, r.result.message, true);
    else console.warn(`  ${r.custom_id}: ${r.result.type}${r.result.type === 'errored' ? ` (${r.result.error.error.type}: ${r.result.error.error.message})` : ''}: npm run write-jobs -- retry <run>`);
  }
  pending(batchId, null);
  return true;
}

/** The kept answer of each request (null where there is none: it failed). */
export const answers = (asks: Ask[]): (Answer | null)[] => asks.map(kept);
