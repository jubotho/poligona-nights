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
