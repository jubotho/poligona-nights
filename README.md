# Poligona Nights

A peaceful open-world driving game that runs in the browser, set on the **real street
and building layout of Poligona, Sofia** and a kilometre around it on every side
(about 3.2 × 3 km, including parts of Mladost, Druzhba and Slatina; the area is
`src/data/mapArea.json`). The 3D world streams in 200 m cells around the camera.
Drive Tsarigradsko Shose, answer ringing payphones, outrun the police through the
panel-block yards and work your way through four missions. Nobody gets hurt: there
are no weapons and no blood, the police only arrest, and cars pass through people.

- **Built to be recognised by people who live there**: real building footprints,
  aerial photos as ground and rooftops, block numbers on the roofs, street names on
  the road, real facade colours for the blocks listed in `src/data/buildings.ts`,
  and a HOME marker.
- **Third person or first person** (Three.js): a game starts in third person, `V`
  switches to first person and back. A phone plays in third person only.
- Vite + TypeScript (strict) + Vitest. One runtime dependency: `three`.
- Characters, vehicles, effects, UI and all sound are procedural.
- Real OpenStreetMap geometry (≈700 roads, ≈230 buildings, real street and
  landmark names) baked into `public/poligona_map.json`
- Fixed 60 Hz simulation with interpolated rendering
- Content (vehicles, people, dialogs, missions) lives in `src/data/`

Map data © OpenStreetMap contributors (ODbL). Aerial imagery © Esri, Maxar,
Earthstar Geographics — **third-party, for personal use only**: `public/imagery/`
is git-ignored and must not be committed, published or redistributed.

## Setup

```bash
npm install
npm run dev          # http://localhost:5173
```

The baked map is committed, so no network access is needed to play. To refresh it
from OpenStreetMap:

```bash
npm run fetch-map              # one Overpass request, writes public/poligona_map.json
npm run fetch-map -- --offline # re-process the cached raw response, no network
```

If `public/poligona_map.json` is missing at runtime the game makes a single live
Overpass request, and if that fails too it generates a procedural district.

### Aerial imagery

The photos are not in the repository. Bake them once (about 1,100 small tiles, ~50 MB
on disk including the cache):

```bash
npm run fetch-imagery              # download missing tiles, then rebuild everything
npm run fetch-imagery -- --offline # no network: rebuild from scripts/.cache/imagery
```

The script downloads each tile once into `scripts/.cache/imagery`, then writes to
`public/imagery/`:

- colour-balanced tiles for five zoom levels plus `manifest.json` (the provider
  encodes every tile separately; without balancing the ground looks like a patchwork),
- `canopy.json` — tree crowns found in the photos, so trees stand where they really stand,
- `surfaces.json` — streets the photos show to be dirt tracks, so they are not
  painted as tarmac.

`manifest.json` also holds two hand-tuned values that survive re-baking: `offset`
(metres to shift the photos so they line up with the street data) and `lean`
(how far a rooftop is displaced in the photos per metre of building height, used
to pull each roof back over its footprint).

Without `public/imagery/` the game still runs, with procedural ground and roofs.

### Google's 3D city

The city on screen is Google's Photorealistic 3D Tiles, streamed live with the
owner's Map Tiles API key. Put it in `.env.local` (git-ignored, never commit it):

```bash
VITE_GOOGLE_TILES_KEY=...
```

Each page load opens one billed session. Without the key (or with `?google=off`)
the game plays on a plain ground. The player's browser keeps downloaded tiles for
30 days (`public/google-tiles-sw.js`); that needs HTTPS (or localhost).

### Deploying (Vercel)

Import the GitHub repository in Vercel: it detects Vite (`npm run build`, output
`dist/`). Then:

- set `VITE_GOOGLE_TILES_KEY` under *Settings → Environment Variables* and
  redeploy. A `VITE_` variable is built into the page, so anyone can read the key:
  in Google Cloud Console restrict it to the **Map Tiles API** and to your site's
  addresses (*HTTP referrers*, e.g. `https://your-project.vercel.app/*`), and set
  a daily quota or budget alert, since every visit opens a billed session;
- the aerial photos are never deployed (`public/imagery/` is git-ignored and in
  `.vercelignore`): online, the minimap and the Tab map draw the OpenStreetMap
  streets, and parked cars stand in OSM car parks.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | Unit tests (projection, spatial hash, nav graph, quest machine, dialogs, real-map anchors) |
| `npm run build` | Typecheck + production bundle in `dist/` |
| `npm run preview` | Serve the production bundle |

## Controls

| Key | Action |
| --- | --- |
| `W A S D` / arrows | Move on foot · drive (throttle, brake / reverse, steer) |
| `Space` | Dash-roll on foot · handbrake drift in a vehicle |
| Mouse | Look around |
| `F` or `E` | Get in / out of the nearest vehicle · answer a payphone · talk |
| `Tab` | Full-screen tactical map — drag to pan, scroll to zoom, click to set a GPS waypoint |
| `T` | Cycle time of day: Golden Sofia Afternoon → Neon Dusk → Midnight |
| `V` | Switch between third and first person (remembered; a game starts in third) |
| `H` | Horn |
| `M` | Mute audio |
| `Esc` / `P` | Pause, controls and stats |

In dialogs: `Space` / `Enter` / click advances, `1`–`4` or a click picks an answer.

### On a phone or tablet

The game notices a touch screen (try it on a computer with `?touch=1`), plays in
third person only and draws its own controls; hold the phone sideways.

| Where | What |
| --- | --- |
| Left thumb, in a car | `◀` `▶` steer (slide between them) |
| Right thumb, in a car | `GAS`, `BRAKE` (then reverse), `DRIFT`, `HORN` |
| Orange `GET OUT` | Leave the car |
| Left thumb, on foot | A stick that appears where you touch: walk |
| Big button, on foot | What you can do here: get in, answer a payphone, talk |
| Drag anywhere else | Look around |
| Minimap | Tap: the map (drag, pinch to zoom, tap = waypoint, `✕` closes) |
| `❚❚` | Pause |

While you play, the screen does not dim (in menus and paused it may again). On
Android the game fills the screen when play starts. On an iPhone, *Share → Add
to Home Screen* gives it the whole screen and keeps the 30-day tile cache (in a
Safari tab, Safari clears it after 7 days without a visit). A phone draws the city a
little less sharp and holds fewer tiles in memory (`GOOGLE_3D.phone`), so the
browser does not close the page; the cache itself is the same 30 days.

## How it plays

- **Missions** start at ringing payphones (pink GPS arrow, pink blip on the
  minimap). Each call is a branching conversation: accept, negotiate a 25% bonus,
  ask for a tip (marks a place on your map) or decline.
  1. *Tsarigradsko Boost* — take a coupe from The Mall, shake two stars, deliver it.
  2. *Yellow Cab Hustle* — borrow a yellow taxi, collect a courier at the Gabco
     post office, keep ahead of the two saloons tailing you, drop him at Liguria.
  3. *The Block Fund* — talk Kiro “Kyufteto” off Petar Protich into giving the
     block’s money back (kindly, or with a little shame for a bonus), then bring it
     to Bai Stoyan.
  4. *Midnight Escape* — trip the alarm at the BNB print works, grab the getaway
     van, stay out of handcuffs for 45 seconds, vanish to the safehouse.
- **Wanted level** (1–5 stars): taking cars needs witnesses; police hunt your *last
  known position*, so breaking line of sight and moving on is how you escape. The
  stars blink while the search clock runs. More stars bring more police cars; the
  police never shoot, they box you in and arrest you.
- **A peaceful game** (owner’s decision, 2026-12-15): no weapons, no blood, nobody
  attacks you, and your car passes through people like ghosts. The armed game of
  v1.3.0 lives on in that git tag.
- Progress (cash, completed missions, stats) saves to `localStorage`.

## Project layout

```text
scripts/fetch-map.mjs       Overpass → public/poligona_map.json (with raw cache + offline mode)
scripts/fetch-imagery.mjs   Aerial tiles → public/imagery (balanced tiles, tree crowns, dirt tracks)
public/poligona_map.json    Baked OSM data
public/imagery/             Baked aerial photos (git-ignored, personal use only)
src/
  main.ts                   Bootstrap + fixed-timestep loop (60 Hz step, interpolated render)
  Game.ts                   Simulation root: live entities, systems, step order, spawning
  game/                     The player's side, one concern per file: PlayerControls (input →
                            intent), VehicleUse (cars, wrecks, family car), Interaction ([F],
                            pickups), PlayerLife (damage, respawn), Gps, Messages, Session
                            (new / continue / save), Presentation (camera, audio mix),
                            StoryHost (bridge to quests / dialogs), QuestActions (QUEST_ACTIONS)
  core/                     EventBus, InputManager, Camera, AudioSynth, SaveSystem, math
  world/                    GeoProjection, OsmParser (+ osmTags: tag → road class / building
                            kind / land use, osmGeometry), NavGraph (A*), SpatialHashGrid,
                            WorldMap (collision, rays, roads), Anchors (anchor → position),
                            WorldDressing (junctions, crossings, parking, lamps, trees,
                            street labels), MapLoader, ProceduralMap, Imagery
  entities/                 Player, Vehicle (arcade physics), Npc (AI brains)
  systems/                  Physics, VehicleAI, Traffic, Pedestrian, Wanted, Fx,
                            Quest (step-type registry), Dialog
  data/                     ← all content lives here
  render/                   Renderer (picks the view), PortraitRenderer, ImageryLayer
                            (streams photo tiles), roadPaint (lane paint rules), and the 2D
                            view: TextureCache, MapRenderer, EntityRenderer, FxRenderer
  render/hud/               HudRenderer's widgets, one per file, sharing HudKit (kit.ts)
  render/map2d/             2D map layers: Ground, Shadow, Props, Building, Tactical over
                            MapGeometry (paths precomputed once)
  render/sprites/           2D vehicle sprites + VEHICLE_FEATURES, ObjectRenderer (pickups,
                            payphones, projectiles, beacons)
  render/three/             The 3D view: Scene3D (camera, sun, projection hooks), Ground3D
                            (photos, tarmac, paint), City3D (buildings), StreetFurniture3D
                            (trees, lamps, HOME sign), Actors3D (sync with entities) over
                            vehicleModel (+ VEHICLE_FEATURES_3D), personModel, propModels,
                            Fx3D, textures
scripts/                    fetch-map, fetch-imagery, smoke (browser test of the core loop)
tests/                      Vitest suites
```

## Adding content

Everything below is a data change only. Run `npm run typecheck && npm run test`
afterwards — the content test suite checks that every id you reference exists and
that every mission location resolves on the real map.

### Add a vehicle

Append an entry to `VEHICLES` in `src/data/vehicles.ts`:

```ts
{
  id: 'minibus', name: 'Marshrutka',
  length: 5.9, width: 2.1, mass: 2600, maxSpeed: 26, reverseSpeed: 7, accel: 5.2, brake: 13,
  grip: 19, driftGrip: 6, steer: 0.48, health: 220,
  colors: ['#e9e6dc', '#f2c21a'],
  trafficWeight: 1.5, parkedWeight: 0.5, driver: 'civilian', crew: [], siren: false,
  engine: { idle: 44, range: 100, rough: 0.75 },
  style: { cabinStart: 0.12, cabinEnd: 0.9, corner: 0.18, taper: 0.04, roof: 'body', glass: '#1b242e', trim: '#2a2a2a' },
  features: ['roofRibs'],
},
```

`trafficWeight` / `parkedWeight` decide how often it appears on the streets and in
parking bays. Handling, collision size, engine sound and the top-down sprite are
generated from the numbers. `features` are optional sprite parts
(`taxiSign`, `checker`, `lightbar`, `policeLivery`, `spoiler`, `stripe`, `cargo`,
`bullbar`, …) — see `VEHICLE_FEATURES` in `src/render/sprites/vehicleFeatures.ts`. A unit
with `crew` and `siren: true` can be listed in `POLICE_RESPONSE` in
`src/data/wanted.ts` to join the police response.

### Add a kind of person

Append to `NPC_TYPES` in `src/data/npcs.ts`: pick a `brain`
(`civilian`, `police`, `follower`, `contact`), speeds, sight range and a
`look` palette. `ambientWeight > 0` puts them on the pavements.

### Add a character and a dialog

1. `src/data/characters.ts` — a `CharacterDef` with a `portrait` spec (skin, hair
   style, beard, glasses, hat, extras…). The portrait is drawn from it.
2. `src/data/dialogs.ts` — a `DialogTree`: nodes with `speaker`, `text`, `next` or
   `choices`. Choices carry a `tone` (`accept` / `push` / `ask` / `decline`) and
   `effects`:

   | Effect | Result |
   | --- | --- |
   | `{ type: 'startQuest', quest }` | Starts the mission when the conversation ends |
   | `{ type: 'bonus', quest, mult }` | Multiplies that mission’s payout |
   | `{ type: 'intel', at, label }` | Marks an anchor on the map |
   | `{ type: 'cash', amount }` | Pays (or charges) the player |
   | `{ type: 'setFlag', flag, value }` | Per-conversation flag; pair with `hideIfFlag` on a choice |
   | `{ type: 'action', action }` | Runs any quest action (see below) |
   | `{ type: 'outcome', value }` | Result string reported in `DIALOG_ENDED` |

### Add a mission

Append a `QuestDef` to `QUESTS` in `src/data/quests.ts`. A mission is a payphone
anchor, an offer dialog and a chain of steps:

```ts
{
  id: 'mall_run', title: 'Mall Run', tagline: 'In and out before the coffee gets cold.',
  giver: 'vasko',
  payphone: { kind: 'landmark', name: 'McDonald', snap: 'curb', fallback: { kind: 'rel', u: 0.3, v: 0.7, snap: 'curb' } },
  requires: ['midnight_escape'],
  reward: 4000,
  offer: 'offer_mall_run',
  steps: [
    { type: 'GO_TO_LOCATION', at: { kind: 'landmark', name: 'The Mall', snap: 'curb' }, radius: 8, text: 'Get to {place}' },
    { type: 'SURVIVE_TIMER', seconds: 30, text: 'Hold out — {time}', onStart: [{ do: 'setWanted', level: 2, mode: 'atLeast', hold: 30 }] },
    { type: 'LOSE_WANTED_LEVEL', text: 'Lose the heat' },
  ],
  completeText: 'Smooth.', failText: 'Sloppy.',
},
```

**Step types**: `GO_TO_LOCATION`, `TALK_TO_NPC`, `STEAL_VEHICLE`,
`LOSE_WANTED_LEVEL`, `DELIVER_VEHICLE`, `SURVIVE_TIMER`.
Options per step: `at` + `radius`, `tag` (the vehicle / NPC / pickup it is
about), `vehicleType`, `dialog`, `seconds`, `orWantedCleared`, `maxWanted`,
`inVehicle`, `withNpc`, `protect` (cars that must not be wrecked), and `onStart` /
`onDone` action lists.

**Actions**: `spawnVehicle`, `spawnNpc`, `spawnPickup`, `chase`, `setWanted`,
`dismiss`, `follow`, `despawn`, `message`, `setTime`, `giveCash`.

**Anchors** describe places by what they are, never by coordinates:

| Anchor | Meaning |
| --- | --- |
| `{ kind: 'landmark', name }` | Named OSM place or building (substring; `A\|B` lists alternatives) |
| `{ kind: 'road', name, t }` | A point `t` (0–1) along a named street |
| `{ kind: 'junction', a, b }` | Where two named streets meet |
| `{ kind: 'near', of, dist, bearing }` | Offset in metres from another anchor |
| `{ kind: 'rel', u, v }` | Fraction of the map (used as `fallback`) |

`snap` chooses where the point lands: `road` (carriageway), `curb` (pavement),
`park` (parked beside the carriageway, parallel to it), `yard` (hidden service road /
courtyard) or `none`. Always give named anchors a
`fallback` so the mission still works on the procedural map.

### Make a building look right

The street data only knows footprints, so `src/data/buildings.ts` holds what a
block really looks like. Match it by block / house number or name exactly as mapped,
or by OpenStreetMap way id:

```ts
{ match: 'бл. 55', wall: '#6c70b6', trim: '#e8e8f0' },   // facade and balcony colours
{ match: 908987206, wall: '#ad5442', levels: 3 },          // unnamed building: fix the height too
```

Only the blocks listed there have their real colours; every other building is painted
in neutral tones, because the street data carries no colours and the aerial photos
cannot supply them (sunlit walls wash out to white). `HOME` in the same file names the
building that gets the HOME marker. `tests/world.test.ts` fails if an entry no longer
matches a real building.

### Where the game starts, and the family car

`playerStart` and `starterVehicle` in `src/data/world.ts` are anchors like any other.
The game opens on ул. „Иван Абаджиев“ in front of бл. 55, beside the car named in
`starterVehicle` (an entry of `src/data/vehicles.ts`). That car belongs to the player:
driving off in it is not a theft, the ambient traffic never clears it away, and after a
wreck a new one is parked in the same place once nobody is looking. The 3D camera looks
north, so keep the start beside a tall block, not straight north of it, or the game
opens on a see-through building.

### Engine extension points

New *behaviours* are engine work, each with a small registry:

- a new objective kind → `STEP_HANDLERS` in `src/systems/QuestSystem.ts`
- a new quest / dialog verb → `QUEST_ACTIONS` in `src/game/QuestActions.ts`
- a new AI behaviour → `BRAINS` in `src/entities/Npc.ts`
- a new vehicle part → `VEHICLE_FEATURES` in `src/render/sprites/vehicleFeatures.ts` (2D sprite)
  and `VEHICLE_FEATURES_3D` in `src/render/three/vehicleModel.ts` (3D model)
- a new facade type → `FACADE_STYLES` in `src/render/three/textures.ts`
- a new lighting mood → `TIME_PRESETS` in `src/data/timeOfDay.ts`

## Debugging

The running game is exposed as `window.__game` (and the renderer as
`window.__renderer`). Handy in the console:

```js
__game.wanted.setLevel(3)            // instant heat
__game.quests.start('midnight_escape')
__game.world.stats                   // what was loaded from the map
__renderer.stats                     // roads / buildings / vehicles drawn this frame
__renderer.setMode('2d')             // or '3d'
```
