# Planned (design for it, don't build it until asked)

- **More to do together** in the shared world (on poligona.net): ways to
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
  `server/players.ts`), a weekly challenge.
- **The daily paper by itself.** Its first issue is written by hand and stays until the next is
  added (`src/data/daily/`). Next: Claude writes an issue each night from the day's news, the
  program checks its places on the city's map, the owner says yes to each, and a thin day is
  filled from the weather or the same date in the past; then issues must reach the game without a
  deploy, and the player's album show each day's stamp.
- Many more quests and missions (more job templates too), and more scripted conversations.
- Items and inventory (no weapons; the frost throwers and warm things are flags of the save today).
- A guest's progress taken over by a name and password of its own (a guest is a row like a
  player's already: it would only get a name and a password).
- More rooms behind real doors: the first, a shop, is in (see **Rooms** in [conventions](conventions.md)).
- Walking your child, e.g. to buy a pram: game modes as data, companions as a brain.
- World events: data, trigger → actions, the same `Action` vocabulary.
- Construction: a world that changes at runtime and is saved.
