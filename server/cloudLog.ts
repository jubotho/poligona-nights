import { CloudWatchLogsClient, CreateLogStreamCommand, PutLogEventsCommand } from '@aws-sdk/client-cloudwatch-logs';

/** One line of the log: when, and the JSON. */
export interface LogEvent {
  timestamp: number;
  message: string;
}

/** Where the lines go: a stream to make once, and batches to put in it (it answers how many it turned away). */
export interface LogSink {
  make(): Promise<void>;
  put(events: LogEvent[]): Promise<number>;
}

/** What CloudWatch takes in one call: events, bytes (each event counts 26 more), and a day at most between the first and the last. */
const MAX_EVENTS = 5000;
const MAX_BYTES = 900_000;
const MAX_SPAN = 23 * 3600_000;
/** CloudWatch takes no line older than 14 days. */
const MAX_AGE = 13 * 86400_000;
const DAY = 86400_000;

export interface CloudLogOptions {
  /** Seconds between two writes. */
  every: number;
  /** Lines kept while the sink does not answer; past them the new ones are dropped. */
  keep: number;
  /** Bytes taken a day (UTC) at most; past them the day's lines are dropped. */
  perDay: number;
  now?: () => number;
}

/**
 * Lines kept and written in batches (CloudWatch Logs: `cloudWatch` below), every `every`
 * seconds, in the order they came. While the sink does not answer they wait, up to `keep`;
 * past them, or past the day's bytes, new ones are dropped and counted. A stream that went
 * missing is made again; a batch CloudWatch will never take is dropped, never tried for good.
 */
export class CloudLog {
  private queue: LogEvent[] = [];
  private made = false;
  private busy: Promise<void> | null = null;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly now: () => number;
  private told = 0;
  private last = 0;
  private day = 0;
  private today = 0;
  /** Lines written, dropped (no room, past the day's bytes, too old, turned away), and the writes that failed, since the server started. */
  written = 0;
  dropped = 0;
  failures = 0;

  constructor(
    private readonly sink: LogSink,
    private readonly opts: CloudLogOptions,
  ) {
    this.now = opts.now ?? Date.now;
    this.timer = setInterval(() => void this.flush(), opts.every * 1000);
    this.timer.unref?.();
  }

  push(line: object): void {
    const message = JSON.stringify(line);
    const now = this.now();
    const day = Math.floor(now / DAY);
    if (day !== this.day) [this.day, this.today] = [day, 0];
    const bytes = Buffer.byteLength(message) + 26;
    if (this.queue.length >= this.opts.keep || this.today + bytes > this.opts.perDay) {
      this.dropped++;
      return;
    }
    this.today += bytes;
    // CloudWatch takes a batch only in order: a clock set back does not undo it
    this.last = Math.max(this.last, now);
    this.queue.push({ timestamp: this.last, message });
  }

  get waiting(): number {
    return this.queue.length;
  }

  /** Writes what waits; one write at a time. */
  flush(): Promise<void> {
    this.busy ??= this.write().finally(() => (this.busy = null));
    return this.busy;
  }

  /** The last lines written, and no more batches (the server stops). */
  async close(): Promise<void> {
    clearInterval(this.timer);
    await this.busy;
    await this.flush();
  }

  private async write(): Promise<void> {
    let n = 0;
    try {
      // what CloudWatch would no longer take
      const old = this.now() - MAX_AGE;
      let stale = 0;
      while (stale < this.queue.length && this.queue[stale]!.timestamp < old) stale++;
      if (stale) {
        this.queue.splice(0, stale);
        this.dropped += stale;
      }
      if (!this.queue.length) return;
      if (!this.made) {
        await this.sink.make();
        this.made = true;
      }
      while (this.queue.length) {
        const first = this.queue[0]!.timestamp;
        let bytes = 0;
        n = 0;
        while (n < this.queue.length && n < MAX_EVENTS && this.queue[n]!.timestamp - first < MAX_SPAN) {
          const b = Buffer.byteLength(this.queue[n]!.message) + 26;
          if (n > 0 && bytes + b > MAX_BYTES) break;
          bytes += b;
          n++;
        }
        const refused = await this.sink.put(this.queue.slice(0, n));
        this.queue.splice(0, n);
        this.written += n - refused;
        this.dropped += refused;
      }
    } catch (err) {
      this.failures++;
      const name = (err as { name?: string }).name;
      if (name === 'ResourceNotFoundException') this.made = false;
      // a batch it will never take (too long, too old): dropped, so the lines after it still go
      if (name === 'InvalidParameterException' && n > 0) {
        this.queue.splice(0, n);
        this.dropped += n;
      }
      // once a minute at most in the server's own log
      if (this.now() - this.told > 60_000) {
        this.told = this.now();
        console.error(`[diag] the log was not written (${this.queue.length} lines wait): ${(err as Error).message}`);
      }
    }
  }
}

/** A stream of CloudWatch Logs in `group`, named `stream`, made when the first line comes. */
export function cloudWatch(group: string, stream: string, region: string): LogSink {
  // a write that hangs must not hold the ones after it for good
  const client = new CloudWatchLogsClient({ region, maxAttempts: 3, requestHandler: { connectionTimeout: 3000, requestTimeout: 10_000 } });
  return {
    async make() {
      try {
        await client.send(new CreateLogStreamCommand({ logGroupName: group, logStreamName: stream }));
      } catch (err) {
        if ((err as { name?: string }).name !== 'ResourceAlreadyExistsException') throw err;
      }
    },
    async put(events) {
      const r = (await client.send(new PutLogEventsCommand({ logGroupName: group, logStreamName: stream, logEvents: events }))).rejectedLogEventsInfo;
      if (!r) return 0;
      // the lines before an index (it is not one of them) were too old or had expired, those from one (it is) too new
      const before = Math.max(r.tooOldLogEventEndIndex ?? 0, r.expiredLogEventEndIndex ?? 0);
      const after = r.tooNewLogEventStartIndex !== undefined ? events.length - r.tooNewLogEventStartIndex : 0;
      return Math.min(events.length, before + after);
    },
  };
}
