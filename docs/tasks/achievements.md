# Task: stats and achievements

Status: planned (2026-12-18); stages 0 (`docs/sights-inventory.md`), 1 (`game/Tally.ts`,
the stats page) and 2 (the achievements, their page) done. The owner: "това е нещо, което
много кара хората да влизат и да играят, за да вземат някой ачивмент … брой посетени квартали, навъртяни
километри … брой взривени автомобили, колко километра примерно си карал с открадната
полицайска кола". The owner's answers to the ten questions are in
`docs/decisions.md` (2026-12-18, *Stats and achievements*).

## The idea

The game is the player's real city: achievements turn knowing Sofia into a collection
(streets painted, neighbourhoods opened, parks, monuments, lakes and metro stations found)
and give the mischief with machines a score (cars blown up, police cars taken, stars,
escapes, planes landed). Close goals are always in sight; long ones last for months.

## Rules for the code

- **Counted by the game server**, which holds the whole map: a visit is found there, near
  each player only (a grid of the things to find, looked at a few times a second, never
  the whole list), so nothing a step does grows with the map (*Architecture debt*).
- **Counters are generic**: keys of `s.stats` (`game/Tally.ts` lists them): km by vehicle
  model, by kind (car, bike, lorry, plane) and by who usually drives one (a car's
  `driver`: `drive.of.cop` is km in a taken police car; a taken car has no faction left),
  so an achievement is a line of data naming a key, never code that names a car.
- **Achievements are data** (`src/data/achievements.ts`, to come): what is counted, how
  far, the tiers, the reward. Goal kinds are engine work (a count, a visit
  of a set, a share of a set covered, an event under conditions); the per-neighbourhood,
  per-park and per-monument ones are made from the map, never written one by one.
- **Rewards are `Action`s** (`src/data/actions.ts`), so an achievement can give anything
  a quest can; things only an achievement gives (a paint, a horn, a title, a car in the
  garage) are what makes them worth chasing.
- **Kept in the save** like cash, which the server keeps for each player (`server/players.ts`);
  the server tells the browser only what is new (sets of ids grow large: never sent whole
  each time). Carried to another device by the player's name and their password.
- **Peaceful to people**: every mischief with machines may count, nothing done to a person.
- Every word in Bulgarian (`TEXT` or the data), reachable by touch (a button in
  `src/data/phone.ts`, or one of a menu's: the stats page is ❚❚ → СТАТИСТИКА), a smoke step
  for each new thing a player does.

## Stages (each its own verified commits)

0. **The data** (done). Two Overpass requests over the city, kept (`node scripts/fetch-sights.mjs`):
   monuments, named lakes and ponds, rivers, metro and railway stations, Sofia's
   districts (районите: 23, Банкя lies past the map), peaks, viewpoints, named parks and squares, into
   `src/data/sights.json`; what it holds, with the places store's sights (temples, museums,
   art, playgrounds…): `docs/sights-inventory.md`. Nothing a player sees.
1. **Stats** (done). The new counters (on foot, by vehicle, as a rider, top speed, most
   stars, escapes, cars blown up, wheelies, flights, landings, height, at night, streets and
   neighbourhoods visited), counted on the server (`game/Tally.ts`), told as what changed
   (`net/statsTold.ts`), kept in the save (old saves moved over); a "Статистика" page from
   the pause screen, on a phone too. Into `main` at the owner's word (`docs/decisions.md`,
   *The achievements go straight into main*). Streets are kept as `streetKey` (a name in
   a neighbourhood, hashed short), so stage 3 can shade a neighbourhood by its streets
   known; what a save may hold is held under `PLAYERS.saveBytes` (one row of the players' store).
2. **Achievements.** The registry, the goal kinds, the ones made from the map, about 60 to
   start; a notice and a sound when one is earned, a "Постижения" page (every one shown,
   earned or not), rewards through actions. Done: the sights each player comes to, found by
   the server on a grid (`world/Sights.ts`, `seen.<kind>`; a page holds none of them, it
   is told their counts and the parks' and monuments' names), the streets and sights of
   each neighbourhood counted (`street.in.<id>`, `sight.in.<id>`); 66 written
   (`src/data/achievements.ts`) and about 750 made from the map
   (`game/AchievementBook.ts`), earned by `game/Achievements.ts`: a banner, a sound, the
   cash and the reward (a car waits where a new game starts); the page, pause → ПОСТИЖЕНИЯ
   (`render/hud/AchievementsPage.ts`: a tab a group, the earned first, how far, what it
   pays; a phone too). A monument is found only by a photo of it (`game/Sightseeing.ts`), which
   tells who or what it is for (`src/data/sightFacts.json`, from the Bulgarian Wikipedia); a red
   column stands over each not yet photographed (the owner, 2026-12-19). The paints, horns and titles
   only an achievement gives need a garage that paints and a horn that can be chosen:
   with stage 4's titles.
3. **The map.** Streets travelled painted on the Tab map, neighbourhoods shaded by how much
   of them is known, the nearest goal named on the HUD and marked ("още 2 парка, най-близкият
   е на 600 м").
4. **Together.** A chosen title under the name, a line to everyone when one is earned, a
   player's profile, achievements for two. Done: the title (one for all of a tab's
   achievements, or one given by name, chosen from the list on the page, kept in the save, under the name over the hero
   for everyone: `s.title`, `who` in the snapshot); the players page, pause → ИГРАЧИТЕ in
   the shared world (everyone in the city now, where they are, their title and how many
   earned), a row opening that player's profile (`PROFILE`: a few counts, the newest earned;
   `game/Profile.ts`, told as `who`); a line to everyone else when a player earns a big one
   (`TOLD_TO_ALL`: those that give something besides cash, those paying
   $1500 or more, those marked `told`; never what a save brought along); achievements for two, a tab ЗАЕДНО (the
   players met, `seen.player`; km carrying others, `carry`, and how many at once, `aboard`;
   km riding with them, `ride`; their cars bumped, `bump`), counted by `Tally` on the server.
   Still to come: the paints and horns only an achievement gives.
5. **Carried and compared.** The player's name and their password carry progress to another
   device (wrong passwords slow down where they come from, never the name); the server
   remembers players, so leaderboards and "first on the server" can be. Done before
   stages 3 and 4, at the owner's word, first with a 4-digit PIN, then (2026-12-19) a
   password: НОВ ИГРАЧ makes a name from nothing, ВХОД lets it in (`server/players.ts`),
   the progress kept by the server in DynamoDB
   (`server/playerStores.ts`, `npm run players-table`), written every minute, on leaving
   and when the server stops; the form on a phone's own keyboard too.
   Still to come: the leaderboards and "first on the server".
6. **Challenges.** The daily one is the paper „Вчера в София“ (`src/data/daily.ts`): five
   missions an issue, a stamp for three, a gold one for all, a missed day never punished.
   Still to come: a weekly one, achievements for the stamps (`stats.seen.stamp`, `goldStamp`).
