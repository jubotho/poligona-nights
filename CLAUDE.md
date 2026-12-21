# Poligona Nights — how to work here

A fun open-world browser game for players from 13 up and adults, never violent to
people, on the real streets and blocks of Poligona, Sofia and a kilometre around it
(`src/data/mapArea.json`), played in first or third person (Three.js) inside Google's
Photorealistic 3D Tiles. Vite + TypeScript (strict) + Vitest. An original game: own
title, characters, missions and art; never copy names, characters, art or text from
existing games.

The owner is the product person and writes in Bulgarian; you own the code. The game
will grow a lot (see *Planned*), so **every change must leave the next one cheap**.
Why each rule exists, with the owner's words and dates: `docs/decisions.md`.

## Every task

**Before you write code**
1. Read *Planned* and *Architecture debt* below and the entries of
   `docs/decisions.md` that touch your task.
2. Does the task fit an extension point in the table below? If not, the engine needs a
   new one first: a registry, a step kind, a brain, a verb, a data field, a new module
   instead of a bigger one. Make that its own verified commit, then build on top.
3. Does it bring a *Planned* feature closer, or make it harder? The game is played by
   several people at once (the shared world): nothing new may assume a single player,
   unseeded randomness, or state that cannot be serialised.

**While you work**
- Content is data (`src/data/`); engine code reads registries and never names content.
- **Every commit is a version and tells the player what is new**: one or more lines
  `Ново: <a short Bulgarian sentence>` (at most 70 characters) in its message, or
  `Ново: -` when nobody playing sees it. The start screen lists the newest five; the
  `commit-msg` hook refuses a commit without one.
- One change per commit. Several agents work in parallel worktrees: rebase on `main`
  before you start and before you push, and push as soon as `npm run verify` passes.
  Never leave finished work only on your machine.
- For a big change (a new subsystem, multiplayer, a refactor across many modules) ask
  an independent reviewer (a subagent given the diff and this file) before committing.
- Subagents always run on the newest Opus model: never Sonnet or Haiku, for any task,
  however small (the owner's rule).

**Before you call it done**
- `npm run verify` passes: `check` always, `smoke` only when the change can break the
  core loop (*Smoke when it matters* below). A new feature the player must be able to
  do gets a smoke step; a new rule that code can break, a test in
  `tests/architecture.test.ts`.
- This file is still true: the extension-point table, *Planned*, *Architecture debt*.
  Delete a debt entry you paid off; add one you had to leave.
- A new decision of the owner is recorded in `docs/decisions.md`, in the same commit.
- Tell the owner, in Bulgarian and in a sentence or two, what changed architecturally
  and why.

## Product rules (details in `docs/decisions.md`)

- **Recognisable.** People who live there, their kids first, must recognise their
  district: prefer real data (Google's city, OSM streets, block numbers, street
  names, aerial photos) over invented detail.
- **Fun for 13 and up, never violent to people.** The players are teenagers from 13
  and adults: the game must be fun and cool, never sterile. Machines may fight
  machines (cars ramming each other in a race or an arena, one day a battle in the
  air), but a person is never hurt: nobody is run over, hit or killed, there is no
  blood, no firearm and nothing that looks like one, and none of the brutality of the
  big crime games. What may be shot at a person is frost: snowballs and toy-like frost
  blasters that chill and freeze for a few seconds, a comic ice statue that shakes it
  off (`docs/tasks/frost.md`); freezing a passer-by brings a star, never a reward, and
  players freeze each other only when both chose to. The police chase, freeze and
  arrest, a crew's cars only tail you, moving cars pass through people like ghosts.
  Only the player can end up in hospital, by staying in a burning car. The armed game
  is in git tag `v1.3.0`; never bring back its weapons or violence against people.
- **Bulgarian.** Every word the player reads is Bulgarian, in `TEXT`
  (`src/data/text.ts`), the story data or a commit's `Ново:` lines. Code, comments,
  commits and docs are English;
  credits for map data and imagery stay as their owners write them.
- **Small.** Only Google's city with first and third person. The top-down and tilted
  views and our own drawn city are in git tag `v1.2.0`; do not bring them back unless
  asked. Google's trees stay as they are.
- **Phones too.** Every feature works by touch (a button in `src/data/phone.ts`, a
  smoke phone step for a new one); a phone plays in third person only.
- **Ours first, by judgement.** As a rule of thumb, what the player's browser loads
  comes from our own server (poligona.net on our EC2): the page, Google's 3D tiles (kept
  on its disk the first time anyone asks for one), the aerial photos, and likely what
  comes next (places, their photos, the game). Keeping and serving things ourselves is
  usually better: faster for players, fewer billed calls, nothing secret in the page.
  It is not absolute: weigh each case soberly (cost, size, how fresh it must be, how
  much code it adds) and say why when you choose otherwise.
- **Licences are the owner's.** Licences and terms of use (Cesium ion, Google's tiles,
  the imagery, any data) are the owner's to handle: never research, raise or warn
  about them, nor add steps for them to a plan: they are a settled question. We only
  write code.

## Non-negotiable engine rules

1. **Fixed 60 Hz simulation.** All gameplay runs in `Game.step(dt)` with `dt = 1/60`,
   driven by the accumulator in `src/main.ts`. Rendering interpolates between the
   previous and current transform (`px/py/pangle` → `x/y/angle`) with the accumulator
   alpha. Never put gameplay logic in a render path, never use a variable timestep.
2. **One seed.** Gameplay randomness comes only from `g.rng` (effects: `fx.rng`), a
   seeded `Rng` (`core/math.ts`); `?seed=123` replays one. `Math.random` is only for
   the view and the sound.
3. **Simulation apart from the view.** Nothing outside `src/render/` imports from it.
   The simulation touches the browser only at its edges (input, sound, device, saving,
   map loading), listed in `tests/architecture.test.ts`.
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
   our server); the faces in portraits, vehicles, effects and UI are drawn in code. Sound is real: recordings, cut by `npm run build-sounds` (what is cut from
   which recording: `scripts/sounds/sounds.json`) into `public/sounds/`, served by our
   server, loaded on first use (`core/SoundBank.ts`) and played through Web Audio
   (`core/AudioSynth.ts`; the city around the player: `core/CitySound.ts`; a recorded
   engine: `core/LoopEngine.ts`); a sound with no recording yet is synthesised there until
   it gets one, and is the stand-in while a recording loads.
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
   for a tile not on that disk and used for `server.sessionHours`; automated runs
   (`smoke`, `showroom`) open the page with `?google=off`. The browser keeps tiles for
   `cacheDays` (30) days (`public/google-tiles-sw.js`; a 404 from our server, a tile its disk never heard of, drops the kept tilesets; tilesets are asked past the HTTP cache, which keeps them only a day), phones too: a phone may hold
   fewer tiles in memory (`GOOGLE_3D.phone`), never a shorter cache. Always show the
   attribution. How they load: `src/data/google3d.ts`; how sharp they are: `QUALITY` in
   `src/data/quality.ts`.
9. **Safe commits.** `npm run check` (typecheck + tests + build) runs in the pre-commit
   hook (`.githooks/`, set up by `npm install`); never bypass it.
10. **Smoke when it matters.** The smoke test is big and slow (minutes, one run on the
   machine at a time: a second one waits): it is for the core loop, not for every small
   thing. `npm run verify` decides from the change since `origin/main`
   (`scripts/verify.mjs`, which says why): it runs smoke when the loop's code changed
   (`src/Game.ts`, `main.ts`, `game/`, `systems/`, `entities/`, `net/`, `world/`,
   `core/`, `server/`, the 3D scene and camera, `smoke.mjs`, the packages) by more than
   a small fix (40 lines) or by a file new or gone. A word, a box on a screen, a HUD
   widget, data, looks, docs, tests and scripts are done with `check` alone. Your
   judgement goes over the script's: `-- --smoke` when you know a small change can
   break the loop (a step's order, the netcode, joining), `-- --fast` when a big one
   cannot (a rename, a move). Never run smoke on its own just to be safe.

## Planned (design for it, don't build it until asked)

- **More to do together** in the shared world (below, on poligona.net): ways to
  compete (races, tag, chases, cars ramming cars, one day planes against planes: no
  person is ever hurt) and cooperative missions, so a quest must be able to belong to
  several players. A change to how the shared world works is a pull request into the
  branch `multiplayer` (tried on mp.poligona.net) for the owner's own review, and is
  merged into `main` when the owner says it works.
- **Free conversations.** Talk with people freely, e.g. a language model playing the
  character. What it may *do* goes through the same `Action` vocabulary as quests and
  dialogs (`src/data/actions.ts`), so it can never do what a mission could not; its
  words reach the player through the dialog UI. The model's key never ships to the
  browser: it needs our own small server.
- **More achievements** (`docs/tasks/achievements.md`, in stages; the stats, the sights found,
  the achievements themselves, titles, the players' profiles and achievements for two are in):
  what is known painted on the map, leaderboards (the server remembers its players:
  `server/players.ts`), daily challenges.
- Many more quests and missions (more job templates too), and more scripted conversations.
- Items and inventory (no weapons; the frost throwers and warm things are flags of the save today).
- A guest's progress taken over by a name and password of its own (a guest is a row like a
  player's already: it would only get a name and a password).
- More rooms behind real doors: the first, a shop, is in (see **Rooms** below).
- Walking your child, e.g. to buy a pram: game modes as data, companions as a brain.
- World events: data, trigger → actions, the same `Action` vocabulary.
- Construction: a world that changes at runtime and is saved.

## Architecture debt (known gaps: fix the one your task touches, never deepen one)

- **The server may make up a stall before it hears the lines.** The steps it missed are
  stepped in one tick; the players' commands of that time, if still in the sockets then,
  come after their steps (`late` in the log) and only their newest keys count.
- **Nothing a step does may grow with the map.** The server steps the whole city for
  everyone on one thread: a step that takes 50 ms is a jump on every player's screen.
  Routes are bounded (`systems/Routes.ts`), and what a world builds the first time it is
  asked is built before anyone plays (`WorldMap.warm`, `g.places.warm`: add to them, never
  build from the whole map in a step); still found in one go, with a cap: a police
  car's and a fire engine's way (`followRoute` in `VehicleAI`), a person's (`Npc.pathTo`). The GPS path is sent whole each
  time it gets shorter (every 0.7 s), and every snapshot is built and sent as JSON.
- **A full collection of the server's memory stops the world for half a second.** The
  map is over a gigabyte of small objects, and the collector's full run walks them all
  (about 0.5 s on the machine's two cores). So it is run when nobody plays
  (`server/collector.ts`), and while people play V8 runs one only when memory that
  outlived the young generation has piled up: in its heap (a step must leave little
  behind: `npm run loadtest -- --garbage F` shows who does, now mostly the snapshots) or
  outside it (buffers: `outside` in the server's line must stand still). A session that
  never empties still meets one in the end; the map kept as numbers in typed arrays
  would make it short. Nothing that moves buffers belongs in the world's process: the
  tiles, the places and the map are answered by one of their own (`server/files.ts`).
- **Other players' cars run on the controls last told** (`net/Prediction.ts`): a sudden
  turn of theirs is seen a round trip late, as a glide.
- **A replay plays derived inputs, not the commands.** `Prediction` keeps what
  `PlayerControls.drive` made of the keys, so getting in or out of a car (or a
  conversation opening) is put right a round trip later, and `SharedClient.step` repeats
  the out-of-action branch of `Slot.drive` by hand. Keeping the `StepCmd` and running
  the same `drive` on it would end both.
- **Shared clock, single owners.** In the shared world a quest's `setTime` action moves
  the hour for everyone; `owner` is one slot id, so a cooperative quest will need a set.
- **A password is guarded only by where it comes from.** No name is ever shut, so wrong
  passwords slow down only the address the CDN says they came from (`server/guesses.ts`):
  a request sent round the CDN, straight to the machine, can claim any address and so try
  without waiting (the origin should take only the CDN's requests; mp.poligona.net has no
  CDN in front at all). An address shared by many (a phone network, a school's Wi-Fi) is
  slowed for all of them by one who guesses, though their own devices come in by key.
  Passwords are short (6–12 small letters and digits): fine for family and friends, not for strangers. A crash of the
  server loses up to `PLAYERS.keepEvery` (20 s) of everyone's play since the last write; a
  stop (a deploy) writes everyone first.
- **A paused player in the shared world** (paused, on the map or in photo mode: the server
  hears only `halt`) stands still and solid, and the police leave them be: races will need a
  paused player to be a ghost, and in freeze tag one paused can still be frozen.
- **A browser's line can lie about where it comes from.** The address, country and city on a
  line of `/api/diag` are what the CDN passes on; the machine answers on its own name too, so a
  request sent round the CDN can claim any. Fine for finding slow devices, not for telling
  who someone is.
- **The server sees a player from their hero or car** (`viewCone`, along where they look):
  photo mode's camera, up to `PHOTO.orbit` metres off, is told only by where it looks
  (`look`), so from a camera stood far back a car or a person may be seen to appear or go.
- **Effects and fallen parts on a bridge** (smoke, fire, tyre marks, a lost bumper) stand on
  the street under it: only cars, people and the camera know a deck (`Scene3D.stand`).
- **The world state is not serialisable.** A save (`core/SaveSystem.ts`) keeps only
  progress (cash, missions, flags, stats); vehicles, people and pickups live only in
  memory as classes with references to each other.
- **Factions are a closed union in code** (`'civ' | 'police' | 'gang'` in
  `entities/Vehicle.ts`), not data; `gang` is left from the armed game (a crew).
- **A plane is a car in the air.** Its box is its fuselage, as three circles (its wings, and
  on a 747 the gaps between the circles, pass through walls and other planes), it flies over
  a building only by the building's mapped height (coming down beside a taller one it is
  pushed out of the whole footprint at once), the street's
  traffic and people are still spawned under a player flying high, its smoke and fire are
  drawn on the ground under it, and a correction of its height from the server jumps (the
  glide is only along the ground: `ox / oy / oa`).
- **A monument's picture is judged on the map** (`game/Sightseeing.ts`): the server knows where
  photo mode's camera stood, not the screen's shape nor what of Google's city (a tree, a kiosk)
  stood in front, so a monument counts within `SIGHT_PHOTO.aside` of the middle, taken as 4 m
  tall, behind no wall of OSM's (one mapped inside a building: behind none at all).
- **The water is a line on the ground.** A cannon's jet is stopped only by walls (it goes
  through cars and people to what is behind them) and by no roof, and it lands on the flat
  ground at its reach: what it hits is worked out in 2D (`systems/Hoses.ts`), as a car's crash.
  It shoves only cars no player drives: the shove is not in the physics a browser runs on
  ahead (`predictGroup`), so a car near a player that it shoves is put right a moment later.
- **A job's car to follow or race may take a long way round.** Its goal is a place picked by
  how far it is in a straight line (`JobGenerator`), and a boulevard, the ring road or the railway
  between may make the way by the streets several times longer (a follow of minutes).
- **A mission at the airport is never played by a test.** The tests and `smoke` play the
  district, which does not hold the airport, so mission 2 (`vip_jet`) is checked there only
  as data (its spots inside the city, its other places on the district); it was played
  headless on the city's map by hand. A run of the story on the city's map would check it.
- **The fallback map's street names** are in `world/ProceduralMap.ts`, not `src/data/`.
- **The game server holds the whole map in memory** and reads every cell when it starts
  (all of Sofia: 7 s and about 1 GB): fine for a city, not for a country. Its simulation already only looks near players, so
  what would have to change is the road graph (routes) and where the cells are kept.
- **The page's game behind the menu** is a whole small game on the part of the map round
  the start (its own traffic, people, phones): it asks that part for places by name and
  builds its road graphs, all thrown away on joining. A picture of the server's street
  there would be cheaper on a phone.
- **A player carried far away finds no map there for a moment.** Out of hospital or the
  police station, across a city, the browser asks for the cells there only once it is
  told the new place: for a few hundred milliseconds the predicted hero meets no walls.
  The server could tell the place while the player is still down.
- **Past the district a place is only what OSM knows**: the places import asks Google
  (photos, hours, phones) only over the district, whose free calls a month it about fills.

## Extension points (engine registries)

| To add… | Edit |
| --- | --- |
| vehicle / NPC type / character / dialog / quest / pickup | `src/data/*` only |
| how long the day and the night last, the sky and light of each hour (keyframes), the parts of the day (sunrise, day, sunset, night) | `DAY_CYCLE` / `SKY` / `PHASES` in `src/data/timeOfDay.ts`; the clock is `systems/DayClock.ts` (in `Game.step`, kept in the save), the sky dome, sun, clouds, moon, stars and the city's tint are `render/three/Sky3D.ts`; shooting stars and comets (from the seed and the clock, never `Math.random`) `render/three/nightSky.ts` |
| street lamps (spacing by road class, height, colour, how far they light) | `streetLights` in `src/data/world.ts`; laid along the roads by `world/StreetLamps.ts` (`WorldMap.streetLamps`), drawn and lighting Google's city in `render/three/StreetLights3D.ts` |
| the light cars' headlights throw on the city at night (reach, width, colour, how many cars at once) | `headlights` in `src/data/world.ts`; the nearest lit cars `Actors3D` finds, as a pool of light in the city's shader: `render/three/HeadLights3D.ts` (no light is drawn and no shadow cast: a phone pays a short loop a pixel) |
| what's new on the start screen (the newest versions and what each brought) | the `Ново:` lines of each commit's message, read out of git when the page is built (`scripts/whatsnew/log.ts`, the module `virtual:whats-new` in `vite.config.ts`); how many are shown and the versions from before: `src/data/whatsNew.ts`; drawn by `render/hud/Menus.ts` |
| a word the player reads outside the story (menus, HUD, map, prompts, notices) | `TEXT` in `src/data/text.ts`, in Bulgarian; a place's name as the player reads it: `label` on its anchor |
| a way to draw a face in a portrait (hair style, facial hair) | one entry in `HAIR` / `BEARDS` in `src/render/portraitParts.ts` plus its name in `PortraitSpec` (`src/data/characters.ts`); eyes, smile, blush, brows, T-shirt are `PortraitSpec` fields |
| a kind of mapped place (the Bulgarian word put before its name, its group, whether jobs may send you there) | one entry in `PLACE_KINDS` in `src/data/placeKinds.ts`; every kind on the map: `docs/places-inventory.md` (`node scripts/places-inventory.mjs`) |
| a small job someone on the street asks for (who asks, where they stand, the places it names by kind and distance, its hours, its variants and lines; a leg's own time: `leg`; a load that breaks: `fragile`; a place that must be open then: `open`; of one name or cuisine (a chain, the airport, pizza): `names` / `cuisine`; in another neighbourhood: `otherDistrict`; no further than `JOB_REACH`, 3 km; in a line: `{to.closes}`, `{to.address}`, `{to.district}`, for a riddle `{to.kind}`, `{to.initial}`, `{to.dir}`, `{to.dist}`; what someone asked says: `say` / `speaker` on a step, a one-line conversation of the job's own; a chain's logo is pinned where there is no photo) | one entry in `JOB_TEMPLATES` in `src/data/jobs.ts`; how often people appear: `ENCOUNTERS`. Filled in from the real map by `systems/JobGenerator.ts` (places: `g.places`, `world/Places.ts`, one for the world), met through `game/Encounters.ts`, run as a quest (`QuestSystem.offer`); the red arrow is `Gps.main`, the blue one to jobs `Gps.side`, the grey ones (and the grey dots on both maps) to the other players `Gps.players` (`PLAYER_MARKS` in `src/data/net.ts`) |
| a job written by Claude ahead of time (the writers' room: a writer, an editor told what the program found, the owner's yes on a page) | `npm run write-jobs` (`scripts/writers/`: the brief `brief.ts`, the checks `check.ts`, the Batch API and its caps `claude.ts`, the runs `runs.ts`); reviewed on `joblab.html` (dev only: `scripts/writers/lab.ts`, `render/jobLab.ts`), a yes into `src/data/writtenJobs.json` (`written.ts`, appended to `JOB_TEMPLATES` and `CHARACTERS`), held by `tests/writtenJobs.test.ts`; the answers, runs and month's cap are the main checkout's (`scripts/.cache/writers`). How: `README.md`, *The writers' room*. A model never runs in a step, nor in `src/` or `server/` (`tests/architecture.test.ts`): the key stays on this machine |
| a quest objective kind (a picture of a place: `PHOTO_OF`, told by the shutter's `PHOTO_TAKEN`; stops in any order: `VISIT_ALL`; a car to follow or race, with a driver of its own: `FOLLOW` / `RACE`, sent by the `drive` verb, the `errand` brain of `systems/Errands.ts`, its way asked of `g.routes`; a player who takes it fails the job; a car to burn out, set alight by the `ignite` verb: `WRECK_VEHICLE`), or a condition any step may carry (on foot: `onFoot`, in a kind of vehicle: `by`, under a speed: `maxKmh`, flying high enough or low enough: `above` / `below`, its place hidden but for how warm and `clues`: `hidden`) | `STEP_HANDLERS` in `src/systems/QuestSystem.ts`, the conditions in its `update` (`unmet`, `speeding`); their numbers: `QUEST_TUNING` in `src/data/quests.ts` |
| how cars take damage, burn and blow up (fire, wrecks, the blast, tyre marks) | `systems/CarDamage.ts` (the world's); getting in and out, a player's own car: `game/VehicleUse.ts` (on the `Slot`) |
| riding in another player's car (in beside them, out only once it stands, how many it seats) | `ride` in `WORLD_CONFIG` and `seats` on a vehicle (`src/data/world.ts`, `vehicles.ts`); `VehicleUse.ride` / `getOff`. `player.vehicle` is the car a player is in, `slot.driving` the one they drive: only a driver's keys, horn and halt reach a car (`PlayerControls.drive`, `Slot.drive`, `Prediction`), and everyone in a car (`g.inCar`) feels its knocks and its fire |
| how a hit car shows a dent where it was hit (looks only: how hard a knock must be, how deep, how many a car keeps, the bowl's shape, which kinds of body dent how much) | `DENTS` in `src/data/dents.ts`; made where a crash's damage is worked out (`CarDamage.dent`, `systems/Dents.ts`: numbers on `Vehicle.dents`, `dentRev`), never in a browser running ahead; told only when they change (`dents` in the snapshot, `net/dentRow.ts`); a repair clears them, a save does not keep them; pressed into the car's own merged body at its first damage and at each change (`render/three/DentedBody.ts`: made finer round the dents by `refine.ts`, shaped by `dentShape.ts`), the same draw calls |
| a part a crash knocks off a car (which parts, on which bodies, the stretch of the outline a knock must land on, how hard, the speed a loose one flies off at; the fallen parts on the road: how long, how many) | one entry in `CAR_PARTS` in `src/data/carParts.ts` (at the end: its place is its two bits in `Vehicle.parts`) plus its shape in `PART_SHAPES` (`render/three/carPartShapes.ts`: the piece of the body it is, how it hangs loose, what is seen behind it); a part a feature builds is named by `needs`. Looks only; worn where a crash's damage is worked out (`systems/CarParts.ts`, from `CarDamage.dent`), told with the dents (`dentRev`, `net/dentRow.ts`); cut out of the body's own meshes (`cut.ts`, in `DentedBody.ts`); a damaged car's loose parts and what is seen behind them are one mesh more, a fallen part is a mesh of its own on the road, few at a time (`Debris3D.ts`: the view's alone) |
| a thrower of frost (a snowball or a blaster: arc or straight, shots a second, held or a press, speed, range, cold a hit, how long a freeze, pellets, a load, a bomb's `zone`, its `price` and `blurb` in the shop, how it looks in the hand: `blaster`) and how cold works on every body (the slow, the thaw, the moment after one nobody can freeze them, breaking out); when officers freeze a wanted player (`POLICE_FROST`); ice on the road (how long a patch lasts, how much grip, pull and brakes a car keeps on it: `ICE`; what leaves one and how wide: `ice` on a thrower; an Айсберг's frozen engine: `engine`); playing with ice together (pause → ЛЕД: `icePlay`, a flag of the save, a ❄ by the name) and Гоненица на замръзване (pause → ГОНЕНИЦА: `FREEZE_TAG`); what keeps a player warm (a jacket, a heater, gloves, cups of cocoa: `GEAR`, sold as `giveGear`, kept in the save's flags `gear` / `cocoa`, a cup drunk by the `warm` intent, G, ШОКОЛАД) | `THROWERS` / `FROST` / `POLICE_FROST` / `GEAR` in `src/data/frost.ts`; an officer's shot: the `police` brain (`entities/Npc.ts`), a frozen officer cuffs nobody (`WantedSystem`); freeze tag: `systems/FreezeTag.ts` (`g.freezeTag`, the world's: teams on `Slot.tagTeam`, told in the player's row, the score in `Me.tag`; the intents `icePlay` / `tag`); the patches and frozen engines: `systems/Ice.ts` (`g.ice`; a car's `ice`, set in `moveCars`, so a browser running on ahead slides the same: the patches are told whole when they change, `ice` in the snapshot); a body's cold: `entities/frost.ts` (`frost` on `Player` and `Npc`, told as one number, `iceCode`); the shots: `systems/Shots.ts` (`g.shots`: fired, flown and hit only where the world is stepped, told once to a browser, which flies them itself, and where they burst); a player's throwers and the help aiming at a body: `game/Arsenal.ts` (held `fire`; the ones bought kept in the save's flag `arms`, sold by `SHOPS` as `giveThrower`, the next in hand the `arm` intent, Q, СМЕНИ; the one in hand told in the player's row); drawn by `render/three/Frost3D.ts` (five draw calls: shots, ice shells, blasters in hands, their glow, the patches on the road; a real body's hand: `RealPeople.hand`) and `render/hud/FrostHud.ts`; the plan: `docs/tasks/frost.md` |
| a verb the story can use (`{ do: ... }`), for quests, dialogs and later events and free talk alike | `Action` in `src/data/actions.ts` plus its function in `ACTIONS` (`src/game/Actions.ts`) |
| a place you can walk into (a room behind a real door: its size, windows, furniture, who works there and who visits) | one entry in `INTERIORS` in `src/data/interiors.ts` (marked by a blue column over its door and on both maps: `PLACE_MARK`); a new kind of furniture: `INTERIOR_PROPS` in `src/render/three/roomProps.ts` (a restaurant's in `diningProps.ts`) plus its name in `PropKind`. A menu board draws the shop it names, so its prices are the till's |
| something a shop sells and its price (cars, repairs, lives…) | one item in `SHOPS` in `src/data/shops.ts`; what buying it does is an action (`ACTIONS`), so a shop can sell anything a quest can do. A shop is a conversation with its seller, built by `systems/shopDialog.ts`; a dialog choice with a `price` is paid by `DialogSystem` |
| real animated people (rigged bodies near the camera, boxes beyond, `?people=0` boxes only; a body is loaded when someone near first wears it) | a body or clip: one entry in `scripts/people/people.json` (its `group`: adult, child, police…), then `npm run build-people` (writes `public/people/`, each file named by its content's hash, and `src/data/peopleModels.json`, which names them; a weapon a body carries is left out); which groups each NPC type wears, the groups' words, gaits, distances, how many: `REAL_PEOPLE` in `src/data/people.ts`; drawn by `render/three/RealPeople.ts`; looked at and noted in `peoplelab.html` |
| an AI behaviour | `BRAINS` in `src/entities/Npc.ts` |
| how a way through the streets is looked for (what a step may spend on routes for all players together, how long the GPS keeps a route, a police car's short search) | `routes` in `WORLD_CONFIG` (`src/data/world.ts`); a route that may cross the city is asked of `g.routes` (`systems/Routes.ts`: a little each step, `NavGraph.search`) and never found in one go (`findPath` is for a way to somewhere near, with a cap); the GPS keeps its route while the player is on it (`game/Gps.ts`) |
| how often stuck drivers honk; making way for a siren (cars pull over, people step aside; a police car's horn is its siren) | `honk` / `siren` in `WORLD_CONFIG.ambient` (`src/data/world.ts`); cars: `driveTraffic` (`systems/VehicleAI.ts`), people: `TrafficSystem.clearWay`; heard from the nearest car with its siren on (`game/Presentation.ts`) |
| how cars and people meet (moving cars pass through people, a standing car is solid, nobody is hurt) | `vehiclesVsPeople` and `SOLID_BELOW` in `src/systems/PhysicsSystem.ts` |
| a real car people drive in Sofia (size, shape, face, colours, how common; a sports car's own top speed and pull: `drive`; a car built to drift, loose on the throttle and caught by counter-steering: `drift`, `DriftDef` in `vehicles.ts`, read by `Vehicle.update`) | one `car({...})` entry in `src/data/sofiaCars.ts` |
| a motorbike (its size, seat, lean, wheelie, how tucked its rider sits, how often on a busy road and how fast: `pace`; riding between lanes or round slower cars: `pace.overtake`) and how a fall throws its rider (`MOTORBIKES.throw`) | one `bike({...})` entry in `src/data/bikes.ts` (a kind's look: `OUTLINES` in `render/three/bikeModel.ts`); it rides by `entities/bikeRide.ts` (the lean is derived from the front wheel's angle and the speed: no state of its own), a knock throws the rider in `systems/BikeCrash.ts` (from `CarDamage.dent`) and flies them by `entities/Fling.ts`; the real rider is sat on it by `render/three/riderPose.ts` |
| an aeroplane (its size, wingspan, wings, tail, engines, paint, lift-off and top speed, pull, bank, how hard it may land) and how every plane flies (`PLANES`: the throttle lever, levelling itself, how much tighter than a real one a bank turns, the stall, the ceiling, how far the view reaches up high) | one `plane({...})` entry in `src/data/planes.ts`; it flies by `entities/flight.ts` (`Vehicle.flight`: height, climb, bank, lever; a plane's row carries them, `net/protocol.ts`), is drawn by `render/three/planeModel.ts`; where planes stand: `AIRPORTS` in `src/data/airports.ts` (real stands, kept filled by `systems/Airfield.ts`; the places a mission may name there and round it: `spots`) |
| the fire brigade (when it is called: how many cars burning how near; how many engines for how many cars, from how far, which vehicles; how long a wreck burns) and the water of a roof cannon (how wide, how long a fire takes to put out, how hard it throws people and shoves cars) | `FIRE` in `src/data/fire.ts`; a vehicle with a cannon: `hose` (`HoseDef`) on it, a siren of its own: `sirens` (a fire engine: `service` in its `heavy({...})`, `src/data/sofiaTrucks.ts`); the calls and the engines' driving: `systems/FireBrigade.ts` (brain kind `brigade`, `followRoute` in `VehicleAI.ts`); the cannon: `entities/hose.ts` (`Vehicle.hose`; its row carries where it points, `net/protocol.ts`), aimed where the player looks (`PlayerControls.drive`, held `spray`); what the water does: `systems/Hoses.ts`; drawn by `render/three/fireParts.ts` and `Water3D.ts` |
| a van, a lorry, or an articulated lorry (a tractor unit that `tows` a trailer, which is `towed`; the roads lorries keep to: `roads`) | one `heavy({...})` entry in `src/data/sofiaTrucks.ts`; a trailer is a vehicle of its own that follows its tractor's hitch (`systems/Hitches.ts`, coupled by id) |
| how an engine sounds (pitch, gears, a V8's lope, turbo whistle, exhaust pops, loudness) | `engine` (`EngineVoice`) on the vehicle in `src/data/vehicles.ts` / `sofiaCars.ts`; synthesised by `core/EngineSound.ts`, the gear is `Vehicle.gear`. Listen to them all on `soundlab.html` |
| a recorded engine (a real engine held at steady revs, a loop from each step; never drive-bys or revs played in grains: they sounded artificial) | one entry in `engines` in `scripts/sounds/sounds.json` (proposed from a recording by `node scripts/sounds/ladder.mjs <file> <id>`: the stretches it holds its revs and how high each runs), `npm run build-sounds`, then `recorded` on the car (`car({...})` in `sofiaCars.ts`) or on its `EngineVoice`; played by `core/LoopEngine.ts`, for the player's car and the nearest cars driven round them (`CITY_SOUND.traffic`). `?engine=<id>` puts it in every car the player drives (`?engine=synth`: the synthesised one) |
| a recorded sound (a horn, a sound of the city, a step, a door, a crash) | its recording and cuts in `scripts/sounds/sounds.json` (`horns`; `clips`: a long sound, `loop` for a seamless loop; `hits`: separate short sounds found in a recording), then `npm run build-sounds` (writes `public/sounds/` and `src/data/soundBanks.json`, read through `src/data/sounds.ts`); a car's horn: `horn` on the vehicle (a size's horns: `HORNS` in `sofiaCars.ts`) |
| what the city sounds like around the player (beds by the hour: far traffic, birds, crickets, people's voices where people are; now and then a dog, crows, a far siren; the hero's steps, doors, crashes, tyres, the police siren (each police car one of `siren`; the ones to try, `sirens`, on the lab and `?siren=<id>`); the engines of the cars around (`traffic`); how a room or a car muffles the street) | `CITY_SOUND` in `src/data/citySounds.ts`; played by `core/CitySound.ts`, fed by `game/Presentation.ts`. Listen on `soundlab.html` |
| a vehicle's real body shape (kind, bonnet, windscreen, belt line, pillars…) and face (grille, intake, lamps) | `style.shape` / `style.face` (and `style.axles` for more than two) in `src/data/vehicles.ts`; turned into 3D bodies by `render/three/vehicleShape.ts` (vans, trucks, trailers: `heavyShape.ts`), `bodyProfile.ts` and `carFace.ts` |
| how car surfaces look (paint, glass, chrome, tyres, plates, reflections, contact shadow) | `src/render/three/carLook.ts` (only cars use PBR materials, so the reflection environment touches nothing else); materials that differ only in colour share a `family` and merge into one draw call per car (`mergeStatic.ts`) |
| a vehicle part | `VEHICLE_FEATURES_3D` in `src/render/three/vehicleModel.ts`; wings, exhaust tips, diffusers and other sports parts in `sportParts.ts`; a lorry's mirrors and visor in `heavyParts.ts` |
| how sharp and how far the view is drawn, and when it steps down on a slow device (resolution, Google's detail, fog distance) | `QUALITY` / `QUALITY_STEPS` in `src/data/quality.ts`; picked each frame by `render/QualityGovernor.ts` (view only: the game is the same on every step) and kept in the browser, so the next visit starts on it (`Renderer.ts`). Google's city is drawn coarser still while its tiles do not fit its memory: those in view, or those all round a player turning on the spot, told by tiles asked for again soon after (`GOOGLE_3D.budget`, `render/three/tileBudget.ts`: either way it reloads tiles without end); a tile on its way in is kept till it is in (`GoogleTiles3D.keepLoading`). The frame rate, the step and that factor are always on screen, faint |
| a way to look at the game (V switches: first person, third person) | one entry in `src/data/views.ts` (camera rig, field of view, draw distance, placement, how it rises behind a van or a lorry: `tall`, the devices it is offered on) |
| a phone's on-screen button (the command it gives, when it shows, where it sits; a phone steers by its buttons alone, never by being tilted), the stick / look / HUD size, the buzz | one entry in `TOUCH_BUTTONS` / `TOUCH_STICK` / `TOUCH` in `src/data/phone.ts`; laid out and fed by `game/TouchControls.ts`, drawn by `render/hud/TouchPad.ts` |
| typing on a phone (the game's own keyboard: its layouts, the password's letters, key size; the phone's own keyboard is never used) | `NAME_KEYBOARD` in `src/data/phone.ts`; drawn by `render/NameKeyboard.ts`, under the name form (`render/JoinForm.ts`) |
| a new source of input (on-screen controls, a pad, later a network peer) | feed the commands of `InputManager` (`hold` / `tap` / `stick` / `turn` / `zoom`); `PlayerControls` reads only commands and never asks which device gave them. Phone or computer is decided once in `core/Device.ts` (`?touch=1` to try the phone on a computer) |
| something random in the simulation | `g.rng` (gameplay) or `fx.rng` (effects); never `Math.random` |
| a new kind of camera (how it follows the hero / the car) | `CAMERA_RIGS` in `src/render/three/CameraRigs.ts` plus its name in `RigKind` |
| photo mode (C, the phone's camera button; how near and far the camera goes round the hero or the car, a car's top speed to open it, a picture's size and smoothing on each device, the mark, the file name) | `PHOTO` in `src/data/photo.ts`; the mode is `game/PhotoMode.ts` (view and commands only, out of the action as on the map: `Slot.halted`), its camera the `orbit` rig, its screen `render/hud/PhotoHud.ts`; a picture is the view drawn again in tiles (`render/three/photoShot.ts`), marked, then downloaded or shared (`render/Photos.ts`); the world hears only where its camera stood (the `snap` intent: the monuments in it, `game/Sightseeing.ts`) |
| how the minimap and the Tab map draw the district (photos, traced streets, vector fallback) | `src/render/hud/MapLayer.ts` |
| how the map is cut into cells, what a cell holds, how much of the map a browser holds round its player | `MAP_CELLS` in `src/data/map.ts`; a cell's rows and how they are read: `world/MapData.ts`; the bake (the world built once, then cut): `world/MapBake.ts`, run by `scripts/map/main.ts` (`npm run bake-map`, before every build and dev server: the cells are build output, `public/map/`, never in git); given to the page by `server/mapFiles.ts` at `/api/map/...`; kept round the player by `world/MapStream.ts`; what the maps draw where the browser holds no cells (the whole map's main streets and big green, thinned): `MAP_CELLS.overview`, `overviewOf` in `world/MapData.ts`, `world.overview`; how far the Tab map zooms: `MAP_ZOOM` |
| something the game server places on the whole map that a browser must know (phones, rooms) | a field of `WorldTold` (`src/Game.ts`), sent once in `welcome` (`net/protocol.ts`): a browser cannot place it, it holds only part of the map |
| the wide map a site plays on (all of Sofia: too big for git) | `city` in `src/data/mapArea.json`, then `npm run fetch-map -- --area city`, `npm run bake-map -- --area city`, `npm run push-map`; the site's `map` (and `heapMb`) in `server/deploy/sites.json`. How: `README.md`, *The map* |
| Sofia's neighbourhoods (their real borders: which one a spot is in, named on the HUD and when you come into one) | `src/data/districts.json`, baked once by `node scripts/fetch-districts.mjs` (`--offline` from the kept answer); the words before a name: `DISTRICT_PREFIXES` in `src/data/districts.ts`; looked up by `world/Districts.ts` (`districts().at`, smallest first; `WorldMap.districtAt`), told by `game/DistrictNotice.ts` |
| a stat counted for a player (km on foot, driven by model, kind and who usually drives one: `drive.of.cop`, at night, as a passenger, flown; with others: the players met, carried and how many at once, their cars bumped; top speeds, stars, escapes, wheelies, landings, cars taken and blown up; the neighbourhoods, streets (in each: `street.in.<id>`) and sights come to) and the stats page | a key of `s.stats` (`n` sums, `best`, `seen`), counted by `game/Tally.ts` (on the `Slot`, only where the world is stepped, never in a browser), its keys: `STAT_KEYS` / `BY_VEHICLE` (an achievement or a row names one, `knownStat` tells); whatever is new in `seen` (a neighbourhood, a street, a sight) is `SEEN` on the player's bus; told to a browser as what changed (`net/statsTold.ts`, every `NET.statsEvery` snapshots); a save from before is moved over by `OLD_STATS`, and what a save may hold is kept under `PLAYERS.saveBytes`, so it is one row of the players' store (`core/SaveSystem.ts`). A row of the page (pause → СТАТИСТИКА, a phone too): `STAT_PAGE` in `src/data/stats.ts`, drawn by `render/hud/StatsPage.ts` |
| an achievement (what it counts and how far, what it pays, secret or not) | one entry in `ACHIEVEMENTS` in `src/data/achievements.ts` (its goal names a stat's key, `STAT_KEYS`; a reward is `cash` and `Action`s, `prize` says what it gives; the page's tabs: `ACHIEVEMENT_GROUPS`); the ones made from the map (three a neighbourhood; one a sight of each kind `FROM_MAP.sights` names: parks, monuments): their words in `FROM_MAP`; a new kind of goal: `Goal` there plus its reading in `game/AchievementBook.ts` (`g.achievements`, all of them by the stat they read). Earned where the world is stepped (`game/Achievements.ts`, `s.achievements`: only the goals of the stats changed, `tally.dirty`), kept as `seen.achievement`, told by a banner (its name and cash, its `text` under them: `detail` on a `Banner`) and `audio.achievement()`; a big one (`TOLD_TO_ALL`: secret, giving more than cash, or paying enough) to everyone else too, a line in their corner (`ACHIEVEMENT_TOLD`, broadcast). The page (pause → ПОСТИЖЕНИЯ, a phone too): `render/hud/AchievementsPage.ts`, where an earned one's row makes its name the player's title (`s.title`, the `title` intent, kept in the save; told to the others as `who` in the snapshot, drawn under the name by `render/three/NameTags3D.ts`); a new page over the pause screen: `PAUSE_PAGES` in `game/PausePage.ts` (`s.page`: which is open, the tab, the row) plus its button in the pause row (`render/hud/Menus.ts`) |
| what everyone sees of a player (the players page: pause → ИГРАЧИТЕ in the shared world, a row a player, where they are; their profile: their title, the counts of `PROFILE`, the newest earned) | `PROFILE` in `src/data/stats.ts`; `game/Profile.ts` (`s.profile`: made from their stats, or what was told of another player), told as `who` in the snapshot (`net/snapshot.ts`, every `NET.whoEvery`; a title at once, `Mirror.ts`); drawn by `render/hud/PlayersPage.ts` |
| a thing of Sofia an achievement can send a player to find (a monument, a named lake or park, a river, a metro or railway station, one of the 24 districts, a peak, a viewpoint, a square) | `src/data/sights.json`, baked once by `node scripts/fetch-sights.mjs` (`--offline` from the kept answers); its kinds and how near counts as come to (`SIGHT_REACH`): `src/data/sights.ts`; what it holds: `docs/sights-inventory.md`. The sights themselves (`sightsData.ts`) are loaded only by what steps the world (`g.sights`, `world/Sights.ts`: on a grid, with each neighbourhood's sights and named streets), never by a player's page, which is told how many and their names (`WorldTold.sights`); found round each player by `game/Tally.ts` into `seen.<kind>`. A kind of `SIGHT_PHOTO` (the monuments) is found only by a photo of it (`game/Sightseeing.ts`, on the `Slot`: the shutter's `snap` intent, played where the world is stepped, how far and how near the middle of the picture), which opens its card (a dialog of one line, `DialogNode.card`, drawn by `render/hud/DialogBox.ts`): what it is, from the Bulgarian Wikipedia (else what OSM and Wikidata map of it: when, how tall, of what, by whom; in words by `TEXT.sights.about`), baked once into `src/data/sightFacts.json`; a text written by hand stands over it (`src/data/sightTexts.json`: by OSM id, who wrote it, how sure, the sources its facts can be checked in; written only from facts a listed source gives, none where nothing reliable was found; a line break a paragraph; a long card's letters get smaller till it fits) by `node scripts/fetch-sight-facts.mjs` (`--offline` from the kept answers; what each tells: `docs/sight-facts.md`) and read only with the sights; a red column over each not yet photographed (`SIGHT_MARK`, `render/three/SightMarks3D.ts`, where they stand told as `WorldTold.sights.marks`); near one, a plate says to photograph it and photo mode whether it is in the picture (`game/SightHint.ts`, the page's own from what it is told, asking `Sightseeing.inPicture` as the shutter does; drawn by `render/hud/SightPrompt.ts`; a phone button that `glows: 'sight'`) |
| the real-world area that is played (bbox, world origin, the home district) | `src/data/mapArea.json` only, then `npm run fetch-map` and `npm run fetch-imagery`. Block numbers and street names repeat across Sofia: lookups by name (anchors) prefer the `home` district (`preferHome` / `inHomeArea` in `world/GeoProjection.ts`) |
| something new drawn in 3D (a moving thing, a marker) | `render/three/Actors3D.ts` (people, cars, pickups, markers) or `Fx3D.ts` (effects), standing on the `ground` they are given; the city itself is Google's, never ours |
| a part many people or cars share (same shape; same material, or any flat colour) | mark it `batchable` (`render/three/Batches.ts`): all of them are one draw call. A phone pays per draw call, so a new person or car part is batched or merged, never one more mesh per model |
| the real ground everything stands on (Google's city seen from above, roofs and crowns cut out, kept once measured; a bridge's deck apart from the ground under it) | `render/three/TerrainMap.ts` and `GroundGrid.ts`, tunables in `GOOGLE_3D.terrain` (`src/data/google3d.ts`); decks measured along the bridge's road: `deckImage.ts`, who is on one and who under it: `Decks.ts` (`Scene3D.stand`) |
| where parked cars stand | with baked photos: `data/map/cars.json` from `scripts/imagery/detectCars.mjs`, turned into spots by `world/PhotoParking.ts` when the map is baked, filled nearest first (`photoParked*` in `src/data/world.ts`); the city's (`npm run fetch-imagery -- --area city`, on the game server) in `scripts/.cache/map/<name>/`; without, and past the photos' edge: bays laid over OSM car parks (`buildParking` in `world/WorldDressing.ts`), part of them filled (`bayFill`) |
| how many cars drive near the player (cars per km of lane by road class, within `reach`) | `traffic` in `WORLD_CONFIG.ambient` (`src/data/world.ts`); by the hour: `traffic` on each `SKY` keyframe in `src/data/timeOfDay.ts`; measured by `systems/TrafficDensity.ts` |
| a road that is never empty (its own cars per km of lane, further out) | one entry in `busyRoads` in `src/data/world.ts` (`WORLD_CONFIG.ambient`), by its real name |
| spawning near the player (traffic, people, parked cars, anything new) | pick from a `NearPicker` (`core/NearPicker.ts`), never from a whole-map list: on a big map a random pick almost never lands nearby |
| where a new game starts, the player's car (one of `starterVehicle.vehicles`, at random), starting behind its wheel (`playerStart`, `starterVehicle`); their second car, the drift car parked beside them each time they come in or come round (`starterVehicle.beside`, `VehicleUse.parkBesideCar`) | `src/data/world.ts` only |
| how the hero walks, runs (Shift) and jumps (Space) | `ON_FOOT` in `src/data/onFoot.ts`; moved by `entities/Player.ts` (the jump is `z` / `vz`, drawn and followed by the camera) |
| money that comes by itself, and what being knocked out or arrested costs | `income` / `deathCashLoss` / `bustCashLoss` in `WORLD_CONFIG` (`src/data/world.ts`); paid by `game/Income.ts` |
| how an OSM tag becomes a road class / building kind / land use | `src/world/osmTags.ts` |
| a street OSM draws narrower than it is (its real width kerb to kerb, from the photos; lamps, people and anchors stand at the kerb) | one entry in `ROAD_WIDTHS` in `src/data/roadWidths.ts` |
| a way to place an anchor (`snap`: road / curb / open / park / yard / lane / none; `open`, where jobs stand: clear of tree crowns, bushes and lawns, `OPEN_SPOT` in `src/data/world.ts`; the game server holds the city's crowns packed, `world/CrownField.ts`, `WorldMap.nearCrown`) | `snap()` in `src/world/Anchors.ts` |
| the players the server remembers (a name, its own password of 6–12 small Latin letters and digits, their progress; the passwords anyone would try first; how wrong ones slow down where they came from, never a name; how often progress is written; a guest: its name's digits, how long it is kept, how many new ones an address makes) | `PLAYERS` in `src/data/net.ts`; `server/players.ts` (НОВ ИГРАЧ makes a name with its password and nothing else: every player starts from nothing; ВХОД lets it in with it; never an easy password (digits alone, a run, the name, a common one, with digits or not): `weakPassword` in `net/names.ts`; the password kept as a hash; each device let in gets a key of its own, which lets it in again with no password and takes the name over from a line gone quiet; everything of one name done in order, a failed write tried again; a row with no password, from the days of PINs, is no player; ИГРАЙ КАТО ГОСТ, first on the form: a guest, `PLAYERS.guest`, named by the server „Гост 4821“ (`isGuestName`, which НОВ ИГРАЧ never makes), with no password, in only by the device it was made on, a player like any other, forgotten after `days` unplayed: its row's `expires`, DynamoDB's expiry; new ones by address: `server/newGuests.ts`), wrong passwords counted by address in `server/guesses.ts`, kept by `server/playerStores.ts`: DynamoDB for a site with `players` in `server/deploy/sites.json` (`npm run players-table` makes it and lets the machine at it), else a folder; asked by the form of ИГРАЙ КАТО ГОСТ, ВХОД and НОВ ИГРАЧ (`render/JoinForm.ts`: the browser keeps each name's device key and which name is its guest, never the password); a player who forgot theirs gets a new one from the owner: `npm run player-password` |
| a site of the game (a branch on its own address: `main` on poligona.net, a branch to try on a sub-domain of it) | one entry in `server/deploy/sites.json` (branch, host, aliases, port; `origin`: the name the machine answers on when a CDN stands in front of the host; `filesPort`: the port of its process for tiles, places and the map; `map`: the wide map from the bucket's `map/` it plays on in place of its own build's, `heapMb`: the memory its server may use; a host that only forwards: `redirects`) plus its DNS name; the machine builds it on the next push (`server/deploy/deploy.sh`) |
| a real place's data (what the import asks each source, kind groups, Google's types (`GOOGLE_KINDS`) and a name's first word (`NAME_KINDS`) as kinds, matching, the call budget, Latin names read in Bulgarian: `BRAND_NAMES` / `READING`) | `src/data/places.ts` (the words of Latin names as Bulgarian writes them, "Tech" → Тех: `WORD_READINGS` in `src/data/wordReadings.ts`, read by `world/translit.ts`); the import is `scripts/places/` (OSM over the city in pieces, then Google over the district, then Commons; `npm run fetch-places`, on the server; how far a run is: `/api/places/progress`), a place is `PlaceRecord` (`world/placeRecord.ts`, hours `world/openingHours.ts`, a chain's logo from its `brand:wikidata`), served read-only by `server/places.ts` at `/api/places/...`, its photos at `/photos/...`; its kind's word and group: `PLACE_KINDS` (`src/data/placeKinds.ts`); what the store holds: `docs/places-store.md`. The game reads it through `g.places.facts` (`PlaceFacts`, `world/placeFacts.ts`: hours, address, a photo, by the map place's id), set only by the game server from the store on its disk (`server/placeFacts.ts`); a job's offer pins the place's photo (`DialogNode.photo`). A browser never looks a place up itself |
| something a player does once that the shared world's server must hear (a press, not a hold: interact, horn, a dialog choice) | one `Intent` in `src/game/Intents.ts` plus its line in `playIntent`; `PlayerControls` gives it to `intend` (played at once alone, sent over the line in the shared world) |
| something more the shared world tells a browser (a field of a car, a person, a player, the player's own side) | its place in a row of `src/net/protocol.ts`, written by `net/snapshot.ts`, read by `net/Mirror.ts`; a sound is a cue (`net/SoundCues.ts`); how often, how far, how smooth: `NET` in `src/data/net.ts` |
| something the game server answers (tiles, places, later the rooms) | a module in `server/` with a `handle`, added to `Files` (`server/files.ts`): on a site with a `filesPort` a process of its own answers them, never the world's (their buffers made it collect in full); Caddy sends `/v1/3dtiles/*` and `/api/*` there, `/ws` and `/health` to the world's (`server/deploy/caddyfile.mjs`) |
| something the game server measures about itself (a line in its log every few seconds while anyone plays, `/health`) | `server/metrics.ts` (`Metrics`; a part of the step to time: `watchGame`); a player's line: `SeatStats` in `net/Seat.ts`. Nothing in the game knows it is measured. What a player sees of their own line, faintly after the frames a second: `UiState.line` (`net/SharedClient.ts`), `TEXT.hud.line` |
| something the page tells our server about itself once (today: the tab was killed by the phone while playing, no error and no event; what it measures every few seconds: the row below) | what `main.ts` puts in the note of `core/Breadcrumb.ts`; a `[gone]` line in the server's log (`server/gone.ts`) |
| what the page measures of itself (frames, the main thread, the GPU's time, memory, the tiles and their cache, requests a second by kind, the connection, the line to the server): the panel (pause → ДАННИ, F3; off until switched on, kept in the browser) shows the few that matter most; every browser tells our server all of it every few seconds, with its device and player, for CloudWatch | `DIAG` in `src/data/diagnostics.ts`, the panel's words `TEXT.diag`; measured all the time by `render/Diagnostics.ts` (the GPU's timer: `render/three/gpuTimer.ts`; the tiles' worker tells its own hits and misses; `NetClient` counts the line both ways), drawn by `render/hud/DiagPanel.ts` (the switch: `UiState.diag`); the line to `/api/diag`: `render/DiagReport.ts`, taken by `server/diagLog.ts` (it adds the address, the browser and the country and city CloudFront passes on) and written by `server/cloudLog.ts` to the CloudWatch Logs group of the site's `diag` (`server/deploy/sites.json`, kept `diagDays`; made by `npm run diag-logs`), never past `DIAG.log` (a line's bytes, lines a minute, bytes a day). The line's fields: `render/diagLine.ts`; the dashboard of them (Logs Insights queries, a field read written `${'a.b'}`): `server/deploy/diagDashboard.mjs`, put by `npm run diag-logs`, held to the line by `tests/diagDashboard.test.ts`. View only: nothing of the game reads it |
| when the game server's memory is collected in full (never while people play: the switches node is started with, the collection once the world is empty) | `server/collector.ts` (`NODE_FLAGS`, also in `server/deploy/deploy.sh` and `npm run server`; the unit that reads them: `server/deploy/install.sh`) |
| an architecture rule that code can break | a check in `tests/architecture.test.ts` |

Tests that guard all this: `tests/architecture.test.ts` (the engine rules above),
`tests/structure.test.ts` (file sizes) and `tests/quest.test.ts` (every referenced id
exists, every verb is registered, every dialog branch leads somewhere, every mission /
pickup anchor resolves **by its real name** on the baked map, in bounds, outside walls
and reachable by road).

## Conventions

- **Where code goes.** `src/Game.ts` is the shared world only: entities, world systems,
  step order, spawning, the players (`g.slots`). World behaviour lives in `src/systems/`
  and loops over `g.slots` where it meets players (`g.anyoneSees`, `g.driverOf`,
  `g.slot(id)`), never one player. One player is `src/game/Slot.ts`: their hero, input,
  camera, police heat, quests, dialog, GPS, messages, session, each a module in
  `src/game/`, one concern per file. A new concern gets a new module owned by `Game`
  (world) or `Slot` (player), not new methods on them. A player's events go on their
  `slot.bus`, the world's are `g.broadcast` to every bus; what a player's quest or heat
  puts in the world carries their `owner` id, and only they meet it.
- **HUD widgets** live one per file in `src/render/hud/` and share fonts, colours and
  helpers through `HudKit` (`hud/kit.ts`); `HudRenderer` only orders them. On a phone
  (`k.touch`) they keep clear of the notch (`k.inset`) and of the thumbs, and never
  name a key: the HUD adds `[F]` to prompts only on a computer.
- **One simulation, one view.** `src/render/three/` is the 3D view (`Scene3D`: Google's
  city plus our actors and effects; `CameraRigs`: first / third person);
  `src/render/hud/` is the HUD on the 2D canvas over it. `V` switches the view, saved
  in localStorage; a game starts in the device's first view in `views.ts` (third
  person). The 3D scene is in metres (`S = 1 / M`): X east, Y up, Z south.
- **The ground.** The simulation is flat, the district is not: everything drawn in 3D
  (and the camera) stands at `Scene3D.ground(x, z)`, the real ground from `TerrainMap`
  (flat without Google's tiles); Google's city never moves. Never place anything at a
  fixed y. Each spot is measured once and kept (`GroundGrid`, only sharper tiles may
  correct it; let go `terrain.keep` metres behind the player), and smoothed: re-measuring
  all the time shakes the whole view. Where nothing is measured yet, things stand as high
  as the ground last measured round the player. A bridge (`bridge` on its road) has a deck
  of its own: a car or a person steps onto it only at its ends and keeps to it, the street
  under it keeps to the street (`Scene3D.stand`, with the thing that stands).
- **Up close, Google's city steps aside** (view only, the walls you walk into stay OSM's):
  what comes within `GOOGLE_3D.nearFade` of the lens fades out, dithered (`cityCut.ts`, in
  the sky's tint). The camera itself is never moved by Google's city, only by the map's
  walls (`world.raycast` in the rig): moved by trees, lamps and barriers it jumped about.
- **Rooms.** A room behind a door stays where it really is, inside the real building
  (`world/RoomPlacement.ts` puts its door on the wall of the mapped place that holds the
  room, opens onto open pavement and is nearest the place and a street; `faces` in its
  data when the real entrance is elsewhere; you stand 2.4 m out to go in), so
  the map, the GPS and the street keep working. `indoor` on an entity names the room it is
  in ('' = the street): the physics keeps it within that room's walls and furniture, only
  people in the same place meet or are drawn, and the 3D view hides Google's city and
  draws the room (`render/three/Room3D.ts`). Outside, each door gets an entrance of ours
  (a glass porch, an awning, a lit sign with its `label`), and Google's city is cleared
  from a small box in front of the nearest one (`render/three/cityCut.ts`). Going in and out, and the people who work
  there, are `game/Indoors.ts`; the cars the player buys are `game/Garage.ts`, kept in the save.
- The 3D view installs `camera.projector` on the local slot's camera (`main.ts`); a slot
  with no view (the game server) sees a `viewCone`. Gameplay code goes through
  `camera.screenToWorld / worldToScreen / isVisible / viewBounds`. `isVisible` is a view
  cone out to the draw distance; `viewBounds` is the whole square around the camera:
  ask "can the player see this" with `isVisible`, never the bounds.
- Turning the view (the captured mouse, a finger's drag) arrives as `input.turn` and
  writes only `player.lookYaw / lookPitch` (intent, in `PlayerControls`). W walks along
  the yaw. Crashes and blasts shake the view through `camera.addTrauma`.
- Aerial imagery is optional at runtime: `world.imagery` is null when it has not been
  baked or with `?imagery=off`; the maps then draw the OSM vector map.
  `manifest.json` `offset` calibrates the photos against the street data.
- World units are pixels at `PX_PER_METER = 14`; write gameplay constants in metres
  times `M` (`import { M } from './core/math'`). Y grows south, north is up.
- Quest and payphone locations are **anchors** resolved by `WorldMap.resolveAnchor`
  (road names, landmark names, relative map positions snapped to the road graph).
  Never hardcode raw world coordinates in `src/data/`. Named anchors may list
  alternatives (`'СБАЛОБ|Очна Болница'`) because OSM names get edited; always give
  them a `rel` fallback for the procedural map. Two places of one name (two branches of
  a chain) are told apart by their mapped street: `{ kind: 'landmark', name, street }`.
- **The story stays in its district as the map grows.** `bbox` of `mapArea.json` is the
  district (the map in git, which tests and `smoke` play on); a wider map only adds
  city round it. A named anchor is looked for in the home district, then the district,
  then the rest of the city (`findLandmark`, `Anchors.ts`), and a `rel` anchor is
  measured in the district, so no place of the story moves when the map is widened.
  A mission goes past the district only to places named in data (an airport's `spots`:
  `{ kind: 'airport' }` anchors), listed in its `needs`: a map that does not hold them
  does not play it (`storyOn`, `g.story`; a browser is told it by its payphone), so the
  district's map, the tests and `smoke` play the rest of the story as before.
  Past the photos' edge the maps draw the street data.
- **The map is baked, in cells.** The world is built once, by the bake: `new
  WorldMap(parseOsm(…))` joins the road islands and lays the parking and the lamps, and
  `npm run bake-map` cuts the result into cells (`world/MapData.ts`). The game reads only
  those: the game server and a game alone read every cell (`WorldMap.fromData`), which
  works nothing out again. So what shapes the world (`osmTags`, `ROAD_WIDTHS`,
  `streetLights`, parking) takes effect at the next bake, which every build runs. A
  street, building or area has one id across the cells it lies in; a land area wider
  than `MAP_CELLS.wideArea` cells is cut into a piece a cell, each an area of its own.
- **A player's browser holds only the map round them** (`WorldMap.streamed`,
  `world.partial`): `MapStream` loads the cells coming into reach and lets go of the ones
  left behind, so the map can be a city. Code that runs in a browser (the view, the HUD,
  prediction) asks the world about near things only (the grids, `lampsNear`,
  `isInsideBuilding`…), never keeps one of its lists (`world.roads`…: they change, `rev`
  says when), and never asks for a route, an anchor or a place by name: those are the
  game server's, which holds the whole map and tells the browser (the GPS path, the
  street name, `WorldTold`, a quest step's marker and place name: `ActiveQuest.told`);
  `world.asks` counts such questions and `smoke` checks it stands still once joined. A
  streamed map builds its road graphs only if asked, of what it holds then (the streets
  behind the menu). A page that meets a server of another build (`__BUILD__`, the commit, told in `welcome`)
  loads the newest page once, by an address no cache kept (`?v=`). A page that loses its line (a phone's
  page back from the background: one silent for `NET.silent` on screen is taken for lost) loads
  again only once it is on screen and our server answers (`core/Reload.ts`: else the phone gives
  the browser's offline copy), and goes straight back in under its name. A page waits for our server's map and never asks anyone else for one
  while the server is only slow or starting again; a piece asked for under another
  bake's id is refused (409) and the page loads itself again. While a cell right round
  the player is still to come the map is `settling`, and the ground is not measured.
- Routing (GPS, police, quest snapping, unit spawns) uses `NavGraph` **core** nodes
  (`nearestCore`, `node.core`): the strongly connected heart of the network. OSM
  over/underpasses become real junctions in `linkCrossings`; road islands are bridged
  in `WorldMap`.
- Police chase the player's *last known position* (`WantedSystem.lastKnownX/Y`), never
  the true one, unless an officer currently has line of sight.
- Systems talk through the typed `EventBus` (`src/core/EventBus.ts`); quests only
  observe events and the `QuestHost` interface. `QuestSystem` and `DialogSystem` stay
  free of DOM / Game imports so they are unit-testable against a fake host.
- **The shared world.** A player plays only in the one shared world (`g.shared`: no
  rooms, no accounts, a name): the menu has one button (`session.sharedOnly`). Playing
  alone (`g.solo`: it pauses) is only for automated runs, `?solo=1` (`smoke`,
  `showroom`), which step the game with no server, on the whole map; never offer it to
  a player. The game server
  (`server/sharedWorld.ts`) steps the same `Game` headless; each browser is a `Seat`
  (`net/Seat.ts`) that sends one `StepCmd` of held commands per step plus `Intent`s (its
  steps are tied to the world's: every step of the world plays the next of the player's,
  come or not; one that comes after its step is never played late, the server takes its
  keys; the browser steps a little faster or slower to stay just ahead, `net/Pacing.ts`,
  by the `lead` each snapshot tells; never move a player's steps to make up for a line), and
  gets snapshots of what changed around it (`net/snapshot.ts`), each car with the
  controls it is driven with. The browser (`net/SharedClient.ts`, in place of
  `Game.step`) moves its own car or hero and the cars near it (`NET.predict`) on ahead,
  in the present, with the server's own physics: `PhysicsSystem.predictGroup` runs the
  very routines `step` runs (`moveCars`, `meetCars`), only with no damage and with the
  knocks felt and heard at once, so change how cars move there and nowhere else. Once a
  step the newest snapshot puts those cars back where the server had them and this
  player's steps since are played again (`net/Prediction.ts`); what that moves glides
  away in the view (`ox/oy/oa` on an `Entity`), never drawn inside another car.
  A browser's slots carry the server's ids (`SlotOptions.id`: its own from `welcome`, the others' from their rows), so `driverSlot` and `owner` mean the same on both sides. `net/Mirror.ts` draws everything further a moment in the past, names over the players
  (`render/three/NameTags3D.ts`); a car passing between the two glides, never jumps.
  A stall must show as a moment's stillness, never as time going back: the server makes
  up the steps it missed (`server/pace.ts`), and a browser tells the server's time from
  an average of when snapshots came (`NET.clock`), never from one that came late.
  A player's progress is the server's: their name and password (or their device's key for
  the name; a guest's, the key alone) bring it from the store (`server/players.ts`), written while they play and when
  they go, with where they are (`game/Whereabouts.ts`: on foot, at a room's door, or behind
  the wheel of their own car, so they come back there after closing the page or a restart
  of the server); nothing a browser keeps ever goes to the server as progress. Only the
  server moves the hour.
- **Hosting.** The page, the tiles and the game server all live on one machine
  (`poligona-game`, the game's own AWS account, profile `poligona`, Frankfurt, Session
  Manager only), deployed by pushing a branch
  listed in `server/deploy/sites.json`; how it works: `README.md`, *The game server*.
  A site with an `origin` is reached through a CDN (CloudFront, `npm run cdn`), which
  keeps an answer as long as its Cache-Control says and at most `cdn.maxDays`: so how
  long anything may be kept is said only by the machine (Caddy's headers in
  `caddyfile.mjs`, the game server's own; `s-maxage` is for the CDN alone). A file with
  no version in its name says nothing, or `no-cache`: never give one a long life. A file
  named by its content's hash (`name.<8 hex>.ext`: the people, the sounds; `HASHED` in
  `server/deploy/hashed.mjs`) is kept for good, and a build that changes it renames it.
- `window.__game` (the world) / `window.__me` (the local slot) / `window.__renderer`
  (and `window.__client`, this browser's side of the shared world)
  expose the running game for debugging and browser automation (`window.__stream`: what
  keeps the map loaded round the player); `__game.step(1 / 60)` in a loop fast-forwards
  the simulation.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server (http://localhost:5173) |
| `npm run fetch-map` | Fetch the street data of the played area from Overpass into `data/map/osm.json` (`-- --area city`: the wide area, in pieces, every answer kept) |
| `npm run bake-map` | Build the world from `data/map/` and cut it into cells in `public/map/` (runs by itself before `dev`, `build` and `check`; `-- --area city`: the wide map, into `scripts/.cache/map-baked/`) |
| `node scripts/fetch-districts.mjs` | Bake Sofia's neighbourhoods from one Overpass request into `src/data/districts.json` (`--offline` from the kept answer) |
| `node scripts/fetch-sights.mjs` | Bake Sofia's sights (monuments, lakes, rivers, metro, the districts, parks, squares, peaks) from two Overpass requests into `src/data/sights.json` and `docs/sights-inventory.md` (`--offline` from the kept answers) |
| `node scripts/fetch-sight-facts.mjs` | Bake what each monument's card tells (the beginning of its, or its person's, Bulgarian Wikipedia article; else its inscription and what OSM and Wikidata map of it) into `src/data/sightFacts.json` and `docs/sight-facts.md`, every answer kept in `scripts/.cache/wiki/` (`--offline` from them) |
| `npm run fetch-imagery` | Bake aerial tiles (minimap, Tab map) into `public/imagery/`, and the parked cars and tree crowns found in them into `data/map/` (`-- --offline` to rebuild from cache) |
| `npm run fetch-places` | The places import into `server/.cache/places/` (on the server: README, *The places store*; `-- --offline` rebuilds from `raw/`, `-- --budget N`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | Vitest: architecture rules, file sizes, data, world, quest logic |
| `npm run check` | typecheck + tests + build (the pre-commit hook) |
| `npm run smoke` | browser smoke test of the core loop, screenshots in `.smoke/` (`-- --headed` to watch) |
| `npm run loadtest -- --players 6` | step the shared world with players who drive about and time every step and its parts (`--map scripts/.cache/map-baked/sofia`: the city; `--routes`: what a route costs); `npm run bots -- --url ws://…/ws`: the same over real lines to a running server, as the players feel it, pacing themselves as a browser does |
| `npm run showroom -- octavia,golf` | photograph vehicles side by side in `.smoke/showroom/`, for tuning how cars look |
| `npm run verify` | `check`, then `smoke` if the change needs it (rule 10; `-- --why` only says, `-- --smoke` / `-- --fast` decide): run before calling any change done |
| `npm run write-jobs -- write <kind,…>` | The writers' room: Claude writes jobs for kinds of places, an editor fixes them, the program checks them (`plan`, `resume <run>`, `retry <run>`, `recheck <run>`; `--per`, `--budget`, `--month`); reviewed on `joblab.html` under `npm run dev` |
| `npm run build` | Typecheck + production build into `dist/` |
| `npm run build:server` / `npm run server` | Build the game server into `dist-server/` / run it (port 8080: tiles and the shared world on `/ws`, which `npm run dev` forwards to it) |
| `npm run push-imagery` | Put the baked aerial photos in the server's S3 bucket (`AWS_PROFILE=poligona`) |
| `npm run diag-logs` | Make the CloudWatch Logs group the browsers' lines go to (each site's `diag` in `server/deploy/sites.json`), kept `diagDays` days, let the machine's role write to it, and put its dashboard (`poligona-diag`) as the code has it (`AWS_PROFILE=poligona`) |
| `npm run players-table` | Make the DynamoDB table of the players each site in `server/deploy/sites.json` remembers (`players`), with point-in-time recovery, and let the machine's role read and write it (`AWS_PROFILE=poligona`) |
| `npm run player-password -- <name> <password>` | Give a player who forgot their password a new one (their progress stays, their devices must type it): the site `main`'s table (`AWS_PROFILE=poligona`; `--site <branch>`, or `--dir <folder>` for one in a folder) |
| `npm run cdn` | Make or bring up to date the CDN in front of the sites that name an `origin` (`server/deploy/cdnConfig.mjs`; `AWS_PROFILE=poligona`); prints the DNS records the names need, never touches the DNS |
| `npm run push-map` | Put the baked wide map (`bake-map -- --area city`) in the server's S3 bucket; the machine switches the sites that play on it over within a minute |
| `npm run build-people` | Turn the rigged people in `scripts/people/people.json` (kept in `scripts/.cache/people`) into `public/people/` (one atlas and one material a body; finger and face bones baked into hand and head) |
| `npm run build-sounds` | Cut the game's sounds out of the recordings in `scripts/sounds/sounds.json` (kept in `scripts/.cache/sounds`) into `public/sounds/`; `node scripts/sounds/analyse.mjs <file>` shows a recording's pitch over time |

## Keeping this file

This file is the map every agent reads first, so it stays short and true.

- **What goes here:** rules, the extension-point table, *Planned*, *Architecture
  debt*, conventions, commands: what is true *now*, in the present tense.
- **What does not:** history, dates, the owner's words and the reasons behind a
  decision (→ `docs/decisions.md`); how-to guides for people (→ `README.md`); notes
  about a single task (→ the commit message).
- When a rule changes, rewrite it where it stands; never append a contradicting one.
  Remove what is no longer true in the same commit that makes it untrue.
- Keep it under about 250 lines. If a section grows past a screen, move the detail
  to a doc and leave a pointer.
