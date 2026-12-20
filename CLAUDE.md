# CLAUDE.md

Guidance for a session that works on this repo. How the setup works is in `WORKFLOW.md`, and what it installs in `docs/install.md`.

Asked to install this setup for a person, follow `SETUP.md` step by step.

The visor plugin's design system is `bb-plugin-visor/app/ui`, and its UI rules are in `.claude/rules/plugin-ui.md`, which Claude Code loads when a session reads or edits a file of the plugin's `app/` or `components/`.

## Git Conventions

Commit messages: `<scope> - <description>`, title only, lowercase, present-tense imperative. Scopes: `plugin`, `guards`, `skills`, `rules`, `agents`, `install`, `settings`, `gallery`, `workflow`, and `core` for a change across several.
