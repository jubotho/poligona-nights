# Non-negotiable engine rules

1. **Fixed 60 Hz simulation.** All gameplay runs in `Game.step(dt)` with `dt = 1/60`,
   driven by the accumulator in `src/main.ts`. Rendering interpolates between the
   previous and current transform (`px/py/pangle` → `x/y/angle`) with the accumulator
   alpha. Never put gameplay logic in a render path, never use a variable timestep.
2. **One seed.** Gameplay randomness comes only from `g.rng` (effects: `fx.rng`), a
   seeded `Rng` (`core/math.ts`); `?seed=123` replays one. `Math.random` is only for
   the view and the sound.
3. **Simulation apart from the view.** Nothing outside `src/render/` imports from it.
   The simulation touches the browser only at its edges (input, sound, device, saving,
   map loading), listed in `tests/architecture.test.ts`. `src/` never loads `server/` or a
   Node module, and `src/data/` takes only types from engine code (`import type`). Imports
   are held to this by `tests/imports.test.ts`.
4. **Data-driven content.** A vehicle, NPC type, character, dialog, pickup or quest is
   only a new entry in `src/data/`. Engine code (`core/`, `world/`, `entities/`,
   `systems/`, `game/`, `render/`) reads the registries generically and never names
   or `switch`es on a content id. New *behaviours* are engine work, new *content* data.
5. **No monoliths.** Split a file past 1300 lines into focused modules by
   responsibility (`tests/structure.test.ts`).
6. **Imagery and sound.** Aerial photos baked by `npm run fetch-imagery` into `public/imagery/`
   are the minimap and the Tab map and show where parked cars stand; keep the
   attribution on the menu and the map. People are real rigged bodies with recorded
   animation (Microsoft Rocketbox, `npm run build-people` into `public/people/`, served by
   our server); vehicles, effects and UI are drawn in code, and so is a face in a portrait until it
   has a painted one. The story's painted pictures (covers, ends, faces: `npm run story-art` into
   `public/art/`) are drawn ahead, looked at by a person and kept in git. Sound is real: recordings, cut by `npm run build-sounds` (what is cut from
   which recording: `scripts/sounds/sounds.json`) into `public/sounds/`, served by our
   server, loaded on first use (`core/SoundBank.ts`) and played through Web Audio
   (`core/AudioSynth.ts`; the city around the player: `core/CitySound.ts`; a recorded
   engine: `core/LoopEngine.ts`); a sound with no recording yet is synthesised there until
   it gets one, and is the stand-in while a recording loads. The car radio's music
   (`npm run build-radio`, `core/RadioPlayer.ts`) is made ahead of time too, and is heard
   a 20-second piece at a time: a whole song decoded is some 60 MB, too much for a phone.
   So are the police radio's voices (`npm run build-voices` into `public/voices/`), kept
   clean: the sound of the set is put on them as they are played (`core/radioVoice.ts`).
   A real station (`live` in `src/data/radio.ts`) is the one sound not from our server: the
   page of a player sitting in a car with it on reads its stream (`core/LiveRadio.ts`), one line
   at a time, let go as the dial leaves; never through an `<audio>` element, which on an
   iPhone gives Web Audio nothing of a live stream. Tests and `smoke` (`?live=off`) ask no station.
7. **Never hammer Overpass, Google Places, Wikimedia or the imagery server.** OSM is
   fetched once into `data/map/osm.json` (`npm run fetch-map`), aerial tiles once
   into `public/imagery/` (raw downloads in `scripts/.cache/imagery`, `--offline`
   rebuilds from them). Real places come only from our server's places import (`npm run
   fetch-places`, on the machine): every answer kept in its `raw/` and never asked again,
   a call budget a run and a Google dollar cap a month. The game loads only local files
   and our server; live Overpass and the procedural map are fallbacks for a missing map
   file. Never fetch from module top level, HMR handlers or tests.
8. **Google's 3D Tiles** (`render/three/GoogleTiles3D.ts`) come only from our server:
   the page asks `/v1/3dtiles/…` on its own site and never holds a token or key
   (`tests/architecture.test.ts`). The server (`server/tiles.ts`; in development Vite's
   server, `vite.config.ts`) keeps every tile on its disk for good and fetches one it does
   not have through Cesium ion with `CESIUM_ION_TOKEN` (Google refuses the tiles to a
   project billed in the EEA), else with `GOOGLE_TILES_KEY` (on the machine: Parameter
   Store; locally: `.env.local`; never commit either). A session (billed) is opened only
   for a tile not on that disk and used for `server.sessionHours`, and only for a tile a
   tileset on that disk names. Those names are kept as hashes in a file beside the tiles
   (`server/tileNames.ts`), shared by the servers on the disk: what a server does when it
   starts, or for a tile, never grows with the tiles kept, and it holds no tileset's text.
   Automated runs (`smoke`, `showroom`) open the page with `?google=off`. The browser keeps tiles for
   `cacheDays` (30) days (`public/google-tiles-sw.js`; a 404 from our server, a tile its disk never heard of, drops the kept tilesets; tilesets are asked past the HTTP cache, which keeps them only a day), phones too: a phone may hold
   fewer tiles in memory (`GOOGLE_3D.phone`), never a shorter cache. A computer that says it
   has more memory holds more (`GOOGLE_3D.memory.device`: at most a fifth of what it says). Always show the
   attribution. How they load: `src/data/google3d.ts`; how sharp they are: `QUALITY` in
   `src/data/quality.ts`; how often they are gone through (never while nothing changed, a
   few times a second while the view goes straight on, at once when it turns):
   `GOOGLE_3D.pace`, `render/three/tilesPace.ts`; when a tile that did not come is asked
   for again (a while later, twice as long each time it fails): `GOOGLE_3D.again`,
   `render/three/tilesAgain.ts`.
9. **Safe commits.** `npm run check` (typecheck + tests + build) runs in the pre-commit
   hook (`.githooks/`, set up by `npm install`); never bypass it.
10. **Smoke when it matters.** The smoke test is heavy (about a minute of several
   browsers and servers, one run on the machine at a time: a second one waits): it is for the core loop, not for every small
   thing. `npm run verify` decides from the change since `origin/main`
   (`scripts/verify.mjs`, which says why): it runs smoke when the loop's code changed
   (`src/Game.ts`, `main.ts`, `game/`, `systems/`, `entities/`, `net/`, `world/`,
   `core/`, `data/vehicleProfile.ts`, `server/`, the 3D scene and camera, `smoke.mjs`, `scripts/smoke/`, the packages) by more than
   a small fix (40 lines) or by a file new or gone. A word, a box on a screen, a HUD
   widget, data, looks, docs, tests and scripts are done with `check` alone. Your
   judgement goes over the script's: `-- --smoke` when you know a small change can
   break the loop (a step's order, the netcode, joining), `-- --fast` when a big one
   cannot (a rename, a move). Never run smoke on its own just to be safe. When another
   smoke run is going on on the machine (another session's), `verify` skips smoke and the
   change goes to `main` on `check` alone: never wait for a turn (`-- --wait` only if asked).

## Ownership

`owner` on a vehicle, person or pickup is one `Slot.id`, or 0 for the world's. Vehicle
and person descriptions send this number. For pickups the server filters the list for each
player and sends no owner. The browser gives those pickups owner 0. Use the helpers in
`src/entities/ownership.ts` to decide who may act.

- `ownedBy(o, slot)`: this player's alone. A quest's verbs, its tags and a release act only
  on these. Two players on one quest have things of the same tags, so never match by tag alone.
- `openTo(o, slot)`: the world's or this player's. It decides who may pick up a pickup, be told
  of it in a snapshot, talk to a person or take an empty persistent vehicle.
- `letGo` and `letGoPerson`: back to the world, with no owner and no tag. The caller adds what
  its case needs (stepping out of a car, ending a conversation).

Being seen is a separate question. Every player near is told of another's cars and people,
because they are part of the street. Only pickups are hidden. What nobody owns is never
released with a player. A car whose quest has ended loses its tag and keeps its owner, until
that player leaves or starts anew. `tests/ownership.test.ts` holds these rules with two slots.
