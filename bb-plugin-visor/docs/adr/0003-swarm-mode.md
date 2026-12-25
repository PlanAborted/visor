# 0003. A swarm is one task whose session leads its parts

Status: accepted, 2026-12-23.

## Context

A large piece of work built by several sessions at once was several tasks. Each asked the user on its own, each could reach main on its own, and the chief started and ordered them by hand. The chief's context filled with parts it did not need to know, and the heavy checks ran once for each part.

## Decision

A swarm is one task. Its session is the lead, and each session under it builds one part (`model/split.ts`).

- **The split is a part of the lead's plan**, not a record of its own, so it takes the plan's approval, revisions and history. The first one waits for approval at every tier. A later one with the same intent applies at once.
- **The plugin runs the parts, the lead decides on them.** The plugin starts, orders and merges the parts, writes a changed split through to them and holds them with their lead (`domains/swarm/`). It takes no turn of the lead. The lead wakes only for what needs a decision.
- **A part belongs to its lead** (`read/supervisor.ts`). Its questions, plan, report and faults go to the lead, never to the user or the chief. The user keeps what a revert does not undo, and a card of bb's in a part's thread.
- **The parts meet on a branch of the laptop**, `swarm/<lead's thread>`, one in each repo a part changes. No part reaches main or opens a pull request.
- **The whole is tested once, at the swarm's end.** A part runs what its change reaches, and the tools refuse it the full gallery (`bin/ui-gallery`, asking `bb visor part`), unless the split gives it one such run as its own work. The lead's check then asks for a gallery run of every surface.
- **No limit of the plugin is shared between swarms, but main's landing line.** Two landings on one repo's main take turns (`host/landing.ts#lineOf`), as each must hold the other's work. Each swarm has test slots of its own (`bin/heavy-suite`), five parts at once (`model/split.ts#SWARM_PARTS_MAX`), and one place under the session cap, its lead's, held unpaused until its parts are in (`domains/chief/cap.ts#partsOut`). Two swarms can so load the Mac with two heavy runs at once, which is the price of neither waiting for the other.
- **A part that changed a file the split does not give it is refused** at the merge, in code (`read/split.ts`).

## Considered

- **A group the chief runs**: the chief held each part's state, and a group had a second way to start. It is gone: a swarm has one way in.
- **A bb workflow or subagents inside one session**: no part would have its own thread to read, steer or type in, and one context would hold them all.
- **Parts that land on main one by one**: main would hold half of the work, and the whole check would run for each.

## Consequences

- What the user types into a part's running turn reaches the lead at the end of that turn, as bb's timeline holds it then.
- Two parts can agree on a contract and still disagree in code: only the check at the end sees both.
- The swarm's branch goes once main holds its work and its parts are closed (`domains/swarm/index.ts#dropBranch`). It stays in a repo whose work reached no main (`domains/swarm/rules.ts#reposOnMain`): a swarm closed before its landing, a pull request not merged, a repo left out of the pull requests. It stays too when a part landed on it after the lead's last report (`domains/swarm/rules.ts#handedOverWhole`), as what the lead landed lacks that part's work. The plugin's log says why a landed swarm's branch stays, and each load tries again (`domains/swarm/index.ts#dropLeft`).
