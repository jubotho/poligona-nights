import { nextStation, onAir, usualStation } from '../core/radioDial';
import { RADIO, STATION_BY_ID } from '../data/radio';
import type { StationDef } from '../data/radio';
import { TEXT } from '../data/text';
import type { Vehicle } from '../entities/Vehicle';
import type { Slot } from './Slot';

/**
 * The radio of the car a player is in. The station is the car's (`Vehicle.radio`), so
 * everyone in it hears the same one and whoever takes the car next finds it there; only its
 * driver turns the dial. One who switched it off finds it off in the next car too (a flag
 * of theirs, kept in the save), until they turn it on. What plays now is worked out from the
 * world's clock (`onAir`), so nothing of it is told or kept; a real station is live, and each
 * browser hears it from its own line (`core/LiveRadio.ts`), or a station of ours in its place.
 */
export class CarRadio {
  /** The station and the car it was last heard in, and since when (`g.uiTime`): its name stands on the screen for a while (`render/hud/RadioPlate.ts`). */
  private heard = '';
  private since = -Infinity;
  /** The station this browser is really on ('' : none), and the song a live station names. */
  private playing = '';
  private title = '';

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

  /** What the sound plays now, told each step (`Presentation`). */
  hears(id: string, title: string): void {
    this.playing = id;
    this.title = title;
  }

  /** The station to name on the screen: the one heard when it is another than the car's; null with no radio on. */
  get station(): StationDef | null {
    const v = this.s.player.vehicle;
    return v && !v.wreck ? (STATION_BY_ID[this.playing] ?? STATION_BY_ID[v.radio] ?? null) : null;
  }

  /** What it plays now, in words: the song, or what the station is. */
  get words(): string {
    const station = this.station;
    if (!station) return '';
    if (station.live) return this.title || station.blurb;
    const now = onAir(station.id, this.s.g.time);
    return now ? TEXT.radio.track(now.track.title, now.track.artist) : station.blurb;
  }

  /** Each step, where someone listens: notice another station, or another car. */
  update(): void {
    const v = this.s.player.vehicle;
    // a stand-in for a real station that cannot be had is another station too
    const other = this.playing && v?.radio && this.playing !== v.radio && STATION_BY_ID[v.radio]?.standIn === this.playing ? this.playing : '';
    const key = v?.def.radio ? `${v.id}:${v.radio}:${other}` : '';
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
