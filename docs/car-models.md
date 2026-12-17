# Ready-made car models (glTF): assessment and prototype

Branch `proto/car-models`, not for `main` until the owner decides. Today every car is
drawn in code (`CLAUDE.md` rule 6); this prototype draws a few ids from ready-made GLB
files with `?models=1` (data: `src/data/carModels.ts`, loader: `render/three/modelCars.ts`).

## Try it

    npm run dev
    http://localhost:5173/?models=1                  low-poly Octavia, 911 Turbo S, Ferrari as the Huracán
    http://localhost:5173/?models=1&variant=hi       + the detailed Octavia and the concept car as the AMG GT
    http://localhost:5173/?models=raw                the same models drawn as they come (no batching)
    node scripts/bench-cars.mjs "&models=1" octavia,p911,huracan 40      fps and draw calls (dev server on :5187)

The heavy files (`public/models/heavy/`) are not committed: CarConcept.glb from
KhronosGroup/glTF-Sample-Assets, the 2019 Octavia TSI 280 from Sketchfab.

## The models

| model (stands for) | triangles | GLB | textures | GPU textures* |
|---|---|---|---|---|
| low-poly Škoda Octavia RS 2020 (octavia) | 16k | 1.1 MB | none | 0 |
| 2019 Škoda Octavia TSI 280 (octavia@hi) | 133k | 8.0 MB | 10 × 1024² | 56 MB |
| 2020 Porsche 911 Turbo S (p911) | 43k | 2.9 MB | 11, ≤1024² | 17 MB |
| three.js Ferrari, Draco (huracan) | 359k | 1.7 MB | none | 0 |
| Khronos CarConcept (amggt@hi) | 213k | 11.8 MB | 14, ≤2048² | 40 MB |
| today's code-drawn car | ~2.2k | 0 | shared | ~0 |

\* RGBA with mipmaps, as WebGL holds them uncompressed; KTX2 would cut this about 4–6×.

## Measured (Apple M4 Pro, Chromium, 1280×800 at 2×, uncapped, no Google city, median fps)

| scene | draw calls | triangles | fps |
|---|---|---|---|
| 40 code-drawn cars | 264 | 0.10 M | 263–323 |
| 40 models, batched (`models=1`; Octavia, 911, Ferrari) | 94 | 5.47 M | 204 |
| 40 models, as they come (`models=raw`) | 2023 | 5.47 M | 128 |
| 80 code-drawn Octavias | 470 | 0.17 M | 263–286 |
| 80 low-poly Octavia models, batched | 109 | 1.33 M | 233–238 |
| 40 detailed Octavias, batched | 75 | 5.37 M | 164 |
| 40 detailed Octavias, as they come | 3858 | 5.37 M | 65 |
| CPU slowed 6× (a phone's CPU), 40 cars: code / models batched / raw | 264 / 78 / 2038 | — | 68 / 86 / 25 |

What it shows:
- **Draw calls are solved** by flattening a model to one mesh per material and drawing
  each part of every car of that model as one instanced batch (`Batches.ts`): fewer
  calls than today's code-drawn cars. Drawn as they come, 50–100 calls per car would
  sink a phone (25 fps on the slowed CPU).
- **Triangles are the cost**: a realistic model is 40–360k triangles, 20–150× today's
  car. A desktop GPU shrugs; a phone GPU does not (several million triangles a frame on
  top of Google's city). Distant cars need levels of detail: a 3–5k-triangle LOD, or
  today's code-drawn car beyond ~30 m.
- **Download**: 1–12 MB per model as published. ~25 models (cars, sports cars, vans,
  lorries) ≈ 60–150 MB raw; with meshopt/Draco geometry and KTX2 or WebP textures at
  512–1024 px about 0.4–1.5 MB each, ≈ 15–30 MB, loaded per model when first seen and kept
  by the browser. Over 4G (~10–20 Mbit/s) a 1 MB car arrives in about a second; meanwhile
  the car is drawn in code (the prototype does this).
- **GPU memory**: textures dominate (17–56 MB per textured model uncompressed); on a
  phone the whole fleet must stay within ~100–150 MB: one atlas per car, KTX2.
- **Transmission glass** (`KHR_materials_transmission`, common on Sketchfab) makes
  three.js draw the scene twice every frame; the loader turns it into plain see-through
  glass.

## What the prototype does not do yet

Wheels do not turn or steer, lamps do not light at night or on braking, a wreck only
darkens its paint, no LODs, models are fitted by length only (no per-model axle data),
and the models are not compressed (no gltf-transform step).

## Recommendation

A hybrid: real models for cars near the camera (and the player's own car), today's
code-drawn car (or a 3–5k LOD) further away; every model run through one build step
(`npm run build-models`: gltf-transform, meshopt + KTX2, ≤30k triangles near, one
LOD, wheel and lamp nodes named) and served from our server like the sounds. Sources:
Sketchfab per car (quality and polygon count vary a lot; the Octavia RS low-poly and
the 911 Turbo S are the right weight), or a paid pack of real models with LODs.
