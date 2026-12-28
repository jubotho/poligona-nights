/**
 * How the hero moves on foot, in metres and seconds: walking, running (Shift; on a
 * phone, the stick pushed to its edge) and jumping (Space; on a phone, СКОК).
 */
export const ON_FOOT = {
  /** Walking speed, m/s. */
  walk: 3.4,
  /** Running speed, m/s (Shift held). */
  run: 6.8,
  /** A phone runs while the stick is pushed at least this far (0..1). */
  runStick: 0.85,
  /** How high a jump lifts the feet, metres. */
  jumpHeight: 0.6,
  /** The pull back down, m/s² (more than the real 9.8: a game's jump is short and snappy). */
  gravity: 22,
  /** How quickly the hero can change direction in the air (1/s; on the ground it is 16). */
  airControl: 2.5,
};

/**
 * The parachute: out of a plane in the air (F, СЛЕЗ) the hero falls free, then comes down
 * under a canopy and lands unhurt, wherever that is. Metres and seconds.
 */
export const PARACHUTE = {
  /** A plane lower than this cannot be jumped out of: the canopy needs room to open. */
  jump: 25,
  /** Falling free: never faster than this (m/s). */
  fall: 45,
  /** The canopy is open this high over the ground and lower: it brakes the fall (m/s²) down to `sink` m/s. */
  opens: 70,
  brake: 32,
  sink: 8,
  /** The hero steers the fall at this speed (m/s). */
  glide: 9,
  /** How much of the plane's speed the jumper leaves it with. */
  keep: 0.5,
  /** Feet higher than this (m) are under a canopy, not in a jump (the highest: `jumpHeight` by a food's boost): nothing on the street is met or done. */
  aloft: 3,
  /** The canopy as it is drawn: how wide, how high over the feet. */
  canopy: { radius: 3, over: 4.6 },
};

/**
 * Flying under a bubble of gum (`entities/balloon.ts`; the gum itself: `lift` and `sink` of its
 * boost in `food.ts`): the jump held, it lifts the hero until it bursts. Metres and seconds.
 */
export const BALLOON = {
  /** It bursts after a time in the air between these, drawn anew for every gum (s); on the ground that time stands still. */
  bursts: { min: 5, max: 60 },
  /** So long before, it swells, trembles and creaks (s). */
  strain: 1,
  /** No higher than this over the ground, and slower over the last `ease` metres to it. */
  ceiling: 40,
  ease: 5,
  /** How quickly it takes up the climb, and brakes a fall (m/s²). */
  pull: 14,
  /** Let go, it comes down twice as fast from this high, three times from twice as high. */
  quicker: 15,
  /** Burst: the fall is braked to `land` m/s at the ground, and by `brake` m/s more for each metre over it. */
  land: 6,
  brake: 1.2,
  /** Coming down so fast after a burst, they tumble and get up (m/s). */
  tumble: 5.9,
};
