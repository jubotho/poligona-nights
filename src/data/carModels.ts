/**
 * PROTOTYPE — ready-made 3D models (glTF / GLB) in place of the code-drawn body, only
 * with `?models=1` on the page (`?models=raw`: the same models drawn as they come, one
 * draw call per part per car, to measure what batching saves). Without the flag every
 * car is drawn in code as before.
 *
 * One entry per vehicle id. The model is turned so its long side runs along the car,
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

export const CAR_MODELS: Record<string, CarModel> = {};
