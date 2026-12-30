# Planned (design for it, don't build it until asked)

- **More to do together** in the shared world (on poligona.net): ways to
  compete (races, tag, chases, cars ramming cars, one day planes against planes: no
  person is ever hurt) and cooperative missions, so a quest must be able to belong to
  several players. The first thing done together is the city's goal of the day
  (`src/game/CityGoal.ts`): one number everyone's missions of the paper count towards. A
  change to how the shared world works is a pull request into the
  branch `multiplayer` (tried on mp.poligona.net) for the owner's own review, and is
  merged into `main` when the owner says it works.
- **The Line: travel between phone booths, and a story that leaves the district** (the owner's
  plan of 2026-12-29, in stages, each its own merge). In: the booths, the jump between two of
  one's own (`game/Line.ts`) with its look and sound (`LINE_LOOK`), and the airport's booth
  with mission 2 on it. Next: the story of Act 1, chapter by chapter
  ([docs/tasks/story.md](../tasks/story.md), the owner's yes of 2026-12-30): Дружба, Младост and
  Мусагеница, Студентски град and Дианабад, Изток, Цариградско шосе, then space; each mission
  shows something the game can do and has a choice, and the end depends on them. New engine pieces
  on the way: a tank that fires snowballs, a helicopter, a load under a parachute, a saucer, a
  rocket, worlds of our own. More acts follow Act 1. *The story stays in its district*
  (conventions) is rewritten when the first mission leaves it.
- **The story painted** (the owner's yes of 2026-12-29; every mission has its cover, „Касата на
  блока“ its good end, Кирчо Малкия, Големият Брад and Мира Папагала their faces). Next: the ends of the other four, the
  faces of Кристал Клиър, Дончо, Сандо Киборга and of those Act 1 brings (Мелън Дъск, Сивите; Andy is a
  real friend: only if both agree), a cover and an end for every mission of Act 1 as it is
  written, then an album of the covers collected, read like a comic, and the endings that
  depend on choices.
- **Free conversations.** Talk with people freely, e.g. a language model playing the
  character. What it may *do* goes through the same `Action` vocabulary as quests and
  dialogs (`src/data/actions.ts`), so it can never do what a mission could not; its
  words reach the player through the dialog UI. The model's key never ships to the
  browser: it needs our own small server.
- **More achievements** (`docs/tasks/achievements.md`, in stages; the stats, the sights found,
  the achievements themselves, titles, the players' profiles and achievements for two are in):
  what is known painted on the map, leaderboards (the server remembers its players:
  `server/players.ts`), a weekly challenge.
- **The daily paper's album.** The player's stamps, day by day, with the headlines of the days
  they played; a very thin day filled from the same date in the past.
- Many more quests and missions (more job templates too), and more scripted conversations.
- A guest's progress taken over by a name and password of its own (a guest is a row like a
  player's already: it would only get a name and a password, and the folder of its album,
  named by the row, would have to move with it: `server/album.ts`).
- More rooms behind real doors: a shop, two restaurants and every Lidl, Kaufland and Billa are in; more
  chains (Фантастико, T Market) are an entry in `src/data/chains.ts` each (see **Rooms** in [conventions](conventions.md)).
- **The home** (`src/data/home.ts`, `game/Home.ts`; the flat and its safe are in). Its next steps,
  each when the owner asks for it, one at a time: the safe in levels and the first repairs (the
  colours of walls and floor are a room's `look` already); furniture bought in a shop and put in
  places made for it; things that do something (a wardrobe for the clothes, a fridge, a bed, the
  album's pictures on a wall, a place for the bought cars); more rooms, bigger homes and moving;
  guests. A flat is each player's own, so what stands in it comes from their save (`home`): the
  room of data is then only where it starts from.
- Walking your child, e.g. to buy a pram: game modes as data, companions as a brain.
- World events: data, trigger → actions, the same `Action` vocabulary.
- Construction: a world that changes at runtime and is saved.
