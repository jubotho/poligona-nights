# Planned (design for it, don't build it until asked)

- **More to do together** in the shared world (on poligona.net): ways to
  compete (races, tag, chases, cars ramming cars, one day planes against planes: no
  person is ever hurt) and cooperative missions, so a quest must be able to belong to
  several players. The first thing done together is the city's goal of the day
  (`src/game/CityGoal.ts`): one number everyone's missions of the paper count towards. A
  change to how the shared world works is a pull request into the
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
  `server/players.ts`), a weekly challenge.
- **The daily paper's album.** The player's stamps, day by day, with the headlines of the days
  they played; a very thin day filled from the same date in the past.
- Many more quests and missions (more job templates too), and more scripted conversations.
- A guest's progress taken over by a name and password of its own (a guest is a row like a
  player's already: it would only get a name and a password, and the folder of its album,
  named by the row, would have to move with it: `server/album.ts`).
- More rooms behind real doors: a shop, two restaurants and every Lidl, Kaufland and Billa are in; more
  chains (Фантастико, T Market) are an entry in `src/data/chains.ts` each (see **Rooms** in [conventions](conventions.md)).
- Walking your child, e.g. to buy a pram: game modes as data, companions as a brain.
- World events: data, trigger → actions, the same `Action` vocabulary.
- Construction: a world that changes at runtime and is saved.
