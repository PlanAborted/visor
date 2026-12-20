---
paths:
  - "bb-plugin-visor/{app,components}/**"
---

# The visor plugin's UI

- The panes build on the plugin's design system, `app/ui` (direction C, on bb's theme colours). The lint rule `lint/design-system.mjs` holds every app file outside `app/ui` to it.
- Before a task that changes `app/` or `components/` hands over, it runs `bin/ui-gallery --fast <surfaces it touches>`, and `bin/check` fails the change until such a run stamps it. The header of `bin/ui-gallery` holds the surfaces, what passes, the time budget, what only the full gallery draws, and `--sharp` for the Built report's pictures.
