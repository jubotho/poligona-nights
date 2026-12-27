import { PLAYING } from '../data/doing';
import type { Doing } from '../data/doing';
import { HINTS, HINT_LEVELS, KEY_HINTS, TIPS } from '../data/hints';
import type { HintLevel, KeyHintDef, TipDef } from '../data/hints';
import { doing, has, shows } from './Doing';
import type { Slot } from './Slot';

/** What the browser keeps of them: the level the player chose, how often each `how` was told, the next fact of the round. */
const KEY = 'poligona.hints';

interface Kept {
  level: HintLevel | '';
  told: Record<string, number>;
  next: number;
}

/** Where they are kept between visits: the browser's storage, or nowhere (a test, private mode). */
export interface HintStore {
  read(): string | null;
  write(text: string): void;
}

const BROWSER: HintStore = {
  read: () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null; // private mode, no storage (tests)
    }
  },
  write: (text) => {
    try {
      localStorage.setItem(KEY, text);
    } catch {
      /* private mode */
    }
  },
};

/**
 * What this player is shown of what the game can do (`src/data/hints.ts`): the list of
 * keys for what they are doing (a computer), and a tip at a time: how to do what can be
 * done here, now and then a "did you know". The view only: it reads the player, changes
 * nothing of the game, and is stepped once a drawn frame of the page's own player
 * (`PlayerControls.frame`), never by the game server. What it remembers (the level chosen,
 * what was told) is the browser's, not the save's. Drawn by `render/hud/HintsHud.ts`.
 */
export class Hints {
  /** The tip on screen, how long it has been there (s), and its words for this device. */
  tip: TipDef | null = null;
  tipAge = 0;

  /** The level the player chose; '': not yet (by how long they have played). */
  private chosen: HintLevel | '' = '';
  private told: Record<string, number> = {};
  private next = 0;
  private loaded = false;
  /** What they are doing, and for how long (s). */
  private mode: Doing = 'none';
  private settled = 0;
  /** Seconds played here, and when (of them) each `how` was last told. */
  private played = 0;
  private toldAt = new Map<string, number>();
  /** Seconds of play since the last tip went, and since the last fact came. */
  private sinceTip = HINTS.tips.gap - 4;
  private sinceFact: number = HINTS.tips.every - HINTS.tips.first;
  private readonly rows: KeyHintDef[] = [];
  /** The fact the menus show, and the stretch of time it was picked for. */
  private menuFact: TipDef | null = null;
  private menuAt = -1;

  constructor(
    private readonly s: Slot,
    private readonly store: HintStore = BROWSER,
  ) {}

  /** How much is shown: what the player chose, else every key while they are new and the main ones after. */
  get level(): HintLevel {
    this.load();
    return this.chosen || ((this.s.stats.n.time ?? 0) < HINTS.newFor ? 'all' : 'main');
  }

  /** On to the next level (all, the main ones, none), remembered. A phone has no list of keys: all or none. */
  step(): HintLevel {
    if (this.s.input.touch) this.chosen = this.level === 'off' ? 'all' : 'off';
    else this.chosen = HINT_LEVELS[(HINT_LEVELS.indexOf(this.level) + 1) % HINT_LEVELS.length]!;
    if (this.chosen === 'off') this.tip = null;
    this.save();
    return this.chosen;
  }

  /** A tip's words on this device ('': it has none here). */
  words(t: TipDef): string {
    return this.s.input.touch && t.touch !== undefined ? t.touch : t.text;
  }

  /** The rows of the list of keys for what the player is doing now (none while not playing, or switched off). */
  keys(): readonly KeyHintDef[] {
    const rows = this.rows;
    rows.length = 0;
    const level = this.level;
    const mode = doing(this.s);
    if (level === 'off' || !PLAYING.includes(mode)) return rows;
    for (const k of KEY_HINTS) if ((level === 'all' || k.main) && shows(this.s, mode, k)) rows.push(k);
    return rows;
  }

  /** The "did you know" of the title and pause screens at `t` (the page's seconds): a new one every `menuEvery`. */
  fact(t: number): TipDef | null {
    const at = Math.floor(t / HINTS.menuEvery);
    if (at === this.menuAt) return this.menuFact;
    this.load();
    this.menuAt = at;
    const facts = TIPS.filter((f) => f.kind === 'fact' && this.words(f) !== '' && shows(this.s, 'none', { needs: f.needs, unless: f.unless }));
    this.menuFact = facts.length ? facts[(this.next + at) % facts.length]! : null;
    return this.menuFact;
  }

  /** Once a drawn frame, `dt` real seconds: the tip on screen grows old, and the next one is picked when its moment comes. */
  frame(dt: number): void {
    this.load();
    const s = this.s;
    const T = HINTS.tips;
    const mode = doing(s);
    if (mode !== this.mode) {
      this.mode = mode;
      this.settled = 0;
    }
    // on the map, in a photo, talking, in the menus: time stands still for them
    if (!PLAYING.includes(mode)) return;
    this.settled += dt;
    this.played += dt;
    const tip = this.tip;
    if (tip) {
      // what it spoke of is done, or no longer there: it goes at once (as far faded as it had come in)
      const past = this.done(tip) || !shows(s, mode, tip);
      if (past && this.tipAge < T.stay - T.fade) this.tipAge = T.stay - Math.min(T.fade, this.tipAge);
      // a banner or a message has the player's eyes: it waits, and is read after
      if (!past && this.busy()) return;
      this.tipAge += dt;
      if (this.tipAge >= T.stay) {
        this.tip = null;
        this.sinceTip = 0;
      }
      return;
    }
    this.sinceTip += dt;
    this.sinceFact += dt;
    if (this.level === 'off' || this.settled < T.settle || this.busy()) return;
    const waited = this.sinceTip >= T.gap;
    if (waited && this.sinceFact >= T.every && this.tellFact(mode)) return;
    for (const t of TIPS) {
      if (t.kind !== 'how' || !(waited || t.urgent) || !this.fits(t, mode)) continue;
      // one that can be seen done is told again later, until it is; the others once
      if ((this.told[t.id] ?? 0) >= (t.until ? T.times : 1)) continue;
      if (this.played - (this.toldAt.get(t.id) ?? -Infinity) < T.again) continue;
      this.told[t.id] = (this.told[t.id] ?? 0) + 1;
      this.toldAt.set(t.id, this.played);
      this.show(t);
      return;
    }
  }

  /** The next fact of the round that fits now; false when none does. */
  private tellFact(mode: Doing): boolean {
    for (const w of HINTS.tips.calm) if (has(this.s, w)) return false;
    for (let i = 0; i < TIPS.length; i++) {
      const at = (this.next + i) % TIPS.length;
      const t = TIPS[at]!;
      if (t.kind !== 'fact' || !this.fits(t, mode)) continue;
      this.next = at + 1;
      this.sinceFact = 0;
      this.show(t);
      return true;
    }
    return false;
  }

  private show(t: TipDef): void {
    this.tip = t;
    this.tipAge = 0;
    this.save();
  }

  /** It has words on this device, its moment is now, and the player has not done it yet. */
  private fits(t: TipDef, mode: Doing): boolean {
    return this.words(t) !== '' && shows(this.s, mode, t) && !this.done(t);
  }

  /** The player has done what it tells of (`until`). */
  private done(t: TipDef): boolean {
    const u = t.until;
    if (!u) return false;
    const st = this.s.stats;
    return (!!u.n && (st.n[u.n] ?? 0) > 0) || (!!u.best && (st.best[u.best] ?? 0) > 0) || (!!u.seen && (st.seen[u.seen]?.length ?? 0) > 0);
  }

  /** Something else has the player's eyes: a banner, a message, coming round; on a phone a short notice too, which comes where its tip hangs. */
  busy(): boolean {
    const s = this.s;
    if (s.messages.banner || s.messages.pager || s.life.downKind) return true;
    if (!s.input.touch) return false;
    for (const t of s.messages.toasts) if (s.g.uiTime - t.born < HINTS.tips.notice) return true;
    return false;
  }

  private load(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const k = JSON.parse(this.store.read() ?? 'null') as Partial<Kept> | null;
      if (!k || typeof k !== 'object') return;
      if ((HINT_LEVELS as readonly unknown[]).includes(k.level)) this.chosen = k.level as HintLevel;
      if (k.told && typeof k.told === 'object') for (const [id, n] of Object.entries(k.told)) if (typeof n === 'number') this.told[id] = n;
      if (typeof k.next === 'number' && k.next >= 0) this.next = Math.floor(k.next) % TIPS.length;
    } catch {
      /* not ours, or broken: start afresh */
    }
  }

  private save(): void {
    const kept: Kept = { level: this.chosen, told: this.told, next: this.next };
    this.store.write(JSON.stringify(kept));
  }
}
