# Extensibility refactoring: plan

A roadmap for agents, written against commit `e4f4f17`. Status and evidence are in
[PROGRESS.md](PROGRESS.md). The rules are in `AGENTS.md` and win over this file.

**Goal:** make the next vehicle, quest step or content file cheaper to add, with the game
playing exactly as it does today.

**Out of scope:** features, new dependencies, deployments, new infrastructure, and any change
to the save, wire, map or written-jobs formats.

## Working rules

1. Take items in order, one item at a time. Split an item into several commits when each can
   stand alone. "Needs" below names the items whose result is used directly.
2. Read the files named, and the entries of `docs/decisions.md` that touch them, before editing.
   Line counts and gaps noted here may have moved.
3. Move code first and change its shape in a later commit. Never mix a move with a fix. A bug
   found on the way is written in PROGRESS.md, not fixed silently.
4. Pin behaviour with a test before refactoring whatever is not yet covered.
5. The coordinator runs all commands and git. Record targeted results in PROGRESS.md and run `npm run verify` on the combined tree. Nobody playing sees these commits, so their message
   carries `Ново: -`.
6. Keep the agent guides true in the same commit: extension points, conventions, debt.
7. If an item needs a behaviour or format change to succeed, stop and report it.

**Checks for every item**

- Step order, the order of `g.rng` calls and array order in registries are unchanged.
- No new single-player assumption, module state or `Math.random` in the simulation.
- No test is weakened and no exception list in `tests/architecture.test.ts` grows.
- A moved file is followed in path-based checks: `tests/architecture.test.ts`,
  `scripts/verify.mjs`, `tsconfig.json`.

## Foundations

### 01. Plan
- **Needs:** nothing.
- **Do:** write this file and PROGRESS.md.
- **Accept:** the coordinator has reviewed the scope, the order and the decisions below.
- **Risk:** the plan goes stale. Correct it in the commit that proves it wrong.

### 02. AGENTS and CLAUDE navigation
- **Needs:** 01.
- **Files:** new `AGENTS.md`, `CLAUDE.md`.
- **Do:** make `AGENTS.md` the short shared entry with a task index. Import it from `CLAUDE.md`.
- **Accept:** every link and path resolves. Each rule is stated in one place only.
- **Risk:** two rule books that drift apart. `CLAUDE.md` must not restate rules.

### 03. Extension guides and README fixes
- **Needs:** 02.
- **Files:** new `docs/guides/`, the table in `docs/architecture/extensions.md`, `README.md`.
- **Do:** write short guides for a vehicle, a quest step kind, and a job or mission. Keep the full reference searchable in extensions.md and link the guides from the task index. Fix the README: its step type, action and `snap` lists are
  incomplete, and its debugging examples use `__game.wanted` and `__game.quests`, which live on
  `__me`.
- **Accept:** each guide names real files, symbols and tests. Nothing moved out of `CLAUDE.md` is lost.
- **Risk:** dropping a constraint hidden in a long table row. Compare row by row.

### 04. Bake before tests and cover TS entrypoints
- **Needs:** 01.
- **Files:** `package.json`, `tsconfig.json`, `tests/crownField.test.ts`, `scripts/map/main.ts`,
  `scripts/players/password.ts`.
- **Do:** `crownField` reads the git-ignored `public/map`, but `check` bakes after Vitest. Bake first
  in `check`, and make `npm run test` work alone. Add `scripts/map` and `scripts/players` to the
  typecheck, then fix only the type errors that appear.
- **Accept:** `check` and `test` each pass with `public/map` absent at the start. Typecheck covers
  every TS file run by a package script.
- **Risk:** baking twice in one run, or tests reading a stale bake. Note the change in run time.

### 05. Architecture dependency checks
- **Needs:** 04.
- **Files:** `tests/architecture.test.ts`.
- **Do:** check import direction between layers. `src/data/` should import engine code as types only,
  which appears true today. Cover multi-line imports, re-exports and dynamic imports.
- **Accept:** the checks pass on current code, and a deliberate bad import fails with a clear message.
- **Risk:** blocking legitimate type-only edges, such as `core/EventBus.ts` to entities. List each with
  its reason.

### 06. Registry validation
- **Needs:** 04.
- **Files:** `src/data/`, `tests/quest.test.ts`, `tests/jobs.test.ts`, new `tests/registries.test.ts`.
- **Do:** test for duplicate ids and broken references across registries. `VEHICLE_BY_ID` keeps the last
  duplicate and `getVehicle` falls back to `VEHICLES[1]`, so mistakes there are silent.
- **Accept:** a fixture with a duplicate and one with a missing reference both fail, naming the registry
  and id. Existing coverage is reused, not copied.
- **Risk:** changing runtime fallbacks that old saves may rely on. Validate in tests only.

## Quests and content

### 07. Quest step typing
- **Needs:** 06.
- **Files:** `src/data/quests.ts`, `src/data/jobs.ts`, `src/data/written.ts`,
  `src/systems/JobGenerator.ts`, `src/systems/QuestSystem.ts`.
- **Do:** turn `QuestStepDef` into a union discriminated by `type`, with a shared base for conditions and
  actions. Type handlers by their own step.
- **Accept:** a missing or foreign field fails typecheck, shown by type tests. Quest data and
  generated jobs are unchanged at runtime.
- **Risk:** `Templated<QuestStepDef>` collapsing the union, or casts hiding errors. `written.ts` casts JSON,
  so its tests must still check it.

### 08. Split handlers
- **Needs:** 05, 07.
- **Files:** `src/systems/QuestSystem.ts` (about 775 non-blank lines), new `src/systems/quest/`.
- **Do:** move shared helpers, then handlers in small groups, behind the same `STEP_HANDLERS` registry.
  `QuestSystem.ts` keeps the state machine and its public exports.
- **Accept:** `tests/quest.test.ts`, `errands` and `jobs` pass with no edits to what they assert.
- **Risk:** import cycles and changed event routing order. Extend the story-system rule (no Game, render
  or `game/` imports) to the new folder.

### 09. Organize content
- **Needs:** 06, 07.
- **Files:** `src/data/jobs.ts` (about 1100 non-blank lines, limit 1300), then `quests.ts` or
  `dialogs.ts` only if the split helps.
- **Do:** split by theme into folders, with the old path as the index that joins them.
- **Accept:** ids, order and serialised content of each registry are equal before and after.
- **Risk:** order can decide seeded picks, fallbacks and `CAR_PARTS` bit positions. Written jobs stay
  appended last.

### 10. Modular browser smoke
- **Needs:** 04.
- **Files:** `scripts/smoke.mjs` (about 2840 non-blank lines), new `scripts/smoke/`, `scripts/verify.mjs`.
- **Do:** extract setup and helpers, then scenarios, each taking an explicit context. The entry path stays.
- **Accept:** the same check names in the same order, all passing, including phone and shared world.
- **Risk:** hidden state between steps. `verify` must also match `scripts/smoke/`, and the wait for another
  run looks for `scripts/smoke.mjs` in the process list.

## Vehicles

### 11. Vehicle profiles
- **Needs:** 06.
- **Files:** `src/data/vehicles.ts`, `bikes.ts`, `planes.ts`, `sofiaTrucks.ts`, `src/game/StoryHost.ts`,
  users of `def.bike` and `def.plane`.
- **Do:** derive one read-only profile per definition (kind and capabilities) and replace scattered
  checks where the meaning is the same. The profile is never saved or sent.
- **Accept:** a test covers the profile of every registered vehicle. Vehicle data is unchanged.
- **Risk:** merging checks that only look alike. A check for being airborne is state, not a profile.

### 12. Movement strategies
- **Needs:** 11.
- **Files:** `src/entities/Vehicle.ts` (`update`), `bikeRide.ts`, `flight.ts`, `hose.ts`.
- **Do:** pin trajectories first, then select ground, bike or plane movement by profile. Common timers and
  the hose still run before movement.
- **Accept:** fixed-seed, fixed-input trajectories are exactly equal before and after, on ice and off.
  `vehicleDrive`, `bikes`, `planes` and `prediction` tests pass.
- **Risk:** the server and browser prediction must run the same code. Reordered float operations count as a
  behaviour change.

### 13. Vehicle row codec
- **Needs:** 12.
- **Files:** `src/net/protocol.ts`, `snapshot.ts`, `Mirror.ts`, `Prediction.ts`, new
  `src/net/vehicleRow.ts`.
- **Do:** put encoding and decoding of `VehicleRow` in one module with named fields. `Mirror` and
  `Prediction` still decide how to apply them.
- **Accept:** golden rows for a car, bike, plane and fire engine have identical JSON. `net`, `prediction` and
  `rollback` tests pass.
- **Risk:** the tail means flight or hose depending on the vehicle, and the bike's steering is rounded
  finer. Watch allocations per snapshot with `npm run loadtest -- --garbage F`.

## Players and saves

### 14. Slot boundaries
- **Needs:** 05.
- **Files:** `src/game/Slot.ts`, then a few modules in `src/game/` that use little of it.
- **Do:** give those modules narrow interfaces in place of the whole `Slot`. Extract a concern from `Slot`
  only where it has a clear owner, such as `release()`.
- **Accept:** construction and update order are unchanged. At least one module is tested with a small
  fake. `headless`, `net` and `whereabouts` tests pass.
- **Risk:** interfaces for their own sake. Stop when a change does not remove a real dependency.

### 15. Co-op readiness, ownership only
- **Needs:** 14.
- **Files:** `src/entities/Entity.ts`, `src/game/Actions.ts`, `StoryHost.ts`, `Interaction.ts`,
  `Encounters.ts`, `Slot.ts`, `src/net/snapshot.ts`.
- **Do:** route ownership questions through a few helpers (owned by, visible to, release). `owner` stays
  one slot id in memory and on the wire.
- **Accept:** tests with two slots show that neither can use, see or clear what is only the other's, as today.
- **Risk:** drifting into a co-op feature. No owner sets, shared quests or UI. Keep the debt entry.

### 16. Save migration seams
- **Needs:** 04.
- **Files:** `src/core/SaveSystem.ts`, `server/players.ts`, `src/net/Seat.ts`, their tests.
- **Do:** separate version detection, migration and cleaning inside `parseSave`. Version 1 stays the only
  version, and `OLD_STATS` becomes a named step.
- **Accept:** fixtures of old, current, damaged and oversized saves give the same result as before,
  including key order. An unknown version is still refused.
- **Risk:** lost progress. `server/players.ts` relies on the shape and order `parseSave` gives.

## Close

### 17. Independent review
- **Needs:** 02 to 16.
- **Do:** a reviewer who wrote none of it reads the full diff against `AGENTS.md` and this plan.
- **Accept:** findings are fixed or recorded with a reason, then `npm run verify -- --smoke` passes on the
  final tree.
- **Risk:** finding problems late. `AGENTS.md` also asks for a review before each big commit, which is
  likely for 08, 12, 13 and 14.

## Coordination decisions

Keep the work on the isolated integration branch. Preserve multiplayer behaviour and route any
future shared-world change through the owner review process. Profiles are derived and read-only.
The coordinator verifies each stage with targeted checks, then runs the full verify gate on the
combined tree. Record the evidence together to avoid stale reports between moves.
