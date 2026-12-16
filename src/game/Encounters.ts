import { M, dist } from '../core/math';
import { ENCOUNTERS, JOB_TEMPLATES } from '../data/jobs';
import type { JobTemplate } from '../data/jobs';
import type { Npc } from '../entities/Npc';
import type { Game } from '../Game';
import { JOB_ACCEPTED, jobOdds, makeJob } from '../systems/JobGenerator';
import type { Job } from '../systems/JobGenerator';
import { Places } from '../world/Places';
import type { Place } from '../world/Places';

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
 * a quest. One at a time, never during a quest, and they give up if you go away.
 */
export class Encounters {
  private meeting: Meeting | null = null;
  private wait: number = ENCOUNTERS.first;
  private serial = 0;
  private placesOf: Places | null = null;

  constructor(private readonly g: Game) {
    g.bus.on('DIALOG_ENDED', (e) => {
      const m = this.meeting;
      if (!m || m.taken || e.dialog !== m.job.offer.id) return;
      if (e.outcome === JOB_ACCEPTED) {
        m.taken = true;
        const n = this.giver();
        if (n) {
          // asked and answered: nothing more to offer
          n.hails = false;
          n.talk = '';
        }
      } else this.part();
    });
    const ended = (e: { quest: string }): void => {
      if (this.meeting?.taken && e.quest === this.meeting.job.quest.id) this.part();
    };
    g.bus.on('QUEST_COMPLETED', ended);
    g.bus.on('QUEST_FAILED', ended);
  }

  private get places(): Places {
    return (this.placesOf ??= new Places(this.g.world));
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
    return tag ? (this.g.npcs.find((n) => n.alive && n.tag === tag) ?? null) : null;
  }

  update(dt: number): void {
    const g = this.g;
    const m = this.meeting;
    if (m) {
      if (m.taken) {
        // the yes did not start it (another quest got there first): let them go
        if (g.quests.active?.def.id !== m.job.quest.id && !g.dialog.active) this.part();
        return;
      }
      const n = this.giver();
      const f = g.focus();
      if (g.dialog.tree?.id === m.job.offer.id) return; // listening to you
      if (!n || g.time - m.since > ENCOUNTERS.wait || dist(n.x, n.y, f.x, f.y) > ENCOUNTERS.leaveAt * M) {
        this.part();
        return;
      }
      // busy with something else: they wait, but have nothing to ask just now
      const free = !g.quests.active;
      n.hails = free;
      n.talk = free ? m.job.offer.id : '';
      return;
    }
    const p = g.player;
    if (g.quests.active || g.dialog.active || p.dead || p.indoor) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = g.rng.range(...ENCOUNTERS.every);
    this.meet(ENCOUNTERS.spawn.min, ENCOUNTERS.spawn.max, true);
  }

  /**
   * Someone with a job appears `min`–`max` metres from the player (`hidden`: where the
   * player cannot see them yet). `template` picks the job (debugging, the smoke test).
   */
  meet(min: number, max: number, hidden: boolean, template?: string): Job | null {
    const g = this.g;
    if (this.meeting || g.quests.active) return null;
    const f = g.focus();
    const odds = (t: JobTemplate): number => (template ? (t.id === template ? 1 : 0) : jobOdds(t, g.clock.phase.id, g.clock.hour));
    const open = JOB_TEMPLATES.filter((t) => odds(t) > 0);
    const ok = (pl: Place): boolean => this.clear(pl) && !(hidden && g.camera.isVisible(pl.x, pl.y, 3 * M));
    const rnd = (): number => g.rng.next();
    for (let i = 0; i < 4 && open.length; i++) {
      const t: JobTemplate = g.rng.weighted(open, odds)!;
      const at = this.places.near(t.giver.at, f.x, f.y, min, max, rnd, { ok }) ?? this.places.beside(t.giver.at, f.x, f.y, min, max, rnd, ok);
      const job = at && makeJob(t, at, this.places, g.rng, `job${++this.serial}`);
      if (!job) continue;
      this.show(job);
      return job;
    }
    return null;
  }

  /** Away from payphones and doors, so that F there still answers or goes in. */
  private clear(pl: Place): boolean {
    const g = this.g;
    const r = ENCOUNTERS.clear * M;
    return g.payphones.every((ph) => dist(ph.x, ph.y, pl.x, pl.y) > r) && g.indoors.rooms.every((d) => dist(d.outside.x, d.outside.y, pl.x, pl.y) > r);
  }

  private show(job: Job): void {
    const g = this.g;
    const at = job.giver.at;
    const n = g.spawnNpc(job.giver.npc, at.x, at.y, { tag: job.giver.tag, character: job.giver.character });
    n.brain = 'contact';
    n.hails = true;
    n.talk = job.offer.id;
    g.quests.offer(job.quest);
    g.dialog.add(job.offer);
    this.meeting = { job, since: g.time, taken: false };
  }

  /** They go on their way (declined, gave up, or the job is over). */
  private part(): void {
    const m = this.meeting;
    if (!m) return;
    const n = this.giver();
    if (n) {
      n.hails = false;
      n.talk = '';
      n.tag = '';
      n.brain = 'civilian';
      n.state = 'walk';
      n.fading = true;
    }
    this.g.quests.withdraw(m.job.quest.id);
    this.g.dialog.remove(m.job.offer.id);
    this.meeting = null;
    this.wait = this.g.rng.range(...ENCOUNTERS.every);
  }
}
