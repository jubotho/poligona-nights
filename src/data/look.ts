/**
 * THE LOOK — the palette of the game's pictures (`STYLE` in `scripts/whatsnew/picture.ts`:
 * violet in what is dark, amber in what is lit, magenta from one side and cyan from the
 * other), as the 3D world wears it by night. The day, the sunrise and the sunset are left as
 * they are (owner, 2026-12-28): all of this comes in as the stars do (`night`) and goes with
 * them. How hard the night is graded is on its keyframes (`shade`, `warm`, `punch` in `SKY`,
 * `src/data/timeOfDay.ts`).
 */
/** A colour of the look's palette. */
export type Tint = 'violet' | 'amber' | 'magenta' | 'cyan';

export const LOOK = {
  /** sRGB. The same four on every night. */
  palette: { violet: '#8040d0', amber: '#ffb054', magenta: '#ff2e88', cyan: '#28e0ff' },
  /**
   * When it is night to the look, by how many of the stars are out (the keyframes' `stars`,
   * 0–1) while the lamps are on: none of it up to `from`, all of it from `full`.
   */
  night: { from: 0.1, full: 0.85 },
  /**
   * Google's photographed city, graded where it is drawn (`tint` in `render/three/Sky3D.ts`).
   * What is darker than `darkBelow` (0–1 of full brightness) leans to the violet, the darkest
   * the most, keeping `own` of its own colour (a tree in shade is still a tree), and is lifted
   * by `lift` so that black turns violet too; what is brighter than `litAbove` leans to the
   * amber. `rich`: how much stronger the colours get at full `punch`.
   */
  grade: { darkBelow: 0.42, own: 0.5, lift: 0.045, litAbove: 0.5, rich: 0.35 },
  /**
   * Light by the way a wall faces (a photograph comes with no word of that: a face is told by
   * where its corners lie on the screen). The side turned away from the moon takes the violet
   * and is `far` times as bright at full `shade`; `near` is the same for a side turned to a
   * sun that warms (kept for a day that takes the look: none does). `soft`: between which
   * cosines of the angle to the light the one becomes the other.
   */
  sides: { near: 1.2, far: 0.7, soft: [-0.35, 0.55] },
  /**
   * The neon. What faces west is lit magenta and what faces east cyan: `city` times a white
   * wall's light on Google's city, `models` on our own cars and people; `sharp`: how much it
   * keeps to walls that face it squarely (1: every wall a little). `sky`: how bright the same
   * two glow low over the horizon, the city's light in the haze, and `low`: how fast that
   * glow dies upward (higher: a thinner band).
   */
  neon: { city: 1.25, models: 1.6, sharp: 1.8, sky: 0.42, low: 7 },
  /**
   * Wet asphalt. Level ground mirrors the sky low over the horizon where it is looked along
   * (`mirror`: how much at the most) and draws the lamps' pools out towards the eye (`streak`:
   * how many metres further on a pool is read from, `shine`: how much of each is added), and
   * is itself `dim` times as bright, as wet asphalt is darker than dry. `level`: between which
   * uprightness (0 a wall, 1 flat) a face is ground.
   */
  wet: { mirror: 0.6, dim: 0.8, level: [0.8, 0.96], streak: [5, 11, 19], shine: 0.2 },
  /**
   * Street lamps of more than one colour. A street's lamps are all of one colour, picked by
   * its name out of `tints`: a colour of the palette and how many streets in their sum take it.
   * The amber ones are the lamps as they always were; the others turn to their colour as the
   * night comes, `strength` times a white wall's light under them.
   */
  lamps: { tints: [['amber', 5], ['magenta', 2], ['cyan', 2], ['violet', 1]] as [Tint, number][], strength: 1.8 },
  /**
   * Neon signs on the map's real places (which places, and what each says: `NEON_SIGNS`,
   * `src/data/neonSigns.ts`): a blade of stacked letters that sticks out of the wall towards
   * the street, lit only by night, and a pool of its colour on the street under it.
   * `reach`: metres round the camera they hang in, `most` of them, none closer than `apart`
   * metres to another. `letter`: metres a letter is high; `foot`: between how many metres over
   * the ground a sign's foot hangs; `out`: its gap from the wall. `bright`: how bright its
   * tubes are, `glow`: the glow round them beside that, `board`: how dark the board behind
   * them makes what is behind it (1: black); `pool`: its light on the street, times a white wall's, reaching `radius`
   * metres. `flicker`: the share of signs with one letter that is on its way out.
   */
  signs: { reach: 210, most: 170, apart: 9, letter: 1.5, foot: [3.5, 7.5], out: 0.3, bright: 1.15, glow: 0.5, board: 0.82, pool: 1.7, radius: 17, flicker: 0.22 },
  /**
   * The coloured lights' map is flat (`render/three/NeonMap.ts`): their light is kept to the
   * street, all of it up to `top[0]` metres over the ground under the camera and none of it
   * from `top[1]`, or it would lie on the roofs.
   */
  neonMap: { top: [10, 28] },
  /**
   * Comic shading: the city's brightness in `bands` steps, `amount` of the way from the
   * photograph to them; `edge`: how soft a step's edge is (0 a line, 0.5 no step at all).
   */
  cel: { bands: 5, amount: 0.55, edge: 0.18 },
  /**
   * What car paint and glass mirror (`render/three/reflections.ts`). By day the picture it
   * always was (`day`: its sky overhead and at the horizon, its ground). By night the night's
   * sky with the moon where it stands, the blocks in the night's light, the street lamps and
   * the far neon, magenta in the west and cyan in the east. Painted again when the night has
   * come or gone by `step` (0–1), and in the night when the sky's colours have moved by
   * `colour` (0–1 a channel) or the moon by `turn` degrees, never sooner than `every` seconds
   * after the last time.
   */
  reflections: {
    day: { zenith: '#5d8fd0', horizon: '#dfe7ef', ground: '#3b3c3e' },
    step: 0.04,
    every: 3,
    colour: 0.04,
    turn: 6,
    /** A phone paints it less often: a painting is a frame's worth of work for its graphics. */
    phone: { every: 8, colour: 0.06, turn: 10, step: 0.08 },
    /** Pixels a side of the picture. */
    size: 256,
    /** How many times brighter than a white wall: the moon's disc, a lamp, the neon. */
    moon: 2.5,
    lamp: 7,
    neon: 2.6,
  },
};
