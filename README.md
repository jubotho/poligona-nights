# Poligona Nights

An open-world crime/action game that runs in the browser, set on the **real street
and building layout of Poligona, Sofia** and a kilometre around it on every side
(about 3.2 × 3 km, including parts of Mladost, Druzhba and Slatina; the area is
`src/data/mapArea.json`). The 3D world streams in 200 m cells around the camera.
Steal cars on Tsarigradsko Shose, answer ringing payphones, outrun the police
through the panel-block yards and work your way through four missions.

- **Built to be recognised by people who live there**: real building footprints,
  aerial photos as ground and rooftops, block numbers on the roofs, street names on
  the road, real facade colours for the blocks listed in `src/data/buildings.ts`,
  and a HOME marker.
- **Two views of the same game**: a tilted 3D view (default, Three.js) and the
  original top-down 2D view (Canvas 2D). `V` switches between them.
- Vite + TypeScript (strict) + Vitest. One runtime dependency: `three`.
- Characters, vehicles, effects, UI and all sound are procedural.
- Real OpenStreetMap geometry (≈700 roads, ≈230 buildings, real street and
  landmark names) baked into `public/poligona_map.json`
- Fixed 60 Hz simulation with interpolated rendering
- Content (weapons, vehicles, people, dialogs, missions) lives in `src/data/`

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
| Mouse | Aim in world space |
| Left click | Fire / punch (hold for automatic weapons) |
| `1`–`5` / scroll | Switch weapon |
| `R` | Reload |
| `F` or `E` | Enter / exit / hijack the nearest vehicle · answer a payphone · talk |
| `Tab` | Full-screen tactical map — drag to pan, scroll to zoom, click to set a GPS waypoint |
| `T` | Cycle time of day: Golden Sofia Afternoon → Neon Dusk → Midnight |
| `V` | Switch between the 3D view and the top-down 2D view (remembered) |
| `H` | Horn |
| `M` | Mute audio |
| `Esc` / `P` | Pause, controls and stats |

In dialogs: `Space` / `Enter` / click advances, `1`–`4` or a click picks an answer.

## How it plays

- **Missions** start at ringing payphones (pink GPS arrow, pink blip on the
  minimap). Each call is a branching conversation: accept, negotiate a 25% bonus,
  ask for intel (marks a cache on your map) or decline.
  1. *Tsarigradsko Boost* — steal a coupe by The Mall, shake two stars, deliver it.
  2. *Yellow Cab Hustle* — hijack a yellow taxi, collect a courier at the Gabco
     post office, survive an ambush, drop him at Liguria.
  3. *Panelka Shakedown* — confront Kiro’s crew off Petar Protich: talk two of
     them into leaving or start the firefight for a bonus, then recover the stash.
  4. *Midnight Escape* — trip the alarm at the BNB print works, grab the getaway
     van, survive a three-star raid for 45 seconds, vanish to the safehouse.
- **Wanted level** (1–5 stars): crimes need witnesses; police hunt your *last
  known position*, so breaking line of sight and moving on is how you escape. The
  stars blink while the search clock runs. One star means arrest, two or more
  means gunfire, four brings SWAT vans.
- **Weapons**: fists, 9mm Makarov, Micro-SMG (the only one that fires from the
  driver’s seat), pump shotgun, RPG-7. Unlocked by mission rewards, map pickups
  and what your enemies drop.
- Progress (cash, weapons, completed missions, stats) saves to `localStorage`.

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
  entities/                 Player, Vehicle (arcade physics), Npc (AI brains), Projectile
  systems/                  Physics, VehicleAI, Traffic, Pedestrian, Wanted, Weapon, Fx,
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

### Add a weapon

Append an entry to `WEAPONS` in `src/data/weapons.ts`:

```ts
{
  id: 'ak', name: 'AK-47', slot: 6, kind: 'gun',
  damage: 28, fireInterval: 0.11, auto: true, magSize: 30, reloadTime: 1.9, pickupAmmo: 120,
  pellets: 1, spread: 0.035, bloom: 0.014, bulletSpeed: 75, range: 55, knockback: 2,
  recoil: 4, shake: 0.12, driveBy: false, loudness: 1, projectile: 'bullet', headshotChance: 0.06,
  casing: 'brass', muzzleFlash: 1.1,
  sound: { noise: 0.1, filter: 4200, tone: 320, toneEnd: 90, gain: 0.8 },
  held: { length: 0.95, width: 0.12, color: '#3a2a1c', twoHanded: true },
  icon: { barrel: 0.75, body: 0.5, stock: true, mag: true, tube: false, color: '#c79a66' },
},
```

`slot` is the number key and HUD position; the projectile, spread, reload, sound,
in-hand sprite and HUD icon all come from the entry. To make it obtainable add a
pickup to `PICKUPS` in `src/data/world.ts`
(`effect: { type: 'weapon', weapon: 'ak', ammo: 60 }`) and place it in
`WORLD_CONFIG.pickups`, give it to an NPC type (`weapon: 'ak'` in `npcs.ts`), or
make it a mission `rewardWeapon`. `explosion: { radius, damage }` plus
`projectile: 'rocket'` turns it into a launcher; `driveBy: true` lets it fire from
the driver’s seat.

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
(`civilian`, `police`, `hostile`, `follower`, `contact`), stats, a weapon id and a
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
`ELIMINATE_TARGET`, `LOSE_WANTED_LEVEL`, `DELIVER_VEHICLE`, `SURVIVE_TIMER`.
Options per step: `at` + `radius`, `tag` (the vehicle / NPC / target group it is
about), `vehicleType`, `dialog`, `seconds`, `orWantedCleared`, `maxWanted`,
`inVehicle`, `withNpc`, `protect` (tags that must survive), and `onStart` /
`onDone` action lists.

**Actions**: `spawnVehicle`, `spawnNpc`, `spawnPickup`, `ambush`, `setWanted`,
`makeHostile`, `dismiss`, `follow`, `despawn`, `message`, `setTime`, `giveWeapon`,
`giveArmor`, `giveCash`.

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
__game.player.giveWeapon('rpg', 10)  // toys
__game.quests.start('midnight_escape')
__game.world.stats                   // what was loaded from the map
__renderer.stats                     // roads / buildings / vehicles drawn this frame
__renderer.setMode('2d')             // or '3d'
```
