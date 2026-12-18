# Task: stats and achievements

Status: planned (2026-12-18); stage 0 done (`docs/sights-inventory.md`). The owner: "това е нещо, което много
кара хората да влизат и да играят, за да вземат някой ачивмент … брой посетени квартали,
навъртяни километри … брой взривени автомобили, колко километра примерно си карал с
открадната полицайска кола". The owner's answers to the ten questions are in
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
- **Counters are generic**: km by vehicle model, by kind (car, bike, plane, heavy) and by
  faction, so "km in a taken police car" is a line of data, never code that names a car.
- **Achievements are data** (`src/data/achievements.ts`, to come): what is counted, how
  far, the tiers, the reward, secret or not. Goal kinds are engine work (a count, a visit
  of a set, a share of a set covered, an event under conditions); the per-neighbourhood,
  per-park and per-monument ones are made from the map, never written one by one.
- **Rewards are `Action`s** (`src/data/actions.ts`), so an achievement can give anything
  a quest can; things only an achievement gives (a paint, a horn, a title, a car in the
  garage) are what makes them worth chasing.
- **Kept in the save** like cash; the server tells the browser only what is new (sets of
  ids grow large: never sent whole each time). Carried to another device by the player's
  name and a PIN of 4 digits.
- **Peaceful to people**: every mischief with machines may count, nothing done to a person.
- Every word in Bulgarian (`TEXT` or the data), a button on the phone (`src/data/phone.ts`),
  a smoke step for each new thing a player does.

## Stages (each its own verified commits)

0. **The data** (done). Two Overpass requests over the city, kept (`node scripts/fetch-sights.mjs`):
   monuments, named lakes and ponds, rivers, metro and railway stations, Sofia's
   districts (районите: 23, Банкя lies past the map), peaks, viewpoints, named parks and squares, into
   `src/data/sights.json`; what it holds, with the places store's sights (temples, museums,
   art, playgrounds…): `docs/sights-inventory.md`. Nothing a player sees.
1. **Stats.** The new counters (on foot, by vehicle, as a rider, top speed, most stars,
   escapes, cars blown up, wheelies, flights, landings, height, at night, streets and
   neighbourhoods visited), counted on the server, sent as what changed, kept in the save;
   a "Статистика" page in the pause menu and on the phone. A change to the shared world: a
   pull request into `multiplayer` (mp.poligona.net) for the owner's review.
2. **Achievements.** The registry, the goal kinds, the ones made from the map, about 60 to
   start; a notice and a sound when one is earned, a "Постижения" page (secret ones as
   "???"), rewards through actions.
3. **The map.** Streets travelled painted on the Tab map, neighbourhoods shaded by how much
   of them is known, the nearest goal named on the HUD and marked ("още 2 парка, най-близкият
   е на 600 м").
4. **Together.** A chosen title under the name, a line to everyone when one is earned, a
   player's profile, achievements for two.
5. **Carried and compared.** The player's name and a 4-digit PIN carry progress to another
   device (the server counts wrong tries, so a PIN cannot be guessed by trying); the server
   remembers players, so leaderboards and "first on the server" can be.
6. **Challenges.** A daily and a weekly one, the same for everyone (from the date), a streak
   that never punishes a missed day.
