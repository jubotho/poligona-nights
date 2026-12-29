# Architecture debt (known gaps: fix the one your task touches, never deepen one)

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
  paused player to be a ghost, in freeze tag one paused can still be frozen, and a
  browser is not told who is paused: its crosshair closes on them though a snowball flies by.
- **A browser's line can lie about where it comes from.** The address, country and city on a
  line of `/api/diag` are what the CDN passes on; the machine answers on its own name too, so a
  request sent round the CDN can claim any. Fine for finding slow devices, not for telling
  who someone is.
- **The albums are on the machine's disk alone** (`server/album.ts`): no copy of them is kept, so
  they go with the disk, and a site moved to another machine must bring `album/` along. They have
  no budget of their own either: only the disk's free space stops them (`ALBUM.keepFree`, a guest
  sooner), and many made-up names could bring it there; nothing says so but a line in the log.
- **The server sees a player from their hero or car** (`viewCone`, along where they look):
  photo mode's camera, up to `PHOTO.orbit` metres off, is told only by where it looks
  (`look`), so from a camera stood far back a car or a person may be seen to appear or go.
- **Another player's arm is not told going back.** A browser knows their throw from the shot
  (`ShotRow`), so of other players it draws the arm coming over but not the wind-up, and a
  blaster in their hands points level: their trigger and how high they look would be two more
  numbers in the player's row.
- **Only a bridge cars drive on is a level** (*Levels* in conventions). A footbridge is
  walked under, never over; a tunnel's street is joined to the streets that cross above it,
  and what drives through one is drawn on the ground over it; ice on the road, a peel and a
  pickup lie on the ground and act on every level; whoever comes down from the air over a
  bridge (a parachute, a throw off a motorbike) lands under it; quest anchors and the
  people of the pavement keep to the ground, so a bridge has cars and no walkers, and an
  officer on foot has no way up onto a boulevard's viaduct (the pavements' graph leaves big
  roads out): a suspect up there is out of their sight and reach. A quest's marker under a
  bridge is reached from the deck above it too (`quest/context.ts` asks no level), and a
  blast frightens the people of both levels. How far from its end a deck is shut underneath
  (`DECKS.abutment`, less where a street runs under sooner) is a guess from the map: the
  map has no heights.
- **A street that joins a bridge between its ends is not a way onto it.** A deck is open only
  at an end where it stops: where a street of the ground meets it at the joint of two of its
  ways (three places in the city, none in the district) or in the middle of a way (one), a car
  can leave the deck over its side but not come up, so the route found over that joint cannot be
  driven that way. Such a joint needs an open end of its own (`Decks.enter`), from the street's line.
- **Two decks one over the other are drawn at one height.** The view keeps one deck height
  a point (`TerrainMap.deckAt`), so where a bridge of level 2 crosses one of level 1 the
  things on both stand on whichever was measured. The simulation tells them apart.
- **A one-way road cut by the map's edge is not in the core.** Where the district's map ends
  in the middle of a dual carriageway (бул. „Брюксел“'s viaduct), one side only leads out
  and the other only in: traffic drives them, but a route (GPS, police) cannot be asked to
  or from a node there and starts from the nearest one it can. The city's map has it whole.
- **Under a bridge the ground is plain and the piers are guessed.** The streets, pavements
  and tram lines that pass below are not painted on the ground we draw there (one dark
  surface), and the piers stand in rows by rule (`GOOGLE_3D.under`), not where the real
  ones are. A footbridge, a railway bridge and a bridge whose road nobody drives on are
  left as Google has them: a wall to the ground (the terrain measures no deck for them).
  A span is opened only once the terrain has measured its deck, a moment after its tiles
  come in, so a bridge first seen from afar opens as the player nears it. Where a bridge
  crosses over another the wall stays (the terrain holds one deck a spot, so the lower
  one's height is not known there). What we draw under a deck is lit by the hour only: the
  street lamps and the cars' headlights, which light Google's city, do not light it.
- **A body that lost a part has twice its triangles.** A part is cut out along the whole
  plane of each face of its region, across triangles far from it too (`cut.ts`: so that no
  crack opens when a dent moves them): a family car's 1,164 triangles are 2,442 with its
  parts off, to draw and to press ever after. The worker makes the cut, so no frame waits
  for it, but a street of wrecks is drawn at twice its weight.
- **A car's model is built on the page.** One a frame while someone plays (`BuildPace`), but
  that one is the page's work: 3 ms in the middle, 13 to 16 for a lorry or a sports car (a
  phone's settings, the processor slowed four times). Bodies kept by model and colour, or
  built in a worker as the dents are pressed, would take that too. On a living street it is
  what most of the heavy frames left are: 3 to 8 a minute, 10 to 20 ms each.
- **The page throws away forty megabytes a second.** On a living street (a phone's settings,
  the processor slowed four times) the browser clears short-lived objects 96 times a minute,
  2 ms each, and collects the older ones 4 to 13 times a minute, 8 to 44 ms each: mostly
  between frames, now and then in the middle of one. Nobody has looked at what makes them.
- **A light map is flat.** The lamps' and the headlights' light on the city is read from
  maps of the ground seen from above (`render/three/LightMap.ts`), and weighed against one
  height a texel. The headlights have two maps, the street's and a bridge's: a third level
  (a bridge over a bridge), or a pool that falls, on the map, over a street well under or
  over its car's, dims the light there. A device that cannot draw into half floats keeps no
  heights at all: its lamps and headlights light as if the ground round the camera were level.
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
- **A parachutist, and whoever flies under a bubble of gum, comes down as a plane does.** Over a building they are flown over it by
  its mapped height, and coming down onto one they are pushed out of its footprint at once
  (no roof is landed on). A browser hears of its own player's jump a round trip late (it is
  an intent, as getting out of a car), people of the traffic left in a plane stay in it, and
  the pocket cleared round a mission's vehicle starts from the ground measured under its
  middle, which a car of the photographed city standing there may have raised.
- **How much of Google's city a device holds is a guess from what it says of its memory**
  (`GOOGLE_3D.memory`, `tileMemory` in `render/three/tileBudget.ts`): a page cannot ask how much
  its graphics card holds, and Safari and Firefox do not say how much memory there is, so there
  the city keeps the least. A phone keeps its own little whatever it has, and is drawn coarser
  than its step much of the time. Nearly half the bytes in use are the coarser tiles above
  those drawn, which the tile library keeps loaded.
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
  The airport's booth, where it rings, is not on the district's map either: its place was
  looked at once on the baked city (clear of buildings, thirty metres behind the plane's
  stand), and the line is tested between booths the tests put on the district themselves.
- **Only the player who jumps sees the line's look.** To the others in the shared world they
  stand at a phone, are gone, and stand at another: a browser is told the dialling line of its
  own player alone (`Me.jump`). Through their own eyes there is no body to take apart, only
  the rain and the flight. The flight's ground is flat wire: the blocks are outlines, not
  walls, and past the cells a browser holds it has only the main streets of the city's
  overview, no blocks. The cells and the city round the other booth are asked for only as
  the player comes out there (the map streams round where they are), so for a moment after
  the flash the place may still be filling in. In photo mode in the shared world the HUD is
  not drawn, so a jump under way there is only a body that goes. On a phone held sideways the line's card fills the screen and the map over it is
  left out: the rows are the way. A sight's card that opens by itself while the line dials
  hides the countdown, and the jump goes on under it.
- **A booth is not solid**: a person or a car goes through it.
- **A real radio station may move or close its stream** and nobody is told: its cars then play
  the station that stands in for it. Now and then try them all on `soundlab.html`.
- **The daily paper's missions past the district are never played by a test.** The city's map is
  not in git, so the tests check an issue's data only. The nightly program plays each one through
  (`scripts/writers/daily/play.ts`), but by jumping from place to place: it does not see a yard
  whose only way in is fenced off, or a car that cannot be driven to the pavement it must stop at.
- **What is easy to reach is judged by the map, not by Google's city** (`world/OpenSpots.ts`): the
  crowns are those found in the aerial photos, so a tree missed there, a fence or a locked yard
  is not known. A thing keeps to pavements and paths, where such are rare, and a single one to where
  there is room round it. People and the kerbs players are led to are only kept out of trees and walls,
  so one may still stand in a narrow yard that Google's city closes up.
- **Nobody is told when a night's issue was not written.** The last one stays, and only the
  server's journal says why (`journalctl -u poligona-daily`).
- **A supermarket's door may be on the wrong wall.** The map knows the building, not its entrance: the
  real entrance of 56 of the 117 branches is mapped, and the others' door goes on the wall nearest the
  place, a street and the big street, which is right for about half (29 of 55 whose real one is known; 23 without the big street). Each
  found wrong by a player is a point in `TOLD` (`src/data/chains.ts`).
- **The home's door is where the map puts it, on a block picked by eye.** `RoomPlacement` keeps a
  door clear of buildings, not of the trees of Google's city: бл. 9 opened into its yard's trees, so
  the home is in бл. 44, looked at in the game. A home in any block (roadmap) needs the door kept
  out of the crowns first (`world/OpenSpots.ts`).
- **A build from before the home forgets the safes.** `home` is a field an older `cleanSave` drops:
  after a rollback past it, every save written loses the money in its safe. Keep a copy of the
  players' table before going back.
- **The safe's card is a conversation**, so on a phone its six rows are a conversation's: lower
  than a finger. A panel of its own is due when the home gets furniture to place.
- **What a player has is kept in the save's flags** (`game/Inventory.ts`): the things of a kind
  had once are one string of at most 200 characters (about twenty of a kind;
  `tests/inventory.test.ts` fails before a registry outgrows it), and a counted one is a number
  under its bare id, which no quest's flag may share. A wardrobe of many clothes, or a thing with
  a state of its own (a colour, wear), needs a field of the save of its own and a new version
  of the save; only `Inventory` would change.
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
- **Clothes are cut for bodies like the hero's**: whatever stands wide of the body or hangs (a long
  coat, a dress, a hood) needs a model of its own, and a hat has no place in `placeOf` yet.
