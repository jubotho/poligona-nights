/**
 * How Google's city keeps within the memory its tiles may hold (`GOOGLE_3D.memory`, more
 * on a device that says it has more: `tileMemory`).
 *
 * The quality step (src/data/quality.ts) says how sharp the city should be, but how many
 * tiles that takes depends on where the player stands and where they look. Two things go
 * wrong when it takes more than the memory holds, and each is watched:
 *
 * - The tiles in view fill it (`fill`): an open field to the horizon. The tile library then
 *   throws each tile away as soon as it has loaded and asks for it again on the next frame.
 * - The tiles all round do not fit (`reloads`): turning on the spot, the memory lets go of
 *   the tiles behind, the oldest, which are the very ones the view comes round to next, so
 *   every turn asks for them all again.
 *
 * Either way it is hundreds of requests a second, answered at once from the browser's
 * cache, and a city that is never sharp for long. So the city is drawn coarser while either
 * goes on, in levels of `level` each, and a level sharper again once neither has for `wait`
 * seconds. A level sharper that was soon undone is remembered: the next try at it waits
 * twice as long, until one holds (the player stopped turning). Pure: what was measured in,
 * a factor out.
 */
/** The tile library's loading states (its constants.js) of a tile on its way in: downloading, then parsing. */
export const TILE_LOADING = 2;
export const TILE_PARSING = 3;
/** …and of one that did not come. */
export const TILE_FAILED = -1;

/** What the tiles may hold: the library's cache keeps between `min` and `max`, by count and by bytes. */
export interface TileMemory {
  minTiles: number;
  maxTiles: number;
  minBytes: number;
  maxBytes: number;
}

export interface TileMemoryCfg extends TileMemory {
  /** More bytes for a device that says it has at least `gb` GB of memory. */
  device?: readonly { gb: number; minBytes: number; maxBytes: number }[];
}

/**
 * What the tiles may hold on a device that says it has `deviceGb` GB of memory (null: it
 * does not say): the bytes of the largest `gb` it reaches, else the plain ones.
 */
export function tileMemory(cfg: TileMemoryCfg, deviceGb: number | null): TileMemory {
  let more: { gb: number; minBytes: number; maxBytes: number } | undefined;
  for (const d of cfg.device ?? []) if (deviceGb !== null && deviceGb >= d.gb && (!more || d.gb > more.gb)) more = d;
  return { minTiles: cfg.minTiles, maxTiles: cfg.maxTiles, minBytes: more?.minBytes ?? cfg.minBytes, maxBytes: more?.maxBytes ?? cfg.maxBytes };
}

export interface TileBudgetCfg {
  /** Part of the memory the tiles in use may fill before the city is drawn coarser. */
  over: number;
  /** Under this part, with no reloads, for `wait` seconds: a level sharper. */
  under: number;
  /** One level coarser multiplies the screen-space error by this. */
  level: number;
  /** Levels a step coarser goes (twice as many when the memory is `full` already). */
  coarser: number;
  /** Seconds calm before a level sharper; see `relapse`. */
  wait: number;
  /**
   * A level sharper undone within `relapse` seconds is marked: a step to it or sharper then
   * waits twice as long each time, up to `waitMost`, until one holds `relapse` seconds.
   */
  relapse: number;
  waitMost: number;
  /** The coarsest it goes, as a factor of the quality step's error. */
  most: number;
  /** Seconds after a step before the next step coarser for a full memory: the tiles in use change only once the view has been drawn. */
  settle: number;
  /**
   * At least this full the memory is spent already and tiles are thrown away as they load:
   * how much more the view would need cannot be told, so the step is twice as far, at once.
   */
  full: number;
  /**
   * Tiles a second asked for again soon after the memory let them go, over `churnSeconds`
   * since the last step, that make the city coarser (a quarter of it still holds off a level sharper).
   */
  churn: number;
  churnSeconds: number;
}

export class TileBudget {
  /** How many levels coarser than the quality step the city is drawn (0: as the step says). */
  private steps = 0;
  /** The coarsest it goes, in levels. */
  private readonly top: number;
  private calm = 0;
  private since = Infinity;
  /** Seconds since the last level sharper (Infinity: none since the last step coarser). */
  private sinceSharper = Infinity;
  /** The coarsest level a step sharper was undone at (-1: none). */
  private relapsed = -1;
  private wait: number;
  /** The reloads of each check since the last step, as far back as `churnSeconds`. */
  private window: { dt: number; n: number }[] = [];

  constructor(private readonly cfg: TileBudgetCfg) {
    this.wait = cfg.wait;
    this.top = Math.floor(Math.log(cfg.most) / Math.log(cfg.level) + 1e-9);
  }

  /** How much coarser than the quality step the city is drawn now (1: as the step says). */
  get factor(): number {
    return this.cfg.level ** this.steps;
  }

  /** Tiles a second asked for again since the last step (over `churnSeconds` at most). */
  get churn(): number {
    let dt = 0,
      n = 0;
    for (const w of this.window) (dt += w.dt), (n += w.n);
    return dt > 0 ? n / dt : 0;
  }

  /**
   * `fill` is the part of the memory the tiles in use take now (1: all of it), `reloads` the
   * tiles asked for again since the last time, `dt` seconds ago. Returns true when the factor changed.
   */
  update(fill: number, reloads: number, dt: number): boolean {
    const c = this.cfg;
    this.since += dt;
    this.sinceSharper += dt;
    // a level sharper as sharp as one undone before held: whatever undid it is over
    if (this.steps <= this.relapsed && this.sinceSharper >= c.relapse && this.sinceSharper - dt < c.relapse) {
      this.relapsed = -1;
      this.wait = c.wait;
    }
    this.window.push({ dt, n: reloads });
    let span = 0;
    for (const w of this.window) span += w.dt;
    while (this.window.length > 1 && span - this.window[0]!.dt >= c.churnSeconds) span -= this.window.shift()!.dt;
    const churn = this.churn;
    const full = fill > c.over;
    // churn is judged over a whole window after a step: right after one the view still comes round to what it let go
    const churning = span >= c.churnSeconds && churn > c.churn;
    if (full || churning) {
      this.calm = 0;
      const spent = fill >= c.full;
      if (this.steps >= this.top || (full && !spent && this.since < c.settle)) return false;
      // a level sharper undone this soon: wait longer before trying it again
      if (this.sinceSharper < c.relapse) {
        this.relapsed = Math.max(this.relapsed, this.steps);
        this.wait = Math.min(c.waitMost, this.wait * 2);
      }
      this.sinceSharper = Infinity;
      this.step(Math.min(this.top, this.steps + (spent ? 2 : 1) * c.coarser));
      return true;
    }
    if (fill >= c.under || churn > c.churn / 4 || this.steps <= 0) {
      this.calm = 0;
      return false;
    }
    this.calm += dt;
    if (this.calm < (this.steps - 1 <= this.relapsed ? this.wait : c.wait)) return false;
    this.sinceSharper = 0;
    this.step(this.steps - 1);
    return true;
  }

  private step(steps: number): void {
    this.steps = steps;
    this.calm = 0;
    this.since = 0;
    this.window = [];
  }
}
