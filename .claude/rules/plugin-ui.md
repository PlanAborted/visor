---
paths:
  - "bb-plugin-visor/{app,components}/**"
---

# The visor plugin's UI

- The panes build on the plugin's design system, `app/ui` (direction C, on bb's theme colours). The lint rule `lint/design-system.mjs` holds every app file outside `app/ui` to it.
- A view that listens for a server signal does so through `useLive` (`app/live.ts`), which also reads again when bb's connection returns. The lint refuses `useRealtime` in every other file.
- Before a task that changes `app/` or `components/` hands over, it runs `bin/ui-gallery --fast <surfaces it touches>`, and `bin/check` fails the change until such a run stamps it. In a swarm, each part draws only its own surfaces, and the lead draws every surface once at the end (`bin/ui-gallery --fast`, no surface named). `bin/check` also presses each two-press control of `TWO_PRESS` (`ui-gallery/states.mjs`): a new two-press act joins that list in the change that adds it. The header of `bin/ui-gallery` holds the surfaces, what passes, the time budget, what only the full gallery draws, and `--sharp` for the Built report's pictures.
