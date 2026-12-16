/**
 * Every call the import makes to a source goes through here: what was asked once is kept
 * in `raw/` as it came and never asked again; each call is written to `raw/log.jsonl`;
 * a run stops calling at its budget, and Google stops at the month's dollars (counted
 * from the log, so several runs in one month share them). `--offline` calls nothing.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { appendFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { GOOGLE_PRICES, type GoogleSku } from '../../src/data/places';

export type Source = 'overpass' | 'google' | 'commons';

export interface CallsOptions {
  rawDir: string;
  offline: boolean;
  /** Calls this run may make, all sources together. */
  budget: number;
  /** Dollars a calendar month of Google calls may cost above the free calls. */
  dollars: number;
  gapMs: Record<Source, number>;
  fetch?: typeof fetch;
  now?: () => number;
}

/** What a source answered that is not worth asking again (a 4xx other than auth and rate). */
export class Refused extends Error {
  constructor(public status: number, public body: string) {
    super(`refused ${status}: ${body.slice(0, 200)}`);
  }
}

export interface GetOptions {
  /** Ask again what is older than this many days (a refresh). */
  maxDays?: number;
  /** Is this answer what was asked for? Not kept when not. */
  valid?: (body: Buffer) => boolean;
}

interface LogLine {
  at: string;
  source: Source;
  sku?: GoogleSku;
  file: string;
  status: number;
  ms: number;
}

/** Dollars for `n` calls of one SKU in a month. */
export const skuDollars = (sku: GoogleSku, n: number): number =>
  (Math.max(0, n - GOOGLE_PRICES[sku].free) * GOOGLE_PRICES[sku].per1000) / 1000;

export class Calls {
  readonly made: Record<string, number> = {};
  readonly kept: Record<string, number> = {};
  /** Google calls this calendar month (from the log), by SKU. */
  readonly month: Record<GoogleSku, number> = { nearby: 0, text: 0, details: 0, photo: 0 };
  stopped: string | null = null;
  private last: Record<Source, number> = { overpass: 0, google: 0, commons: 0 };
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  private spent = 0;

  constructor(private readonly opt: CallsOptions) {
    this.fetch = opt.fetch ?? fetch;
    this.now = opt.now ?? Date.now;
    const log = join(opt.rawDir, 'log.jsonl');
    if (existsSync(log)) {
      const ym = new Date(this.now()).toISOString().slice(0, 7);
      for (const line of readFileSync(log, 'utf8').split('\n')) {
        if (!line) continue;
        const l = JSON.parse(line) as LogLine;
        if (l.sku && l.at.startsWith(ym)) this.month[l.sku]++;
      }
    }
  }

  /** What this month's Google calls cost so far, in dollars. */
  monthDollars(): number {
    return (Object.keys(this.month) as GoogleSku[]).reduce((s, k) => s + skuDollars(k, this.month[k]), 0);
  }

  path(file: string): string {
    return join(this.opt.rawDir, file);
  }

  /** Is `file` kept (and, with `maxDays`, younger than that)? */
  has(file: string, maxDays?: number): boolean {
    const p = this.path(file);
    if (!existsSync(p)) return false;
    return maxDays === undefined || this.now() - statSync(p).mtimeMs < maxDays * 86_400_000;
  }

  /** May one more call of this source (and SKU) be made now? Says why not in `stopped`. */
  private allowed(source: Source, sku?: GoogleSku): boolean {
    if (this.opt.offline) return false;
    if (this.spent >= this.opt.budget) {
      this.stopped = `budget of ${this.opt.budget} calls reached`;
      return false;
    }
    if (sku) {
      const more = skuDollars(sku, this.month[sku] + 1) - skuDollars(sku, this.month[sku]);
      if (this.monthDollars() + more > this.opt.dollars) {
        this.stopped = `Google: this month's $${this.opt.dollars} reached (${sku})`;
        return false;
      }
    }
    return true;
  }

  private async pace(source: Source): Promise<void> {
    const wait = this.last[source] + this.opt.gapMs[source] - this.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.last[source] = this.now();
  }

  /**
   * The bytes kept under `file`, else (when allowed) what `ask` fetches, kept first.
   * Null when it is not kept and may not be asked now. A refused answer is kept too
   * (as `<file>.refused`), so it is not asked again either. With `maxDays` (a refresh),
   * what is older is asked again, and kept only if the source still answers.
   */
  async get(file: string, source: Source, sku: GoogleSku | undefined, ask: (f: typeof fetch) => Promise<Response>, opt: GetOptions = {}): Promise<Buffer | null> {
    const { maxDays, valid } = opt;
    if (this.has(file, maxDays)) {
      this.kept[source] = (this.kept[source] ?? 0) + 1;
      return readFileSync(this.path(file));
    }
    if (this.has(`${file}.refused`, maxDays)) return null;
    // not to be asked now: an older answer, if there is one, still serves
    if (!this.allowed(source, sku)) return this.has(file) ? readFileSync(this.path(file)) : null;
    await this.pace(source);
    const t0 = this.now();
    const res = await ask(this.fetch);
    const body = Buffer.from(await res.arrayBuffer());
    this.spent++;
    this.made[source] = (this.made[source] ?? 0) + 1;
    if (sku) this.month[sku]++;
    await this.log({ at: new Date(t0).toISOString(), source, sku, file, status: res.status, ms: this.now() - t0 });
    if (res.status === 401 || res.status === 403) throw new Error(`${source} refused the key (${res.status}): ${body.toString().slice(0, 300)}`);
    if (res.status === 429 || res.status >= 500) throw new Error(`${source} answered ${res.status}: try again later`);
    if (!res.ok) {
      await this.keep(`${file}.refused`, body);
      throw new Refused(res.status, body.toString());
    }
    // an answer that is not what was asked for (an error page sent as 200) is not kept
    if (valid && !valid(body)) throw new Error(`${source} sent something else than asked for ${file}: ${body.toString().slice(0, 200)}`);
    await this.keep(file, body);
    return body;
  }

  /** As `get`, parsed as JSON (and kept only when it is JSON that `valid` accepts). */
  async json<T>(file: string, source: Source, sku: GoogleSku | undefined, ask: (f: typeof fetch) => Promise<Response>, opt: { maxDays?: number; valid?: (v: T) => boolean } = {}): Promise<T | null> {
    const parse = (b: Buffer): T | undefined => {
      try {
        return JSON.parse(b.toString('utf8')) as T;
      } catch {
        return undefined;
      }
    };
    const b = await this.get(file, source, sku, ask, {
      maxDays: opt.maxDays,
      valid: (raw) => {
        const v = parse(raw);
        return v !== undefined && (!opt.valid || opt.valid(v));
      },
    });
    return b ? (parse(b) ?? null) : null;
  }

  /**
   * Bytes from a link a billed answer gave (a photo on Google's content host): not
   * a call of its own, so neither counted nor logged; kept by the caller.
   */
  async download(url: string): Promise<Buffer | null> {
    if (this.opt.offline) return null;
    const res = await this.fetch(url);
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  }

  private async keep(file: string, body: Buffer): Promise<void> {
    const p = this.path(file);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(`${p}.part`, body);
    await rename(`${p}.part`, p);
  }

  private async log(line: LogLine): Promise<void> {
    await mkdir(this.opt.rawDir, { recursive: true });
    await appendFile(join(this.opt.rawDir, 'log.jsonl'), `${JSON.stringify(line)}\n`);
  }
}
