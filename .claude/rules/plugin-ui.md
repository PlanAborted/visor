---
paths:
  - "bb-plugin-visor/{app,components}/**"
---

# The visor plugin's UI

- The panes build on the plugin's design system, `app/ui` (direction C, on bb's theme colours). The lint rule `lint/design-system.mjs` holds every app file outside `app/ui` to it.
- A view that listens for a server signal does so through `useLive` (`app/live.ts`), which also reads again when bb's connection returns. The lint refuses `useRealtime` in every other file.
- Before a task that changes `app/` or `components/` hands over, it runs `bin/ui-gallery --fast <surfaces it touches>`, and `bin/check` fails the change until such a run stamps it. In a swarm, each part draws only its own surfaces, and the lead draws every surface once at the end (`bin/ui-gallery --fast`, no surface named). `bin/check` also presses each two-press control of `TWO_PRESS` (`ui-gallery/states.mjs`): a new two-press act joins that list in the change that adds it. The header of `bin/ui-gallery` holds the surfaces, what passes, the time budget, and what only the full gallery draws.
- A press a change adds, moves or renames is walked: its screen's file in `ui-gallery/walk/` presses it once in a real bb and says where the user ends, and `bin/press-walk --list` prints no new press as LEFT OUT. `bin/check` walks the screens whose `reaches` names a changed file.
- An act of the user's runs through `useAct` (`app/ui/act.ts`), which runs it once and keeps why it failed, and its pane draws that reason: the lint refuses an `rpc.call` around it. The second tap of a double one is taken in one place (`app/ui/tap.ts`), so no press waits for it on its own. `test/press.test.ts` tests both alone, and a walk repeats neither.
- A plain `--fast` run keeps a picture of what failed alone. Once it passes, the session runs `bin/ui-gallery --fast --sharp <surfaces it touches>`, which keeps a picture of every capture, and looks at each screen it changed: the checks do not judge how a screen reads. That run stamps the change too, so it can be the only one before the hand-over. The Built report's pictures come from that run, and a picture from before the change from `bin/ui-gallery --worktree <a checkout of the base> --fast --sharp <surface>`.
