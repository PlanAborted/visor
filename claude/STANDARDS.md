# Code Standards

The code-structure half of the engineering philosophy: how code is shaped, layer by layer. Project-agnostic. The session writing code carries the most context and a reviewer has room, so in bb the visor plugin gives this file to the sessions that review: the second session that reads a change before the user sees it, and the session that drafts the user's review of a colleague's pull request. The decision rules, the smallest-diff, no-half-finished and no-silent-fallback rules, brownfield migration and ADRs stay in `ENGINEERING.md` beside it, which every session gets. Project-specific implementations of these rules live in each repo's `AGENTS.md`, `.claude/rules/`, and `docs/adr/`.

## The layered contract

### Controllers

**Purpose**: HTTP I/O. Parse the request, call ONE service method, return the response.

- ❌ NEVER put business logic in controllers.
- ❌ NEVER call repositories from controllers.
- ❌ NEVER orchestrate multiple services in a controller. That's the calling service's job.
- ✅ Translate HTTP shape to/from domain shape. Validate request schema. Map domain errors to HTTP status codes.

### Services

**Purpose**: own the domain business logic.

- ✅ **Service-to-service calls are first class.** A service composes business logic by calling other services. This is the right way to structure orchestration, not a smell.
- ✅ Outbound integrations (HTTP, partner APIs, queues) hook into the service layer, not the repo.
- ✅ Validation, transformation, business rules, side effects.
- ❌ NEVER handle HTTP / request / response shapes in a service.
- ❌ NEVER write SQL directly. Go through the repo.
- ❌ NEVER reach into another domain's repository. Call that domain's service.

### Repositories

**Purpose**: thin data access. Methods exist only to optimize SQL.

- ✅ Joins, indexes, batch loads, filters that map directly to a real query.
- ✅ Return raw models, not DTOs.
- ❌ NEVER put business logic in a repo.
- ❌ NEVER apply defaults or domain rules.
- ❌ NEVER merge data from multiple sources, transform shapes, or orchestrate calls.
- ❌ NEVER call other repositories.
- 🚨 **Fat repository smell**: a method that calculates conditionally, joins unrelated sources, or applies business-rule defaults. Lift it to a service immediately.
- 🚨 **One-off query smell**: a finder that exists only to serve a single script or migration. It's thin, so it doesn't trip the fat-repository rule, but it bloats a shared repo with disposable surface area that outlives its purpose. Keep it in the script (see One-off scripts & data migrations).

### Naming

REST-style verbs at every layer (controller, service, repo): `find` / `findBy` / `create` / `update` / `delete` / `deleteBy`.

## Non-negotiables of code shape

- **No defensive code for controlled invariants.** Trust data we control (seeded DB, enums, post-narrowing). Defend only at system boundaries.
- **No premature abstractions.** Three similar lines is better than a premature abstraction. Wait for the third instance — *unless the future instances are already enumerable* (e.g. a directory of sibling scripts that will all use the same scaffolding, or a UI's tokens and base components, which every screen needs). The rule-of-three guards against *speculative* generality, not against extracting for demand you can already see.
- **No premature optimization.** Optimize only a cost that was measured: a profile, a timing or a count, with its date. Until then the plain version stands, because a cache, a batch, a pool or a clever loop that no measure asked for is complexity with no evidence behind it. `ENGINEERING.md`, *Evidence before hardening*, is the same rule for failures. The correctness-critic review enforces it. Smell: a memo or cache with no measured cost behind it; "for performance" in a commit with no number.
- **No over-engineering.** Build what the task asks, at the size it needs now: no option, layer, extension point or generality for a need nobody named. Code stays easy to extend and to refactor by staying small and plain, not by predicting change. The correctness-critic review enforces it. Smell: a config flag that only one value ever takes; an interface with one implementation and no second in sight; a framework for one caller.
- **Reuse before adding.** First an existing helper, pattern or shared component in the codebase, used the way the surrounding code does, then the platform's standard library, then an already-installed dependency. Never add a dependency for a few lines. In a UI, the design system comes first (`ENGINEERING.md`, *A UI builds on a design system*): a screen takes its values from tokens and its elements from shared components. A shared component grows by composition (children, a slot, a variant), never by a copy. Smell: a hex colour or a pixel spacing where a token exists; a `<button>` styled in place beside a shared `Button`; a `CardV2` beside `Card`.
- **An error's `code` is the caller's contract; the operational reason belongs in its own field.** `code` is shipped to clients and has to stay stable, so it cannot also carry *why* something failed. When one error class covers several distinct causes, its `code` becomes a bucket whose volume a monitor can see and whose cause it never can, and every new cause silently widens it. Give the error a separate `reason` (an enum) naming the actual condition and report that on the observability event, leaving `code` alone. Smell: one error class thrown from three different `catch` blocks; a dashboard grouped by error code where every row holds the same value; a wrapper of ours replacing a partner's specific code with a generic one.
- **New field → audit every clone/copy/mapper.** When you add a field to a model, audit every hand-written clone, copy constructor, mapper, and DTO-builder for it. They silently drop the new field and the compiler won't catch it — a frequent dead-on-arrival bug (the field parses but never persists/propagates). Grep for the type's other field assignments and add the new one everywhere.
- **Type the boundaries, trust the middle.** Strict types at controller and integration edges; reasonable inference inside.
- **Generic code never reaches into a consumer's concrete shapes.** A shared / base / framework component must not inspect domain-specific error or data formats (HTTP status codes, partner payload fields, a specific model's columns). The component that *owns* the shape classifies or interprets it and hands the generic layer a neutral result (a status enum, a plain record). Dependency Inversion: the abstraction depends on an abstraction, not the detail. Smell: a reusable runner branching on `error.responseStatus`, or a base class importing a concrete partner's types.
- **Bridge domain→integration coupling with a domain event, not direct injection, when direct injection would invert the dependency or form a cycle.** When a core domain operation needs to trigger an outbound integration (notify a partner, sync a CEP, enqueue a side effect), and injecting the integration service would point a domain inward-to-outward or close a cycle (`DomainA → Integration → DomainA`), emit a domain event and let a subscriber in the integration layer bridge to it. The domain stays unaware of the integration; the integration depends on the domain's event, never the reverse. Carry whatever the subscriber needs *in the event payload* (a snapshot) when the source state may be gone by the time the handler runs (e.g. a row deleted in the same flow) — don't hand it an id to re-read. Smell: a shared/core service importing a partner's integration service; a "sync on delete" that re-fetches a just-deleted entity.
- **A cross-domain cycle is broken by passing the data down.** When two domains' services each need the other's data, the composing service hands the callee what it already holds (dependency rejection), before any structural split. Smell: a service reaching into another domain's repository to dodge a call back up.
- **Legible logic, not just legible names.** Good names over tangled logic is still unreadable code. If a reader needs a comment to follow *what* the code does (the branching, the ordering, what a condition is actually testing), the fix is the code, not the comment: extract the condition into a named predicate, name the intermediate value, invert the guard, split the function at its seam. Reach for a comment only once the logic is as plain as it can be made and something still is not visible from it. Smell: a comment narrating the next three lines; a comment that would be unnecessary if one expression had a name; a branch you had to read twice.
- **A comment must stand alone for a reader who knows nothing about the change that produced it.** Write for someone opening the file a year from now with no diff, no ticket and no memory of what production looked like: present tense, describing the code as it is, the constraint it respects, or the trap it avoids. Anything phrased relative to a moment decays into noise or an outright lie: "existing callers are unaffected", "this used to...", "now also...", "renamed from X", and measured facts like "170 rows hit this today". That is PR-description material, and the commit message and PR body are the artifacts that exist to describe change. Two things stay worth commenting even where the code looks obvious, because code cannot carry them: the contract a caller needs in order to use something **without reading its body**, and a hazard a correct-looking edit would walk straight into. Neither is a failure to name things well. Smell: a comment that only parses if you have read the diff; a comment restating the line below it; a comment justifying a decision rather than stating a constraint.
- **Code explains itself; logs explain the running system.** A comment is the weakest of the three, so reach for it last. What the code does belongs in the code, made plain by naming and structure. What the system actually did belongs in a log line, which is documentation that executes: it proves the path ran, carries the real values, and cannot drift from the code the way a comment can. The failure this prevents is a comment asserting runtime or environment state ("production's id is empty", "this path is the normal case there"), which a reader cannot verify and which decays into a lie. What an environment currently holds is a log line, a dashboard or a query, never a sentence in the source. Smell: a comment you would have to check an env var to confirm; a branch whose only record that it runs is a comment saying it usually does.
- **Tests describe behavior, not implementation.** Refactoring shouldn't break tests. If it does, the tests were testing the wrong thing.
- **A test double extends the real base class.** When a base class owns the behavior and exposes abstract hooks, the double extends it and overrides only the hooks, so the base's logic runs in every test. Smell: a test-only class that `implements IFoo` beside an abstract `BaseFoo`.
- **A test proves a rule only when reverting the rule's code turns it red.** Feed it input that the behavior its name claims would change, then revert each new check or fix once and watch its test fail; a test still green without the code it claims to prove passes for another reason (input that already has the property, a fixture that already covers the case another way, a fallback that lands on the same result, an assertion on what both paths produce). Smell: an "in order" test fed a list that is already sorted; a "saves X" test that asserts the create response, which echoes its input, instead of reading the row back; an order check whose two `findIndex` calls can both return -1; a fixture whose only instance of a case is also produced by a second path; a test added beside a fix and never run without it.
- **A test that would still pass with the code under it returning nothing is no test: rewrite or delete it.**
- **A flake is fixed at its cause and proven by forcing that cause, never by rerunning.** A test that fails only sometimes has a cause outside its input: real time, a process or socket, a file watch, the order of parallel work. Remove that cause, then prove it with a test that makes the race happen every time (a slowed dependency, a held step, a clock moved by hand), run once without the fix to see it fail and once with it to see it pass. A pass rate over repeated runs is never evidence: "0 in 64" says the race did not happen to land, not that it cannot. Smell: a loop of `seq 1 20` around a test command; "passed 10 runs in a row" offered as proof; a full suite rerun until green.
- **A check states what it guards against, and is hardened only that far.** A guardrail against honest mistakes (a lint, a layout check, a no-logic check) is not hardened against deliberate evasion: nobody writes an obfuscated spelling by accident, and every rule added to catch one is upkeep forever. The hard limit on what code may do is enforced where the system itself enforces it (database privileges, IAM, permissions), and the check's header says which of the two it is. Smell: a lint growing rules for spellings no one would type; a review finding whose input only an attacker would write, filed against a check that never claimed to stop an attacker.
- **Explicit visibility.** `public` / `private` / `protected` on every class member. No implicit-public drift.
- **No magic strings.** Any string with semantic meaning needs a named constant, enum, or referenced value. Magic strings drift silently across files, resist refactoring, and hide bugs that only surface at runtime. Includes status codes, event names, route paths, config keys, error codes, feature flags.
- **No magic numbers.** A number with meaning (a limit, timeout, cap or interval) is a named constant, and its basis sits beside it: the cost it bounds, a measure with its date, or a cited source. ESLint's no-magic-numbers rule enforces it in the visor plugin. Smell: `slice(0, 20)` or `1500` in a condition, with no name and no reason.
- **Prefer enums for closed sets.** When a value comes from a fixed set, use an enum (or `as const` object + derived type) rather than a bare `'a' | 'b' | 'c'` union. Enums give you a single declaration site, autocomplete, jump-to-definition, refactor-safety, and are easier for both humans AND AI agents to trace back. String literal unions are fine for one-off shapes; the rule applies when the set is reused or shipped to runtime.
- **Invalidate identity-keyed caches on identity change, not just teardown.** A client-side cache keyed on a server-owned identity (user id, device key, marketing affinity id) must be reset when that identity *changes or clears*, not only on logout. Logout-only invalidation leaves a stale key registered when the server reassigns or nulls the identity mid-session, so the cache silently keeps targeting the old value. Treat "identity changed" and "identity cleared" as first-class cache-reset triggers alongside teardown.
- **Test isolation is bought at the infrastructure layer, never by threading test-only indirection through production code.** Give the test run its own database, schema, container or fixture data; do not make production call sites take a parameter, read a variable, or route through a helper that exists so tests can redirect them. If a testing strategy requires production code to change shape, the strategy is wrong, not the code. Smell: a table/collection/bucket name that used to be a literal becoming an interpolated helper call; a repository accepting a "namespace" argument no caller in production ever varies; a query layer that rewrites identifiers at runtime. The cost is paid twice, once in the diff and once forever after in every hot path that now indirects.
- **Reversing a documented omission inherits the burden of precision.** A note explaining why something was deliberately NOT done is a decision record, so a change that reverses it rewrites that note in the same commit rather than leaving the doc contradicting the code. The trap is the rewrite: the old note was cautious about a hazard, and the natural replacement overclaims in the opposite direction, asserting a guarantee the new code does not actually make. State what the code now does and bound the case the old note was worried about, rather than denying that case exists. Smell: a replacement sentence containing "always", "the same", or "cannot" where the removed one named a specific risk.
- **Store references, not locators.** Persisted data holds a stable reference (an asset key, an id), and the full address is built in one place at read time, so moving a host is a code change, not a data migration. Smell: full URLs in a table; a "switch CDN" ticket that rewrites rows.
- **A shared config holds only what is true on every machine.** What is true of one machine (an account it lacks, a listener it serves, a path only it has) lives in an uncommitted local file beside the shared one, each key it holds replacing the shared one, never keyed by host name inside the shared file. A host name shifts with the network and commits one machine's identity to every clone; the local file is the shape tools already share (`settings.local.json`, `.env.local`). Smell: a `machines` or `hosts` map in a committed config; a setting one machine has to switch off for another.

## Code smells

A fixed baseline of Fowler's smells (*Refactoring*, chapter 3), which a review checks even where a repo documents nothing. Two rules bind it:

- **A documented repo rule wins.** Where a repo's `AGENTS.md`, rules or records endorse what a baseline smell would flag, the smell is not raised. The layered contract above is such a rule: a thin controller that calls one service method, and a service that calls its repository, are the contract, never Middle Man.
- **A baseline smell is a judgement call.** A review reports it as a note ("possible Feature Envy"), never as a blocker or a Must change. It is fixed once, under the review loop's stop rule (`ENGINEERING.md`, *A review loop has a stop rule*), and skipped where a tool already enforces it.

Each smell reads what it is, then its fix:

- **Mysterious Name**: a function, variable or type whose name does not say what it does or holds. Rename it; when no honest name comes, the design is unclear.
- **Feature Envy**: a method that uses another object's data more than its own. Move the method to the data it uses.
- **Data Clumps**: the same few fields or parameters travel together. Bundle them into one type and pass that.
- **Primitive Obsession**: a primitive or a string stands in for a domain concept. Give the concept its own small type.
- **Repeated Switches**: the same `switch` or `if` chain on the same type recurs. Replace it with polymorphism, or one map both sites share.
- **Message Chains**: a caller walks a long `a.b().c().d()` path it must not depend on. Hide the walk behind one method on the first object.
- **Middle Man**: a class or function that mostly delegates onward. Remove it and call the real target.
- **Refused Bequest**: a subclass or implementer that ignores or overrides most of what it inherits. Drop the inheritance and use composition.

Four more of Fowler's smells are existing rules, and a review cites the rule: Speculative Generality is *No premature abstractions* and *No over-engineering*, Duplicated Code is DRY (`ENGINEERING.md`) and *Reuse before adding*, Divergent Change is SOLID's one reason to change, and Shotgun Surgery is DRY's one home (both `ENGINEERING.md`, *KISS, DRY and SOLID*).

## One-off scripts & data migrations

Operational scripts (backfills, data migrations, bulk syncs) are production code. Same rigor as the rest, plus these non-negotiables:

- **Dry-run by default.** No flags means report what would happen, with zero writes and zero external calls. Mutating requires an explicit `--apply`. For large or destructive runs, also require a typed confirmation that names the target.
- **Shared runner for a script family.** Once a second script needs the same scaffolding, extract a Template-Method base that owns the invariant (the `--apply` gate, `--limit`, throttle, audit + resume, report, connect/close); each script supplies only its variant steps. Structure those steps as read-phases then a write-phase (e.g. extract → transform → load) so that **dry-run = run every phase except the write** — safe by construction, no "did I forget a guard?" risk, and it doubles as the per-item preview. The dry-run/apply branch lives once, in the base.
- **Idempotent and reentrant.** Re-running is safe and resumes where it stopped. Derive remaining work from the source of truth (a DB filter), never re-do completed items. Keep a crash-tolerant resume log (append per item, e.g. NDJSON), separate from the human-readable summary.
- **Bounded.** Always support `--limit` for canary runs, and throttling (chunk size plus cooldown) for rate-sensitive downstreams.
- **Connection-pool discipline.** Keep transactions tiny: open around the writes only, never hold a connection across a read, an external call, or any wait. A unit that pins a transaction connection and then issues a query needing a second connection starves the pool under concurrency (deadlock at `concurrency × connections-held-per-unit > pool.max`). With one connection held at a time, the pool is a throughput regulator, not a ceiling, so high chunk sizes stay safe. For large N, prefer bulk/set-based writes (one round trip per N rows) over concurrency: that, not chunk size, is the real throughput lever.
- **Observable to the extreme.** Announce every phase so there are no silent gaps, show a progress bar for any long loop or scan, and write a timestamped run report (env, mode, totals, duration), one file per run, never overwritten.
- **No silent caps.** If a run bounds coverage (a limit or a skip-set), say so in both the stdout and the report.
- **Self-contained data access.** A one-off script owns its queries. Don't add migration-only finders to a shared production repository, and don't extract them into a thin migration-only repository either. Keep the query in the script so the whole concern deletes as a unit when the migration retires. Calling existing general-purpose repo/service methods (e.g. `findById`) is fine; selection logic that exists only for the migration stays in the script.
- **Per-item audit trail, not just counts.** The run must record *which* rows it changed and *what value* it wrote (e.g. `{userId, affinityId}`), not only how many. Counts prove the shape of the run; the per-item list lets you verify the result and cross-check against the DB afterward. For long runs, append these per item to the crash-tolerant log as they happen, so the audit survives an interrupted run, not just the end-of-run report.
- **A migration never imports code that evolves.** Migrations replay from scratch on every fresh database, so one that validates against today's schema breaks the day that schema moves on. Validate seeded data in tests, not inside the migration. Smell: a migration importing a live validator, mapper or enum to check its own rows.

## Where per-project rules live

When a repo gets standardized, it should grow:

| File | Purpose |
|------|---------|
| `AGENTS.md` (repo root) | Condensed actionable rules for ANY agent (Claude, Cursor, Aider). Path globs point to where each rule applies. Cross-tool convention. |
| `.claude/rules/<layer>.md` | Path-scoped Claude-specific rules. Auto-loaded when Claude touches that layer's files. |
| `docs/adr/NNNN-slug.md` | Specific decisions with rationale. Numbered, kebab-case slug. |
| `docs/research/` | The research behind the repo's records: reports, notes, spikes and their sources, each cited by the record that uses it. A project's research lives in its own repo, never in a personal notes folder, so it has one source and reaches every machine with the repo. |
| `docs/migration-inventory.md` | Brownfield migration progress per domain. |
| `CLAUDE.md` (repo root) | Examples following the patterns. References `@AGENTS.md` for automatic loading. |
| `docs/<feature>-architecture.puml` | Visual class hierarchy / pattern reference. PlantUML so it diffs cleanly. |

The first repo to adopt this is the highest-leverage one. Build the reference implementation there, then propagate to other repos as their domains get touched.

## Refining this file

Same as ENGINEERING.md: when a recurring code-review observation about code shape crystallizes into a rule, add it here; when one proves wrong, edit or remove it. Claude proposes it in one line when it hands work over, and never writes here without the user's explicit yes. The file to edit is this one, in the bb setup's `claude/` folder.
