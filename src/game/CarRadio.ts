import { nextStation, onAir, usualStation } from '../core/radioDial';
import type { OnAir } from '../core/radioDial';
import { RADIO } from '../data/radio';
import type { Vehicle } from '../entities/Vehicle';
import type { Slot } from './Slot';

/**
 * The radio of the car a player is in. The station is the car's (`Vehicle.radio`), so
 * everyone in it hears the same one and whoever takes the car next finds it there; only its
 * driver turns the dial. One who switched it off finds it off in the next car too (a flag
 * of theirs, kept in the save), until they turn it on. What plays now is worked out from the
 * world's clock (`onAir`), so nothing of it is told or kept.
 */
export class CarRadio {
  /** The station and the car it was last heard in, and since when (`g.uiTime`): its name stands on the screen for a while (`render/hud/RadioPlate.ts`). */
  private heard = '';
  private since = -Infinity;

  constructor(private readonly s: Slot) {}

  /** The player got in at the wheel. */
  enter(v: Vehicle): void {
    v.radio = this.s.flags['radioOff'] ? '' : v.radio || usualStation(v.def.radio, v.id);
  }

  /** The dial turned once: the next station, off after the last. False when they drive nothing with a radio. */
  next(): boolean {
    const v = this.s.driving;
    if (!v?.def.radio) return false;
    v.radio = nextStation(v.radio);
    if (v.radio) delete this.s.flags['radioOff'];
    else this.s.flags['radioOff'] = true;
    return true;
  }

  /** What they hear now; null with no radio on. */
  now(): OnAir | null {
    const v = this.s.player.vehicle;
    return v && !v.wreck ? onAir(v.radio, this.s.g.time) : null;
  }

  /** Each step, where someone listens: notice another station, or another car. */
  update(): void {
    const v = this.s.player.vehicle;
    const key = v?.def.radio ? `${v.id}:${v.radio}` : '';
    if (key === this.heard) return;
    this.heard = key;
    this.since = this.s.g.uiTime;
  }

  /** 0..1: how much of the station's name shows now (it comes, stands and goes). */
  get shown(): number {
    if (!this.heard) return 0;
    const age = this.s.g.uiTime - this.since;
    return Math.max(0, Math.min(1, age / 0.2, (RADIO.shown - age) / 0.6));
  }
}
