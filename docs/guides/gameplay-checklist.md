# Checklist for a gameplay feature

For people and AI, shops, achievements, the HUD and anything players share. Missions are in
[story-and-jobs.md](story-and-jobs.md), vehicles in [vehicles.md](vehicles.md). The full list of
extension points is [extensions.md](../architecture/extensions.md).

## First

- [ ] Is it data? Look for a registry in `src/data/` before writing code.
- [ ] Whose is it? The world's goes in `src/systems/` and loops over `g.slots`. One player's goes in a
      module in `src/game/`, owned by `Slot`.
- [ ] Can it be told and saved? Use plain values and ids, not references.
- [ ] Does it stay small in a step? Ask about near things only (`NearPicker`, the grids).
- [ ] Can it be done by touch?

## People and AI

- A new kind of person is an entry in `NPC_TYPES` (`src/data/npcs.ts`) with an existing `brain`, as
  `firefighter` uses `civilian`. `ambientWeight` above 0 puts them on the pavements.
- A new behaviour is a name in `NpcTypeDef.brain` and a function in `BRAINS` (`src/entities/Npc.ts`).
- Someone who acts for one player finds them by `g.slot(n.owner)`, as the `police` brain does.
- Use `g.rng`. Ask `g.routes` for a way across the city.
- What real bodies they wear: `REAL_PEOPLE` in `src/data/people.ts`.
- Tests: `tests/headless.test.ts` runs the world with two players.

## Shops

- One item in `SHOPS` (`src/data/shops.ts`), such as `medkit`. Buying runs its `action`, so a new effect
  is a new verb in `ACTIONS` (`src/game/Actions.ts`), never code in the shop.
- What is bought must outlive the visit: check that the verb keeps it in the save, as `insure` does.
- A thing to keep (a blaster, something worn, a supply) is an item: an entry of `ITEMS`
  (`src/data/items.ts`), sold as `{ do: 'giveItem', id }`. Ask `slot.inventory` what a player has.
- A room is an entry in `INTERIORS` (`src/data/interiors.ts`).
- Tests: `tests/interiors.test.ts`. See it by walking in through the blue column.

## Achievements

- One entry in `ACHIEVEMENTS` (`src/data/achievements.ts`), such as `city.hood10`, when the stat is
  already counted.
- A new stat is a key in `STAT_KEYS` counted by `src/game/Tally.ts`, where the world is stepped. A
  row on the page is a line in `STAT_PAGE` (`src/data/stats.ts`).
- An id is kept in players' saves. Do not rename one.
- Tests: `tests/achievements.test.ts`, `tests/stats.test.ts`. See it under pause → ПОСТИЖЕНИЯ.

## HUD

- One widget a file in `src/render/hud/`, such as `ArrestBar.ts`, drawn with `HudKit` and placed in
  order by `src/render/HudRenderer.ts`. It only reads the slot and never changes the game.
- Words go in `TEXT` (`src/data/text.ts`), in Bulgarian. Do not name a key on a phone.
- A phone button is an entry in `TOUCH_BUTTONS` (`src/data/phone.ts`). A computer has no buttons to read: give
  the key its row in `KEY_HINTS` (`src/data/hints.ts`), shown by the same `modes` and `needs`.
- Something a player would not find by themselves gets a tip in `TIPS` there: a `how` in its moment, or a
  `fact`. A tip names a key in brackets (`[F]`) and has `touch` words for a phone.
- See it with `?touch=1`, and in a small window.

## Multiplayer

- A press is an `Intent` (`src/game/Intents.ts`): its type, its check in `isIntent` and its line in
  `playIntent`. It comes from the network, so check every field. A held key is in `HELD`
  (`src/net/protocol.ts`).
- The server decides. What a browser must show is sent by `src/net/snapshot.ts` and read by
  `src/net/Mirror.ts`. Send what rarely changes only when it changes.
- What a player's quest puts in the world carries their `owner`. Others neither meet nor clear it.
- A browser holds part of the map. It never looks up a place by name or a route.
- A change to how the shared world works is a pull request into `multiplayer`.
- Tests: `tests/net.test.ts`, and `prediction` and `rollback` if it moves cars or the hero. See it with
  two tabs (`README.md`, *Trying the shared world locally*).

## Last

- [ ] A test for the rule, and a smoke step if it is something a player must be able to do.
- [ ] `npm run verify` passes.
- [ ] `extensions.md`, the roadmap and the debt are still true.
