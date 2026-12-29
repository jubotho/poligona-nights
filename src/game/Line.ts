import { M, clamp01, dist, smoothstep } from '../core/math';
import { BOOTH, LINE, LINE_LOOK } from '../data/booths';
import type { DialogChoice, DialogTree } from '../data/dialogs';
import { TEXT } from '../data/text';
import type { Booth } from '../entities/Entity';
import type { Slot } from './Slot';

/** The line's card, as a conversation. */
export const LINE_CARD = 'booth_line';

/** A jump under way: the booths it is between and the seconds since it was dialled. */
export interface LineJump {
  from: string;
  to: string;
  t: number;
}

/**
 * What of a jump is to be seen and heard now: the line's own clock as this page shows it (it runs
 * on between the server's words), then either coming out at the other booth or the line dropped.
 */
export interface LineShow {
  from: string;
  to: string;
  /** Seconds since the line began to dial. */
  t: number;
  /** Seconds since the player came out at the other booth (-1: not yet). */
  out: number;
  /** Seconds since the line was hung up (-1: it was not). */
  drop: number;
  /** The line's own seconds as last told (`jump.t`): the clock is put right only by a new word. */
  heard: number;
}

/** How far the look's clock may run ahead of the line's as last told, and how far behind it may fall before it is put there (s). */
const LOOK_SLACK = 0.3;

/** How much of each part of the jump's look there is now (0..1 each), by `LINE_LOOK`. */
export interface LineLevels {
  /** The green letters that fall over the picture. */
  rain: number;
  /** The player taken apart into letters: 1 is nothing left of them. */
  apart: number;
  /** The flight over the streets fills the screen, and how far along it is. */
  flying: boolean;
  along: number;
  /** The white of coming out. */
  flash: number;
}

export function lineLevels(s: LineShow): LineLevels {
  const L = LINE_LOOK;
  if (s.out >= 0) {
    const k = clamp01(s.out / L.out);
    return { rain: 1 - k, apart: 1 - smoothstep(clamp01(k / 0.7)), flying: false, along: 1, flash: clamp01(1 - s.out / (L.out * 0.3)) };
  }
  const live = s.drop >= 0 ? 1 - clamp01(s.drop / L.drop) : 1;
  const flying = s.t >= L.flight && s.drop < 0;
  return {
    rain: smoothstep(clamp01(s.t / L.rain)) * live,
    apart: smoothstep(clamp01((s.t - L.apart[0]) / (L.apart[1] - L.apart[0]))) * live,
    flying,
    along: flying ? smoothstep(clamp01((s.t - L.flight) / (LINE.seconds - L.flight))) : 0,
    flash: 0,
  };
}

/** A booth on the line's card that can be gone to now, and which answer goes to it. */
export interface LineRow {
  booth: Booth;
  /** Its place among the card's answers. */
  i: number;
}

/**
 * THE LINE — one player's travel between the phone booths that are their own (data/booths.ts,
 * `LINE`). At such a booth the interact key opens the line's card: a row for each other booth
 * of theirs, picked there (or on the map drawn over it), and one for the booth's own missions,
 * the first when it rings. The line then dials
 * for `LINE.seconds` while the player stands at the phone: stepping away, getting into a car, a
 * mission begun (`busy`), ice or an arrest hangs up, and nothing is paid. When the time is up the fare is
 * taken and they stand in front of the other booth. On foot only: their car stays where it is.
 *
 * The card is a conversation made while the game runs, so it works in the shared world and by
 * touch as any other; while the line dials, the prompt says so, and the interact key hangs up.
 */
export class Line {
  jump: LineJump | null = null;
  /** What of the jump is to be seen and heard now (`present`); nothing of it changes the simulation. */
  look: LineShow | null = null;
  /** The booth the card was opened at. */
  private at: Booth | null = null;
  /** That booth was asked for its missions on the card: it is answered once the card is shut. */
  private missions = false;
  private readonly tree: DialogTree = { id: LINE_CARD, start: 'open', nodes: {} };
  /** Whether the fare could be paid when the card was laid out. */
  private laid = false;
  /** The booths that were their own when last counted (null: not looked yet), to tell them of a new one. */
  private mine: Set<string> | null = null;
  /** The missions done and the booths there were at that count: it is made again only when either changes. */
  private counted = '';

  constructor(private readonly s: Slot) {}

  reset(): void {
    this.jump = null;
    this.look = null;
    this.at = null;
    this.missions = false;
    this.mine = null;
    this.counted = '';
  }

  /** A booth that became their own since the last step is told, and that the line is open once there are two. */
  private tellNew(): void {
    const s = this.s;
    const count = `${s.quests.completed.size}/${s.g.booths.length}`;
    if (count === this.counted) return;
    this.counted = count;
    const now = s.g.booths.filter((b) => s.quests.owns(b.id));
    const before = this.mine;
    if (before && now.length > before.size) {
      for (const b of now) if (!before.has(b.id)) s.messages.notify(TEXT.line.yours(b.name), BOOTH.green);
      if (now.length > 1) s.messages.notify(TEXT.line.opened(LINE.fare), BOOTH.green);
    }
    if (!before || now.length !== before.size) this.mine = new Set(now.map((b) => b.id));
  }

  private booth(id: string): Booth | undefined {
    return this.s.g.booths.find((b) => b.id === id);
  }

  /** The other booths of this player's own, in the world's order: where the line goes from `here`. */
  ends(here: Booth): Booth[] {
    const q = this.s.quests;
    return this.s.g.booths.filter((b) => b.id !== here.id && q.owns(b.id));
  }

  /** At this booth the interact key is the line's card: it is theirs, and another of theirs is there to go to. */
  here(b: Booth): boolean {
    return this.s.quests.owns(b.id) && this.ends(b).length > 0;
  }

  /**
   * Busy: a mission is being played. One that gives way (a mission of the daily paper, which
   * starts by itself and is always there to go back to) does not hold the line.
   */
  get busy(): boolean {
    const q = this.s.quests.active;
    return !!q && !q.def.yields;
  }

  /** The line's card is what this player is looking at. */
  get open(): boolean {
    return this.s.dialog.tree?.id === LINE_CARD;
  }

  /** The interact key at a booth of the line: its card. */
  show(b: Booth): void {
    const d = this.s.dialog;
    if (d.active || this.jump) return;
    this.at = b;
    this.missions = false;
    this.lay();
    d.add(this.tree);
    d.start(LINE_CARD);
  }

  /**
   * The card as things stand. Every row keeps its place, so a press that comes late over the
   * network never means another booth: one that cannot be paid for is there, greyed, and does nothing.
   */
  private lay(): void {
    const s = this.s;
    const b = this.at;
    if (!b) return;
    const T = TEXT.line;
    const can = s.player.cash >= LINE.fare;
    this.laid = can;
    const km = (e: Booth): string => (dist(e.x, e.y, b.x, b.y) / M / 1000).toFixed(1).replace('.', ',');
    const rows: DialogChoice[] = this.ends(b).map((e) =>
      can
        ? { label: T.to(e.name, km(e), LINE.fare), tone: 'accept', effects: [{ do: 'lineDial', to: e.id }] }
        : { label: T.poor(e.name, LINE.fare), tone: 'decline', next: 'open' },
    );
    // the booth's own phone: first when it rings (the mission that waits, by name), after the booths when it does not
    const ringing = s.interaction.rings.has(b.id) ? s.quests.nextStoryQuest() : null;
    if (ringing) rows.unshift({ label: T.rings(ringing.title), tone: 'accept', effects: [{ do: 'lineMissions' }] });
    else if (s.quests.offers(b.id).length) rows.push({ label: T.missions, tone: 'ask', effects: [{ do: 'lineMissions' }] });
    rows.push({ label: T.close, tone: 'decline' });
    this.tree.nodes.open = {
      speaker: '',
      text: T.card(LINE.fare, LINE.seconds),
      still: true,
      card: { title: T.title, kind: TEXT.map.booth(b.name), from: '', picture: 'booth', color: BOOTH.green },
      choices: rows,
    };
  }

  /**
   * The booths on the card this player is looking at, with the answer that goes to each: for
   * whatever draws them or takes a press on one (it reads the card as it was told, so it is the
   * same in a browser of the shared world).
   */
  rows(): LineRow[] {
    if (!this.open) return [];
    const out: LineRow[] = [];
    this.s.dialog.choices.forEach((c, i) => {
      const fx = c.effects?.[0];
      const booth = fx?.do === 'lineDial' ? this.booth(fx.to) : undefined;
      if (booth) out.push({ booth, i });
    });
    return out;
  }

  /** The verb `lineDial`: from the booth the player stands at to their booth `to`. True when the line dials. */
  dial(to: string): boolean {
    const s = this.s;
    const p = s.player;
    const from = this.near();
    const end = this.booth(to);
    if (this.jump || !from || !end || end === from || !s.quests.owns(from.id) || !s.quests.owns(end.id)) return false;
    if (p.dead || s.life.downKind || p.vehicle || p.indoor || p.frost.frozen > 0 || this.busy) return false;
    if (p.cash < LINE.fare) {
      s.messages.notify(TEXT.line.noCash(LINE.fare), '#ff4d5e');
      return false;
    }
    this.jump = { from: from.id, to: end.id, t: 0 };
    return true;
  }

  /** The verb `lineMissions`: the booth's phone, once the card is shut. */
  askMissions(): void {
    this.missions = true;
  }

  /** The interact key while the line dials. */
  hangUp(): void {
    if (this.jump) this.drop(TEXT.line.hungUp, '#9aa0b4');
  }

  /** The booth within the line's reach of the player. */
  private near(): Booth | null {
    const p = this.s.player;
    return this.s.g.booths.find((b) => dist(b.x, b.y, p.x, p.y) <= LINE.reach * M) ?? null;
  }

  private drop(why: string, color: string): void {
    this.jump = null;
    this.s.messages.notify(why, color);
    this.s.audio.click();
  }

  /**
   * Each step of a page that shows this player (alone, or a browser of the shared world, which is
   * told only `jump`): the look's clock. It runs by itself between the server's words, and a new
   * word puts it right when they differ by much (it never runs back); with the jump over it is
   * coming out, if the player is at the other booth, or the line dropped.
   */
  present(dt: number): void {
    const j = this.jump;
    let w = this.look;
    if (j) {
      if (!w || w.out >= 0 || w.drop >= 0 || w.from !== j.from || w.to !== j.to) {
        this.look = { from: j.from, to: j.to, t: j.t, out: -1, drop: -1, heard: j.t };
        return;
      }
      // on by itself; a new word of the line's own time holds it back or brings it up, never turns it back
      const was = w.t;
      w.t += dt;
      if (j.t !== w.heard) {
        w.heard = j.t;
        if (w.t > j.t + LOOK_SLACK) w.t = Math.max(was, j.t + LOOK_SLACK);
        else if (w.t < j.t - LOOK_SLACK) w.t = j.t;
      }
      return;
    }
    if (!w) return;
    if (w.out < 0 && w.drop < 0) {
      // out at the other booth, if that is the one they are nearer to now (a step or two from it counts)
      const to = this.booth(w.to),
        from = this.booth(w.from);
      const p = this.s.player;
      if (to && dist(to.x, to.y, p.x, p.y) < (from ? dist(from.x, from.y, p.x, p.y) : 30 * M)) {
        w.out = 0;
        this.s.audio.lineOut();
      } else w.drop = 0;
      return;
    }
    if (w.out >= 0) w.out += dt;
    else w.drop += dt;
    if (w.out > LINE_LOOK.out || w.drop > LINE_LOOK.drop) this.look = null;
  }

  /**
   * The player's body is not drawn now: taken apart, or in between, flickering more the further
   * that has gone (`time`: the view's own clock).
   */
  unseen(time: number): boolean {
    const w = this.look;
    if (!w) return false;
    const { apart, flying } = lineLevels(w);
    return flying || apart >= 1 || (apart > 0 && (time * 17) % 1 < apart);
  }

  /** Each step: the card keeps up with the money and with what happens to its player; the line dials, and the jump. */
  update(dt: number): void {
    const s = this.s;
    const p = s.player;
    const d = s.dialog;
    this.tellNew();
    if (d.tree === this.tree) {
      if (p.dead || s.life.downKind || !this.at || dist(this.at.x, this.at.y, p.x, p.y) > LINE.reach * M) d.end();
      else if (p.cash >= LINE.fare !== this.laid) {
        this.lay();
        d.refresh();
      }
    } else if (this.missions) {
      this.missions = false;
      if (!d.active && this.at) s.interaction.answer(this.at);
    }
    const j = this.jump;
    if (!j) return;
    const from = this.booth(j.from);
    const to = this.booth(j.to);
    if (!from || !to || p.dead || s.life.downKind || p.vehicle || p.indoor || p.frost.frozen > 0 || this.busy || dist(from.x, from.y, p.x, p.y) > LINE.reach * M) {
      this.drop(TEXT.line.dropped, '#ffc233');
      return;
    }
    j.t += dt;
    if (j.t < LINE.seconds) return;
    if (p.cash < LINE.fare) {
      this.drop(TEXT.line.noCash(LINE.fare), '#ff4d5e');
      return;
    }
    this.jump = null;
    s.addCash(-LINE.fare);
    // whoever was after them saw them last at this phone
    s.wanted.vanished();
    // out in front of the other booth, facing it
    const spot = s.g.world.pushOutOfBuildings(to.x + Math.cos(to.angle) * LINE.out * M, to.y + Math.sin(to.angle) * LINE.out * M, 0.6 * M);
    p.knockX = p.knockY = p.vx = p.vy = 0;
    p.place(spot.x, spot.y, to.angle + Math.PI);
    p.level = 0;
    p.lookYaw = to.angle + Math.PI;
    p.lookPitch = 0;
    s.messages.showBanner(TEXT.line.arrived, TEXT.map.booth(to.name), BOOTH.green, 3.5);
    s.session.save();
  }
}
