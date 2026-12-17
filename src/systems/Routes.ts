import { WORLD_CONFIG } from '../data/world';
import type { NavGraph, NavNode, PathSearch } from '../world/NavGraph';

/**
 * The ways through the streets that are being looked for. A route across a city visits
 * tens of thousands of junctions: found in one go it would hold the whole world still, for
 * every player, so each search is carried on a little each step and all of them together
 * may visit only so many junctions a step (`WORLD_CONFIG.routes`). The more that ask at
 * once, the longer each waits; a step never takes longer for it.
 */
export class Routes {
  private jobs: PathSearch[] = [];
  private turn = 0;

  /**
   * A way from `from` to `to`: ask `done` each step, then read `path` (null: there is
   * none). One to somewhere near is found before this returns.
   */
  ask(nav: NavGraph, from: NavNode, to: NavNode): PathSearch {
    const job = nav.search(from, to, Infinity);
    if (!job.step(WORLD_CONFIG.routes.atOnce)) this.jobs.push(job);
    return job;
  }

  /** Each step: the searches under way go on, sharing the step's allowance in turn. */
  update(): void {
    if (this.jobs.length === 0) return;
    const n = this.jobs.length;
    const each = Math.max(1, Math.floor(WORLD_CONFIG.routes.perStep / n));
    let over = false;
    for (let k = 0; k < n && k < WORLD_CONFIG.routes.perStep; k++) over = this.jobs[(this.turn + k) % n]!.step(each) || over;
    this.turn++;
    if (over) this.jobs = this.jobs.filter((j) => !j.done);
  }
}
