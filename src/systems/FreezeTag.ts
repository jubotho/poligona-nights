import { M, dist } from '../core/math';
import { FREEZE_TAG, FROST } from '../data/frost';
import { TEXT } from '../data/text';
import { aloft } from '../entities/parachute';
import type { Game } from '../Game';
import type { Slot } from '../game/Slot';

/** A round of freeze tag: who is in it, on which team (1, 2), who is held frozen, when it ends. */
interface Round {
  teams: Map<number, number>;
  held: Set<number>;
  ends: number;
}

/**
 * Гоненица на замръзване (docs/tasks/frost.md, stage 5): the world's, since it is played by
 * several players. A player who plays with ice starts a round with all who do near them;
 * they are split into two teams (`g.rng`). Frozen by the other team, a player stays frozen
 * until a teammate touches them; a team all frozen loses. Each player's team is on their
 * slot (`tagTeam`, told in their row and to themselves with the score: `Me.tag`).
 */
export class FreezeTag {
  round: Round | null = null;

  constructor(private readonly g: Game) {}

  /** A hit of the other team froze them: held until a teammate touches them. */
  hold(id: number): void {
    if (this.round?.teams.has(id)) this.round.held.add(id);
  }

  /** Their team in the round on (0: none). */
  team(id: number): number {
    return this.round?.teams.get(id) ?? 0;
  }

  /** Held frozen in the round, waiting for a teammate. */
  held(id: number): boolean {
    return !!this.round?.held.has(id);
  }

  /** The score: [team, seconds left, team 1 free / all, team 2 free / all] for one in the round; null otherwise. */
  score(id: number): [number, number, number, number, number, number] | null {
    const r = this.round;
    const team = this.team(id);
    if (!r || !team) return null;
    const n = [0, 0, 0, 0];
    for (const [who, t] of r.teams) {
      n[(t - 1) * 2 + 1]!++;
      if (!r.held.has(who)) n[(t - 1) * 2]!++;
    }
    return [team, Math.max(0, Math.round(r.ends - this.g.time)), n[0]!, n[1]!, n[2]!, n[3]!];
  }

  /** `by` starts a round with everyone who plays with ice near them. */
  start(by: Slot): boolean {
    const g = this.g;
    if (this.round) {
      by.messages.notify(TEXT.frost.tag.busy, '#ffb37a');
      return false;
    }
    if (!by.icePlay) return false;
    // on foot in the street, in the action (the one starting it may be on the pause screen, where the button is)
    const near = g.slots.filter((o) => o.icePlay && (o === by ? o.state !== 'menu' : o.state === 'playing' && !o.halted) && !o.player.dead && !o.player.vehicle && o.player.indoor === '' && dist(o.player.x, o.player.y, by.player.x, by.player.y) < FREEZE_TAG.reach * M);
    if (near.length < FREEZE_TAG.min) {
      by.messages.notify(TEXT.frost.tag.few, '#ffb37a');
      return false;
    }
    // shuffled with the world's seed, then dealt out in turn
    const order = [...near];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(g.rng.next() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const teams = new Map<number, number>();
    order.forEach((o, i) => teams.set(o.id, 1 + (i % 2)));
    this.round = { teams, held: new Set(), ends: g.time + FREEZE_TAG.lasts };
    for (const o of order) {
      o.tagTeam = teams.get(o.id)!;
      o.messages.showBanner(TEXT.frost.tag.title, TEXT.frost.tag.start(TEXT.frost.tag.teams[o.tagTeam - 1]!), '#9fdcff');
      o.player.frost.frozen = 0;
      o.player.frost.cold = 0;
      o.eating.fairPlay();
    }
    return true;
  }

  /** Where the world is stepped: the frozen stay frozen, a teammate's touch frees them, a team all frozen loses. */
  update(): void {
    const r = this.round;
    if (!r) return;
    const g = this.g;
    for (const id of [...r.teams.keys()]) {
      const o = g.slot(id);
      if (!o || o.state === 'menu' || !o.icePlay) {
        r.teams.delete(id);
        r.held.delete(id);
        if (o) o.tagTeam = 0;
      }
    }
    for (const [id, team] of r.teams) {
      const f = g.slot(id)!.player.frost;
      // knocked out or arrested: let go (they come back warm)
      if (g.slot(id)!.player.dead) r.held.delete(id);
      if (!r.held.has(id)) continue;
      // held: the ice does not melt and cannot be broken
      f.frozen = Math.max(f.frozen, 1);
      const me = g.slot(id)!.player;
      for (const [mate, t] of r.teams) {
        if (t !== team || mate === id || r.held.has(mate)) continue;
        const p = g.slot(mate)!.player;
        if (p.vehicle || p.dead || aloft(p) || g.slot(mate)!.halted || p.indoor !== me.indoor || p.level !== me.level || dist(p.x, p.y, me.x, me.y) > FREEZE_TAG.touch * M) continue;
        r.held.delete(id);
        f.frozen = 0;
        f.cold = FROST.leftCold;
        f.immune = FROST.immune;
        g.slot(mate)!.tally.add('tag.freed');
        g.slot(mate)!.messages.notify(TEXT.frost.tag.freed(g.slot(id)!.name), '#9fdcff');
        break;
      }
    }
    const free = [0, 0, 0];
    const all = [0, 0, 0];
    for (const [id, t] of r.teams) {
      all[t]!++;
      if (!r.held.has(id)) free[t]!++;
    }
    const lost = all[1]! > 0 && free[1] === 0 ? 1 : all[2]! > 0 && free[2] === 0 ? 2 : 0;
    if (lost || g.time >= r.ends || all[1] === 0 || all[2] === 0) this.end(lost ? 3 - lost : 0);
  }

  /** The round is over: `won` the winning team (0: nobody). */
  private end(won: number): void {
    const r = this.round!;
    this.round = null;
    for (const [id, t] of r.teams) {
      const o = this.g.slot(id);
      if (!o) continue;
      o.tagTeam = 0;
      if (r.held.has(id)) {
        o.player.frost.frozen = 0;
        o.player.frost.immune = FROST.immune;
      }
      o.tally.add('tag.played');
      if (won === t) o.tally.add('tag.won');
      o.messages.showBanner(TEXT.frost.tag.title, won ? (won === t ? TEXT.frost.tag.won : TEXT.frost.tag.lost) : TEXT.frost.tag.draw, '#9fdcff');
    }
  }

  reset(): void {
    if (this.round) for (const id of this.round.teams.keys()) {
      const o = this.g.slot(id);
      if (o) o.tagTeam = 0;
    }
    this.round = null;
  }
}
