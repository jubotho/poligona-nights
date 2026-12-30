# Story missions, street jobs and new objectives

Pick the cheapest one that fits:

| You want | Add | Code? |
| --- | --- | --- |
| a written mission with its own characters, ringing on a phone booth | a `StoryQuestDef` in `QUESTS` (`src/data/quests.ts`) | no |
| a phone booth for a neighbourhood the story reaches | a `BoothDef` in `BOOTHS` (`src/data/booths.ts`), and a mission that rings on it | no |
| a small errand that fills itself in from the real map, again and again | a `JobTemplate`, or a variant of one, in a group of `src/data/jobs/` | no |
| many errands written by Claude | the writers' room (`README.md`, *The writers' room*) | no |
| a mission where the player's answer or slip changes what follows and how it ends | `note`, `if` / `unless`, `endings`, `orElse` (*A mission that branches*) | no |
| the day's five missions, from yesterday's true news | an issue in `src/data/daily/`, joined last in `DAILY_ISSUES` | no |
| something the player has never been asked to do | a step kind: a handler in `src/systems/quest/`, listed in `STEP_HANDLERS` | yes |
| something new that happens to the world or the player | a verb in `Action` (`src/data/actions.ts`) | yes |

Missions and jobs run on the same machine (`QuestSystem`) with the same steps and verbs.
Before adding code, read `QuestStepDef`: a condition (`onFoot`, `by`, `within`, `maxKmh`,
`hidden`…) on an existing step often does it. Something carried on foot that must not be
run with is `onFoot` with `maxKmh: 14` (a walk is 12 km/h, a run 24), and things to gather are
`COLLECT`: `COLLECT_EXAMPLE` in `scripts/writers/daily/examples.ts` has both. Someone who runs
off as a game and is caught up with on foot is `CATCH`, someone followed unnoticed on their walk
is `SHADOW` (always with an `orElse`: noticed or lost is a turn of the story), and someone who
hides is `TALK_TO_NPC` with `hidden` and `clues`: `CATCH_EXAMPLE` and `SHADOW_EXAMPLE` there.
A mission done with a vehicle at work names it with `inVehicle` on every step it is for, and puts
it in the world with `keys: true` at `snap: 'lane'`: a bus full of people (`PICK_UP`), a car on the
tow truck (`LIFT_VEHICLE`), the fire engine's water (`SPRAY`), a round of stops (`VISIT_ALL` with
`seconds`): `BUS_EXAMPLE`, `TOW_EXAMPLE`, `HOSE_EXAMPLE` and `ROUND_EXAMPLE` there.
Nobody is chased in earnest: being caught ends in a laugh.

A quest may **recall** what the player did in an earlier one: the earlier says `remembered: true`
(every mission of the paper does), the later `recalls: { met: '<its id>', late: '<its id>:<ending>' }`,
and those facts are noted from its start, to be read with `if` / `unless` like any other. Most
players did not do the earlier one, so the quest is whole without it; every set of recalled facts
is a way of its own and is checked and played (`RECALL_EXAMPLE`). An issue recalls only the
missions of the three issues before it, two facts at most.

## A story mission

Example: `yellow_cab_hustle` in `src/data/quests.ts`, with its offer `offer_cab` in
`src/data/dialogs.ts` and its characters in `src/data/characters.ts`.

1. Add the characters (`CharacterDef`, the portrait is drawn from its `portrait`).
2. Add the offer to `DIALOGS`. Between its choices it needs all four tones: `accept`, `push`,
   `ask` and `decline`. The accepting node runs `{ do: 'startQuest', quest }`.
3. Append the mission to `QUESTS`, with at least three steps. `requires` names the last
   mission before it that has no `needs`.
4. Give it its pictures, if the owner wants them: `cover`, `finale`, and `art` on its characters
   (*a painted picture of the story* in extensions).
5. Run `npm test -- tests/registries.test.ts tests/quest.test.ts`. The first five titles are pinned. Later missions pass by meeting the same content rules.

Keep to these:
- A place is a named anchor with a `rel` fallback, never coordinates. The kinds and the `snap`
  values are `AnchorSpec` in `src/world/WorldMap.ts`.
- The story stays in its district. A place past it goes in `needs`, as in `vip_jet`.
- A mission rings on a booth (`booth`): one booth for a neighbourhood, more than `BOOTH.apart`
  metres from any other. Several missions may share one; it rings with the next of them, and
  becomes the player's own when one it gave is done. With two of their own the player goes
  between them by the line (`game/Line.ts`), so a mission that opens a new part of town rings
  on a booth there: the first time they drive to it. A booth past the district stands at a
  place named in data (an airport's spot) and names no `fallback`.
- A car the mission cannot lose goes in `protect`.
- What the player reads is Bulgarian, and nobody is hurt.

## A street job

Example: `hot_delivery` (one step) or `lost_thing` (a search) in `src/data/jobs/errands.ts`.

For a delivery with a photo, start with `hot_delivery`. Its `GO_TO_LOCATION` at `$to` means
the parcel has arrived. Follow it with `PHOTO_OF` from `photo_course` in `src/data/jobs/games.ts`,
using the same `$to` and a radius that leaves room to frame the destination. The variant’s `limit` covers both steps, so leave time for the photo.

Choose the group by what the job is mostly about. It only helps people find the job: the game
reads them all as one list.

| File in `src/data/jobs/` | The job is |
| --- | --- |
| `errands.ts` | an everyday favour close by: a lift, something carried, fetched or found |
| `visits.ts` | a favour with something to do at a stop: wait while they shop, start a car, look a place over |
| `trips.ts` | about one certain place: far away, in another district, or of one name or cuisine |
| `games.ts` | a challenge or a little story: a riddle, pictures, people to ask, a car to follow, a race |

`places.ts` holds the lists of place kinds that jobs share. The types, `ENCOUNTERS` and the
joined list `JOB_TEMPLATES` are in `src/data/jobs.ts`. A group takes only `import type` from it,
since it loads the groups.

**The order is part of the game.** A seed picks by position and weight, so moving an entry
changes what the same seed gives.

- Add a template at the end of its group. Do not sort templates, variants or lists of lines, and
  do not move a template to another group to tidy up.
- A new group is a new file, imported in `src/data/jobs.ts` and spread in `JOB_TEMPLATES` after the
  other groups and before `WRITTEN.templates`.
- `WRITTEN.templates`, the jobs kept from the writers' room, always come last.
- Any new job shifts later picks for a seed. That is expected. A reorder with no new job is not.

When writing it:

- `places` are picked by kind and distance, at most `JOB_REACH` (3 km) from the place they are
  measured from. The kinds are in `src/data/placeKinds.ts`.
- In a step, `$to` is a place, `$giver` where the person stands, `@giver` the person and
  `@thing` a tag of this job. In a text, `{to}`, `{name}`, `{item}` and `{reward}` are filled in.
  The comment at the top of `src/data/jobs.ts` lists them all.
- A line that needs a fact not always known (`{to.closes}`) also needs a version without it.
- Prefer a new variant to a new template when the same person asks for nearly the same thing.

## An issue of the daily paper

Claude writes one every night by itself (`scripts/writers/daily/`; `npm run write-paper` on this
machine). By hand, for a day of its own (the nightly program leaves a day that has an issue alone):

Example: `src/data/daily/2026-12-26.ts`. An issue is five missions, one of each of `DAILY_KINDS`.

1. Pick five things that really happened in Sofia the day before. Never a death, a crime with a
   victim or politics. Read the article, not only its headline.
2. Write the headline in your own words, saying only what the article says, with its `source`.
   The story, the people and their names are invented: no real person is a character.
3. Write the mission as a `QuestDef` whose id is `dailyQuestId(date, kind)`, and its talks as
   `dialogs` with ids that start with it. There is no offer: the first step's `message` tells
   what it is about, and that step has no time limit, since the player may be anywhere (the paper
   starts the next mission by itself where the last one ended).
4. A place is named with its OSM `id` (names repeat across Sofia). Every place past the
   district goes in `needs`: on the district's map alone the mission is then not offered.
5. It may branch (*A mission that branches*): an answer in a talk, a slip forgiven, endings of
   their own. A talk of the paper may only note facts, and no answer is the wrong one.
6. Join the issue last in `DAILY_ISSUES` and run `npm test -- tests/daily.test.ts tests/registries.test.ts`.
   The tests hold only the district, so play a mission with `needs` on the city's map by hand.

An issue may name what the whole city does together that day: `city: { title, text, doneText,
goal, reward }` (`DailyCity`). Each mission of the issue any player completes is a point, a step
may give more (`{ do: 'chipIn', n }` in its `onDone`: something done for everyone), and when the
count reaches `goal` everyone who gave a point is paid `reward`. An issue without one has the
plain goal (`TEXT.daily.city`, `DAILY_CITY`). The nightly program sets `goal` a little over what
the city made the day before (`cityGoalFor`).

## A mission that branches

Example: the quest `secret` in `tests/quest.test.ts` (*a quest that branches*).

A quest is still one list of steps. What makes it branch is what gets **noted** in it while it is
played, with the verb `{ do: 'note', fact }`:

- an answer in a talk: `effects: [{ do: 'note', fact: 'told' }]` on a `DialogChoice`;
- a rule broken and forgiven: `orElse: [{ do: 'note', fact: 'late' }, …]` on a step with `within`
  or `maxKmh`, or on the quest's `fragile`. Without `orElse` breaking the rule fails the quest;
  with it the step goes on, with no clock and no limit;
- anything else a step does: a `note` in its `onStart` or `onDone`.

What reads it:

- a step with `if: 'told'` is played only on that branch, one with `unless: 'told'` only on the
  other. Steps with neither are played by everyone, so branches meet again;
- an action of a step may carry `if` / `unless` too: one line said two ways;
- `endings`: the first whose `if` was noted gives the giver's last words (and the pay, when it
  names one) in place of `completeText` and `reward`.

A choice can also be made on foot: `CHOOSE_ONE` has several `people`, and the one the player
walks up to and talks with is the choice (their `note`). With `ASK_ALL` before it (everyone
heard, in any order) that is a small investigation: `INVESTIGATION_EXAMPLE` in
`scripts/writers/daily/examples.ts`.

Keep it small: every answer and every rule that may be broken doubles the ways through, and
`questProblems` refuses more than 16. It also refuses a fact that is read but never noted, a
step that no way plays, an ending no way reaches, and a step that leans on a person or a car
that only another branch put in the world. Facts are gone when the quest ends.

## A new objective

Example: `WAIT_AT` (polled each step) or `PHOTO_OF` (done by an event).

1. Name it in `QuestStepType` and say in `StepTakes` which fields it must and may have. A new
   field goes in `KindFields`, or in `StepBase` when every kind reads it, with a comment. Numbers
   go in `QUEST_TUNING`, hints in `TEXT.mission.hints`. Default durations are in `HOLD` in
   `src/systems/quest/context.ts`. Declare required targets in `STEP_TARGETS` in
   `tests/registries.test.ts` and cover invalid inputs in `tests/quest-types.test.ts`.
2. Write its `check`, `marker` and, if needed, `events` in the file of `src/systems/quest/` that
   fits: `locations.ts`, `vehicles.ts`, `encounters.ts` or `driving.ts`. Name the kind in that
   file's `Pick` and at the end of `STEP_HANDLERS` (`src/systems/QuestSystem.ts`). What several
   files use is in `context.ts`. A handler sees the world only through `QuestHost`
   (`context.ts`). A new question to the world is a method there, answered in
   `src/game/StoryHost.ts` and in the `FakeHost` of `tests/quest.test.ts`.
3. Keep progress in plain fields of `ActiveQuest` (`context.ts`), reset in `enterStep`. The server runs the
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
- `tests/registries.test.ts`: ids and targets, every group joined in its own order, written jobs last.
- `tests/errands.test.ts`: cars sent by `drive`, `FOLLOW` and `RACE`.

## See it

Run `npm run dev`, open `http://localhost:5173/?solo=1&google=off`, start a game, then in the console:

```js
__me.quests.completed.add('yellow_cab_hustle')   // what the mission requires
__me.quests.start('panelka_shakedown')           // skips the booth and the offer

// Try this separately, when no mission is running.
__me.encounters.reset()
__me.encounters.meet(8, 60, false, 'lost_thing') // someone near asks for this job
```

`meet` returns null while a quest runs or when no fitting place is near. Answer the booth's phone at
least once by hand, since `start` skips the offer. `vip_jet` needs the city's map.

**Play a story mission to its end** with Google's city on (`?solo=1` alone), before it is merged:
every step, and every way a choice goes at least once. A place is looked at there before it is
written: the map's open kerb may stand under a wall of Google's trees.

```js
const g = __game, me = __me, qs = me.quests
me.daily.drop(); me.page.back(); if (me.page.open === 'story') me.page.back()  // past the paper and the cover
qs.active.index; qs.objectiveText(); qs.active.hint; qs.marker()               // where the mission stands

const car = g.vehicles.find((v) => v.tag === 'tow'), who = g.npcs.find((n) => n.tag === 'oldman')
me.player.place(who.x + 1.5 * 14, who.y, 0)        // 14 px to a metre
me.player.lookYaw = Math.atan2(who.y - me.player.y, who.x - me.player.x); me.views.next('eye')
me.vehicleUse.enter(car); me.vehicleUse.leave(true)

me.interaction.interact()                          // talk: advance() until awaitingChoice, then choose(i)
me.dialog.advance(); me.dialog.choose(1)
me.photo.tryOpen(); me.photo.shoot(); me.photo.leave()   // photo mode; photo.yaw turns it
me.wanted.clear()

const p = g.world.resolveAnchor({ kind: 'landmark', name: 'бл. 70', id: 167327234, snap: 'park' })
g.spawnVehicle('golf', p.x, p.y, p.angle ?? 0)     // stand a car on a place and look at it from 12 m
for (let i = 0; i < 600; i++) g.step(1 / 60)       // ten seconds at once: a hidden tab ticks slowly
```

A car on a tow truck's bed follows only while the truck moves: after moving the truck by hand, put
the car on `tow.localToWorld(tow.def.carries.at * 14, 0)`. The hose is held with
`me.input.held.add('Mouse0')`, again and again. A data edit reloads the page, and so does
`npm run story-art` (it writes `artFiles.json`): draw, then play. The bodies people wear are seen
on `peoplelab.html`.
