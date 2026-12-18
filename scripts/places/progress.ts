/**
 * How far a run of the import is: written to `places/progress.json` as it goes (served at
 * `/api/places/progress`), and told in the log, so a long run can be followed from afar.
 * A phase is one loop of the import (`osm`, `google-grid`, `commons`, …) with how many
 * of its items are done of how many; a run's phases are kept in order, with their time.
 */
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface PhaseState {
  name: string;
  done: number;
  of: number;
  started: string;
  seconds: number;
}

export interface ProgressState {
  started: string;
  updated: string;
  /** The phase running now; null once the run is over. */
  phase: string | null;
  phases: PhaseState[];
  /** What the run has found so far (places, pieces missing…). */
  counts: Record<string, number | string>;
  /** Calls made so far, by source. */
  calls: Record<string, number>;
  stopped: string | null;
  finished: string | null;
  error: string | null;
}

/** Writes the file at most this often while a phase ticks. */
const WRITE_MS = 5000;
/** Tells the log at most this often while a phase ticks. */
const LOG_MS = 60_000;

export class Progress {
  readonly state: ProgressState;
  private wrote = 0;
  private logged = 0;
  private t0 = Date.now();

  constructor(
    private readonly file: string | null,
    private readonly log: (s: string) => void,
    private readonly calls: () => Record<string, number> = () => ({}),
  ) {
    const now = new Date().toISOString();
    this.state = { started: now, updated: now, phase: null, phases: [], counts: {}, calls: {}, stopped: null, finished: null, error: null };
    this.write(true);
  }

  private get current(): PhaseState | undefined {
    return this.state.phases.at(-1);
  }

  /** A new phase of `of` items (0 when not known). */
  phase(name: string, of = 0): void {
    this.close();
    this.t0 = Date.now();
    this.state.phase = name;
    this.state.phases.push({ name, done: 0, of, started: new Date().toISOString(), seconds: 0 });
    this.log(`[${name}] ${of ? `0 of ${of}` : 'started'}`);
    this.write(true);
  }

  /** One more item of the phase done (`note`: what, for the log). */
  tick(note?: string): void {
    const p = this.current;
    if (!p) return;
    p.done++;
    p.seconds = Math.round((Date.now() - this.t0) / 1000);
    const now = Date.now();
    if (now - this.logged >= LOG_MS || p.done === p.of) {
      this.logged = now;
      const eta = p.of && p.done < p.of ? `, about ${Math.ceil(((p.of - p.done) * (now - this.t0)) / p.done / 60_000)} min left` : '';
      this.log(`[${p.name}] ${p.done}${p.of ? ` of ${p.of}` : ''}${note ? ` (${note})` : ''}${eta}`);
    }
    this.write();
  }

  count(key: string, value: number | string): void {
    this.state.counts[key] = value;
    this.write();
  }

  /** The run is over: `stopped` says why it stopped early, `error` why it failed. */
  finish(stopped: string | null, error?: unknown): void {
    this.close();
    this.state.phase = null;
    this.state.stopped = stopped;
    this.state.error = error === undefined ? null : String(error);
    this.state.finished = new Date().toISOString();
    this.write(true);
  }

  private close(): void {
    const p = this.current;
    if (p) p.seconds = Math.round((Date.now() - this.t0) / 1000);
  }

  private write(now = false): void {
    if (!this.file || (!now && Date.now() - this.wrote < WRITE_MS)) return;
    this.wrote = Date.now();
    this.state.updated = new Date().toISOString();
    this.state.calls = { ...this.calls() };
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.part`, `${JSON.stringify(this.state, null, 1)}\n`);
    renameSync(`${this.file}.part`, this.file);
  }
}
