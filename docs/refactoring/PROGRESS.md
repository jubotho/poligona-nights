# Extensibility refactoring: progress

The scope and acceptance of each item are in [PLAN.md](PLAN.md). Base commit: `e4f4f17`.

**Now** All steps verified. See the integration checks below.

**Statuses:** not started, in progress, drafted (written, not verified), blocked, done (verified by the
coordinator).

| Item | Status | Evidence |
| --- | --- | --- |
| 01 Plan | done | Scope reviewed. Baseline hashes captured for registries, 59 models on dry ground and ice, network rows and saves. |
| 02 AGENTS and CLAUDE navigation | done | All seven sections compared with the original. Shared AGENTS.md imported by CLAUDE.md. |
| 03 Extension guides and README fixes | done | Three focused guides. No broken local Markdown links. Updated paths after steps 08–13. |
| 04 Bake before tests, cover TS entrypoints | done | Separate fresh runs without public/map passed npm test and npm run check (536 each). Typecheck covers map and password tools. |
| 05 Architecture dependency checks | done | Typecheck and 56 architecture/import tests passed. Removed the Actors3D and personModel cycle. |
| 06 Registry validation | done | 62 registry checks, 39 quest tests and 17 job tests passed. Negative cases cover invalid targets, references, offers and ids. |
| 07 Quest step typing | done | Typecheck and 184 focused tests passed. Negative cases exercise the type checker. |
| 08 Split handlers | done | Typed handler groups. Typecheck and focused quest, job and dependency suites passed. |
| 09 Organize content | done | Themed jobs. Typecheck and focused quest, job and dependency suites passed. |
| 10 Modular browser smoke | done | Full npm run verify -- --smoke on the isolated step 10 snapshot passed with 657 tests and all 159 browser checks, including phone and shared world. |
| 11 Vehicle profiles | done | All profile tests, stats, quests and baseline hashes passed. |
| 12 Movement strategies | done | Drive, bikes, planes and prediction passed. The 283,200 trajectory samples and wire rows match. |
| 13 Vehicle row codec | done | Network, prediction, rollback and golden rows passed. Full baseline hashes match. |
| 14 Slot boundaries | done | Slot boundaries, headless, network, whereabouts and import tests passed. |
| 15 Co-op readiness, ownership only | done | Two-slot ownership, network, headless and quest checks passed. |
| 16 Save migration seams | done | Typecheck, save, player, stats, achievements, network and whereabouts tests passed. 10,000 generated inputs produced identical JSON compared with e4f4f17. |
| 17 Independent review | done | Independent review completed. Full verification passed with 737 tests and 159 browser checks. See integration checks below. |

## Integration checks

- The final reviewer read the new modules and changed logic, sampling large moves of jobs
  and browser scenarios. Review covered the combined changes against `e4f4f17`. The last
  edits clarified the profile tests and old documentation links and put
  `src/data/vehicleProfile.ts` under the normal core-loop smoke rule.
- The combined game passed `npm run verify -- --smoke`. The browser exercised desktop,
  phone and the shared world with Google's city off. The build still reports a large chunk.
- A disposable copy added a sixth story mission and its offer, a delivery with a photo,
  and one car, truck and plane, using existing examples and seven data files. Typecheck
  and 175 tests in seven suites passed without edits to the engine or the tests. The
  examples are outside this branch. A new form of movement still needs engine work.
- Registry hashes match for 59 vehicles, 45 job templates, five missions and six dialogs.
  The fixed-input comparison covered 2,400 steps per model on each of two surfaces. Both
  the motion and the serialized vehicle rows match. Save comparisons included damaged
  inputs and checked JSON key order.
- Commits `38e8102`, `bedb83c` and `3ed5b95` passed the pre-commit check. Scope remains
  one owner per entity, version 1 saves, the existing wire format and no new gameplay.

## How to update

- Set an item to "in progress" when starting it, so that two agents do not take the same one.
- Set it to "done" only with evidence: the commit, the command the coordinator ran and its result,
  and whether smoke ran.
- If a check was skipped or failed, say so in the evidence.
- Update **Now** with the next step and anything the next agent must know.

## Findings

Bugs, surprises and decisions met on the way, newest first, each with its item and file.

- 14–16. Independent review found no runtime defect. Added a test for taking another player's empty car, including after release. Corrected the pickup wire description and solo rollback warning. All nine ownership tests passed. Extended the same predicates to police, vehicle entry and pickup drawing. Server reconnection also uses `SAVE_VERSION`.
- 11–13. Commits `44c76fc`, `e7f729a` and `8df9587` passed the pre-commit checks.
- 11–13. Review found that `car` and `heavy` dropped the optional category. Both now accept it and a test exercises the actual helpers. Preserved the `steerLock` export. Kept `netTail` as a description checked against every row length. The writer reads the actual flight or hose state.
- 11–13. Typecheck and 200 focused tests passed after review. Six players over 720 simulation steps produced the same world checksum (1653952167) and average row payload (7290 bytes per player per snapshot). This is a parity check, not a performance benchmark.
- 10. Commit `8aea0ae` passed the pre-commit check. The repeat browser run passed 159/159.
- 10. The first verification passed 650 tests but three older idle smoke processes were waiting on one another. Only our waiting run was stopped. Added ordered admission, preserving active older runs. Seven queue tests and a separate review cover this change. Queue marks require a common temporary directory. The old processes themselves remain outside this branch.
- 10. Browser run 1 passed 158 of 159 checks. Both local replies were delayed but the one-second window expired while the browser filled the form. Now the test prepares the form before a fresh delay, then submits it. The original assertions remain. Separate review confirmed the order. The server and client login rules are unchanged.
- 08–09. Commit `409fbc7` passed the pre-commit check. 196 focused tests passed. All 45 job templates, five quests and six dialogs retained their order and content. A fresh reader identified missing pointers for a photo delivery, default durations and target tests, added to the guide.
- 10. During extraction, a static comparison of check order caught the shared scenario running before the phone. The original order is restored. The setup module also closes the browser and servers on partial startup and teardown failures. The shared scenario reads the live server and log through its context.
- 08–10. A separate reviewer found no functional issue and requested an accurate smoke status and cleanup note.
- 07. Review caught an empty reply list. A nonempty tuple now survives template substitution, with a negative type fixture. The external writer still validates JSON separately. Its key list is global, so a recognized but irrelevant key can pass that stage.
- 01–07. Commits `13948e8`, `f180b43`, `9aa4584` passed the pre-commit check. The combined tree ran 638 tests. Browser coverage follows with 10.
