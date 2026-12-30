# The story: Act 1, from the block to the service desk of another planet

The owner's plan of 2026-12-30 (`docs/decisions.md`, **The story of Act 1**). The main line
leaves Poligona booth by booth, shows one by one what the game can do, and ends at a desk in
another star system. All of it is **Act 1**: more acts follow, so its end must leave a door
open. Seven chapters, each its own merges, in this order. An agent picking this up after a break
reads this file, `git log --grep "Act 1"`, and goes on with the first chapter not marked done.

**Chapters 3 to 5 wait** (the owner, 2026-12-30: other work comes first). What each takes is
written out below, *Next: chapters 3, 4 and 5*. They start when the owner says so, and with the
names he is asked there.

## The idea

The invasion of the aliens turns out to be a maintenance bill, and the journey across the galaxy
is a trip to a desk to contest it. Everyone takes it dead seriously: that is the joke (the one
dry absurd detail of *product*, never a funny face).

- **Сандо Киборга** wanted the playground between the blocks (the five missions of Poligona).
  He is only a middleman: he sold it ahead as a launch pad.
- **Мелън Дъск** (the owner's name), a foreign investor, bought it: his company is „Спейс Кекс“
  ЕООД, his prototype pickup the СайбърДраг. He starts as the opponent and ends as the man with
  the rocket: he owes the same people.
- **Сивите** are the real power, a company: Зета Ретикули-ЕООД. They do not conquer, they
  invoice. Every entrance in Sofia gets a bill for "interstellar maintenance"; complaints are
  made in person, at a desk, on their planet. So the block flies.

Сивите are collectors, never an army: nobody fights them and nobody is hurt.

## The rules of the line

- **It shows the game.** Each chapter tries and reveals features through the story: a vehicle
  at work, a way to move, a verb. A feature that is new is built as an engine piece of its own
  first (its own verified commit), then a mission uses it.
- **A booth for a neighbourhood.** A chapter rings on a new booth; the player drives there the
  first time and jumps afterwards (`game/Line.ts`).
- **One reveal a chapter**, so there is a reason to answer the next booth.
- **A choice in every mission**, small, leaning to one of three sides: the neighbourhood, the
  deal, or Дъск's money. The last choice is free; who comes along and how it ends is told by the
  earlier ones (`remembered`, `recalls` in `src/data/quests.ts`).
- **Painted.** Every mission has its cover and its end, every character a face, in the one
  style (*a painted picture of the story* in extensions).
- **Names are asked.** Every new name a player reads is the owner's (*product*): collect what a
  mission needs and ask before writing it. The names here are his or were in the game already.
- **No alcohol**, and nothing named after a real armed group. A real person is never a character.
- Real places, looked up on the map for each mission (a stop, a hospital, a hall), in the open.

## The chapters

| # | Where · booth | What happens | Shows | New engine pieces |
| --- | --- | --- | --- | --- |
| 1 | Полигона, the airport (in) | Сандо Киборга wants the playground. | cars, a plane, a taxi, a search, a chase | none |
| 2 | Дружба · the stop „Езерото“ | Мира Папагала catches a signal from a strange booth. Дъск's batteries smoke in the lake, his company cars are towed, Сивите are photographed for the first time. Reveal: Сандо sold the playground ahead. | the fire engine's cannon, the tow truck's crane, a motorbike, a photo | none |
| 3 | Младост 1; Мусагеница | Дъск's engineers go by bus; Кирчо Малкия sells false "space vouchers", is raced and caught, and changes sides. Reveal: an unpaid invoice in Дъск's office; he owes too. | a bus with passengers, a race, a walk in someone's steps, frost | none |
| 4 | Студентски град; Дианабад | The rocket's engine must pass its inspection: a lorry, a queue, five clerks and one "who knows someone". Сивите wait in the same queue. Сандо shuts Студентски град with containers; a tank loaded with snow from the ice rink knocks them down. | a lorry with a trailer, asking round and choosing, the tank | a tank that fires huge snowballs |
| 5 | Изток, Борисовата градина | A helicopter finds the antennas of Сивите on the roofs; a parachute onto their terrace. Reveal: the price list, and where the desk for complaints is. The 747 brings the heat shield, dropped over Анди's yard. | a helicopter, a parachute, the big plane | a helicopter; a load dropped under a parachute |
| 6 | Цариградско шосе | The block decides to fly. Сандо shuts the boulevard with diggers and tow trucks; a saucer left on its hazard lights by the Mall clears the way, and everyone boards. | everything at once | a saucer; a rocket |
| 7 | space | The Moon: a panel block at a sixth of gravity, its lift out of order. Mars: a blue parking zone and a race for Дъск's fine. Зета Ретикули: the hall of desks, and three ends. | low gravity, other worlds | three worlds of our own (the last built, and the largest) |

The three ends: баба Пена at the microphone, and Сивите leave out of shame; the deal with Сандо,
and a free parking place for ever; or Дъск buys the planet, it fails in a day, and the player
wakes by a booth that rings again.

Chapter 1 as built: the taxi's passenger gets out at the hotel, not by the pizzeria (done).

## Chapter 2: Дружба

The hook: Мира Папагала catches a call meant for a man of Сандо's on the booth by the lake; the
player answered, so Дъск's people take them for that man, and the whole chapter is worked "for"
Дъск by mistake. The lake is not on the map as water, so nothing stands in it. The fisherman and
the old man with the garage have no names (рибарят, дядото), and a painted face each.

1. **„Потоп в Дружба“** (`druzhba_flood`, written): the fire engine from the boulevard by the stop
   „Езерото“, Дъск's refrigerated trailer of batteries burning on ul. Tirana by the south shore,
   put out with the cannon in two minutes; the fisherman who saw it all; two stars for "wetting
   someone else's investment without a permit". The choice, before the fisherman: the truth to
   the neighbourhood (plain end), or silence for Дъск's money (`hush`, paid more). With it the
   booth Дружба is the player's.
2. **„Паякът на справедливостта“** (`druzhba_tow`, written, given by Дончо the courier): a tow
   truck by бл. 61, the СайбърДраг (`cyberdrag`, a car of its own) before the old man's garage by
   бл. 70, lifted in a minute and forty before the city's tow truck comes; two stars for "breaking
   the order of lifting". The choice, before the old man: Анди's yard in Poligona (far, plain
   end), or back to Дъск's people on the lake shore (`dusk`, near and paid more). Either way the
   crate in its bed holds a sign: „Стартова площадка Полигона“.
3. **„Снимка за Фейсбук“** (`druzhba_photo`, written, given by Мира): Жоро, who photographs
   everything, saw Сивите first and runs along the lake; caught, he says where and lends his
   scooter. Their grey van by бл. 75 is photographed and followed on the scooter to two more
   entrances (бл. 70, бл. 61): at each they read from a tablet and stick a bill on the door. The
   choice, back before Жоро, is where the picture goes: the group „Забелязано в Дружба“ (plain
   end), Дъск (`dusk`) or Сандо (`sando`). Сивите are only seen: nobody goes near them. The van
   leaves for Младост 1, where the next booth rings.

## Next: chapters 3, 4 and 5

Not started. Chapter 3 is data on what the engine has; chapters 4 and 5 each open with engine
work, and leave the district's map.

### How a mission is made (as chapter 2 was)

1. **Names first.** List every new name a player reads (the titles, a character, a company, a
   vehicle, a booth) and ask the owner in one message; offer three variants of each title. Real
   places and names already in the game are not asked.
2. **Places.** Look the candidates up on the map (`loadWorld` in a throwaway script, with
   `resolveAnchor` and `nearCrown`), then stand a vehicle on each in Google's city and look at it
   from 12 m: the map's "open" is not Google's. An anchor is a named landmark with its `id`, a
   `label` for the player and a `rel` fallback.
3. **Data.** The quest in `QUESTS`, its offer and talks in `dialogs.ts`, new characters with a
   code-drawn `portrait` and, when their age or look matters, the body they wear (`wears`, seen on
   `peoplelab.html`). A choice in every mission, noted as a fact, with an ending that pays
   differently; `remembered: true`.
4. **Art.** `LOOKS` and `PIECES` in `scripts/art/pieces.ts`, `npm run story-art -- <names>`, each
   picture looked at (redraw one that misses), then `art` and `cover` named. Drawing writes
   `artFiles.json` and reloads the dev page.
5. **Played to the end** on the dev page from the console (*See it* in
   `docs/guides/story-and-jobs.md` has the recipe): every step, and every way a choice goes at
   least once.
6. **Checked and told.** `npm run verify`, `npm run smoke -- --only story`, the news' scene tried
   with `npm run news-picture -- "<scene>"` before it is committed, a pull request merged, and the
   server's log read for "told … with a picture" in Viber and in Discord.

One mission is one pull request. An engine piece a mission needs is its own verified commit
before it.

### Before chapter 3 (small, in this order)

- **Сивите as people.** Two of them stand at a door, read from a tablet and stick a bill: an NPC
  type of their own with a look (tall, thin, grey suit and hat, never a face that reads as a real
  person), and a body. The people models have nothing like them: either a body is built
  (`scripts/people`, `npm run build-people`) or they stay the engine's box people in grey, which
  may suit them. Decide by looking at both; ask the owner only if a new model must be bought or
  made.
- **Their names.** Ask whether the two have names or stay „Сивите“, and what is printed on the
  bill (the company is Зета Ретикули-ЕООД already).
- **`src/data/quests.ts` is 764 lines** and a chapter adds about 200; `dialogs.ts` is 565 and
  grows as fast. Split both by chapter before the file limit (1300), as its own commit: for
  instance `src/data/story/` with a file a chapter for quests, talks and anchors, joined into
  `QUESTS` and `DIALOGS` as the jobs are joined in `JOB_TEMPLATES`. `tests/quest.test.ts` and the
  writers that read `QUESTS` keep working unchanged.

### Chapter 3: Младост 1 and Мусагеница

**The plot** (approved): Дъск's engineers go to work by bus; Кирчо Малкия sells false "space
vouchers", is raced and caught, and changes sides. **Reveal:** an unpaid invoice in Дъск's
office: he owes Сивите too. **Shows:** a bus with passengers, a race, a walk in someone's
steps, frost. **New engine pieces:** none planned, one to check (frost, below).

**Where.** Both neighbourhoods are inside the district's map (the metro stations Младост 1 at
about (-817, 1184) m and Мусагеница at (-1549, 566) m from the centre), so the tests and
`smoke` play the whole chapter and nothing needs `needs`. The booth stands in Младост 1, at
least 300 m from the others (`BOOTH.apart`); the line's tests already take other booths out
(`onlyHome` in `tests/line.test.ts`). Мусагеница is at the map's west edge (x from -1601 m):
keep its places a block inside.

**Three missions** (working names; the titles are asked):

1. *The bus.* The call comes on the new booth in Младост 1, which the player drives to the first
   time. A city bus (`conecto`, a mission's own with `keys`) takes Дъск's engineers from stops
   to the office: `STEAL_VEHICLE`, `PICK_UP` at two or three stops, `DELIVER_VEHICLE` with them
   aboard. To check first: that a player drives the articulated bus through these streets, that
   `PICK_UP` fills a bus (it was written for a van and a taxi: how many it seats, how they
   stand), and that the rear half follows on a `drive`. The choice: straight to the office as
   told (Дъск), or the round as a real bus, the neighbours let on (the neighbourhood, slower,
   paid less). With it the booth Младост 1 is the player's.
2. *The vouchers.* Кирчо Малкия sells "space vouchers" from a car. `ASK_ALL` or `TALK_TO_NPC`
   with a buyer who was had, then `RACE` against Кирчо (he bets the vouchers on it), then he
   runs on foot: `CATCH`. Caught, he changes sides and says who prints the vouchers. The choice:
   give him to Дъск's people, let him go for the neighbourhood (he pays the buyers back), or
   take him to Сандо, who wants a man like him. He is a character with a face; his name is in
   the approved plot.
3. *The invoice.* Someone of Дъск's carries a folder to the office in Мусагеница and is
   followed on foot unnoticed: `SHADOW` with an `orElse` (noticed: the folder is taken another
   way, by frost). At the door the guard is frosted for a moment, the only thing that may be
   shot at a person, and the invoice is photographed or taken (`PHOTO_OF`, or `FIND_ITEM`).
   The reveal is read out by Мира. The choice: who hears of the invoice first. The end points
   at Студентски град, where the next booth rings.

**Frost in a mission.** The quest machine gives a thrower (`give` in `actions.ts`) but has no
step that waits for someone frozen. If chapter 3 needs one, it is a new step kind first
(*a new objective or verb* in AGENTS: `QuestStepType`, a handler, `STEP_HANDLERS`, a test in
`tests/quest.test.ts`), read from what `src/data/frost.ts` already tells of a frozen person.
Never built for one mission: a job of the street must be able to use it too.

**To ask the owner:** three titles; the booth's name on the map (the neighbourhood, „Младост 1“,
unless he wants another) and by which place it stands; the name of Дъск's office or building
if it is read; the name of whoever carries the folder, if they speak; what the vouchers are
called on paper.

**Art:** three covers; the faces of Кирчо Малкия, of one engineer or the driver who hands over
the bus if they speak, of the folder's carrier, and of Сивите if they get faces.

### Chapter 4: Студентски град and Дианабад

**The plot** (approved): the rocket's engine must pass its inspection: a lorry, a queue, five
clerks and one "who knows someone". Сивите wait in the same queue. Сандо shuts Студентски град
with containers; a tank loaded with snow from the ice rink knocks them down. **Shows:** a lorry
with a trailer, asking round and choosing, the tank. **New engine piece:** a tank that fires
huge snowballs.

**Where.** Outside the district: only the city's map holds it (the bake in
`scripts/.cache/map-baked/sofia`, on the server). Found there: Зимен дворец на спорта (the ice
rink, building 43275106, about (-3296, 2181) m), ж.к. Студентски град (suburb 243841474,
(-2905, 1366)), the stops of ж.к. Дианабад ((-3742, 697)), бул. Д-р Г. М. Димитров and its
metro station.

**Engine work first, each its own commit, in this order:**

1. **The story past the district.** *The story stays in its district* (conventions) lets a
   mission leave only to places named in data and listed in its `needs`; today those are an
   airport's `spots`. Chapters 4 to 7 need the same for any place: a registry of the story's
   places past the district (each with coordinates measured once, a heading and a label, as
   `spots` are), an anchor kind that reads it, `needs` on every mission that uses one, and a
   booth with no `fallback`, as the airport's. A map without them does not play those missions
   (`storyOn`), so the district's tests and `smoke` stay as they are.
2. **A way to check such a mission.** The tests and `smoke` play the district. Missions on the
   city's map are played by hand on the dev page with the city's bake, and by a test that runs
   only where that bake is on disk (skipped in a fresh clone). Without this a chapter can break
   unseen: settle it before the first mission of chapter 4.
3. **The tank** (*a new type* in `docs/guides/vehicles.md`, after the hovercraft's path). Decide
   its state first: tracks that turn it on the spot, and a turret that aims apart from the hull,
   which is one more angle every player must be sent. Its gun throws one huge snowball on an arc;
   what it hits is a machine or a thing (a container is knocked over, a car shoved), and a person
   it reaches is only frosted, as by any frost. It is loaded with snow at the ice rink and
   carries a count. It must work by touch (aiming on a phone), in the shared world, at 60 Hz
   with `g.rng`. No lookalike of a weapon in how it is drawn or named: it is a snow machine on
   tracks, and the owner names it.
4. **Things that are knocked down.** Containers that shut a street and fall or slide when hit:
   look at what `src/systems/Bumpers.ts` and the wrecks already do before adding a kind of thing.
5. **The picture check.** `LOOK` in `scripts/whatsnew/picture.ts` refuses a tank as a weapon, three
   drawings, and the news go out bare. Teach it this one (a snow machine that throws snowballs),
   try it with `npm run news-picture`, and only then write a scene with it. The same for the
   covers in `scripts/art/pieces.ts`.

**Three missions** (working names; the titles are asked):

1. *The engine.* The booth in Студентски град rings. A tractor unit (`actros` or `volvofh`) with
   a trailer that carries the rocket's engine (a trailer of its own, or `curtainsider` to begin
   with) is driven from where Дъск keeps it to the inspection: `STEAL_VEHICLE`, the coupling
   (`src/systems/Hitches.ts`), `DELIVER_VEHICLE` with the trailer, a speed limit (`maxKmh`) or a
   clock. The choice is the road: the boulevard under Сандо's eyes, or round through the estate.
2. *The queue.* The inspection is a hall with five desks: `ASK_ALL` the five clerks, each of
   whom sends the player to the next, then `CHOOSE_ONE`: the one "who knows someone" (the deal),
   the honest desk (slow, the neighbourhood), or Дъск's money. Сивите stand in the same queue
   with a number of their own and say nothing. A room, if it is one, is an interior
   (`src/data/interiors.ts`); otherwise the desks stand in the open before the building.
3. *The snow.* Сандо shuts the streets of Студентски град with containers. The tank is taken,
   loaded at the ice rink (`WAIT_AT`), and each wall of containers is knocked down in turn
   (a step that counts them, new if nothing fits). Nobody stands by the containers. The choice
   is the last wall: knocked down, or left for Сандо in return for something later.

**To ask the owner:** three titles; the tank's name; the booth's name and place; the name of the
inspection (an office that sounds real but is none); the names of the clerks who speak, or
whether they stay "the first desk", "the second desk"; the name of the one who knows someone.

**Art:** three covers; faces of the clerks who speak and of the one who knows someone.

### Chapter 5: Изток and Борисовата градина

**The plot** (approved): a helicopter finds the antennas of Сивите on the roofs; a parachute
onto their terrace. **Reveal:** the price list, and where the desk for complaints is. The 747
brings the heat shield, dropped over Анди's yard. **Shows:** a helicopter, a parachute, the big
plane. **New engine pieces:** a helicopter; a load dropped under a parachute.

**Where.** Outside the district, on the city's map: Телевизионна кула „София“ in Борисовата
градина (building 159638612, about (-3409, -1457) m), Парк хотел Москва in Изток (hotel
14334702729, (-2836, -1110)), езеро Ариана ((-3717, -2910)), the stadium. The last flight ends
over Анди's yard, which is in the district. It rests on chapter 4's first two pieces (places
past the district, and a way to check them).

**Engine work first, each its own commit:**

1. **The helicopter** (*a new type*). Flight already has height (`Vehicle.flight`,
   `src/entities/flight.ts`) and a `movement` of `'flight'`; a helicopter adds rising straight
   up, hovering and flying sideways, so it is a step of its own beside `fly`, with its own
   controls for keys and for touch, a rotor in `vehicleModel.ts`, a voice in `EngineSound.ts`,
   and a place to stand (a pad, as planes have stands in `src/data/airports.ts`). Where may it
   land: on the ground anywhere open, and on a roof only if roofs are stood on (next).
2. **Roofs.** "A parachute onto their terrace" needs a person standing on a building. Find out
   what the game knows of a building's height and whether anyone can stand up there
   (`level` on vehicles, `aloft` and `chute` in `src/data/doing.ts`, `src/data/onFoot.ts`). If
   nobody can, either roofs are built first, or the terrace is a named open place on the ground
   that the parachute must hit: the cheaper way, and enough for the reveal.
3. **A load dropped under a parachute.** A verb for a plane in the air (`Action` in
   `src/data/actions.ts`, done in `src/game/Actions.ts`): what is aboard leaves, falls under a
   canopy with the wind, and lands as a pickup or a thing; and a step that asks for it within a
   radius of a place. For the shared world the falling load is state everyone sees.
4. **Looking from the air.** `PHOTO_OF`, `LOOK_AT` and `VISIT_ALL` already take `by: ['plane']`
   with `above` and `below`; a helicopter is a class of its own in `VehicleClass`, or counts as
   a plane. The antennas are things on roofs that are seen from above: placed as landmarks of
   the story's places, drawn as a thing of ours.

**Three missions** (working names; the titles are asked):

1. *The antennas.* The booth in Изток rings. The helicopter is taken from its pad and four or
   five roofs are found from the air and photographed or hovered over (`VISIT_ALL`, `PHOTO_OF`):
   every one has the same grey antenna. The choice: the list of roofs goes to the neighbourhood,
   to Дъск, or to Сандо.
2. *The terrace.* From a plane or the helicopter over the building of Сивите the player gets out
   (`LEAVE_VEHICLE` in the air: the parachute is there already) and must come down on the
   terrace. There the price list is read (`FIND_ITEM` or a talk): the reveal, with the address
   of the desk for complaints, which is on no map of this planet. Сивите are met, say what it
   costs, and nobody is touched.
3. *The shield.* The 747 (`b744`) is taken from the airport's stand (`{ kind: 'airport' }`
   anchors, as mission 2 of chapter 1), flown over Poligona, and the heat shield is dropped
   under its parachute over Анди's yard (`ANDY_YARD`, in the district): too far off and it lands
   on a roof, which is an ending of its own. The choice is small: where exactly it is dropped.
   The end points at Цариградско шосе, chapter 6.

**To ask the owner:** three titles; the helicopter's name; the booth's name and place; the name
of the building of Сивите if it has one; what the price list offers, if he wants lines of his
own on it.

**Art:** three covers (a helicopter over panel roofs, the parachute over the terrace, the big
plane over the blocks); a face for whoever speaks for Сивите, if anyone does.

### After them

Chapter 6 (Цариградско шосе: a saucer, a rocket) and chapter 7 (three worlds of our own) are the
largest engine work of the act and are not planned in detail yet: plan them as chapter 5 ends.
What the player chose in chapters 2 to 5 is in their save (`remembered`), and the last chapter
reads it (`recalls`).

## Done

- Chapter 1.
- Chapter 2, all three missions, with their covers and the faces of Мелън Дъск, the fisherman,
  Дончо, the old man and Жоро. The old men and Жоро wear bodies of their own (`wears`).

## To mind

- Google's trees stand over many kerbs of Дружба that the map calls open (the boulevards most of
  all). A place of a mission is looked at in Google's city before it is written: the open ones
  so far are ul. Tirana by the lake, ul. Gen. Stoyan Stoyanov by бл. 70 and ul. Kapitan Dimitar
  Spisarevski by бл. 61.
- The city's tow truck of mission 2 is a clock, not a truck: nothing comes when the time runs out.
- Сивите have no bodies yet: in mission 3 only their van is in the world, and what they do at the
  doors is told by Мира and Жоро (*Before chapter 3*).
- The people models have few old men (`male_adult_03`, `_13`, `_14`; the angler's vest is `_05`)
  and nobody in a grey suit and hat: look on `peoplelab.html` before a character is written
  whose age or clothes matter.
- The news' picture check (`LOOK` in `scripts/whatsnew/picture.ts`) calls a tank a weapon and
  refuses the drawing, three times, and the news then go out bare. Before the tank of chapter 4
  it must be taught that this one throws snowballs; until then no scene names a tank.
