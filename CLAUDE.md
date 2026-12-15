# Poligona Nights — project rules

Peaceful open-world browser game on the real street and building layout of
Poligona, Sofia and a kilometre around it (area in `src/data/mapArea.json`), played in
first or third person (Three.js) inside Google's Photorealistic 3D Tiles of the real
district. Vite + TypeScript (strict) + Vitest. It is an original game: own title, characters,
missions and art. Do not copy names, characters, art or text from existing games.

**What matters most to the owner (2026-12-14): the district must look real enough
that people who live there, their kids first of all, recognise it.** Prefer
real-world data (Google's photographed city, OSM streets, block numbers, street names,
aerial photos) over invented detail.

**Keep the code small (owner, 2026-12-14).** The top-down 2D view, the tilted 3D view
and our own drawn city (facades, ground, trees, lamps) were removed for that reason;
they live on in git tag `v1.2.0`. Do not bring them back unless asked.

**A peaceful game (owner, 2026-12-15).** No weapons, no blood, nobody attacks you,
nobody dies: the police only chase and arrest, a crew's cars only tail you, and the
car you drive (or any moving car) passes through people like ghosts. Only you can end
up in hospital, by staying in a burning car. The armed game lives on in git tag
`v1.3.0`. Do not bring weapons or violence back unless asked.

**In Bulgarian (owner, 2026-12-15).** Only Bulgarians play it: every word the player
reads is Bulgarian (`src/data/text.ts`, the story in `src/data/`). Code, comments and
docs stay in English; credits for map data and imagery stay as their owners write them.

## Non-negotiable rules

1. **Fixed 60 Hz simulation.** All gameplay runs in `Game.step(dt)` with `dt = 1/60`,
   driven by the accumulator in `src/main.ts`. Rendering interpolates between the
   previous and current transform (`px/py/pangle` → `x/y/angle`) with the accumulator
   alpha. Never put gameplay logic in a render path, never use a variable timestep.
2. **Real-world imagery is allowed; everything else stays procedural.** The owner
   lifted the old "no image files" rule on 2026-12-14: aerial photos baked by
   `npm run fetch-imagery` into `public/imagery/` are the minimap and the Tab map, and
   show where parked cars stand. That imagery is third-party and for personal use only: `public/imagery` is
   git-ignored, never commit, publish or redistribute it, and keep the attribution on
   the menu and the map. Characters, vehicles, effects and UI are still drawn in code,
   and all sound is Web Audio synthesis (`src/core/AudioSynth.ts`): no `<audio>`, no
   sprite sheets.
3. **Never hammer the Overpass API or the imagery server.** The real OSM geometry is
   baked once into `public/poligona_map.json` by `npm run fetch-map`
   (`scripts/fetch-map.mjs`), the aerial tiles once into `public/imagery/` by
   `npm run fetch-imagery` (raw downloads are kept in `scripts/.cache/imagery`; use
   `--offline` to rebuild without the network). The game only loads local files.
   Live Overpass and the procedural generator are fallbacks used only when the map
   file is missing; the game never fetches imagery from the network, with one exception: Google's
   Photorealistic 3D Tiles (`render/three/GoogleTiles3D.ts`), the city on screen, streamed
   live whenever `VITE_GOOGLE_TILES_KEY` is set in `.env.local` (git-ignored, never commit
   the key). Each page load is one billed session: automated runs (`smoke`, `showroom`)
   open the page with `?google=off` and get a plain ground instead. The player's browser
   keeps downloaded tiles for `cacheDays` (30) days and then fetches them again
   (`public/google-tiles-sw.js`, owner's decision 2026-12-14), on phones too: the owner
   calls it fundamental (2026-12-15). A phone only holds fewer tiles in memory
   (`GOOGLE_3D.phone`), never a shorter cache; it needs HTTPS, and on an iPhone the Home
   Screen (Safari clears a tab's data after 7 days without a visit). Never serve the tiles
   from our own server or store them anywhere else, never trace or reuse them, always
   show the attribution; the game still plays on OSM. How sharp they are:
   `src/data/google3d.ts`. Never fetch
   either from module top-level, HMR handlers or tests.
4. **Data-driven content.** Adding a vehicle, NPC type, character, dialog, pickup or
   quest must only require a new entry in `src/data/`. Engine code (`core/`,
   `world/`, `entities/`, `systems/`, `render/`) reads the registries generically and
   must not `switch` on a specific content id. New *behaviours* (a new quest step
   type, a new AI brain) are engine work; new *content* is data.
5. **Highly configurable, easy to extend (owner, 2026-12-14: "architecturally
   fundamental").** Many changes are coming, so every change must keep the next one
   cheap: tunables and content live in `src/data/`, engine code stays generic, and no
   file grows into a monolith (split anything past ~1300 lines into focused modules by
   responsibility). When you add or move an extension point, update the table below in
   the same change: this file is the map of *what goes where and how*.
6. **Think about architecture before every task (owner, 2026-12-14).** Before writing
   a feature, ask: does it fit an existing extension point (table below), or does the
   engine need a new one first (a registry, step kind, brain, action, data field, a new
   module instead of a bigger one)? Does it bring the *Planned* features closer or make
   them harder? If a change is needed, make it first as its own verified commit, then
   build the feature on top, and tell the owner in one or two sentences what changed
   architecturally and why.
7. **Iterate safely, in small commits.** The project is a git repo. One change per commit,
   on `main` unless it is risky. `npm run check` (typecheck + unit tests + build) runs
   in the pre-commit hook (`.githooks/`, set up by `npm install`); never bypass it.
   Before committing anything that touches gameplay, rendering or `src/data/`, also run
   `npm run smoke`: it plays the core loop in headless Chromium (start in your car, a car
   through a pedestrian, an arrest, payphone → mission, hospital, a taxi drop-off, first and third person,
   map, pause, a minute of traffic, then a phone with real touches) and fails on
   any console error. Add a smoke step when you add a feature the player must be able
   to do.

## Planned (design for it, don't build it until asked)

The owner announced these on 2026-12-14. Module boundaries must leave room for them:
many more quests and missions · items and inventory (no weapons: the game is peaceful
since 2026-12-15) · more conversations · entering buildings such as shops (interiors as
separate spaces behind doors, defined in data) · walking your child, e.g. to buy a pram
(game modes as data; companions as an AI brain) ·
world events (data: trigger → actions, reusing quest actions) · **multiplayer** (keep
simulation apart from rendering, input as commands, room for several players,
serialisable state, seeded randomness) · construction (runtime-mutable, saveable world).

## Extension points (engine registries)

| To add… | Edit |
| --- | --- |
| vehicle / NPC type / character / dialog / quest / pickup / time preset | `src/data/*` only |
| a word the player reads outside the story (menus, HUD, map, prompts, notices) | `TEXT` in `src/data/text.ts`, in Bulgarian; a place's name as the player reads it: `label` on its anchor |
| a way to draw a face in a portrait (hair style, facial hair) | one entry in `HAIR` / `BEARDS` in `src/render/portraitParts.ts` plus its name in `PortraitSpec` (`src/data/characters.ts`); eyes, smile, blush, brows, T-shirt are `PortraitSpec` fields |
| a quest objective kind | `STEP_HANDLERS` in `src/systems/QuestSystem.ts` |
| a verb the story can use (`{ do: ... }`), for quests, dialogs and later events and free talk alike | `Action` in `src/data/actions.ts` plus its function in `ACTIONS` (`src/game/Actions.ts`) |
| an AI behaviour | `BRAINS` in `src/entities/Npc.ts` |
| how cars and people meet (moving cars pass through people, a standing car is solid, nobody is hurt) | `vehiclesVsPeople` and `SOLID_BELOW` in `src/systems/PhysicsSystem.ts` |
| a real car people drive in Sofia (size, shape, face, colours, how common) | one `car({...})` entry in `src/data/sofiaCars.ts` |
| a vehicle's real body shape (kind, bonnet, windscreen, belt line, pillars…) and face (grille, intake, lamps) | `style.shape` / `style.face` in `src/data/vehicles.ts`; turned into 3D bodies by `render/three/vehicleShape.ts`, `bodyProfile.ts` and `carFace.ts` |
| how car surfaces look (paint, glass, chrome, tyres, plates, reflections, contact shadow) | `src/render/three/carLook.ts` (only cars use PBR materials, so the reflection environment touches nothing else) |
| a vehicle part | `VEHICLE_FEATURES_3D` in `src/render/three/vehicleModel.ts` |
| a way to look at the game (V switches: first person, third person) | one entry in `src/data/views.ts` (camera rig, field of view, draw distance, placement, the devices it is offered on) |
| a phone's on-screen button (the command it gives, when it shows, where it sits) or the stick / look / HUD size on a phone | one entry in `TOUCH_BUTTONS` / `TOUCH_STICK` / `TOUCH` in `src/data/phone.ts`; laid out and fed by `game/TouchControls.ts`, drawn by `render/hud/TouchPad.ts` |
| a new source of input (on-screen controls, a pad, later a network peer) | feed the commands of `InputManager` (`hold` / `tap` / `stick` / `turn` / `zoom`); `PlayerControls` reads only commands and never asks which device gave them. Phone or computer is decided once in `core/Device.ts` (`?touch=1` to try the phone on a computer) |
| a new kind of camera (how it follows the hero / the car) | `CAMERA_RIGS` in `src/render/three/CameraRigs.ts` plus its name in `RigKind` |
| the place the player calls home | `HOME` in `src/data/buildings.ts` |
| how the minimap and the Tab map draw the district (photos, traced streets, vector fallback) | `src/render/hud/MapLayer.ts` |
| the real-world area that is played (bbox, world origin, the home district) | `src/data/mapArea.json` only, then `npm run fetch-map` and `npm run fetch-imagery`. Block numbers and street names repeat across Sofia: lookups by name (anchors, `buildings.ts`, HOME) prefer the `home` district (`preferHome` / `inHomeArea` in `world/GeoProjection.ts`) |
| something new drawn in 3D (a moving thing, a marker) | `render/three/Actors3D.ts` (people, cars, pickups, markers) or `Fx3D.ts` (effects), standing on the `ground` they are given; the city itself is Google's, never ours |
| the real ground everything stands on (Google's city seen from above, roofs and crowns cut out, kept once measured) | `render/three/TerrainMap.ts` and `GroundGrid.ts`, tunables in `GOOGLE_3D.terrain` (`src/data/google3d.ts`) |
| where parked cars stand | with baked photos: `public/imagery/cars.json` from `scripts/imagery/detectCars.mjs`, turned into spots by `world/PhotoParking.ts`, filled nearest first (`photoParked*` in `src/data/world.ts`); without: bays laid over OSM car parks (`buildParking` in `world/WorldDressing.ts`) |
| a road that is never empty (its own quota of moving cars near the player) | one entry in `busyRoads` in `src/data/world.ts` (`WORLD_CONFIG.ambient`), by its real name |
| spawning near the player (traffic, people, parked cars, anything new) | pick from a `NearPicker` (`core/NearPicker.ts`), never from a whole-map list: on a big map a random pick almost never lands nearby |
| where a new game starts, the player's car, starting behind its wheel (`playerStart`, `starterVehicle`) | `src/data/world.ts` only |
| how an OSM tag becomes a road class / building kind / land use | `src/world/osmTags.ts` |
| a way to place an anchor (`snap`: road / curb / park / yard / lane / none) | `snap()` in `src/world/WorldMap.ts` |

`tests/quest.test.ts` validates the data: every referenced id exists, every dialog
branch leads somewhere, and every mission / pickup anchor resolves **by its real
name** on the baked map, in bounds, outside walls and reachable by road.

## Conventions

- **Where code goes.** `src/Game.ts` is only the root: entities, systems, step order,
  spawning. World behaviour lives in `src/systems/`; the player's side in `src/game/`, one
  concern per file (controls, vehicle use, interaction, life, GPS, messages, session,
  presentation, the story host for quests / dialogs). A new concern gets a new module
  owned by `Game`, not new methods on it. `tests/structure.test.ts` caps file sizes.
- **HUD widgets** live one per file in `src/render/hud/` and share fonts, colours and
  helpers through `HudKit` (`hud/kit.ts`); `HudRenderer` only orders them. On a phone
  (`k.touch`) they keep clear of the notch (`k.inset`) and of the thumbs, and never
  name a key: the HUD adds `[F]` to prompts only on a computer.
- **One simulation, one view.** `src/render/three/` is the 3D view (`Scene3D`: Google's
  city plus our actors and effects; `CameraRigs`: first / third person); `src/render/hud/`
  is the HUD drawn on the 2D canvas over it. `V` switches the view, saved in
  localStorage; a game starts in third person (the device's first view in `views.ts`).
  The 3D scene is in metres (`S = 1 / M`): X east, Y up, Z south.
- The simulation is flat, the real district is not: everything drawn in 3D (and the
  camera) stands at `Scene3D.ground(x, z)`, the real ground from `TerrainMap` (flat
  without Google's tiles); Google's city never moves. Never place anything at a fixed y.
  The ground must stay put: each spot is measured once and kept (`GroundGrid`, only
  sharper tiles may correct it), and smoothed. A first version re-measured it all the
  time and made the whole view shake (owner, 2026-12-14).
- The 3D view installs `camera.projector`. Gameplay code must go through
  `camera.screenToWorld / worldToScreen / isVisible / viewBounds`. `isVisible` is a view
  cone out to the draw distance, not a rectangle, and `viewBounds` is the whole square
  around the camera: use `isVisible` to ask "can the player see this", never the bounds.
- Turning the view (the captured mouse, a finger's drag) arrives as `input.turn` and
  writes only `player.lookYaw / lookPitch` (intent, in `PlayerControls`); the point
  looked at is derived from them. W walks along the yaw. Crashes and blasts shake
  the view through `camera.addTrauma`, applied by the rigs.
- Aerial imagery is optional at runtime: `world.imagery` is null when it has not been
  baked or the page is opened with `?imagery=off`; the minimap and the Tab map then
  draw the OSM vector map. `manifest.json` `offset` calibrates the photos against the
  street data; `fetch-imagery` keeps it.

- World units are pixels at `PX_PER_METER = 14`; write gameplay constants in metres
  times `M` (`import { M } from './core/math'`). Y grows south (canvas), north is up.
- Quest and payphone locations are **anchors** resolved by `WorldMap.resolveAnchor`
  (road names, landmark names, relative map positions snapped to the road graph).
  Never hardcode raw world coordinates in `src/data/`.
- Named anchors may list alternatives (`'СБАЛОБ|Очна Болница'`) because OSM names
  get edited; always give them a `rel` fallback for the procedural map.
- Routing (GPS, police, quest snapping, unit spawns) uses `NavGraph` **core** nodes
  (`nearestCore`, `node.core`): the strongly connected heart of the network. One-way
  stubs at the map edge are not core. OSM over/underpasses are turned into real
  junctions by `linkCrossings`, and road islands are bridged in `WorldMap`.
- Police chase the player's *last known position* (`WantedSystem.lastKnownX/Y`),
  never the true one, unless an officer currently has line of sight.
- Systems talk through the typed `EventBus` (`src/core/EventBus.ts`); quests only
  observe events and the `QuestHost` interface, never other systems' internals.
- `QuestSystem` and `DialogSystem` must stay free of DOM / Game imports so they
  remain unit-testable against a fake host.
- `window.__game` / `window.__renderer` expose the running game for debugging and
  browser automation. Calling `__game.step(1 / 60)` in a loop fast-forwards the
  simulation deterministically (useful for scripted mission checks).

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server (http://localhost:5173) |
| `npm run fetch-map` | Re-bake `public/poligona_map.json` from Overpass |
| `npm run fetch-imagery` | Bake aerial tiles (minimap, Tab map), parked cars and tree crowns (kept out of the ground measurement) into `public/imagery/` (`-- --offline` to rebuild from cache) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | Vitest unit tests (data, world, quest logic, file-size caps) |
| `npm run check` | typecheck + tests + build (the pre-commit hook) |
| `npm run smoke` | browser smoke test of the core loop, screenshots in `.smoke/` (`-- --headed` to watch) |
| `npm run showroom -- octavia,golf` | photograph vehicles side by side from eye height in `.smoke/showroom/`, for tuning how cars look |
| `npm run verify` | `check` then `smoke`: run before calling any change done |
| `npm run build` | Typecheck + production build into `dist/` |
