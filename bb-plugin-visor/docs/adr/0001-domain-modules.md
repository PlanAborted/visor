# 0001. One module per domain, and server.ts only composes

Status: accepted, 2026-11-20. The migration to it ran slice by slice and is done: `docs/migration-inventory.md` says where each part went.

## Context

`server.ts` grew to 3198 lines in one closure that registered every tool, rpc handler, event, schedule and CLI command of every part of the plugin. `chief.ts`, `contract.ts`, `move.ts` and `host.ts` grew the same way. A size limit treats the symptom: a file grows because it is the only place new code can go. The structure must give each new piece of code one obvious home.

## Decision

The plugin's server code lives in four layers, lowest first. A file imports only from its own layer or a lower one.

| Layer | Holds | Imports |
|---|---|---|
| `kernel/` | What every domain uses and no domain owns: who takes a decision (`said`), `tell` and `notice` to a session, the log of outward acts, what the user said in a thread (`said.ts`), a notification to the user's channels (`push.ts`), the `bb visor` command line that routes each command to its domain and refuses a session's write by hand (`cli.ts`), and the rpc served from the domains' handlers (`rpc.ts`) | Packages only |
| `model/` | The data shapes the plugin stores and the app reads: one file per domain's shapes, the task aggregate, the rpc contract, and the host contract with its one-line client (`hostClient`) | `kernel/`, packages |
| `read/` | Pure rules over the model that more than one domain, or the app, reads: whose move a task is (`move.ts`, one priority order across every domain's state), what the chief may do with it (`chief.ts`), the chief's queue (`queue.ts`), the sidebar's groups (`sidebar.ts`), a review's state (`review.ts`), what waits on the user (`asks.ts`), the interview's reads (`interview.ts`), the tier (`tier.ts`). No I/O | `model/`, `kernel/` |
| `domains/<name>/` | One domain each: its tools, store keys, rpc handlers, events, schedules, CLI commands and pure rules | The layers above, its own files, another domain's `index.ts` |

`server.ts` is the composition root. It creates the kernel first, then each domain, and composes the rpc contract, the tools per thread and the CLI from what the domains return. It registers nothing on `bb` itself: it hands the merged handlers to the kernel's `serveRpc`, the domains' commands to the kernel's `registerCli`, and the session's tool names to the chief domain, which gives each thread the tools of its part.

### A domain

- `domains/<name>/index.ts` is the domain's public interface: a `create<Name>(deps)` factory, the type of what it returns, and the pure functions other domains may call. Nothing else in the folder is reachable from outside it.
- The factory registers the domain's own tools, events and schedules on `bb`, and returns its rpc handlers, its CLI commands (`commands`, each a kernel `Command` that says whether it only reads) and the functions other domains call.
- A domain reaches another domain's running code only through `deps` that `server.ts` passes in, as getters (`chief: () => chief`) where the other domain is created later or the two call each other, or through a domain event that the other domain emits (Consequences). An import across domains is a type or a pure function from `index.ts`.
- The import graph between domains has no cycle, type-only imports included. What two domains both need to name belongs in `model/`.
- State that lives for the plugin's lifetime (an `AsyncLocalStorage`, a queue, a map of turns) is created inside a factory, never at module scope: one process runs many plugin instances in the tests.

The domains: `tasks` (the task store and its index, `visor_show`, `visor_begin`, `visor_step`, `visor_reopen`, `visor_carry_over`, closing a task, and what notifies the user of a task), `intent`, `decisions` (questions, Go, the decision record), `plan` (with the tier), `build` (built and answer reports, the project's check), `landing`, `repos` (worktrees, link, diff), `pulls` (pull requests and review replies), `reviews` (a colleague's pull request), `tickets`, `chief`, `settings` (the settings and each project folder's setup), `sessions` (session kind, resets, send-on, wake), `swarm` (the parts of a swarm, started under its lead, what they send it, and its tools `visor_swarm_parts`, `visor_swarm_decide`, `visor_swarm_tell` and `visor_swarm_part`), `context` (the standing context files and each bb project's folder on this machine), `deferrals` (the threads the user set aside until a date), `slack` (the link to the user's Slack app and which of its messages count, docs/adr/0002-slack-bridge.md), `show` (a recording of the screen and the voice, sent as the user's message, and the presses that carry one), `routines` (whether each routine, a bb automation, did its work, and `visor_run_failed`), `tokens` (what each session used, from Claude Code's transcripts, and its estimated share of the limits). `domains/settings/` and `domains/context/` are the reference: a factory in `index.ts` that registers its own tool, events and env, takes the other domains' functions as `deps`, and returns its handlers and functions. The host side runs in its own process on the machine. `host.ts` only composes the handlers of `host/<concern>` (`repos`, `pulls`, `tickets`, `build`, `landing`, `mainhealth`, `slots`, `context`, `reviews`, `flow`, `slack`, `wake`, `gate`, `show`, `tokens`), each file serving a part of the host contract (`HostHandlers` in `model/`), with the processes they share (`git`, `gh`, `ghAs`) in `host/run.ts`. A file of `host/` imports only `model/` and `host/`.

### Where new code goes

1. A new tool, handler, event, schedule or command goes in the domain whose rule it serves, registered by that domain's factory.
2. A new shape the app reads goes in `model/`, in the file of its domain.
3. A pure rule that several domains or the app read goes in `read/`. A rule only one domain uses stays in that domain.
4. A new concern that fits no domain is a new domain folder with its own `index.ts`, created in `server.ts`. Never a new file at the root.
5. When a domain grows a second reason to change, it splits into two domains.
6. A new call on the machine is a method of the host contract (`model/host-contract.ts`), served by the file of `host/` whose concern it is.

### Enforced

`test/boundary.test.ts` reads each file's syntax tree and fails on a deep import into another domain, an import from a higher layer, an import of `server.ts`, a root file or `app/` imported from `kernel/`, `model/` or `read/`, a domain's import of a root file, a file of `host/` that imports outside `model/` and `host/`, an import of `host/` by anything but `host.ts`, a cycle between domains, a new file at the root, any registration on `bb` in `server.ts`, state at module scope on the server side (a `let` or `var`, or a `Map`, `WeakMap` or `AsyncLocalStorage` made there), an import of another domain's function that is async or takes `bb`, a package that `read/` takes as more than types, and an import from `app/`, `components/`, `lib/` or `app.tsx` of `kernel/`, a domain, `host/` or `host.ts`, or of `server.ts` as more than types.

## Consequences

- A change to one domain reads that domain's folder, its deps' interfaces and this record.
- Cross-domain calls run through the functions and getters `server.ts` passes, not domain events, except one. The build domain's `onAccepted` tells each subscriber that the user accepted what was built (the thread, the task as written, and whether the Accept starts a session turn). The landing domain subscribes when it is created, to land the task and to close a finished one, so build holds no getter of landing. Subscribers run in the order they subscribed, synchronously inside `built_decide`, after the task is written. The event lives in the domain that emits it, as the kernel imports no model types. Other pairs still call each other through getters (tasks and sessions, tasks and repos, context and tasks), and a later change can replace one with an event.
- Handlers of one event run in the order they were registered, which is the order `server.ts` creates the domains: the landing domain's `thread.idle` handler runs before the sessions domain's, and the repos domain's `thread.archived` handler before the sessions domain's. Tools and schedules have no such order: a domain registers them when it is created.
- `app/` keeps importing the rpc contract's type from `server.ts`, and data shapes from `model/` and `read/`.
