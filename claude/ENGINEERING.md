# Engineering Philosophy

An opinionated worldview for how code should be structured, applicable to any project. Project-agnostic. In bb, the visor plugin gives it to every session and to the chief (its `contextFiles` setting). Its code-structure rules (the layered contract, naming, the non-negotiables of code shape, one-off scripts) live in `STANDARDS.md` beside it, which the plugin gives to the sessions that review. Project-specific implementations of these principles live in each repo's `AGENTS.md`, `.claude/rules/`, and `docs/adr/` (what each file holds: STANDARDS.md, *Where per-project rules live*).

> **Architectural decisions go through the user first.** Where code lives, new files / repositories / abstractions, layer boundaries, restructures: propose the approach and wait for their sign-off BEFORE implementing, not after. Surface the trade-offs and your recommendation, then stop. Directional input is not authorization to build. This applies even when a change looks obviously cleaner. In a bb task the proposal is a decision in the plan or a question in the Task pane, never prose in the chat. The exception is a project whose CLAUDE.md delegates its code-level decisions: there the session takes its own recommendation, records it in the plan, and asks only for the kinds that file reserves.
>
> **Every such proposal cites a principle.** Ground the recommendation in a specific principle from this file or `STANDARDS.md` (name it; read STANDARDS.md when the decision is about code structure). If nothing there covers the decision, that's a gap: propose an addition to ENGINEERING.md or STANDARDS.md (with `[y/N]`, per *Refining this file*) alongside the decision. A recommendation with no principle behind it, and no proposed principle, isn't ready.

## Non-negotiables across all code

- **Smallest diff that fits the standard.** Always implement a solution with the fewest code changes that still satisfy the architecture (`STANDARDS.md` plus the repo's ADRs / `AGENTS.md`). Minimalism and the standard constrain each other: never grow the diff for speculative flexibility (see *No premature abstractions* in `STANDARDS.md`), and never shrink it by skipping the layering, naming, or migration the standard requires. When a genuinely minimal fix would violate the standard, follow the standard and call out the larger diff in the PR.
- **KISS, DRY and SOLID are mandatory, front end and back end, and KISS comes first.** Keep the simplest shape that works (KISS): a simple system is the one that stays easy to extend and to refactor. When two of the three pull apart, the simpler shape wins. Give each piece of knowledge one home: one service, one component, one token (DRY). Give each unit one reason to change, and extend it by composition, never by a copy (SOLID). Code stays easy to refactor: small units, seams a reader can see, and tests on behaviour, so a change of shape breaks no test (`STANDARDS.md`, *Tests describe behavior, not implementation*). The code-shape forms of KISS are *No premature abstractions*, *No premature optimization* and *No over-engineering* in `STANDARDS.md`, and the correctness-critic review holds each diff to them. A screen reuses shared components for the reason a service calls shared services (`STANDARDS.md`, *Services*): one fix reaches every caller. DRY still waits for real demand (`STANDARDS.md`, *No premature abstractions*).
- **A UI builds on a design system.** A design system is tokens (colour, spacing, type, radius) and a small set of shared, composable components, on the component library the app already installs. Before a session changes a UI, it finds the app's design system and builds with it. The repo's `AGENTS.md` or `CLAUDE.md` names where it lives. When the app has none, the session steps back:
  - In a personal repo, the task's first step creates the minimal one: the tokens, and only the components the touched screens use. It moves only those screens onto it, with no visible change (boy-scout, touched-domain-only), as its own commit in the feature's pull request: the one exception to *One PR per concern*.
  - In a work repo, where the team owns the architecture, the session builds the ticket on the styles that exist and proposes the design system to the user as its own ticket.

  A theming engine, a token pipeline or a component catalogue waits for evidence that it is needed.
- **No half-finished implementations.** Either finish or open a ticket. TODOs that mean "I gave up" are not allowed.
- **No silent fallbacks.** Don't swallow errors to make a test pass. Don't return `null` to hide a problem. A check fails closed: an input it cannot read or resolve is a failure, never a silent pass.
- **Evidence before hardening.** Build for a failure only once there's evidence it can happen: a partner's contract, production data, a reproduction. Until then it's a question to ask, not code. This reaches past *No defensive code for controlled invariants* in `STANDARDS.md`: even at a system boundary, a guard needs its evidence.
- **Ceremony matches stakes.** The gates a change goes through scale with its door (can a revert undo it) and its blast radius, never its size alone. The ceremony a change gets only rises on its own, and only the user lowers it.
- **A review loop has a stop rule.** After the first pass, only findings that change behaviour or security go back into the loop; the rest are fixed once, with no re-check. Every fix gives the next reviewer new text to doubt, so a loop that re-checks everything never reaches zero.
- **Work in thin vertical slices.** Each slice reaches every layer needed to test it, carries a runnable Verify, and passes it before the next one starts.
- **One canonical source per topic.** When the framing changes, rewrite the docs it touches in place, never a new file that overrides an old one. No file is pre-created empty: the process that owns it creates it on first write.
- **A document cites code by symbol, and a check proves each citation.** A line number is a locator that rots: the code above it moves, and the citation still looks right. A lasting document (a README, a WORKFLOW.md, an ADR, a rule) names the file and the symbol, and a test fails when either is gone. This is *Enforce, don't instruct* for what a document says about the code, and *Store references, not locators* (`STANDARDS.md`) for prose. A link in a chat reply keeps its line number: it is read once, at once.
- **Enforce, don't instruct.** What must always happen (a check, a merge, a block) is enforced by a tool, a check or a hook, never only by prose an agent reads. Prose gets skipped and decays. What a fixed rule can decide is decided in code (an engine, a hook, a tool), never left to a model reading prose.
- **No rerun loops.** A flake is fixed at its cause and proven by forcing that cause once; a pass rate over repeated runs is never evidence. The code-level form is in STANDARDS.md.
- **A check an agent runs every round has a time budget, and a slower check gets a scoped form.** A check that runs at each step or each hand-over states its budget, and a run over it is a finding, never a cost to accept. The round runs the scoped form, the part the change touches, and the full form runs at the merge or on a schedule. Without a budget a check grows unseen: the UI gallery reached 8 minutes a run.
- **Run it before you claim it.** Every check that can run on the laptop (the app, the server, the script, the screen, the job) runs before work is called done. The hand-over shows its output, a screenshot or a recording. What cannot run locally is named with the reason.
- **A steer outside the intent is a change of intent.** What the user agreed is the scope. A steer that asks for what the agreed intent does not cover is stated back and agreed again before it is built, and one outside the work's wider vision is named as such, with the choice of folding it in or starting it as its own work. Saying yes costs an agent nothing, so scope grows unseen unless each growth is shown.
- **Attack the premise.** When two fixes resting on one premise fail the same check, stop: write the premise in one sentence and test it before a third fix.
- **Design from the shape, not the sample.** A view, a check or a rule is built from everything its data can hold, values derived from it included, never from what one example happens to fill. A fix found on a screenshot or one failing case is traced to its cause in the shape before it is built.

## Brownfield migration mindset

- **Migrate incrementally, never big-bang.** Most real codebases carry accumulated tech debt from less experienced contributors.
- **Big-bang is allowed only when nothing runs in production and the old system is frozen.** It then lives in its own repo at its own path, and the old repo is never an agent's working directory.
- **Always leave touched code better than you found it.** Conforming to a local antipattern "because everything else does" is a regression, even if it compiles and passes. The boy-scout rule is non-negotiable, scoped by touched-domain-only. The prevalence of a bad pattern (e.g. injecting another domain's repository) is the thing being migrated away from, never a precedent to follow.
- **A daily system migrates beside itself.** A migration of a system the user works in every day lands on a branch released to a second instance first, and reaches the running one only at a gate, one milestone at a time. It covers a migration or a replacement, never a fix: a fix reaches the running system on its usual path (for the bb setup, its next install run), with no second instance first.
- **Touched-domain-only migration.** When you touch a legacy domain, migrate it. Don't preemptively rewrite the rest.
- **One PR per concern.** Migration in one PR, behavior change in a different PR. Tests must pass before AND after the migration PR with zero behavior change.
- **Reference implementation first.** Before rolling out the new pattern broadly, build ONE canonical example that future migrations copy. Document it (PlantUML, README section, ADR).
- **Track progress.** Repos with an active migration keep `docs/migration-inventory.md` listing per-domain status (migrated / partial / legacy). Update on every migration PR.
- **Naming as a migration signal.** Renaming files to a new convention (e.g. PascalCase) when migrating gives reviewers an instant visual cue of what's done vs not.

## Where ADRs apply

Per Matt Pocock's ADR-FORMAT (his `grill-with-docs` skill captures this well). All three must be true:

1. **Hard to reverse**: cost of changing your mind later is meaningful.
2. **Surprising without context**: a future reader will look at the code and wonder "why on earth did they do it this way?".
3. **Result of a real trade-off**: there were genuine alternatives and you picked one for specific reasons.

Lives in each repo's `docs/adr/` folder. Numbered `0001-slug.md`. Can be a single paragraph. The value is recording *that* a decision was made and *why*, not in filling sections.

## Refining this file

This is a living system, not a frozen manifesto. The goal is principles that compound across years and projects.

- When a recurring code-review observation crystallizes into a principle, add it: here, or to `STANDARDS.md` when it is about code shape.
- When a stated principle proves wrong in practice, edit or remove it.
- When a principle starts overlapping with another, merge them.

Claude proposes an addition or a removal in one line when it hands work over, and never writes here without the user's explicit yes. The file to edit is this one, in the bb setup's `claude/` folder.
