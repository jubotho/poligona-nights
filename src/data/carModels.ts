/**
 * PROTOTYPE — ready-made 3D models (glTF / GLB) in place of the code-drawn body, only
 * with `?models=1` on the page (`?models=raw`: the same models drawn as they come, one
 * draw call per part per car, to measure what batching saves). Without the flag every
 * car is drawn in code as before.
 *
 * One entry per vehicle id; `id@hi` is a heavier model of the same car, drawn with
 * `&variant=hi` (to measure what a detailed model costs). The model is turned so its long side runs along the car,
 * scaled to the car's length and stood on the road; `paint` picks the materials that
 * take the car's own colour (and burn when it is wrecked).
 */
export interface CarModel {
  /** Served from our own site (`public/models/`). */
  url: string;
  /** Extra turn (radians) when the model's nose ends up at the back. */
  yaw?: number;
  /** Materials painted in the car's colour: a regular expression on the material's name. */
  paint?: string;
  /** Meshes or nodes left out (a driver, a stand, a backdrop): a regular expression on the name. */
  skip?: string;
}

export const CAR_MODELS: Record<string, CarModel> = {
  // an everyday car: a low-poly Octavia RS (16k triangles, no textures, 1.1 MB)
  octavia: { url: '/models/octavia-rs-lowpoly.glb', paint: '^material_5$' },
  // a detailed Octavia (133k triangles, 10 textures, 8 MB): not committed, see public/models/heavy
  'octavia@hi': { url: '/models/heavy/octavia-tsi.glb', paint: '^carpaint$' },
  // a sports car (43k triangles, 11 textures, 2.9 MB)
  p911: { url: '/models/p911-turbo-s.glb', paint: 'ext_black' },
  // three.js's Draco-compressed sports car (359k triangles in 1.7 MB) stands in for the Huracán
  huracan: { url: '/models/ferrari.glb', paint: '^Body_Color$' },
  // Khronos's concept car (213k triangles, 14 textures, 11.8 MB) stands in for the AMG GT: not committed
  'amggt@hi': { url: '/models/heavy/car-concept.glb', paint: '^Paint 1' },
};
