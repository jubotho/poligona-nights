# Conventions

- **Where code goes.** `src/Game.ts` is the shared world only: entities, world systems,
  step order, spawning, the players (`g.slots`). World behaviour lives in `src/systems/`
  and loops over `g.slots` where it meets players (`g.anyoneSees`, `g.driverOf`,
  `g.slot(id)`), never one player. One player is `src/game/Slot.ts`: their hero, input,
  camera, police heat, quests, dialog, GPS, messages, session, each a module in
  `src/game/`, one concern per file. A new concern gets a new module owned by `Game`
  (world) or `Slot` (player), not new methods on them. A player's module that needs only
  a little of its `Slot` names just that in a small interface in its own file
  (`DistrictNotice`, `Income`, `Messages`), so a test runs it on a plain object
  (`tests/slotHosts.test.ts`). One that uses much of the player or the world (`Gps`)
  takes the `Slot`. A player's events go on their
  `slot.bus`, the world's are `g.broadcast` to every bus; what a player's quest or heat
  puts in the world carries their `owner` id, and only they meet it.
- **HUD widgets** live one per file in `src/render/hud/` and share fonts, colours and
  helpers through `HudKit` (`hud/kit.ts`); `HudRenderer` only orders them. On a phone
  (`k.touch`) they keep clear of the notch (`k.inset`) and of the thumbs, and never
  name a key: the HUD adds `[F]` to prompts only on a computer. A phone's buttons say
  what can be done; a computer says it with the list of keys for what the player is doing
  (`KEY_HINTS`), so a new key gets its row there as a new button gets its entry.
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
  as the ground last measured round the player. A bridge's deck is measured apart from the
  ground under it (`deckImage.ts`): who stands on which the simulation says, never the view
  (*Levels*, next; `Scene3D.stand` for a car or a person, `levelGround` for smoke, a tyre's
  mark or a ball of snow).
- **Levels.** The simulation is flat, but a bridge cars drive on is a level of its own:
  `Road.level` (0 the ground, 1 to `DECKS.top` a deck, from OSM's `layer`), and every car and
  person has the level they are on (`Entity.level`). Things on different levels never meet:
  not in a crash, a push, a shot of frost, a jet of water, a blast, a talk, getting into a
  car, or what a driver's AI or an officer sees. Whatever makes two things meet compares
  their levels (`sameLevel` for planes too), and whatever puts a thing down beside another
  gives it that one's (`decks.beside`, `spawnNpc({ beside })`, `spawnVehicle({ level })`): a
  new system that forgets lets a car on a bridge hit the one under it. The one exception is
  a deck's open end, where the deck and the road onto it are one surface: where bodies touch
  or a driver looks ahead (crashes, pushes, the AI's scan, sight) two things of different
  levels still meet if `decks.joined` says so. A deck is come onto only at an open
  end (`Road.ends`, worked out by the bake in `world/roadLevels.ts`: an end where a road of
  another level joins it); nothing holds what is on it, and past the pavement (`DECKS.out`) a car
  or a person is on the ground, unhurt, and the view draws the fall (`Scene3D.stand`); for the first metres from an end
  nothing gets in under it (`shut`: the abutment). `world/Decks.ts` answers all of it from a
  grid of cells, one lookup a moving thing a step where no bridge is near; `decks.keep` is
  the one place a level changes as a thing moves (asked by the physics for every car and
  person, by the hitches for a trailer), from where it last looked (`Entity.lx/ly`), so a
  push across the line counts too. A teleport (`place`) keeps the level: say the new one. A street under a bridge is not joined to it (`linkCrossings`), so no route, car
  of the traffic or quest turns from one onto the other; a route starts on the level the
  thing is on (`nav.nearestOn`). The level rides in two bits of each row's flags on the
  line (`levelIn`), and in a player's saved place. Effects are made on a level too
  (`fx.on(level)`). Footbridges, tunnels, ice on the road, pickups and what comes down from
  the air stay on the ground (debt).
- **Up close, Google's city steps aside** (view only, the walls you walk into stay OSM's):
  what comes within `GOOGLE_3D.nearFade` of the lens fades out, dithered (`cityCut.ts`, in
  the sky's tint). Round the vehicle a mission points at while it waits empty (a car in a
  car park, a plane on the apron) what stands over the ground is cleared too
  (`GOOGLE_3D.targetPocket`, set by `Actors3D` with the beacon): the photographed city has
  cars and planes of its own there, and ours would stand inside one. The camera itself is never moved by Google's city, only by the map's
  walls (`world.raycast` in the rig): moved by trees, lamps and barriers it jumped about.
- **Under a bridge the city is ours** (view only). Google's city is a skin seen from the
  air: under a deck it has no ground and no underside, only a dark wall hung from the
  deck's edge across the street below. A bridge on the map is its span, abutment to
  abutment, so all the space under its deck is taken out of the city's picture: an image
  of floors and ceilings round the player (`underImage` in `render/three/underDeck.ts`,
  kept by `UnderDecks3D.ts`, read by the city's shader in `cityCut.ts`), from a little over
  the street's ground to a deck's thickness under its top, both as the terrain measured
  them; a little past the deck's edge too, where a coarse tile hangs its wall (a building
  standing there keeps its walls). Where two bridges lie over one spot with their decks
  apart (a bridge over a bridge, a ramp beside a viaduct) nothing is taken out: the lower
  one's road is in that space. There we draw the underside, the ground, a wall across where
  the open space stops (a span's end, unless the bridge goes on as another road; where the
  deck comes down too low to pass under) and piers in rows where no road or path passes
  (`spanShape`; all numbers in `GOOGLE_3D.under`). It is made again only when the player has moved on a step, the map's
  cells have changed or the terrain has measured something new, and while no bridge is
  near the shader reads nothing. The same bridges the terrain measures a deck for
  (`packBridges`): a footbridge is left as Google has it.
- **Rooms.** A room behind a door stays where it really is, inside the real building
  (`world/RoomPlacement.ts` puts its door on the wall of the mapped place that holds the
  room, opens onto open pavement and is nearest the place and a street; `faces` in its
  data when the real entrance is elsewhere; you stand 2.4 m out to go in), so
  the map, the GPS and the street keep working. `indoor` on an entity names the room it is
  in ('' = the street): the physics keeps it within that room's walls and furniture, only
  people in the same place meet or are drawn, and the 3D view hides Google's city and
  draws the room (`render/three/Room3D.ts`). A room with `own` in its data is a place apart
  for each player who goes in by its door: their `indoor` names the room and whose it is
  (`placeIn`, `roomIdOf` in `world/Rooms.ts`), so ask `rooms.room(indoor)` for the room and
  never compare an `indoor` with a room's id. Outside, each door gets an entrance of ours
  (a glass porch, an awning, a lit sign with its `label`), and Google's city is cleared
  from a small box in front of the nearest one (`render/three/cityCut.ts`). The city has over a hundred
  (every branch of the chains): a step finds a door by `rooms.doorNear`, never by the list, and a browser
  is told only where each door is, the rest follows from its data (`roomAt`). Going in and out, and the people who work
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
- Quest and booth locations are **anchors** resolved by `WorldMap.resolveAnchor`
  (road names, landmark names, relative map positions snapped to the road graph).
  Never hardcode raw world coordinates in `src/data/`. Named anchors may list
  alternatives (`'СБАЛОБ|Очна Болница'`) because OSM names get edited; always give
  them a `rel` fallback for the procedural map. Two places of one name (two branches of
  a chain) are told apart by their mapped street: `{ kind: 'landmark', name, street }`.
- **Whoever and whatever a player is sent to find is in the open**, a step from a pavement
  or a path, never in a tree, bushes or a wood (`world/OpenSpots.ts`). The verbs `spawnNpc`
  and `spawnPickup` see to it whatever the anchor says; code that puts out something to be
  found by another way asks `scatter`, `toBeFound` or `outOfHiding` too (`tests/openSpots.test.ts`).
  A single thing also has room round it (`OPEN_SPOT.room`), and its ring to search grows to hold it.
- **The story stays in its district as the map grows.** `bbox` of `mapArea.json` is the
  district (the map in git, which tests and `smoke` play on); a wider map only adds
  city round it. A named anchor is looked for in the home district, then the district,
  then the rest of the city (`findLandmark`, `Anchors.ts`), and a `rel` anchor is
  measured in the district, so no place of the story moves when the map is widened.
  A mission goes past the district only to places named in data (an airport's `spots`:
  `{ kind: 'airport' }` anchors), listed in its `needs`: a map that does not hold them
  does not play it (`storyOn`, `g.story`; a browser is told which by the server's welcome), so the
  district's map, the tests and `smoke` play the rest of the story as before.
  Past the photos' edge the maps draw the street data.
- **The story is told from phone booths** (`BOOTHS` in `src/data/booths.ts`): one for a
  neighbourhood, a world object placed once (`g.booths`). A mission names its booth; the booth
  rings for a player with their next mission, and answered when it does not ring it offers
  what it can, the missions done before among them, one each time it is answered again
  within `BOOTH.again` seconds of the last talk's end (`QuestSystem.offers`, `Interaction`);
  the prompt names the mission when it is not the one that rings. A booth is a player's own once a mission it gave is
  done (`QuestSystem.owns`): that follows from the missions done and is never saved. How it
  stands to a player (`BoothLook`: it rings, it is theirs, it has a mission, it is quiet) is
  worked out in one place and only drawn by the view: its lamp, its sign on both maps. A
  booth whose place the map does not hold and that names no `fallback` is not there
  (`boothsOn`), and its missions are not played.
- **The line goes between a player's own booths** (`game/Line.ts`, `slot.line`; `LINE` in
  `src/data/booths.ts`). At a booth of theirs with another to go to, the interact key opens
  the line's card: a conversation made while the game runs, so the shared world and a finger
  have it as any other, a row for each other booth of theirs (in the world's order, each
  keeping its place: one they cannot pay for stays, greyed) and one for the booth's own
  phone, the first and by the mission's name when it rings. The line then dials for
  `LINE.seconds` with the player at the phone, and only then takes the fare and puts them in
  front of the other booth, on foot: a step past `LINE.reach`, a car, ice, a mission of the
  story begun (`Line.busy`), an arrest or the key again hangs up, and nothing is paid. The
  law is left where it last saw them (`WantedSystem.vanished`): the stars go with the player,
  the patrols do not. When the story's next mission rings at another booth than the last, the
  player is told once (`Interaction.updatePhones`); the way there is the GPS's. Which booths there are to go to follows from the missions done, as owning one
  does: nothing of the line is saved, and a jump under way is not kept across a visit. The
  map over the card is only drawn (`render/hud/LineMap.ts`): it reads the card's rows
  (`Line.rows`) and a press on a booth is the press of its row (`ui.choiceMarks`, for any
  conversation whose answers are also places on screen). A browser is told the dialling line
  in its own row (`Me.jump`).
- **How the jump looks and sounds is worked out by the page that shows it**, from the one
  thing it is told (`line.jump`): `Line.present` keeps the look's own clock (`Line.look`: it
  runs on between the server's words and is never turned back by one, then turns to coming out at the other booth, or to the
  line dropped), `lineLevels` says how much of each part there is by `LINE_LOOK`
  (`src/data/booths.ts`: the rain of letters, the player taken apart, the flight, the flash),
  and three readers follow it and nothing else: `render/hud/LineLook.ts` (letters drawn once
  into columns and only moved; the streets between the two booths drawn once as wire along a
  strip, by `MapLayer.wire`, and shown as ground band by band), `Actors3D` (`Line.unseen`: the
  body is not drawn) and `Presentation` (`AudioSynth.setLine`, `lineOut`). The simulation goes
  on under it untouched: the arrest, the hang-up and the fare are the line's, not the look's.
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
  (`nearestCore`, `node.core`): the strongly connected heart of the network. Streets
  OSM draws across each other with no node between them are joined in `linkCrossings`
  when they are on one level (a tunnel counts as the ground), never a bridge's deck with
  the street under it; road islands on the ground are bridged in `WorldMap`.
- Police chase the player's *last known position* (`WantedSystem.lastKnownX/Y`), never
  the true one, unless an officer currently has line of sight.
- Systems talk through the typed `EventBus` (`src/core/EventBus.ts`); quests only
  observe events and the `QuestHost` interface (`src/systems/quest/context.ts`). `QuestSystem`, its
  handlers in `src/systems/quest/`, `DialogSystem` and `JobGenerator` stay free of DOM, `Game`
  and `src/game/` imports, types too, so they are unit-testable against a fake host.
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
- **The save's version.** `parseSave` (`src/core/SaveSystem.ts`) finds the version, migrates,
  then cleans, and refuses a version it does not know. A new optional field needs no new
  version, only its line in `cleanSave`. When what is already kept changes its meaning or shape:
  1. Raise `SAVE_VERSION` and add to `MIGRATIONS` the step from the version before. It is a
     pure function that gives a new object and checks what it reads. Earlier steps stay.
  2. Change `SaveData` and `cleanSave`. Stamp `SAVE_VERSION` wherever a save is written, and
     leave the storage key as it is, `-v1` included.
  3. In `tests/save.test.ts` keep what the old fixtures hold, change the exact JSON they are
     read as, and add a fixture of the new version.
  4. Plan the way back before shipping. An older build refuses what the new one wrote, so
     after a rollback the server may refuse those players. In solo play, `continueGame`
     treats an unreadable save as missing and `newGame` clears it. Preserve a copy first.
- **Hosting.** The page, the tiles and the game server all live on one machine
  (`poligona-game`, the game's own AWS account, profile `poligona`, Frankfurt, Session
  Manager only), deployed by pushing a branch
  listed in `server/deploy/sites.json`; how it works: `README.md`, *The game server*.
  A site with an `origin` is reached through a CDN (CloudFront, `npm run cdn`), which
  keeps an answer as long as its Cache-Control says and at most `cdn.maxDays`: so how
  long anything may be kept is said only by the machine (Caddy's headers in
  `caddyfile.mjs`, the game server's own; `s-maxage` is for the CDN alone). A file with
  no version in its name says nothing, or `no-cache`: never give one a long life. A file
  named by its content's hash (`name.<8 hex>.ext`: the people, the sounds, the voices, the radio's music; `HASHED` in
  `server/deploy/hashed.mjs`) is kept for good, and a build that changes it renames it.
  Caddy compresses what it knows for text; a kind of file that shrinks well but leaves as
  plain bytes (a rigged body's `.glb` is half its size compressed) is named in
  `server/deploy/squeezed.mjs` and sent compressed too. A test finds a kind that is not.
- `window.__game` (the world) / `window.__me` (the local slot) / `window.__renderer`
  (and `window.__client`, this browser's side of the shared world)
  expose the running game for debugging and browser automation (`window.__stream`: what
  keeps the map loaded round the player); `__game.step(1 / 60)` in a loop fast-forwards
  the simulation.
