# Ready-made car models (glTF): what they cost

*Not adopted for now:* the owner chose the hybrid, then, the same day, kept every car
drawn in code until one library can give the whole fleet one style (`docs/decisions.md`
on `main`). On this branch (`proto/car-models`) a car with a model in `CAR_MODELS`
(`src/data/carModels.ts`) is drawn from it within `carModels` metres of the player
(`QUALITY`, `src/data/quality.ts`: 60 m on a computer's sharpest step, 30 m on a phone's,
none on a phone's lightest), and in code further away and while its model loads
(`render/three/modelCars.ts`, switched in `Actors3D.ts`). This page is the measurement
behind it and the budget for every model added.

## Try it

    npm run dev
    http://localhost:5173/?solo=1                    low-poly Octavia, 911 Turbo S, Ferrari as the Huracán, near the camera
    http://localhost:5173/?solo=1&variant=hi         + the detailed Octavia and the concept car as the AMG GT
    http://localhost:5173/?solo=1&models=raw         the same models drawn as they come (no batching)
    http://localhost:5173/?solo=1&models=off         every car drawn in code
    node scripts/bench-cars.mjs "&models=off" octavia,p911,huracan 40    fps and draw calls (dev server on :5187)

(The measurements below were taken when `?models=1` turned models on for every car in
sight; today the bench's grid of 40 cars lies within the 60 m, so the numbers hold.)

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

## Not done yet

Wheels do not steer (the code-drawn ones do; a model's wheels are merged into its
body), a wreck only darkens its paint, models are fitted by length only (no per-model
axle data), and the models are not compressed (no gltf-transform step: it needs
`@gltf-transform/cli` from npm). Only three ids have a model.

## The budget for a new model

≤ 30k triangles, ≤ 2 MB on the wire (after compression, once there is a build step),
textures ≤ 1024 px and few of them, the paint as its own material, lamps as their own
materials, no transmission glass (the loader replaces it anyway).

## The recommendation (the owner chose it)

A hybrid: real models for cars near the camera (and the player's own car), today's
code-drawn car (or a 3–5k LOD) further away; every model run through one build step
(`npm run build-models`: gltf-transform, meshopt + KTX2, ≤30k triangles near, one
LOD, wheel and lamp nodes named) and served from our server like the sounds. Sources:
Sketchfab per car (quality and polygon count vary a lot; the Octavia RS low-poly and
the 911 Turbo S are the right weight), or a paid pack of real models with LODs.

## A whole fleet from one library (the owner, 2026-12-17)

The owner turned down a mix ("не може 3 коли да имат модели, 50 да нямат… не може всичко
да изглежда различно"): at least 50 kinds of cars, vans and lorries, all from one
library in one style, even if plainer. What exists (December 2026):

| library | vehicles | real makes | triangles / vehicle | formats | price | look |
|---|---|---|---|---|---|---|
| "Realistic Cars Pack Low-Poly", Mehdi Rabiee (Unity Asset Store 208723) | 100 (cars, vans, police, taxi, some trucks) | yes (seen: Audi Q3, Audi Q7, Peugeot Boxer) | ~3k | Unity package (FBX inside), 620 MB, textures 512–2048 BMP with the colour baked in; wheels separate | $299 (was $99 on sale) | realistic low-poly |
| "Low poly vehicles mega pack", sr90 (itch.io) | 536 (267 cars, 32 trucks & buses, 34 emergency…) | no (generic, US-flavoured: muscle cars, pickups) | ~4.2k | 10 .blend files (export to GLB in Blender), 512 px atlases | $5+ | stylized, toy-like |
| "Generic passenger car pack" + "civil service vehicles pack", comrade1280 (Sketchfab) | ~10 + ~10 | no (generic, realistic) | 6–12k | GLB | free download | realistic, close to the game's era |
| "Vehicles Full Pack – 100 Cars", Zero Grid (Fab) | 25 × 4 upgrades | no | 7–30k | FBX, glTF, GLB | ~€47 | toon, hypercasual |
| Kenney "Car Kit" | ~45 | no | low | OBJ, FBX, glTF | free | cartoon |

Sketchfab "packs" of real cars (Traffic Racer / Traffic Rider NPC vehicles, Burnout 2)
are rips from other games: not usable (an original game; `CLAUDE.md`). Single real
cars on Sketchfab vary model to model, which is what the owner rejected.

At ~3k triangles a car (today's code-drawn car is ~2k), a library like the first can
draw every car from its model at every distance, with no code-drawn fallback: the
flattening and batching already measured keep draw calls below today's.
