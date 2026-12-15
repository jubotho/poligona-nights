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
