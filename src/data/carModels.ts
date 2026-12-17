/**
 * READY-MADE CAR MODELS (glTF / GLB): a car whose id is here is drawn from its model
 * when it is near the player (within `carModels` metres of the quality step:
 * `src/data/quality.ts`), and in code further away and while the model loads
 * (render/three/modelCars.ts). `?models=off` draws every car in code.
 *
 * One entry per vehicle id; `id@hi` is a heavier model of the same car, drawn with
 * `?variant=hi` (to measure what a detailed model costs; its file is not committed).
 * The model is turned so its long side runs along the car, scaled to the car's length
 * and stood on the road. Materials are picked by a regular expression on their name:
 * `paint` takes the car's own colour (and burns when it is wrecked), `heads` / `tails`
 * glow when the lamps are on (one material for both: give it as `tails`).
 * How the models were chosen and what they cost: `docs/car-models.md`.
 */
export interface CarModel {
  /** Served from our own site (`public/models/`). */
  url: string;
  /** Extra turn (radians) when the model's nose ends up at the back. */
  yaw?: number;
  paint?: string;
  heads?: string;
  tails?: string;
  /** Meshes or nodes left out (a driver, a stand, a backdrop): a regular expression on the name. */
  skip?: string;
}

export const CAR_MODELS: Record<string, CarModel> = {
  // Sketchfab, "low-poly Škoda Octavia RS 2020": 16k triangles, no textures, 1.1 MB
  octavia: { url: '/models/octavia-rs-lowpoly.glb', paint: '^material_5$', heads: '^material_3$', tails: '^material_9$' },
  // Sketchfab, "2019 Skoda Octavia TSI 280": 133k triangles, 10 textures, 8 MB (not committed)
  'octavia@hi': { url: '/models/heavy/octavia-tsi.glb', paint: '^carpaint$' },
  // Sketchfab, "2020 Porsche 911 Turbo S": 43k triangles, 11 textures, 2.9 MB; head and tail lamps share one texture
  p911: { url: '/models/p911-turbo-s.glb', paint: 'ext_black', tails: '_lights' },
  // three.js's Draco-compressed sports car (359k triangles in 1.7 MB) stands in for the Huracán
  huracan: { url: '/models/ferrari.glb', paint: '^Body_Color$', heads: '^Projector_Glass$', tails: '^Taillight_Glass$' },
  // Khronos's concept car (213k triangles, 14 textures, 11.8 MB) stands in for the AMG GT (not committed)
  'amggt@hi': { url: '/models/heavy/car-concept.glb', paint: '^Paint 1' },
};
