import { M, dist } from '../core/math';
import { ENCOUNTERS, JOB_TEMPLATES } from '../data/jobs';
import type { JobTemplate } from '../data/jobs';
import type { Npc } from '../entities/Npc';
import { letGoPerson, ownedBy } from '../entities/ownership';
import type { Slot } from './Slot';
import { JOB_ACCEPTED, jobOdds, makeJob } from '../systems/JobGenerator';
import type { Job } from '../systems/JobGenerator';
import type { Place, Places } from '../world/Places';

/** Someone on the street with a job for the player: plain data (the person is found by tag). */
interface Meeting {
  job: Job;
  /** Simulation time they appeared. */
  since: number;
  /** The player said yes: the job runs as a quest. */
  taken: boolean;
}

/**
 * Coming across people with a small job while you roam: now and then someone stands
 * a little way off, out of sight, with a mark over their head; walk up, talk, say yes
 * or no. The job is made up on the spot from `src/data/jobs.ts` (`makeJob`) and runs as
 * a quest. One at a time, nobody new during a quest, and they give up if you go away. Whoever
 * already waits as a mission of the paper starts still asks: it gives way to the job.
 */
export class Encounters {
  private meeting: Meeting | null = null;
  private wait: number = ENCOUNTERS.first;
  private serial = 0;

  constructor(private readonly s: Slot) {
    s.bus.on('DIALOG_ENDED', (e) => {
      const m = this.meeting;
      if (!m || m.taken || e.dialog !== m.job.offer.id) return;
      if (e.outcome === JOB_ACCEPTED) {
        m.taken = true;
        const n = this.giver();
        if (n) {
          // asked and answered: nothing more to offer
          n.hails = 0;
          n.talk = '';
        }
      } else this.part();
    });
    const ended = (e: { quest: string }): void => {
      if (this.meeting?.taken && e.quest === this.meeting.job.quest.id) this.part();
    };
    s.bus.on('QUEST_COMPLETED', ended);
    s.bus.on('QUEST_FAILED', ended);
  }

  private get places(): Places {
    return this.s.g.places;
  }

  /** The job of the person waiting for the player, if someone is. */
  get waiting(): Job | null {
    return this.meeting && !this.meeting.taken ? this.meeting.job : null;
  }

  /** A new game: nobody is waiting. */
  reset(): void {
    this.part();
    this.wait = ENCOUNTERS.first;
    this.serial = 0;
  }

  private giver(): Npc | null {
    const tag = this.meeting?.job.giver.tag;
    return tag ? (this.s.g.npcs.find((n) => n.alive && n.tag === tag && ownedBy(n, this.s)) ?? null) : null;
  }

  update(dt: number): void {
    const s = this.s;
    const m = this.meeting;
    if (m) {
      if (m.taken) {
        // the yes did not start it (another quest got there first): let them go
        if (s.quests.active?.def.id !== m.job.quest.id && !s.dialog.active) this.part();
        return;
      }
      const n = this.giver();
      const f = s.focus();
      if (s.dialog.tree?.id === m.job.offer.id) return; // listening to you
      if (!n || s.g.time - m.since > ENCOUNTERS.wait || dist(n.x, n.y, f.x, f.y) > ENCOUNTERS.leaveAt * M) {
        this.part();
        return;
      }
      // busy with something else: they wait, but have nothing to ask just now
      const free = !s.quests.active || !!s.quests.active.def.yields;
      n.hails = free ? s.id : 0;
      n.talk = free ? m.job.offer.id : '';
      return;
    }
    const p = s.player;
    // the paper is about to start its next mission: nobody new until it is over or given up
    if (s.quests.active || s.daily.next || s.dialog.active || p.dead || p.indoor) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = s.g.rng.range(...ENCOUNTERS.every);
    this.meet(ENCOUNTERS.spawn.min, ENCOUNTERS.spawn.max, true);
  }

  /**
   * Someone with a job appears `min`–`max` metres from the player (`hidden`: where the
   * player, nor anyone else, can see them yet). `template` picks the job (debugging, the smoke test).
   */
  meet(min: number, max: number, hidden: boolean, template?: string): Job | null {
    const s = this.s;
    if (this.meeting || s.quests.active) return null;
    const f = s.focus();
    const odds = (t: JobTemplate): number => (template ? (t.id === template ? 1 : 0) : jobOdds(t, s.g.clock.phase.id, s.g.clock.hour));
    const open = JOB_TEMPLATES.filter((t) => odds(t) > 0);
    const ok = (pl: Place): boolean => this.clear(pl) && !(hidden && s.g.anyoneSees(pl.x, pl.y, 3 * M));
    const rnd = (): number => s.g.rng.next();
    const now = s.g.clock.weekTime;
    for (let i = 0; i < 4 && open.length; i++) {
      const t: JobTemplate = s.g.rng.weighted(open, odds)!;
      const at = this.places.near(t.giver.at, f.x, f.y, min, max, rnd, { ok }) ?? this.places.beside(t.giver.at, f.x, f.y, min, max, rnd, ok);
      const job = at && makeJob(t, at, this.places, s.g.rng, `job${++this.serial}`, undefined, now);
      if (!job) continue;
      this.show(job);
      return job;
    }
    return null;
  }

  /** Away from booths and doors, so that F there still answers or goes in. */
  private clear(pl: Place): boolean {
    const s = this.s;
    const r = ENCOUNTERS.clear * M;
    return s.g.booths.every((ph) => dist(ph.x, ph.y, pl.x, pl.y) > r) && !s.g.rooms.doorNear(pl.x, pl.y, r);
  }

  private show(job: Job): void {
    const s = this.s;
    const at = job.giver.at;
    const n = s.g.spawnNpc(job.giver.npc, at.x, at.y, { tag: job.giver.tag, character: job.giver.character, owner: s.id });
    n.brain = 'contact';
    n.hails = s.id;
    n.talk = job.offer.id;
    s.quests.offer(job.quest);
    s.dialog.add(job.offer);
    for (const d of job.dialogs) s.dialog.add(d);
    this.meeting = { job, since: s.g.time, taken: false };
  }

  /** They go on their way (declined, gave up, or the job is over). */
  private part(): void {
    const m = this.meeting;
    if (!m) return;
    const n = this.giver();
    if (n) {
      n.hails = 0;
      n.talk = '';
      letGoPerson(n);
      n.state = 'walk';
    }
    this.s.quests.withdraw(m.job.quest.id);
    this.s.dialog.remove(m.job.offer.id);
    for (const d of m.job.dialogs) this.s.dialog.remove(d.id);
    this.meeting = null;
    this.wait = this.s.g.rng.range(...ENCOUNTERS.every);
  }
}
