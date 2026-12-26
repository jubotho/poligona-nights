/**
 * What the daily paper has cost, kept on the disk: by month, by issue, and how many times
 * each issue was tried. A request is counted as the most it may cost before it is sent and
 * as what it did cost once it is answered, so one that dies half-way, or a program that is
 * killed, stays counted. Nothing is sent that could go over either limit.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export interface Limits {
  /** Dollars one issue may cost, all its tries together, and one month. */
  issue: number;
  month: number;
  tries: number;
}
interface Book {
  months: Record<string, number>;
  issues: Record<string, { spent: number; tries: number }>;
}

export class Ledger {
  private readonly book: Book;

  constructor(private readonly file: string, private readonly limits: Limits, private readonly date: string, private readonly month: string) {
    const kept = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<Book>) : {};
    this.book = { months: kept.months ?? {}, issues: kept.issues ?? {} };
    this.book.issues[date] ??= { spent: 0, tries: 0 };
  }

  get spent(): number {
    return this.book.issues[this.date]!.spent;
  }
  get spentInMonth(): number {
    return this.book.months[this.month] ?? 0;
  }
  get mayTry(): boolean {
    return this.book.issues[this.date]!.tries < this.limits.tries;
  }

  tried(): void {
    this.book.issues[this.date]!.tries++;
    this.keep();
  }

  /** Before a request: `worst` is the most it may cost. Call what it gives with the cost, once it is known. */
  reserve(worst: number): (cost: number) => void {
    if (this.spent + worst > this.limits.issue) throw new Error(`stopped at $${this.spent.toFixed(2)}: this issue may cost $${this.limits.issue} at most`);
    if (this.spentInMonth + worst > this.limits.month) throw new Error(`stopped: $${this.spentInMonth.toFixed(2)} of this month's $${this.limits.month} are spent`);
    this.add(worst);
    return (cost) => this.add(cost - worst);
  }

  private add(d: number): void {
    this.book.issues[this.date]!.spent += d;
    this.book.months[this.month] = this.spentInMonth + d;
    this.keep();
  }

  private keep(): void {
    writeFileSync(`${this.file}.new`, JSON.stringify(this.book, null, 1));
    renameSync(`${this.file}.new`, this.file);
  }
}
