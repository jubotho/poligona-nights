import { colourName } from '../core/colourName';
import { M, dist } from '../core/math';
import { transmissionLength } from '../core/radioVoice';
import { CALLS, CALL_SIGNS, DISPATCHER, OFFICERS, POLICE_RADIO, VEHICLE_WORDS, VOICES, colourClause, placeClause, plain, type CallId, type Speaker } from '../data/policeRadio';
import type { Vehicle } from '../entities/Vehicle';
import { districts } from '../world/Districts';
import type { Slot } from './Slot';

/** What the police know of whom they chase: as they last saw it. */
interface Known {
  /** The vehicle's id, 0 on foot. */
  id: number;
  car: string;
  colour: string;
  place: string;
}

/**
 * The police radio a hunted player hears at the wheel: the dispatcher and two officers
 * talking about this very chase. It says only what is so: each call comes from the state of
 * the chase (`WantedSystem`, which a browser in the shared world is told), waits its turn by
 * weight, and is let go once it is stale or no longer true. Runs where someone listens
 * (`Presentation`), changes nothing in the world, and draws its chances from the effects'
 * generator. The words: `src/data/policeRadio.ts`.
 */
export class PoliceRadio {
  /** What is being said, for the screen: null when nothing is. */
  words: { officer: boolean; text: string } | null = null;
  /** Someone is on the air now: the music goes down under them. */
  speaking = false;

  private clock = 0;
  private waiting: { id: CallId; at: number; officer: Speaker }[] = [];
  /** When the voice ends, when its words go, when the next may begin. */
  private voiceEnds = 0;
  private wordsEnd = 0;
  private free = 0;
  private chatterAt = 0;
  private readonly lastSaid: Partial<Record<CallId, { at: number; variant: number }>> = {};
  private officer: Speaker = OFFICERS[0];

  private level = 0;
  private down = false;
  private known: Known | null = null;
  /** Whether an officer has said they see them, and whether they have said they lost them. */
  private met = false;
  private lost = false;
  private dark = 0;
  private lookAt = 0;
  private jolt = 0;
  private cuffing = false;
  private moving = false;
  private inCarAt = -Infinity;

  constructor(private readonly s: Slot) {}

  /** The chase's calls so far and what is on the air end here (a new game, a pause). */
  hush(): void {
    this.waiting = [];
    this.words = null;
    this.speaking = false;
    this.voiceEnds = this.wordsEnd = 0;
    this.s.audio.policeHush();
  }

  update(dt: number): void {
    this.clock += dt;
    const s = this.s;
    const v = s.player.vehicle;
    if (v && !v.wreck) this.inCarAt = this.clock;
    this.follow(dt);
    const now = this.clock;
    // the voice is over, or was cut off (the map, a hidden page): the words follow it
    if (this.speaking && now < this.voiceEnds && !s.audio.policeSpeaking) {
      this.voiceEnds = now;
      this.wordsEnd = now + POLICE_RADIO.readFor;
      this.free = Math.min(this.free, now + POLICE_RADIO.gap[1]);
    }
    if (now >= this.voiceEnds) this.speaking = false;
    if (now >= this.wordsEnd) this.words = null;
    // the set is in the car: out of it nobody is heard, but the last word as they are led away
    const hears = now - this.inCarAt < (this.down ? POLICE_RADIO.lastWord : 0.1);
    if (!hears) {
      if (this.speaking || this.words) this.hush();
      this.waiting = [];
      return;
    }
    if (now < this.free || s.dialog.active) return;
    this.waiting = this.waiting.filter((c) => now - c.at < CALLS[c.id].fresh && this.holds(c.id));
    const next = this.waiting.reduce<(typeof this.waiting)[number] | null>((a, b) => (!a || CALLS[b.id].weight > CALLS[a.id].weight ? b : a), null);
    if (next) this.say(next);
    else if (this.level > 0 && !this.down && now > this.chatterAt) this.chatter();
  }

  // ---- what happens in the chase

  private follow(dt: number): void {
    const s = this.s;
    const w = s.wanted;
    const p = s.player;
    const v = p.vehicle;
    const down = s.life.downKind;
    if (down && !this.down) {
      this.waiting = [];
      if (down === 'busted') this.call('arrested');
    }
    const wasDown = this.down;
    this.down = down !== '';

    if (w.level !== this.level) {
      const was = this.level;
      this.level = w.level;
      if (!was) {
        this.waiting = [];
        this.met = this.lost = false;
        this.dark = 0;
        this.known = this.look();
        this.call('start');
      } else if (!w.level) {
        if (!this.down && !wasDown) {
          this.waiting = [];
          this.call('escaped');
        }
      } else if (w.level > was) this.call(`more${w.level}` as CallId);
    }
    const jolt = s.camera.jolt;
    const knocked = jolt - this.jolt > POLICE_RADIO.knock.jolt;
    this.jolt = jolt;
    if (!w.level || this.down) return;

    if (w.seen) {
      this.dark = 0;
      if (this.lost) this.call('found');
      else if (!this.met) this.call('seen');
      if (!this.met || this.lost || this.clock > this.lookAt) this.describe();
      this.met = true;
      this.lost = false;
    } else if (this.met && !this.lost) {
      this.dark += dt;
      if (this.dark > POLICE_RADIO.lostAfter) {
        this.lost = true;
        this.call('lost');
      }
    }
    if (!v) return;
    if (knocked && this.policeTouches(v)) this.call('rammed');
    const cuffing = w.bustProgress > 0.12;
    if (cuffing && !this.cuffing) this.call('arresting');
    this.cuffing = cuffing;
    const kmh = this.kmh();
    if (kmh > POLICE_RADIO.slow * 4) this.moving = true;
    else if (this.moving && kmh < POLICE_RADIO.slow) {
      this.moving = false;
      this.call('slow');
    }
  }

  private kmh(): number {
    const v = this.s.player.vehicle;
    return v ? (Math.hypot(v.vx, v.vy) / M) * 3.6 : 0;
  }

  /** An officer has them in sight: another car, or another neighbourhood, is news. */
  private describe(): void {
    this.lookAt = this.clock + 0.5;
    const knew = this.known;
    const sees = this.look();
    // on foot between two cars: the last one is still what they know
    if (!sees.id && knew) Object.assign(sees, { id: knew.id, car: knew.car, colour: knew.colour });
    this.known = sees;
    if (sees.id && knew?.id !== sees.id) this.call(knew?.id ? 'swapped' : 'start');
    else if (knew && sees.place && knew.place !== sees.place) this.call('where');
  }

  /** The player as an officer would describe them now. */
  private look(): Known {
    const p = this.s.player;
    const v = p.vehicle;
    const at = this.s.focus();
    const d = districts().at(at.x, at.y);
    return { id: v?.id ?? 0, car: v ? (VEHICLE_WORDS[v.def.id] ?? '') : '', colour: v && v.def.colors.length > 1 ? colourClause(colourName(v.color)) : '', place: d ? placeClause(d.short) : '' };
  }

  private policeTouches(v: Vehicle): boolean {
    const near = v.halfL + POLICE_RADIO.knock.near * M;
    return this.s.g.vehicleGrid.queryRadius(v.x, v.y, near + 5 * M).some((o) => o !== v && o.alive && !o.wreck && o.brain?.faction === 'police' && dist(o.x, o.y, v.x, v.y) < near + o.halfL);
  }

  private call(id: CallId, officer = this.officer): void {
    const again = POLICE_RADIO.again[id];
    const last = this.lastSaid[id];
    if (again && last && this.clock - last.at < again) return;
    if (!this.waiting.some((c) => c.id === id)) this.waiting.push({ id, at: this.clock, officer });
  }

  /** Whether what a call says is still so. */
  private holds(id: CallId): boolean {
    const w = this.s.wanted;
    switch (id) {
      case 'seen': case 'found': case 'arresting': return w.seen;
      case 'chase': return w.seen && this.kmh() > POLICE_RADIO.slow;
      case 'fast': return w.seen && this.kmh() > POLICE_RADIO.fast * 0.7;
      case 'slow': return w.seen && this.kmh() < POLICE_RADIO.slow * 2;
      case 'lost': case 'lookFor': case 'search': return !w.seen && w.level > 0;
      case 'more2': case 'more3': case 'more4': case 'more5': return w.level === Number(id.slice(4));
      case 'arrested': case 'escaped': return !w.level || this.down;
      default: return w.level > 0;
    }
  }

  /** Nothing has happened for a while: an officer says how it goes. */
  private chatter(): void {
    const w = this.s.wanted;
    this.officer = this.s.g.fx.rng.pick(OFFICERS);
    if (w.seen && this.met) {
      if (this.kmh() > POLICE_RADIO.slow) this.call(this.kmh() > POLICE_RADIO.fast ? 'fast' : 'chase');
    }
    // nobody has them in sight: the officers look, and before anyone has seen them, dispatch asks
    else this.call(this.lost ? 'search' : 'lookFor');
    this.chatterAt = this.clock + 1;
  }

  // ---- putting a call on the air

  private say(c: (typeof this.waiting)[number]): void {
    const s = this.s;
    const rng = s.g.fx.rng;
    const def = CALLS[c.id];
    const who: Speaker = def.who === DISPATCHER ? DISPATCHER : c.officer;
    const variant = this.variant(c.id, who);
    const clauses = variant < 0 ? [] : this.fill(def.says[variant]!, c.officer).filter((t) => VOICES[who][plain(t)]);
    const done = (): void => void (this.waiting = this.waiting.filter((o) => o !== c));
    if (!clauses.length) return done();
    const files = clauses.map((t) => VOICES[who][plain(t)]!);
    const long = s.audio.policeCall({ files: files.map(([f]) => f), weak: def.weak, officer: who !== DISPATCHER }, () => rng.next());
    if (!long) {
      // its recordings are on their way: the same call is asked for until they are here
      this.picked = { call: c, variant };
      if (this.clock - c.at > def.fresh - 0.1) done();
      return;
    }
    done();
    this.picked = null;
    this.lastSaid[c.id] = { at: this.clock, variant };
    this.speaking = true;
    this.words = { officer: who !== DISPATCHER, text: plain(clauses.join(' ')) };
    this.voiceEnds = this.clock + Math.max(long, transmissionLength(files.map(([, n]) => n), who === DISPATCHER));
    this.wordsEnd = this.voiceEnds + POLICE_RADIO.readFor;
    this.free = this.voiceEnds + rng.range(...POLICE_RADIO.gap);
    this.chatterAt = this.voiceEnds + rng.range(...POLICE_RADIO.chatter);
    // the dispatcher answers the officer who spoke
    const answer: Partial<Record<CallId, CallId>> = { seen: 'answer', found: 'answer', lost: 'lookFor' };
    const next = answer[c.id];
    if (next) this.call(next, c.officer);
  }

  /** The wording chosen for the call being loaded. */
  private picked: { call: object; variant: number } | null = null;

  /** One of a call's wordings, never the last one again; -1 when none is recorded. */
  private variant(id: CallId, who: Speaker): number {
    if (this.picked && this.waiting.some((c) => c === this.picked!.call && c.id === id)) return this.picked.variant;
    const says = CALLS[id].says;
    const can = says.map((_, i) => i).filter((i) => says[i]!.every((t) => t.startsWith('{') || VOICES[who][plain(t)]));
    const fresh = can.filter((i) => i !== this.lastSaid[id]?.variant);
    const from = fresh.length ? fresh : can;
    return from.length ? this.s.g.fx.rng.pick(from) : -1;
  }

  /** A wording with what the police know put in; a slot they know nothing for is left out. */
  private fill(says: readonly string[], officer: Speaker): string[] {
    const k = this.known;
    const sign = CALL_SIGNS[officer as (typeof OFFICERS)[number]];
    const slots: Record<string, string> = { '{car}': k?.car ?? '', '{colour}': k?.car ? k.colour : '', '{place}': k?.place ?? '', '{me}': sign.me, '{unit}': sign.unit };
    return says.map((t) => slots[t] ?? t).filter(Boolean);
  }
}
