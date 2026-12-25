// What the plugin lands after an Accept, on a project that lands on main: each
// report the user accepts, and never one they did not. bb is the SDK's fake
// host; its host calls run the plugin's own host on real repos in a temporary folder.
import { test } from "node:test";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { taskSchema, type Task } from "../model/index.js";
import { landText } from "../read/landing.js";
import { moveOf } from "../read/move.js";
import plugin from "../server.js";
import { commit, git, tempDir } from "./support/repo.js";
import { call, DRAWN, refusal } from "./support/host.js";
import { TASK, listThreads, taskOnMain, until } from "./support/task-on-main.js";
import { RESUME_SERVICE } from "../domains/landing/index.js";

/** Event-loop turns a reload's leftover work gets before bb allows host calls: well past the few reads before a landing's first host call. */
const REGISTRATION_TURNS = 200;

test("a report accepted after the task landed once lands too", async (t) => {
  const { checkout, worktree, taskNow, report, accept } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));

  // The session reports more work: the task no longer shows the last landing, and the Accept lands it.
  commit(worktree, "PRICES.md", "a price\nanother price\n");
  const second = await report();
  assert.equal((await taskNow()).land, null, "a new report is not shown as landed");
  assert.equal(await accept(second), "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a light task's report runs the quick check, and its landing the whole check on the same commit", async (t) => {
  const marks = tempDir(t, "marks-");
  const quick = join(marks, "quick");
  const whole = join(marks, "whole");
  const { worktree, taskNow, report, accept } = await taskOnMain(t, undefined, undefined, {
    check: `git rev-parse HEAD > ${whole}`,
    quickCheck: `git rev-parse HEAD > ${quick}`,
  });
  commit(worktree, "PRICES.md", "a price\n");
  const head = git(worktree, "rev-parse", "HEAD");
  const version = await report();
  assert.equal((await taskNow()).tier?.level, "light");
  assert.equal(readFileSync(quick, "utf8").trim(), head);
  assert.throws(() => readFileSync(whole), "the report ran the whole check");
  assert.equal(await accept(version), "landed");
  assert.equal(readFileSync(whole, "utf8").trim(), head);
});

test("a crunch project's report and landing run no check, and its land command reads BB_CRUNCH=1", async (t) => {
  const marks = tempDir(t, "marks-");
  const crunch = join(marks, "crunch");
  const { checkout, worktree, taskNow, report, accept } = await taskOnMain(t, undefined, undefined, {
    check: `touch ${join(marks, "whole")}`,
    quickCheck: `touch ${join(marks, "quick")}`,
    land: `echo "$BB_CRUNCH" > ${crunch}; git rebase -q main && git -C "$(git rev-parse --git-common-dir)/.." merge -q --ff-only "$(git rev-parse HEAD)"`,
    crunch: true,
  });
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  assert.deepEqual((await taskNow()).built?.ran.map((each) => [each.command, each.output]), [["crunch", "Crunch mode: no check ran, on purpose."]]);
  assert.equal(await accept(version), "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
  assert.equal(readFileSync(crunch, "utf8").trim(), "1");
  assert.deepEqual(readdirSync(marks), ["crunch"], "no check ran at the report or the landing");
});

test("a project out of crunch mode gives its land command no BB_CRUNCH", async (t) => {
  const marks = tempDir(t, "marks-");
  const crunch = join(marks, "crunch");
  const { worktree, report, accept } = await taskOnMain(t, undefined, undefined, {
    check: "true",
    land: `echo "[$BB_CRUNCH]" > ${crunch}; git rebase -q main && git -C "$(git rev-parse --git-common-dir)/.." merge -q --ff-only "$(git rev-parse HEAD)"`,
  });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "landed");
  assert.equal(readFileSync(crunch, "utf8").trim(), "[]");
});

test("a blocked landing never lands a report the user did not accept", async (t) => {
  const { checkout, worktree, harness, taskNow, report, accept, sent } = await taskOnMain(t);
  commit(worktree, "README.md", "one\nTWO\nthree\n");
  commit(checkout, "README.md", "one\ndeux\nthree\n");
  assert.equal(await accept(await report()), "blocked");
  // The session hears why under a title, with what the command printed quoted as code, never as the plugin's own lines.
  const told = sent.find((text) => text.startsWith("**The plugin could not land this task on main**")) ?? "";
  assert.match(told, /\*What the command printed last:\*\n> `/, sent.join("\n---\n"));
  assert.match(told, /\*\*Next:\*\* Fix it in your worktree and commit\./);

  // The session fixes the conflict, then reports again instead of ending its turn.
  git(worktree, "reset", "-q", "--hard", "main");
  commit(worktree, "PRICES.md", "a price\n");
  await report();
  const main = git(checkout, "rev-parse", "main");

  // The session rests: the landing the conflict blocked would land the new report, which waits on the user.
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  // The idle handler runs its work without awaiting it: give it every turn it needs to start a landing.
  for (let turn = 0; turn < 200; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  const task = await taskNow();
  assert.equal(task.built?.status, "waiting");
  assert.ok(task.land?.state !== "landing" && task.land?.state !== "landed", `a report the user did not accept is ${task.land?.state}`);
  assert.equal(git(checkout, "rev-parse", "main"), main);
});

/** Give the plugin's unawaited idle work every turn it needs to start a landing. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < REGISTRATION_TURNS; turn += 1) await new Promise((resolve) => setImmediate(resolve));
}
const idle = (harness: Awaited<ReturnType<typeof taskOnMain>>["harness"]) =>
  harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);

test("an Accept while the session's commit runs in the background lands once that commit ends, with no stop", async (t) => {
  const { checkout, worktree, harness, taskNow, report, sent, session } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  // The session ended its turn while its next commit runs its checks in the background: the file is not committed yet.
  writeFileSync(join(worktree, "NOTES.md"), "a note\n");
  session.background = 1;
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await settle();
  assert.equal((await taskNow()).land, null, "the landing started while the session's commit ran");

  // The commit ends, and the session rests with no command of its own running.
  git(worktree, "add", "NOTES.md");
  git(worktree, "commit", "-q", "-m", "notes");
  session.background = 0;
  await idle(harness);
  const land = await until(async () => (await taskNow()).land, (each) => each?.state === "landed" || each?.state === "stopped" || each?.state === "blocked", "the landing's end");
  assert.equal(land?.state, "landed");
  assert.equal(land?.tries, 1);
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
  assert.ok(!sent.some((text) => text.includes("could not land")), sent.join("\n---\n"));
});

test("a held task starts no landing at its Accept or its rests, and lands at the rest after its resume", async (t) => {
  const { checkout, worktree, harness, taskNow, report, say } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  const main = git(checkout, "rev-parse", "main");
  await harness.callRpc("task_defer", { threadId: TASK } as never);
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await settle();
  await idle(harness);
  await settle();
  assert.equal((await taskNow()).land, null, "a held task started a landing");
  assert.equal(git(checkout, "rev-parse", "main"), main);

  // The user's word ends the deferral, and the session's next rest lands the task.
  say("pick it up again");
  await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: TASK }) } as never);
  await until(async () => (await taskNow()).hold, (hold) => hold === null, "the hold's end");
  await idle(harness);
  const land = await until(async () => (await taskNow()).land, (each) => each?.state === "landed" || each?.state === "stopped" || each?.state === "blocked", "the landing's end");
  assert.equal(land?.state, "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a held task the user's steer resumes lands at the end of the turn it joined, with no later rest", async (t) => {
  const { checkout, worktree, harness, taskNow, report, say } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  await harness.callRpc("task_defer", { threadId: TASK } as never);
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await settle();

  // A steer starts no turn: only the end of the running one follows it.
  say("pick it up again");
  await idle(harness);
  const land = await until(async () => (await taskNow()).land, (each) => each?.state === "landed" || each?.state === "stopped" || each?.state === "blocked", "the landing's end");
  assert.equal(land?.state, "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a stop the user presses after the steer that resumes a held task holds it again, and nothing lands", async (t) => {
  const { checkout, worktree, harness, taskNow, report, say, stop } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  const main = git(checkout, "rev-parse", "main");
  await harness.callRpc("task_defer", { threadId: TASK } as never);
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await settle();

  say("pick it up again");
  stop();
  await idle(harness);
  await until(async () => (await taskNow()).hold?.how, (how) => how === "stopped", "the stop's hold");
  await settle();
  assert.equal((await taskNow()).land, null, "a stopped task started a landing");
  assert.equal(git(checkout, "rev-parse", "main"), main);
});

test("a hold stops a running landing on purpose: no try counts, the session is told to change no code, and main stays", async (t) => {
  const marks = tempDir(t, "marks-");
  const started = join(marks, "started");
  const { checkout, worktree, harness, taskNow, report, sent } = await taskOnMain(t, undefined, undefined, {
    check: "true",
    land: `touch ${started}; sleep 60; git rebase -q main && git -C "$(git rev-parse --git-common-dir)/.." merge -q --ff-only "$(git rev-parse HEAD)"`,
  });
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  const main = git(checkout, "rev-parse", "main");
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await until(async () => readdirSync(marks), (names) => names.includes("started"), "the land command's start");

  await harness.callRpc("task_defer", { threadId: TASK } as never);
  const land = await until(async () => (await taskNow()).land, (each) => each?.state !== "landing", "the landing's stop");
  assert.deepEqual([land?.state, land?.tries], ["blocked", 0]);
  assert.match(land?.detail ?? "", /^held: /);
  assert.equal(git(checkout, "rev-parse", "main"), main);
  const told = sent.find((text) => text.includes("stopped this task's landing on purpose")) ?? "";
  assert.match(told, /Change no code/, sent.join("\n---\n"));
  assert.ok(!sent.some((text) => text.includes("could not land")), sent.join("\n---\n"));
});

test("a landing past its wait on a background command that never ends starts at the next rest", async (t) => {
  const { checkout, worktree, harness, taskNow, report, session } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  session.background = 1;
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await settle();
  assert.equal((await taskNow()).land, null, "the landing started beside the background command");
  // A dev server still runs 46 minutes on: the next rest lands the task anyway.
  const realNow = Date.now.bind(Date);
  t.mock.method(Date, "now", () => realNow() + 46 * 60_000);
  await idle(harness);
  const land = await until(async () => (await taskNow()).land, (each) => each?.state === "landed" || each?.state === "stopped" || each?.state === "blocked", "the landing's end");
  assert.equal(land?.state, "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a landing past its wait on a background command that never ends starts at the wait's end, with no rest", async (t) => {
  const { checkout, worktree, harness, taskNow, report, session } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  session.background = 1;
  // Keep the wait's own timer, so the test fires it once the wait has passed.
  const realTimeout = globalThis.setTimeout;
  const waits: (() => void)[] = [];
  t.mock.method(globalThis, "setTimeout", ((run: () => void, ms?: number) => {
    if ((ms ?? 0) > 40 * 60_000) {
      waits.push(run);
      return { unref() {} };
    }
    return realTimeout(run, ms);
  }) as typeof setTimeout);
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await settle();
  assert.equal((await taskNow()).land, null, "the landing started beside the background command");
  assert.equal(waits.length, 1, "the wait set no timer for its end");
  const realNow = Date.now.bind(Date);
  t.mock.method(Date, "now", () => realNow() + 46 * 60_000);
  waits[0]!();
  const land = await until(async () => (await taskNow()).land, (each) => each?.state === "landed" || each?.state === "stopped" || each?.state === "blocked", "the landing's end");
  assert.equal(land?.state, "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("two starts of one landing that come together, as an Accept beside a rest, start one landing", async (t) => {
  let lands = 0;
  const { checkout, worktree, harness, taskNow, report, session } = await taskOnMain(t, undefined, (method, input, real) => {
    if (method === "land") lands += 1;
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  // Accepted while the session works, the landing waits for its rest; two rests then read the task at once.
  session.status = "active";
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await settle();
  assert.equal((await taskNow()).land, null);
  session.status = "idle";
  await Promise.all([idle(harness), idle(harness)]);
  const land = await until(async () => (await taskNow()).land, (each) => each?.state === "landed" || each?.state === "stopped" || each?.state === "blocked", "the landing's end");
  assert.deepEqual([land?.state, land?.tries, lands], ["landed", 1, 1]);
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a report taken back while its landing looks at the session lands nothing", async (t) => {
  let lands = 0;
  const { checkout, worktree, harness, taskNow, report, session } = await taskOnMain(t, undefined, (method, input, real) => {
    if (method === "land") lands += 1;
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  const main = git(checkout, "rev-parse", "main");
  const version = await report();
  session.status = "active";
  await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
  await settle();
  const task = await taskNow();
  session.status = "idle";
  // The landing read the report as accepted, then asks bb what the session runs: the user takes it back right there.
  let taken: Promise<unknown> | null = null;
  Object.defineProperty(session, "background", { get: () => ((taken ??= harness.runCli(["set", TASK, JSON.stringify({ ...task, built: { ...task.built, status: "waiting" } })])), 0) });
  await idle(harness);
  await settle();
  await taken;
  await settle();
  assert.deepEqual([(await taskNow()).built?.status, (await taskNow()).land, lands], ["waiting", null, 0]);
  assert.equal(git(checkout, "rev-parse", "main"), main);
});

test("a blocked landing runs again only once the session's fix is committed and no command of its own runs", async (t) => {
  const { checkout, worktree, harness, taskNow, report, accept, session } = await taskOnMain(t);
  commit(worktree, "README.md", "one\nTWO\nthree\n");
  commit(checkout, "README.md", "one\ndeux\nthree\n");
  assert.equal(await accept(await report()), "blocked");

  // The session rebases on main and resolves the conflict, and ends its turn while the resolution's commit still runs.
  git(worktree, "reset", "-q", "--hard", "main");
  writeFileSync(join(worktree, "PRICES.md"), "a price\n");
  session.background = 1;
  await idle(harness);
  await settle();
  assert.deepEqual([(await taskNow()).land?.state, (await taskNow()).land?.tries], ["blocked", 1]);

  git(worktree, "add", "PRICES.md");
  git(worktree, "commit", "-q", "-m", "prices");
  session.background = 0;
  await idle(harness);
  const land = await until(async () => (await taskNow()).land, (each) => each?.state === "landed" || each?.state === "stopped", "the landing's end");
  assert.deepEqual([land?.state, land?.tries], ["landed", 2]);
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a worktree that holds files not committed once the session rests still stops the landing", async (t) => {
  const { worktree, taskNow, report, accept } = await taskOnMain(t);
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  writeFileSync(join(worktree, "NOTES.md"), "a note\n");
  assert.equal(await accept(version), "blocked");
  assert.match((await taskNow()).land?.detail ?? "", /not committed/);
});

test("a step that runs after the landing waits for it, the Built report names it, and the plugin sends the session on to it once landed", async (t) => {
  const { checkout, worktree, harness, taskNow, report, accept, sent } = await taskOnMain(t, [
    { title: "Show the price list", owner: "claude", check: "The list loads." },
    { title: "Check the list on the running shop", owner: "claude", check: "The live page lists each price.", afterLanding: true, ends: { by: "now", on: "The live shop's price page." } },
  ]);
  // Before the landing, the step neither starts nor waits on the landing: the Built report goes over without it.
  assert.match(await refusal(harness, "visor_step", { number: 2, state: "doing" }, { threadId: TASK }), /runs after this task lands/);
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  assert.deepEqual((await taskNow()).built?.after, ["Check the list on the running shop"]);
  assert.equal(await accept(version), "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
  // The landed task stays open, and its session is sent on to the after-landing step.
  await until(() => sent, (texts) => texts.some((text) => text.startsWith("**This task landed**")), "the after-landing message");
  assert.ok(sent.some((text) => text.startsWith("**This task landed**\n\n**Next:** Carry out step 2: Check the list on the running shop.")), sent.join("\n---\n"));
  await call(harness, "visor_step", { number: 2, state: "doing" }, { threadId: TASK });
  assert.match(await call(harness, "visor_step", { number: 2, state: "done", proof: "Opened the live shop and saw each price." }, { threadId: TASK }), /last after the landing/);
});

test("a landed task opens again on the user's words, hands its new work over as Built v2, lands it on their Accept, and runs its after-landing step again", async (t) => {
  const { checkout, worktree, harness, taskNow, report, accept, sent, say } = await taskOnMain(t, [
    { title: "Show the price list", owner: "claude", check: "The list loads." },
    { title: "Check the list on the running shop", owner: "claude", check: "The live page lists each price.", afterLanding: true, ends: { by: "now", on: "The live shop's price page." } },
  ]);
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "landed");
  await until(() => sent, (texts) => texts.some((text) => text.startsWith("**This task landed**")), "the after-landing message");
  // As the Messages page task (thr_qba2i944v7) stood: its after-landing step waits, and a new round of commits cannot report.
  await call(harness, "visor_step", { number: 2, state: "waiting", note: "the user's presses", onUser: false }, { threadId: TASK });
  commit(worktree, "PRICES.md", "a price CAD\n");
  await assert.rejects(report(), /Step 2 is not done: Check the list on the running shop\. Finish it first\./);

  // Neither words nor a reason opens nothing, and words the user did not write open nothing.
  assert.match(await refusal(harness, "visor_reopen", {}, { threadId: TASK }), /Give quote/);
  const asked = "Show the currency beside each price";
  assert.match(await refusal(harness, "visor_reopen", { quote: asked }, { threadId: TASK }), /not in what the user wrote/);
  say(`Looks good. ${asked}, please.`);
  assert.match(await call(harness, "visor_reopen", { quote: asked }, { threadId: TASK }), /The task is open again/);
  const open = await taskNow();
  assert.deepEqual([open.reopened?.quote, open.steps[1]?.state, open.land?.state], [asked, "todo", "landed"]);

  // The session revises the plan with the change's step, builds it, and hands it over as a new version.
  await call(
    harness,
    "visor_propose_plan",
    {
      intent: "The shop shows its price list.",
      steps: [
        { title: "Show the price list", owner: "claude", check: "The list loads." },
        { title: "Show the currency beside each price", owner: "claude", check: "Each price shows its currency." },
        { title: "Check the list on the running shop", owner: "claude", check: "The live page lists each price.", afterLanding: true, ends: { by: "now", on: "The live shop's price page." } },
      ],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
      stakes: { approachOpen: false, wideReach: false },
      revision: "The user asked for the currency after the landing.",
    },
    { threadId: TASK },
  );
  assert.deepEqual((await taskNow()).steps.map((step) => step.state), ["done", "todo", "todo"]);
  await call(harness, "visor_step", { number: 2, state: "done", proof: "Opened the page and saw each currency." }, { threadId: TASK });
  const second = await report();
  assert.equal(second, 2);
  const handed = await taskNow();
  assert.deepEqual([handed.built?.status, handed.land, handed.reopened], ["waiting", null, null]);
  assert.match(await refusal(harness, "visor_reopen", { quote: asked }, { threadId: TASK }), /has not landed/);

  // The Accept lands the new commit, and the after-landing step runs again.
  const before = sent.length;
  assert.equal(await accept(second), "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
  await until(() => sent.slice(before), (texts) => texts.some((text) => text.startsWith("**This task landed**")), "the second after-landing message");
  assert.ok(sent.slice(before).some((text) => text.startsWith("**This task landed**\n\n**Next:** Carry out step 3: Check the list on the running shop.")), sent.slice(before).join("\n---\n"));
  assert.match(await call(harness, "visor_step", { number: 3, state: "done", proof: "Opened the live shop and saw each currency." }, { threadId: TASK }), /last after the landing\. End your turn: the task closes by itself/);
});

test("the user's after-landing step, done on their press, ends the task without a second report", async (t) => {
  const { worktree, harness, taskNow, report, accept, sent } = await taskOnMain(t, [
    { title: "Show the price list", owner: "claude", check: "The list loads." },
    { title: "Print the list in the lobby", owner: "you", inPerson: "hands", afterLanding: true },
  ]);
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "landed");
  await harness.callRpc("step_set", { threadId: TASK, index: 1, state: "done" });
  assert.equal((await taskNow()).steps[1]?.state, "done");
  assert.ok(sent.some((text) => text.includes("That was the last step after the landing")), sent.join("\n---\n"));
  assert.ok(!sent.some((text) => text.includes("Report what was built")), sent.join("\n---\n"));
});

/** Each wait of a landing job the host lost, as after its worker restarted: no job of that task in the worker. */
let lostJobs = 0;
const lostWait = (input: { job?: string }, real: (input: unknown) => Promise<unknown>) => real({ ...input, job: `thr_lost@${(lostJobs += 1)}` });

test("a landing the host lost, which main already holds, reads landed", async (t) => {
  let started = 0;
  let landWorktree = "";
  let landCheckout = "";
  let before = "";
  const { checkout, worktree, taskNow, report, accept } = await taskOnMain(t, undefined, (method, input, real) => {
    if (method === "land") {
      started += 1;
      before = git(landCheckout, "rev-parse", "HEAD");
      // The worker went while the land command ran on and landed: main holds the branch, and no job answers.
      git(landCheckout, "merge", "-q", "--ff-only", git(landWorktree, "rev-parse", "HEAD"));
      return { state: "started" };
    }
    if (method === "landWait") return lostWait(input, real);
    return real(input);
  });
  [landWorktree, landCheckout] = [worktree, checkout];
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "landed");
  assert.equal(started, 1, "a landing main holds does not run again");
  assert.deepEqual((await taskNow()).land?.commits, [{ repo: "shop", commit: git(worktree, "rev-parse", "HEAD"), base: before }]);
});

test("a landing the host lost, which main does not hold, runs again on the same try without a word to the session", async (t) => {
  let started = 0;
  const { checkout, worktree, taskNow, report, accept, sent } = await taskOnMain(t, undefined, (method, input, real) => {
    if (method === "land" && (started += 1) === 1) return { state: "started" };
    if (method === "landWait" && started === 1) return lostWait(input, real);
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "landed");
  assert.equal(started, 2);
  assert.equal((await taskNow()).land?.tries, 1, "a lost job spends no try");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
  assert.ok(!sent.some((text) => text.includes("could not land")), sent.join("\n---\n"));
});

test("a landing the plugin's restart cut off is waited on again, and lands on the same try", async (t) => {
  let restarted = false;
  let started!: () => void;
  const landStarted = new Promise<void>((resolve) => (started = resolve));
  let oldWaits = false;
  const { checkout, worktree, harness, taskNow, report } = await taskOnMain(t, undefined, async (method, input, real) => {
    if (method === "land") return real(input).finally(started);
    // Before the restart, the wait never answers: the landing still runs when the plugin goes.
    if (method === "landWait" && !restarted) return ((oldWaits = true), new Promise(() => {}));
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  await harness.callRpc("built_decide", { threadId: TASK, version: await report(), decision: "approve", drifts: [], note: null });
  await landStarted;
  await until(async () => oldWaits, (now) => now, "the unloaded plugin's wait");
  assert.equal((await taskNow()).land?.state, "landing");

  restarted = true;
  listThreads(t);
  const reloaded = (await harness.reload(plugin)).harness;
  reloaded.runService(RESUME_SERVICE);
  const landNow = async () => ((await reloaded.callRpc("task_get", { threadId: TASK })) as Task).land;
  const land = await until(landNow, (now) => now?.state !== "landing", "the resumed landing's end");
  assert.equal(land?.state, "landed");
  assert.equal(land?.tries, 1, "the plugin waited on the job it started, not a new try");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a reloaded plugin takes up a cut-off landing only once bb allows host calls, and lands it on the same try", async (t) => {
  let restarted = false;
  /** While the reloaded plugin registers, bb refuses every host call, as it does during a factory. */
  let registering = false;
  let oldWaits = false;
  let started!: () => void;
  const landStarted = new Promise<void>((resolve) => (started = resolve));
  const { checkout, worktree, harness, report } = await taskOnMain(t, undefined, async (method, input, real) => {
    if (registering) throw new Error("host plugin calls are unavailable during factory registration");
    if (method === "land") return real(input).finally(started);
    if (method === "landWait" && !restarted) return ((oldWaits = true), new Promise(() => {}));
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  await harness.callRpc("built_decide", { threadId: TASK, version: await report(), decision: "approve", drifts: [], note: null });
  await landStarted;
  await until(async () => oldWaits, (now) => now, "the unloaded plugin's wait");

  restarted = true;
  listThreads(t);
  registering = true;
  const reloaded = (await harness.reload(plugin)).harness;
  // Work the factory left running meets the refusal before bb allows host calls.
  for (let turn = 0; turn < REGISTRATION_TURNS; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  registering = false;
  reloaded.runService(RESUME_SERVICE);
  const landNow = async () => ((await reloaded.callRpc("task_get", { threadId: TASK })) as Task).land;
  const land = await until(landNow, (now) => now?.state !== "landing", "the resumed landing's end");
  assert.equal(land?.state, "landed", land?.detail ?? undefined);
  assert.equal(land?.tries, 1);
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a resume service bb starts again waits on a cut-off landing once", async (t) => {
  let restarted = false;
  let started!: () => void;
  const landStarted = new Promise<void>((resolve) => (started = resolve));
  /** The landing's waits after the reload that run at once, now and at most. */
  let waiting = 0;
  let mostWaiting = 0;
  let oldWaits = false;
  const { worktree, harness, report } = await taskOnMain(t, undefined, async (method, input, real) => {
    if (method === "land") return real(input).finally(started);
    if (method === "landWait" && !restarted) return ((oldWaits = true), new Promise(() => {}));
    if (method !== "landWait") return real(input);
    mostWaiting = Math.max(mostWaiting, (waiting += 1));
    return real(input).finally(() => (waiting -= 1));
  });
  commit(worktree, "PRICES.md", "a price\n");
  await harness.callRpc("built_decide", { threadId: TASK, version: await report(), decision: "approve", drifts: [], note: null });
  await landStarted;
  await until(async () => oldWaits, (now) => now, "the unloaded plugin's wait");

  restarted = true;
  listThreads(t);
  const reloaded = (await harness.reload(plugin)).harness;
  // bb starts a crashed service again with a fresh signal.
  reloaded.runService(RESUME_SERVICE).controller.abort();
  reloaded.runService(RESUME_SERVICE);
  const landNow = async () => ((await reloaded.callRpc("task_get", { threadId: TASK })) as Task).land;
  const land = await until(landNow, (now) => now?.state !== "landing", "the resumed landing's end");
  assert.equal(land?.state, "landed");
  assert.equal(mostWaiting, 1, "one watcher waited on the landing");
});

test("the plugin bb unloads ends its landing wait without a retry or a stop, and the reloaded plugin lands it", async (t) => {
  let restarted = false;
  let started!: () => void;
  const landStarted = new Promise<void>((resolve) => (started = resolve));
  /** Fails the unloaded plugin's wait, as bb refuses a disposed plugin's host call. */
  let failOldWait: ((cause: Error) => void) | null = null;
  const { checkout, worktree, harness, report } = await taskOnMain(t, undefined, async (method, input, real) => {
    if (method === "land") return real(input).finally(started);
    if (method === "landWait" && !restarted) return new Promise((_, reject) => (failOldWait = reject));
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  await harness.callRpc("built_decide", { threadId: TASK, version: await report(), decision: "approve", drifts: [], note: null });
  await landStarted;
  const failWait = await until(async () => failOldWait, (fail) => fail !== null, "the unloaded plugin's wait");

  restarted = true;
  listThreads(t);
  const old = harness;
  const before = old.logEntries.length;
  const reloaded = (await harness.reload(plugin)).harness;
  failWait!(new Error("stale API handle"));
  reloaded.runService(RESUME_SERVICE);
  const landNow = async () => ((await reloaded.callRpc("task_get", { threadId: TASK })) as Task).land;
  const land = await until(landNow, (now) => now?.state !== "landing", "the resumed landing's end");
  assert.equal(land?.state, "landed", land?.detail ?? undefined);
  assert.equal(land?.tries, 1);
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
  const waits = old.logEntries.slice(before).filter((entry) => entry.message.startsWith("landing wait"));
  assert.deepEqual(waits.map((entry) => entry.message), [], "the unloaded plugin did not wait again");
});

test("a landing the host loses three times in a row stops on the user, still on its first try", async (t) => {
  let started = 0;
  const { worktree, taskNow, report, accept } = await taskOnMain(t, undefined, (method, input, real) => {
    if (method === "land") return (started += 1, { state: "started" });
    if (method === "landWait") return lostWait(input, real);
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "stopped");
  assert.equal(started, 3);
  const land = (await taskNow()).land;
  assert.deepEqual([land?.tries, land?.detail], [1, "the host lost the landing, and main does not hold it"]);
});

test("a check a sleep of the machine timed out runs again after a full wake, on the same try", async (t) => {
  let waits = 0;
  const { checkout, worktree, taskNow, report, accept } = await taskOnMain(t, undefined, (method, input, real) => {
    if (method === "landWait" && waits === 0) return (waits += 1, { state: "stopped", repo: "shop", why: "its check failed on abc1234", output: "exit SIGTERM\n", whose: "session", slept: true });
    if (method === "lastWake") return { at: Date.now() - 2 * 60_000, fullWake: true };
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "landed");
  assert.equal((await taskNow()).land?.tries, 1);
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a land command that fails shows its last 20 lines in the stop's detail", async (t) => {
  const printed = Array.from({ length: 30 }, (_, line) => `line ${line + 1}`).join("\n");
  const { worktree, taskNow, report, accept } = await taskOnMain(t, undefined, (method, input, real) => {
    // The host's land job is faked with its wait: a real one would run on in the test's repo after the test, and its writes
    // there race the removal of the repo's folder.
    if (method === "land") return { state: "started" };
    if (method === "landWait") return { state: "stopped", repo: "shop", why: "its land command failed: node land.mjs", output: `${printed}\n`, whose: "user" };
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "stopped");
  const lines = (await taskNow()).land?.detail?.split("\n") ?? [];
  assert.equal(lines[0], "shop: its land command failed: node land.mjs");
  assert.deepEqual(lines.slice(1), Array.from({ length: 20 }, (_, line) => `line ${line + 11}`));
});

test("a land command that fails names the file that holds all it printed, past the last lines the detail keeps", async (t) => {
  const { worktree, taskNow, report, accept } = await taskOnMain(t, undefined, undefined, {
    check: "true",
    land: `printf "the %s error\\n" real; seq 1 3000; exit 1`,
  });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "blocked");
  const detail = (await taskNow()).land?.detail ?? "";
  assert.ok(!detail.includes("the real error"), "the last lines alone cut the error");
  const log = /^Full output: (.+)$/m.exec(detail)?.[1] ?? "";
  assert.match(readFileSync(log, "utf8"), /^the real error\n1\n/);
});

test("a stopped landing the user sends to Claude reaches the session with its cause, and lands at its next rest", async (t) => {
  let lands = false;
  const { checkout, worktree, harness, taskNow, report, accept, sent, session } = await taskOnMain(t, undefined, (method, input, real) => {
    if (lands) return real(input);
    if (method === "land") return { state: "started" };
    if (method === "landWait") return { state: "stopped", repo: "shop", why: "its check failed", output: "prices.test.ts: 1 failed\n", whose: "user" };
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "stopped");
  assert.ok(!sent.some((text) => text.includes("could not land")), "a stop on the user reached the session before their press");
  lands = true;
  assert.equal((await taskNow()).land?.whose, "user");
  // The word starts the session's turn: nothing lands while it works.
  session.status = "active";
  await harness.callRpc("land_fix", { threadId: TASK });
  const told = sent.find((text) => text.includes("could not land")) ?? "";
  assert.match(told, /shop: its check failed\./);
  assert.match(told, /prices\.test\.ts: 1 failed/);
  const { land } = await taskNow();
  assert.deepEqual([land?.state, land?.tries, land?.ranBy], ["blocked", 0, "user"]);
  await assert.rejects(harness.callRpc("land_fix", { threadId: TASK }), /No landing waits on you/);
  commit(worktree, "PRICES.md", "a fixed price\n");
  session.status = "idle";
  await idle(harness);
  await until(async () => (await taskNow()).land?.state, (state) => state === "landed", "the landing after the fix");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a stopped landing stays on the user when the word to Claude does not reach it", async (t) => {
  const { worktree, harness, taskNow, report, accept, sent } = await taskOnMain(t, undefined, (method, input, real) => {
    if (method === "land") return { state: "started" };
    if (method === "landWait") return { state: "stopped", repo: "shop", why: "its check failed", output: "", whose: "user" };
    return real(input);
  });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "stopped");
  // The fake bb records each message it takes here: from now on it takes none.
  sent.push = () => { throw new Error("bb did not take it"); };
  await assert.rejects(harness.callRpc("land_fix", { threadId: TASK }), /bb did not take it/);
  assert.equal((await taskNow()).land?.state, "stopped");
});

test("a landing moves the task's own card to done, with no close", async (t) => {
  const url = "https://trello.com/c/abc123/7-show-the-price-list";
  const moves: unknown[] = [];
  const cards = (method: string, input: unknown, real: (input: unknown) => Promise<unknown>) => {
    if (method === "ticketCreate") return { key: "CS-7", url };
    if (method === "ticketRead") return { summary: "Show the price list", status: moves.length > 0 ? "Done" : "To Do", url, text: "", urls: [], links: [] };
    if (method === "ticketDescribe") return { written: true, text: "" };
    if (method === "ticketChecklist") return { checklist: "list1", items: [], problem: null };
    if (method === "ticketDone") return (moves.push(input), { moved: true, note: "Moved to Done." });
    return real(input);
  };
  const tracker = { kind: "trello", board: "board1", prefix: "CS", done: "Done" };
  const { worktree, taskNow, report, accept } = await taskOnMain(t, undefined, cards, { check: "true", tracker, createTicket: true } as never);
  assert.equal((await taskNow()).keys[0], "CS-7");
  commit(worktree, "PRICES.md", "a price\n");
  assert.deepEqual(moves, [], "the card moved before the landing");
  assert.equal(await accept(await report()), "landed");
  assert.equal(moves.length, 1);
  assert.equal((await taskNow()).tickets[0]?.status, "Done");
});

/** Make the task the part "prices" of a swarm, whose split in force gives it one file. */
async function asPart(bb: Awaited<ReturnType<typeof taskOnMain>>["bb"], own: string) {
  const part = { name: "prices", repo: null, owns: [own], needs: [] };
  const swarm = { branch: "swarm/prices", split: [{ ...part, builds: "The price list." }], threads: { prices: TASK } };
  await bb.storage.kv.set("task:thr_lead", taskSchema.parse({ swarm }));
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as Record<string, unknown>;
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, part: { ...part, lead: "thr_lead", branch: "swarm/prices", gives: [] } });
}

test("an accepted part of a swarm lands on the swarm's branch, with neither the whole check nor the land command, and main stays", async (t) => {
  const marks = tempDir(t, "marks-");
  const { checkout, worktree, harness, taskNow, report, accept, sent, bb } = await taskOnMain(t, undefined, undefined, {
    check: `touch ${join(marks, "whole")}`,
    quickCheck: `echo "$BB_CHECK_BASE" > ${join(marks, "quick")}`,
    land: `touch ${join(marks, "land")}`,
    landTitle: { types: ["feat"], maxLength: 72 },
    tracker: { kind: "trello", board: "b1", prefix: "SHOP" },
  });
  git(checkout, "branch", "swarm/prices");
  const main = git(checkout, "rev-parse", "main");
  await asPart(bb, "PRICES.md");
  commit(worktree, "PRICES.md", "a price\n");
  assert.deepEqual(((await harness.callRpc("task_repos", { threadId: TASK })) as { base: string }[]).map((repo) => repo.base), ["swarm/prices"]);

  assert.equal(await accept(await report()), "landed", (await taskNow()).land?.detail ?? "");
  assert.equal(git(checkout, "rev-parse", "swarm/prices"), git(worktree, "rev-parse", "HEAD"));
  assert.equal(git(checkout, "rev-parse", "main"), main);
  assert.deepEqual(readdirSync(marks), ["quick"], "only the report's quick check ran");
  assert.equal(readFileSync(join(marks, "quick"), "utf8").trim(), "swarm/prices", "it counted the change from the swarm's branch");
  assert.equal(moveOf(await taskNow(), { working: false, pending: false }).text, "Landed on swarm/prices");
  assert.match(landText((await taskNow()).land!, "swarm/prices"), /^Landed on swarm\/prices: /);
  assert.equal(sent.some((text) => /main/.test(text) && /landed/i.test(text)), false);
  assert.match(await call(harness, "visor_link_repo", { project: "shop" }, { threadId: TASK }).then(String, String), /one part of a swarm/);
});

test("a part whose landing conflicts is told to rebase on its swarm's branch, not on main", async (t) => {
  const { checkout, worktree, report, accept, sent, bb } = await taskOnMain(t);
  await asPart(bb, "README.md");
  commit(worktree, "README.md", "one\nTWO\nthree\n");
  commit(checkout, "README.md", "one\ndeux\nthree\n");
  git(checkout, "branch", "swarm/prices");
  assert.equal(await accept(await report()), "blocked");
  const told = sent.find((text) => text.startsWith("**The plugin could not land this task on swarm/prices**")) ?? "";
  assert.match(told, /rebase on swarm\/prices yourself/, sent.join("\n---\n"));
  assert.doesNotMatch(told, /main/);
});

/** A swarm whose one part is in. */
const WHOLE_SWARM = { branch: "swarm/prices", split: [{ name: "store", builds: "The store.", repo: null, owns: ["src/store"], needs: [] }], threads: {}, landed: ["store"] };

for (const moved of [false, true]) test(`a swarm's whole check runs with its lead's report, and at the landing ${moved ? "again, as main moved since" : "no second time"}`, async (t) => {
  const marks = tempDir(t, "marks-");
  const whole = `echo whole >> ${join(marks, "ran")}`;
  const project = {
    check: whole,
    quickCheck: `echo quick >> ${join(marks, "ran")}`,
    // As visor's own land command: it rebases, and runs the check unless the head is the commit it already passed on.
    land: `git rebase -q main; [ "$(git rev-parse HEAD)" = "$BB_CHECKED_HEAD" ] || sh -c '${whole}' || exit 1; git -C "$(git rev-parse --git-common-dir)/.." merge -q --ff-only "$(git rev-parse HEAD)"`,
  };
  const ran = () => readFileSync(join(marks, "ran"), "utf8").trim().split("\n");
  const lead = async (on: Awaited<ReturnType<typeof taskOnMain>>) => {
    const stored = (await on.bb.storage.kv.get(`task:${TASK}`)) as Record<string, unknown>;
    await on.bb.storage.kv.set(`task:${TASK}`, { ...stored, swarm: WHOLE_SWARM });
    commit(on.worktree, "PRICES.md", "a price\n");
    return on.report();
  };
  const still = await taskOnMain(t, undefined, undefined, project);
  const version = await lead(still);
  assert.deepEqual(ran(), ["whole"], "the report runs the whole check, never the quick one");
  if (moved) commit(still.checkout, "MOVED.md", "another task landed\n");
  assert.equal(await still.accept(version), "landed", (await still.taskNow()).land?.detail ?? "");
  assert.deepEqual(ran(), moved ? ["whole", "whole"] : ["whole"]);
  assert.equal(git(still.checkout, "rev-parse", "main"), git(still.worktree, "rev-parse", "HEAD"));
});

test("a land command that does not give the check that passed whole, in quotes, is given no checked commit", async (t) => {
  const marks = tempDir(t, "marks-");
  const { bb, worktree, report, accept, taskNow } = await taskOnMain(t, undefined, undefined, {
    check: "true",
    land: `true --only-a-part; echo "[$BB_CHECKED_HEAD]" > ${join(marks, "head")}; git -C "$(git rev-parse --git-common-dir)/.." merge -q --ff-only "$(git rev-parse HEAD)"`,
  });
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as Record<string, unknown>;
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, swarm: WHOLE_SWARM });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "landed", (await taskNow()).land?.detail ?? "");
  assert.equal(readFileSync(join(marks, "head"), "utf8").trim(), "[]");
});
