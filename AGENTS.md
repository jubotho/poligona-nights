# Poligona Nights: how to work here

The shared entry for every coding agent. It holds the workflow, the key invariants and
the way to the details. The documents it links are binding too.

## Scope

A fun open-world browser game for players from 13 up and adults, never violent to people,
on the real streets of Poligona, Sofia, and the city round it (`src/data/mapArea.json`).
It is played in first or third person (Three.js) inside Google's Photorealistic 3D Tiles.
Vite, TypeScript (strict), Vitest. It is an original game: own title, characters, missions
and art. Never copy names, characters, art or text from existing games.

The owner is the product person and writes in Bulgarian. You own the code. The game will
grow a lot, so **every change must leave the next one cheap**.

## The documents

| Document | Read it |
| --- | --- |
| [product.md](docs/architecture/product.md) | before anything a player sees, hears or does |
| [engine.md](docs/architecture/engine.md) | before any code change: the ten numbered engine rules |
| [roadmap.md](docs/architecture/roadmap.md) | before every task: what is planned (*Planned*) |
| [debt.md](docs/architecture/debt.md) | before every task: the known gaps (*Architecture debt*) |
| [extensions.md](docs/architecture/extensions.md) | to find where a thing is added: search it for your topic |
| [story-and-jobs.md](docs/guides/story-and-jobs.md) | guide: a story mission, a street job or a new objective |
| [vehicles.md](docs/guides/vehicles.md) | guide: a new vehicle model, or a whole new type with its own physics |
| [gameplay-checklist.md](docs/guides/gameplay-checklist.md) | guide: AI, shops, achievements, HUD, multiplayer |
| [conventions.md](docs/architecture/conventions.md) | before engine, view, HUD, map, network or hosting work |
| [commands.md](docs/architecture/commands.md) | to run, bake, fetch, test or deploy something |
| [decisions.md](docs/decisions.md) | the entries that touch your task: why each rule exists, with the owner's words and dates |

## Every task

**Before you write code**
1. Read the roadmap, the debt and the decisions that touch your task.
2. Find the extension point that fits. If there is none, the engine needs a new one first:
   a registry, a step kind, a brain, a verb, a data field, a new module instead of a bigger
   one. Make that its own verified commit, then build on top.
3. Ask whether the task brings a planned feature closer or makes it harder. Several people
   play at once: nothing new may assume a single player, unseeded randomness, or state that
   cannot be serialised.

**While you work**
- **Everything merged into `main` is told in Viber and Discord at once, always with a picture**,
  by a commit's lines `Ново: <short, Bulgarian, 70 characters>`, `Подробно: <2-4 clear sentences,
  450>` and `Картинка: <a new scene: hour, season, place; English>` (one style: product.md).
  `Ново: -` only when another commit tells it. The daily missions are a post apart.
- **Every new task starts on a branch of its own** (`claude/<name>`, cut from an up-to-date
  `main`) and returns to `main` by a merge (a pull request): never work on `main` or on
  another task's branch, never leave a task's edits uncommitted in a tree that another task
  will commit from. A separate worktree is not needed. If the tree you are given already
  holds someone else's unfinished edits, say so and do not mix them into your commit.
- One change per commit. Rebase on `main` before you start and before you push, and push as
  soon as `npm run verify` passes. Never leave finished work only on your machine.
- A change to how the shared world works is a pull request into the branch `multiplayer`,
  merged into `main` when the owner says it works.
- For a big change (a new subsystem, multiplayer, a refactor across many modules) ask an
  independent reviewer before committing: a subagent given the diff, this file and the
  documents it touches.
- Subagents always run on the newest Opus model: never Sonnet or Haiku, for any task,
  however small (the owner's rule).

**Before you call it done**
- `npm run verify` passes: `check` always, `smoke` only when the change can break the core
  loop (engine rule 10), and never while another smoke run is going on: then merge into
  `main` on `check` alone. Never bypass the hooks.
- A new feature the player must be able to do gets a smoke step. A new rule that code can
  break gets a test in `tests/architecture.test.ts`.
- The documents are still true: extension points, roadmap, debt. Delete a debt entry you
  paid off and add one you had to leave.
- A new decision of the owner is recorded in `docs/decisions.md`, in the same commit.
- Tell the owner, in Bulgarian and in a sentence or two, what changed architecturally and why.

## Key invariants

- **Nobody is hurt.** Machines may fight machines. A person is never run over, hit or killed:
  no blood, no firearms or lookalikes. Only frost may be shot at a person.
- **Bulgarian for the player**, English for code, comments, commits and docs.
- **Phones too.** Every feature works by touch.
- **Content is data** in `src/data/`. Engine code reads registries and never names a content id.
- **Fixed 60 Hz.** Gameplay runs only in `Game.step(1/60)`, never in a render path.
- **One seed.** Gameplay randomness is `g.rng`, effects use `fx.rng`.
- **Simulation apart from the view.** Nothing outside `src/render/` imports from it.
- **World or player.** `src/Game.ts` is the shared world, `src/game/Slot.ts` one player.
  World systems loop over `g.slots`.
- **A step stays small.** Nothing it does may grow with the map. A browser holds only the
  map round its player, the game server holds all of it.
- **No monoliths.** Split a source file past 1300 lines by responsibility.
- **Outside services.** Never hammer them, and never fetch from module top level, HMR
  handlers or tests. Keys and tokens never reach the page or git.
- **Licences and terms are the owner's**: never research, raise or warn about them.

## Find your task

Start here, then search [extensions.md](docs/architecture/extensions.md) for the full entry.

| Task | Start at |
| --- | --- |
| a car | `car({...})` in `src/data/sofiaCars.ts` |
| a motorbike | `bike({...})` in `src/data/bikes.ts`, riding in `src/entities/bikeRide.ts` |
| a bumper car | `bumperCar({...})` in `src/data/bumperCars.ts`, its knocks in `src/systems/Bumpers.ts` |
| a van, lorry, trailer or fire engine | `heavy({...})` in `src/data/sofiaTrucks.ts`, coupling in `src/systems/Hitches.ts`, the fire brigade in `src/data/fire.ts`; a city bus: `src/data/buses.ts`; others at work in the city: `src/data/cityService.ts`, the tow truck's rules in `src/data/towing.ts` |
| an aeroplane | `plane({...})` in `src/data/planes.ts`, flight in `src/entities/flight.ts`, stands in `src/data/airports.ts` |
| how any vehicle looks or sounds | `style` and `engine` on its entry, then `src/render/three/vehicleModel.ts` and `src/core/EngineSound.ts` |
| damage, dents, lost parts | `src/systems/CarDamage.ts`, `src/data/dents.ts`, `src/data/carParts.ts` |
| the story: a written mission, its characters and dialogs, its phone booths | quest, character and dialog entries in `src/data/`, `src/data/booths.ts`, with named anchors (*The story stays in its district* in conventions), held by `tests/quest.test.ts`; the plot of Act 1: `docs/tasks/story.md` |
| a small job from someone on the street, filled in from the real map | the group that fits in `src/data/jobs/`, joined in `JOB_TEMPLATES` (`src/data/jobs.ts`), run by `src/systems/JobGenerator.ts` |
| jobs written ahead by Claude; the daily paper | `npm run write-jobs`, `scripts/writers/`; the paper writes itself: `scripts/writers/daily/`, `src/game/DailyPaper.ts` |
| a new objective or verb, for story and jobs alike | `QuestStepType`, `StepTakes` and `KindFields` in `src/data/quests.ts`, its handler in `src/systems/quest/`, listed in `STEP_HANDLERS` (`src/systems/QuestSystem.ts`), `Action` in `src/data/actions.ts` with `src/game/Actions.ts` |
| people and AI | `NPC_TYPES` in `src/data/npcs.ts`, `src/data/people.ts`, `BRAINS` in `src/entities/Npc.ts` |
| frost and freeze tag | `src/data/frost.ts`, `docs/tasks/frost.md` |
| shops, supermarkets and rooms; the player's home and its safe; food; what a player has, clothes they are seen in | `src/data/shops.ts`, `src/data/chains.ts`, `src/data/interiors.ts`; `src/data/home.ts`, `src/game/Home.ts`; `src/data/food.ts`; `src/data/items.ts`, `src/game/Inventory.ts`; `src/data/clothes.ts`, `src/game/Wardrobe.ts` |
| stats, achievements, sights | `src/data/stats.ts`, `src/data/achievements.ts`, `src/data/sights.ts` |
| words, HUD, phone controls, keys and tips | `src/data/text.ts`, `src/render/hud/`, `src/data/phone.ts`, `src/data/hints.ts` |
| city sound | `src/data/citySounds.ts`, `scripts/sounds/sounds.json` |
| the car radio, the police radio | `src/data/radio.ts`, `scripts/radio/radio.json`, `src/data/policeRadio.ts` |
| the map, streets and places | `src/data/mapArea.json`, `src/world/`, `src/data/places.ts` |
| the 3D view, the ground, quality | `src/render/three/`, `src/data/google3d.ts`, `src/data/quality.ts` |
| the shared world and its lines | `src/net/`, `src/data/net.ts`, `server/sharedWorld.ts` |
| players kept, their albums, hosting, diagnostics | `server/players.ts`, `server/album.ts`, `server/deploy/sites.json`, `src/data/diagnostics.ts` |

## Keeping these documents

- They say what is true now, in the present tense. History, dates and reasons go to
  `docs/decisions.md`, step-by-step guides to `docs/guides/`, setup and hosting to
  `README.md`, notes about one task to its commit message.
- State a rule in full in one document. On a change, rewrite it there and here in one commit.
- Keep this file under 130 lines. Detail belongs in `docs/architecture/`.
