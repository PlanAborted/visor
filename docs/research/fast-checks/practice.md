# What good teams do for a fast local loop

**Build these first.** They remove waiting and repeated work, and none of them runs fewer checks:

1. Give the gallery's pages one shared queue in place of a fixed split.
2. Replace the gallery's fixed waits with waits on a condition.
3. Take a picture only of a capture someone will look at, or a cheaper picture.
4. Share passes between worktrees, by content hash.
5. Run `bin/check`'s light suites side by side, under one limit for the whole machine. A landing has no such limit today.

This page timed nothing on visor: each number is its source's, on its own machine, but the one of `bin/heavy-suite` in section 7. All sources were read on 2026-12-25.
The Mac has 12 logical cores of three kinds (2 Super, 4 Performance, 6 Efficiency) and 32 GB, so 12 workers are not 12 equal workers.

The loops are: the **quick check** (`bin/check --quick`, in a session), the **landing** (the whole `bin/check`), the **fast gallery** (`bin/ui-gallery --fast`), the **two-press run** (`bin/ui-gallery --presses`) and the **nightly** (`bin/ui-gallery-nightly`).

## 1. Test selection

| Practice and measured result | Fits this Mac | Loop it changes |
|---|---|---|
| **Select by the files a test opened**, not by the files it imports. Stripe records each file a test opens, and runs about 5% of its suite per build (median 0.5%) for under 10% of the compute [1]. Ekstazi, the same idea for Java, cut testing time by 32% on average and 54% on long suites [2]. | **Partly.** visor selects by imports plus a list kept by hand (`READS` in `bb-plugin-visor/test/support/select.mjs`), and a file missing from that list is a missed test. Stripe's recorder is a library loaded with `LD_PRELOAD`, a Linux mechanism, so the Mac needs another recorder. A test that lists a folder must always run: opening files does not show it. | Quick check: a safer list first, a shorter run second. |
| **Expect selection to save compute more than waiting.** Adyen went from 190,000 to 6,000 tests and from 1 hour to 5 minutes of CPU, yet its pipelines got only about 10% faster, as the tests already ran in parallel [3]. | **Yes**, as a warning. visor already selects, so more selection gains less than a shorter slowest suite. | Quick check. |

## 2. Caching

| Practice and measured result | Fits this Mac | Loop it changes |
|---|---|---|
| **Share results between checkouts.** Turborepo shares its local cache between linked git worktrees by default [4]. Bazel offers its disk cache for "multiple checkouts" of one project [5]. Neither page gives a time. In a study of 70 Bazel projects, incremental builds with a kept cache were 4.22 to 4.71 times faster at the median, on long builds [6]. | **Yes.** `bin/passes.mjs` already keys a pass by content, but keeps it in one worktree's git folder on purpose. Share passes only, never failures, and only for suites whose hash covers all they read (section 5). | Landing and quick check, most of all after a rebase or in a new worktree. |
| **Check types incrementally.** `bun check --incremental` rechecks only the files a change can affect, and its saved file works in another checkout [7]. Bun publishes no time for it. Its full check is 3 to 6.4 times faster than `tsc` 7.0.2 on a 16-core Mac: 0.15 s for Playwright's 706 files [8]. | **Partly.** visor already runs `bun check`, so little time is left to win. Bun warns that an incremental check can report other errors than a full one: the landing must stay full. | Quick check only, and only if the type check's own time is worth it. |
| **Keep compiled code on disk** (`NODE_COMPILE_CACHE`), which Node [9] and Vitest [10] document without a time. Vitest's cache of transformed files, a different cache, took one large test file from 8.75 s to 5.90 s [10]. | **Yes**, one variable. The gain is unknown: time it before it stays. | Quick check and landing (the plugin's tests, one process per file). |

## 3. Parallel runs

| Practice and measured result | Fits this Mac | Loop it changes |
|---|---|---|
| **Hand out work from one queue.** Apple says a fixed split leaves the faster cores idle while the slower ones finish, and advises dynamic hand-out [11]. | **Yes.** `LANES` in `ui-gallery/fast.mjs` and `ui-gallery/gallery.mjs` is a fixed split (scene number modulo lanes), so each viewport of a surface lasts as long as its slowest lane. Two limits: `fast.mjs` draws the surfaces one after another, so one queue must cover them all to end that wait. `gallery.mjs` draws its viewports in order on purpose, as a phone's presses change the layout bb keeps, so its queue stays inside one viewport. | Fast gallery and nightly. |
| **Run independent steps side by side.** On long Bazel builds the median gain was 2.00 times at 2 jobs, 3.84 at 4 and 7.36 at 8 [6]. | **Partly.** `suites` in `bin/check` runs one suite at a time. The plugin's tests already use 11 processes and `bun check` uses every core, so only the light suites (shell tests, lint) gain. The first failure must still stop the run, and each suite keep its own output. | Landing most, then quick check. |
| **Share one process between test files.** Vitest names the cost: isolation loads the same modules again for each file [10]. In Node, `isolation: 'none'` also runs the files one at a time [12]. | **No** for the whole suite: it gives up 11 processes, and one file's state reaches the next. | None. |

## 4. Browser and screenshot tests

| Practice and measured result | Fits this Mac | Loop it changes |
|---|---|---|
| **Wait on a condition, never on a time.** Playwright says tests that wait for time "are inherently flaky" [13]. | **Yes.** `measurePress` in `ui-gallery/checks.mjs` waits 300 ms and 450 ms around each press. `ui-gallery/fast.mjs` holds more such waits. A wait that proves nothing moved needs its own condition, such as two equal reads of the layout. | Two-press run most, then fast gallery and nightly. |
| **Take fewer or cheaper pictures.** A user measured 8 screenshots a second in headless Chrome on a plain page, and 1 to 6 on animated ones [14]. In the same thread a Chromium developer names PNG encoding as a large cost, and JPEG as considerably faster. It is one report of 2022, not a benchmark. | **Yes.** The gallery's checks read the page, never the picture, yet `shoot` takes one for each capture. Keep a picture for a failure and for a scene that is asked for. Proof pictures must stay on request. A JPEG for the rest is the smaller change. | Fast gallery and nightly. |
| **Draw only what the change reaches.** Chromatic's TurboSnap follows the bundler's imports to the stories a change affects, and copies the rest [15]. Its page gives no time. | **Partly.** visor keeps a pass per scene, so this only adds a finer map from file to scene. A change of a shared component still draws nearly everything. | Fast gallery. |
| **One browser, many contexts.** Playwright calls contexts "fast and cheap to create" and fully isolated [16]. | **Already done** in the fast gallery. The two-press run draws one page at a time: it can use several contexts. | Two-press run. |

## 5. Hermetic tests

| Practice and measured result | Fits this Mac | Loop it changes |
|---|---|---|
| **A test reads only what it declares.** Bazel asks it so that a result can be reproduced [17]. That a kept result needs the same is this page's inference. The source gives no measure. | **Yes**, and it comes before sharing passes: a suite that reads the user's home, the installed bb or the clock must not share its pass, unless its key names what it read. `bin/check` keeps no pass for some of these (`always`), but not for all: `select.mjs` keeps one for `test/icons.test.ts`, which reads the installed bb, under bb's version. So each kept pass must be read once before it is shared. Git fixtures are hermetic today (`bb-plugin-visor/test/support/repo.ts`). | Landing and quick check. |

## 6. Flake control

| Practice and measured result | Fits this Mac | Loop it changes |
|---|---|---|
| **Remove timed waits first.** Waits on asynchronous work caused 45% of 161 classified flake fixes [18], and 105 of 235 flaky UI tests [19]. In the first study, 34% of those tests used a plain delay, and 54% were fixed with a wait on a condition. | **Yes.** It is the same work as section 4, so it buys speed and trust at once. | All five. |
| **Do not let a full machine cause failures.** 46.5% of the flaky tests in 52 projects failed at rates that changed with the resources given, and CPU mattered most [20]. | **Yes.** It is the reason for `bin/heavy-suite` and the limit on section 3. The gallery's draws take its slots. The landing's `bin/check` takes none, nor does the two-press run, so two landings of two repos, or a landing beside quick checks, compete. | Landing and quick check. |
| **Move the clock by hand.** Node's `mock.timers` [12] and Playwright's clock [21] pass time without waiting. Neither page gives a time. | **Yes.** Many plugin tests do it already. The rest are the tests on the `slowest:` lines that wait in real time. | Quick check and landing. |
| **Know what a flake costs.** At Google, about 84% of the changes from pass to fail involved a flaky test [22]. | **Yes**, as a warning: a faster check that flakes costs more than it saves. | Landing. |

## 7. Worker counts on a shared machine

| Practice and measured result | Fits this Mac | Loop it changes |
|---|---|---|
| **One pool of job slots for every run.** Make and Ninja share a pool (the jobserver), so runs started together stay under one total [23]. Their pages give no time. | **Yes**, as an idea. `bin/heavy-suite` counts runs, not cores, in three separate slots, and visor's own `bin/check` takes none. Its header holds the one measure on visor: a fast draw took 144 s alone on about 1.7 cores, and two at once took 210 to 215 s each. So two together end sooner than two in turn (288 s), but each one is slower. A pool counted in cores could hold the checks too. | Landing, quick check and fast gallery, when several sessions check at once. |
| **Start fewer workers when the machine is in use.** Jest takes all cores but one for a single run and half in watch mode, to stay "unobtrusive" [24]. Bun advises `--threads 4` on shared runners [7]. | **Yes.** `select.mjs` starts 11 workers and `bun check` 12 threads, whatever else runs. The right number is unknown: time 4, 6, 8 and 11, alone and beside a second run. | Quick check and landing: neither takes a slot. |
| **Never start a check as background work.** On an M4 Pro, background threads ran on Efficiency cores at about 1,050 MHz, against 4,512 MHz for a Performance core [25]. | **Yes**, as a rule to keep. No script in `bin/` or the plugin lowers its priority today. How bb starts its own jobs was not checked. | Landing and nightly. |

## Practices not to take

None of these changes a loop.

- **Selection by a trained model.** Meta halved its test infrastructure cost, and caught over 99.9% of faulty changes, not all [26]. A check of visor must catch every fault.
- **Selection as the only gate.** Shopify's selection let five failing tests reach main in 8,360 commits [27]. The landing keeps the whole check.
- **Rerun until green.** Meta reran failed tests up to 10 times to label flakes for its model [26]. As a gate, `ENGINEERING.md` forbids it (*No rerun loops*).
- **One worker for everything.** Playwright advises it on CI for stable runs [28]. On this Mac it makes the user wait for idle cores. A shared limit (section 7) gives the stability at less cost.
- **A build system (Bazel, Turborepo, Nx).** visor needs one idea of theirs, the shared cache, and `bin/passes.mjs` already holds most of it.
- **TypeScript 7's `tsc`.** Its full builds are 8 to 12 times faster than TypeScript 6 [29], but `bun check` is already faster. It also ships no API, which the plugin's lint and some tests import.

## Sources

1. [Stripe, Selective Test Execution](https://stripe.dev/blog/selective-test-execution-at-stripe-fast-ci-for-a-50m-line-ruby-monorepo)
2. [Gligoric and others, Ekstazi, 2015 (abstract)](https://users.ece.utexas.edu/~gligoric/papers/abstracts/GligoricETAL15Ekstazi.txt): 615 revisions of 32 projects
3. [Adyen, Test selection](https://www.adyen.com/en_SG/knowledge-hub/test-selection-at-adyen)
4. [Turborepo, Caching](https://turborepo.dev/docs/crafting-your-repository/caching)
5. [Bazel, Remote caching, "Disk cache"](https://bazel.build/remote/caching)
6. [Bazel in CI, 2024 (abstract)](https://arxiv.org/abs/2405.00796)
7. [Bun, Type checking](https://bun.com/docs/runtime/check.md)
8. [Bun 1.4.3](https://bun.com/blog/bun-v1.4.3.md): the vendor's own benchmark
9. [Node 24, command line](https://nodejs.org/download/release/latest-v24.x/docs/api/cli.html)
10. [Vitest, Improving performance](https://vitest.dev/guide/improving-performance)
11. [Apple, Tuning for Apple silicon](https://developer.apple.com/documentation/apple-silicon/tuning-your-code-s-performance-for-apple-silicon)
12. [Node 24, test runner](https://nodejs.org/download/release/latest-v24.x/docs/api/test.html)
13. [Playwright, `page.waitForTimeout`](https://playwright.dev/docs/api/class-page#page-wait-for-timeout)
14. [Chromium headless-dev, a user's report](https://groups.google.com/a/chromium.org/g/headless-dev/c/aVZw00nzxTU)
15. [Chromatic, TurboSnap](https://www.chromatic.com/docs/turbosnap)
16. [Playwright, Isolation](https://playwright.dev/docs/browser-contexts)
17. [Bazel, Test encyclopedia](https://bazel.build/reference/test-encyclopedia)
18. [Luo and others, An Empirical Analysis of Flaky Tests, 2014](https://huang.isis.vanderbilt.edu/cs8395/paper/flakytest.pdf)
19. [An Empirical Analysis of UI-based Flaky Tests, 2021](https://ar5iv.labs.arxiv.org/html/2103.02669): it prints 45.1% for 105 of 235, which is 44.7%
20. [The Effects of Computational Resources on Flaky Tests, 2023](https://ar5iv.labs.arxiv.org/html/2310.12132)
21. [Playwright, Clock](https://playwright.dev/docs/clock)
22. [Google, Flaky tests, 2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)
23. [Ninja manual, "GNU Jobserver support"](https://ninja-build.org/manual.html)
24. [Jest, `--maxWorkers`](https://jestjs.io/docs/cli#--maxworkersnumstring)
25. [The Eclectic Light Company, E cores, 2026](https://eclecticlight.co/2026/02/08/last-week-on-my-mac-why-e-cores-make-apple-silicon-fast/)
26. [Meta, Predictive Test Selection, 2018](https://ar5iv.labs.arxiv.org/html/1810.05286)
27. [Shopify, Spark Joy by Running Fewer Tests, 2020](https://shopify.engineering/spark-joy-by-running-fewer-tests)
28. [Playwright, Continuous integration](https://playwright.dev/docs/ci#workers)
29. [Microsoft, TypeScript 7.0, 2026](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
