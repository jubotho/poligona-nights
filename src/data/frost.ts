/**
 * FROST — snowballs and frost blasters: they chill and freeze people for a few seconds and
 * never hurt them (the owner, 2026-12-20: `docs/decisions.md`, **Frost, not weapons**; the
 * plan: `docs/tasks/frost.md`). What a body's cold does is `entities/frost.ts`, the shots
 * `systems/Shots.ts`, a player's throwers `game/Arsenal.ts`. Metres and seconds.
 */

/** How cold works on every body. */
export const FROST = {
  /** Cold slows: speed × (1 − slow × cold). */
  slow: 0.6,
  /** Cold drains by itself so much a second, once not hit for `thawAfter` seconds. */
  thaw: 0.35,
  thawAfter: 1.2,
  /** Thawed out of a freeze: the cold left, and the seconds nobody can freeze them again. */
  leftCold: 0.35,
  immune: 3,
  /** A frozen player's press of jump or use takes so many seconds off the freeze. */
  breakOut: 0.35,
  /** A shot hits a body it passes within the body's radius plus this (generous: the target moves). */
  reach: 0.35,
  /** A body is hit only up to this height (a ball over the head flies on). */
  tall: 2.1,
  /** Gravity on a thrown shot (m/s²): a little less than the Earth's, the arc reads well. */
  gravity: 8,
  /** Where shots leave the hand (m above the ground), and how far a burst's snow sprays. */
  hand: 1.45,
  splash: 0.9,
} as const;

/** A thrower of frost: a snowball, a blaster (`THROWERS`). */
export interface ThrowerDef {
  id: string;
  /** Its name, as the player reads it. */
  name: string;
  /** `throw`: an arc, lobbed at where the player aims; `blast`: straight, at the height of a chest. */
  kind: 'throw' | 'blast';
  /** Shots a second at most, and whether holding the trigger keeps firing (else one a press). */
  rate: number;
  auto: boolean;
  /** m/s, and the furthest it flies (m). */
  speed: number;
  range: number;
  /** Cold a hit adds (1: frozen at once), and how long one frozen by it stays frozen (s). */
  cold: number;
  freeze: number;
  /** Shots fired at once, spread over so many radians. */
  pellets: number;
  spread: number;
  /** Shots in a load, and seconds to make one more while not firing. */
  load: number;
  reload: number;
  /** The shot's size (m) and colour, and its trail's. */
  size: number;
  color: string;
}

export const THROWERS: ThrowerDef[] = [
  {
    id: 'snowball', name: 'Снежна топка', kind: 'throw', rate: 2.6, auto: true, speed: 19, range: 32,
    cold: 0.5, freeze: 4, pellets: 1, spread: 0, load: 6, reload: 0.55, size: 0.22, color: '#f4fbff',
  },
];

/** The thrower everyone has from the start. */
export const FIRST_THROWER = 'snowball';

const BY_ID = new Map(THROWERS.map((t) => [t.id, t]));
export function getThrower(id: string): ThrowerDef {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`no thrower ${id}`);
  return t;
}
export const isThrower = (id: unknown): id is string => typeof id === 'string' && BY_ID.has(id);
