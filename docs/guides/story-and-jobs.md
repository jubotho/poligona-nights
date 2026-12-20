# Story missions, street jobs and new objectives

Pick the cheapest one that fits:

| You want | Add | Code? |
| --- | --- | --- |
| a written mission with its own characters, offered on a payphone | a `StoryQuestDef` in `QUESTS` (`src/data/quests.ts`) | no |
| a small errand that fills itself in from the real map, again and again | a `JobTemplate`, or a variant of one, in `src/data/jobs.ts` | no |
| many errands written by Claude | the writers' room (`README.md`, *The writers' room*) | no |
| something the player has never been asked to do | a step kind in `STEP_HANDLERS` (`src/systems/QuestSystem.ts`) | yes |
| something new that happens to the world or the player | a verb in `Action` (`src/data/actions.ts`) | yes |

Missions and jobs run on the same machine (`QuestSystem`) with the same steps and verbs.
Before adding code, read `QuestStepDef`: a condition (`onFoot`, `by`, `within`, `maxKmh`,
`hidden`…) on an existing step often does it.

## A story mission

Example: `yellow_cab_hustle` in `src/data/quests.ts`, with its offer `offer_cab` in
`src/data/dialogs.ts` and its characters in `src/data/characters.ts`.

1. Add the characters (`CharacterDef`, the portrait is drawn from its `portrait`).
2. Add the offer to `DIALOGS`. Between its choices it needs all four tones: `accept`, `push`,
   `ask` and `decline`. The accepting node runs `{ do: 'startQuest', quest }`.
3. Append the mission to `QUESTS`, with at least three steps. `requires` names the last
   mission before it that has no `needs`.
4. Run `npm test -- tests/registries.test.ts tests/quest.test.ts`. The first five titles are pinned. Later missions pass by meeting the same content rules.

Keep to these:
- A place is a named anchor with a `rel` fallback, never coordinates. The kinds and the `snap`
  values are `AnchorSpec` in `src/world/WorldMap.ts`.
- The story stays in its district. A place past it goes in `needs`, as in `vip_jet`.
- Payphones stand more than 60 m apart.
- A car the mission cannot lose goes in `protect`.
- What the player reads is Bulgarian, and nobody is hurt.

## A street job

Example: `hot_delivery` (one step) or `lost_thing` (a search) in `src/data/jobs.ts`.

- `places` are picked by kind and distance, at most `JOB_REACH` (3 km) from the place they are
  measured from. The kinds are in `src/data/placeKinds.ts`.
- In a step, `$to` is a place, `$giver` where the person stands, `@giver` the person and
  `@thing` a tag of this job. In a text, `{to}`, `{name}`, `{item}` and `{reward}` are filled in.
  The comment at the top of the file lists them all.
- A line that needs a fact not always known (`{to.closes}`) also needs a version without it.
- Prefer a new variant to a new template when the same person asks for nearly the same thing.

## A new objective

Example: `WAIT_AT` (polled each step) or `PHOTO_OF` (done by an event).

1. Name it in `QuestStepType` and say in `StepTakes` which fields it must and may have. A new
   field goes in `KindFields`, or in `StepBase` when every kind reads it, with a comment. Numbers
   go in `QUEST_TUNING`, hints in `TEXT.mission.hints`.
2. Add its `check`, `marker` and, if needed, `events` to `STEP_HANDLERS`. It sees the world only
   through `QuestHost`. A new question to the world is a method there, answered in
   `src/game/StoryHost.ts` and in the `FakeHost` of `tests/quest.test.ts`.
3. Keep progress in plain fields of `ActiveQuest`, reset in `enterStep`. The server runs the
   step and tells the browser its marker and hint. A field the HUD must read is also sent: `Me.quest`
   in `src/net/protocol.ts`, `snapshot.ts` and `Mirror.ts`.
4. Use it in a mission or a job: a test fails while a step kind is unused.
5. If Claude may write jobs with it, add it to `WRITERS` in `scripts/writers/check.ts` and
   explain it in `scripts/writers/brief.ts`.

A new verb is a line in `Action` and a function in `ACTIONS` (`src/game/Actions.ts`). It acts for
one player: what it spawns carries `owner: s.id`, and it touches only what is theirs.

## Test it

- `tests/quest.test.ts`: the state machine, ids, dialogs and real places. A new step kind gets a case.
- `tests/jobs.test.ts`: every template and variant on the real district.
- `tests/errands.test.ts`: cars sent by `drive`, `FOLLOW` and `RACE`.

## See it

Run `npm run dev`, open `http://localhost:5173/?solo=1&google=off`, start a game, then in the console:

```js
__me.quests.completed.add('yellow_cab_hustle')   // what the mission requires
__me.quests.start('panelka_shakedown')           // skips the payphone and the offer

// Try this separately, when no mission is running.
__me.encounters.reset()
__me.encounters.meet(8, 60, false, 'lost_thing') // someone near asks for this job
```

`meet` returns null while a quest runs or when no fitting place is near. Answer the payphone at
least once by hand, since `start` skips the offer. `vip_jet` needs the city's map.
