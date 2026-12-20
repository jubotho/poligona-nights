# Extensibility refactoring: progress

The scope and acceptance of each item are in [PLAN.md](PLAN.md). Base commit: `e4f4f17`.

**Now** Step 08 underway. Full integration verification follows the last step.

**Statuses:** not started, in progress, drafted (written, not verified), blocked, done (verified by the
coordinator).

| Item | Status | Evidence |
| --- | --- | --- |
| 01 Plan | done | Scope reviewed. Baseline hashes captured for registries, 59 trajectories on dry ground and ice, network rows and saves. |
| 02 AGENTS and CLAUDE navigation | done | All seven sections compared with the original. Shared AGENTS.md imported by CLAUDE.md. |
| 03 Extension guides and README fixes | done | Three focused guides. No broken local Markdown links. Refresh moved paths after steps 08–13. |
| 04 Bake before tests, cover TS entrypoints | done | Separate fresh runs without public/map passed npm test and npm run check (536 each). Typecheck covers map and password tools. |
| 05 Architecture dependency checks | done | Typecheck and 56 architecture/import tests passed. Removed the Actors3D and personModel cycle. |
| 06 Registry validation | done | 62 registry checks, 39 quest tests and 17 job tests passed. Negative cases cover invalid targets, references, offers and ids. |
| 07 Quest step typing | done | Typecheck and 184 focused tests passed. Negative cases exercise the type checker. |
| 08 Split handlers | in progress | |
| 09 Organize content | not started | |
| 10 Modular browser smoke | not started | |
| 11 Vehicle profiles | not started | |
| 12 Movement strategies | not started | |
| 13 Vehicle row codec | not started | |
| 14 Slot boundaries | not started | |
| 15 Co-op readiness, ownership only | not started | |
| 16 Save migration seams | not started | |
| 17 Independent review | not started | |

## How to update

- Set an item to "in progress" when starting it, so that two agents do not take the same one.
- Set it to "done" only with evidence: the commit, the command the coordinator ran and its result,
  and whether smoke ran.
- If a check was skipped or failed, say so in the evidence.
- Update **Now** with the next step and anything the next agent must know.

## Findings

Bugs, surprises and decisions met on the way, newest first, each with its item and file.

- None beyond the gaps already described in PLAN.md.
