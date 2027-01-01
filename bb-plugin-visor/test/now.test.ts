// What works on a thread now, folded from its stored events: a task thread's events (trimmed to the
// fields the fold reads) at three moments of its build, and the host's keeper reading them as bb serves and pushes them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { NOW_CHANGED, TurnState, taskSchema } from "../model/index.js";
import { countedNow, foldEvent, longNowOf, nowAt, nowOf, runsSaid, startFold, worksNow, type ThreadEvent, liveLineOf } from "../read/now.js";
import type { Move } from "../read/move.js";
import { atStep } from "../read/row.js";
import { createNow } from "../domains/sessions/now.js";
import { workHost } from "./support/host.js";

const EVENTS: ThreadEvent[] = JSON.parse(readFileSync(new URL("./fixtures/now-events.json", import.meta.url), "utf8"));
const THREAD = "thr_prices0001";
const at = (clock: string) => Date.parse(`2026-12-08T${clock}-05:00`);

test("at 10:12 the turn runs a command while the price check runs in the background", () => {
  const now = nowAt(EVENTS, at("10:12:00"));
  assert.equal(now.turn, "running");
  assert.equal(now.said?.text, "Waiting for the price check to judge the rye failure.");
  assert.equal(now.doing?.what, "command");
  assert.match(now.doing?.code ?? "", /raisin-66/);
  assert.deepEqual(
    now.jobs.map((each) => each.code),
    ["bin/price-check --all 2>&1 | tail -8"],
  );
  assert.equal(now.earlier[0]?.text.startsWith("The rye label wraps at 390 wide, so I shorten it"), true);
});

test("at 10:26:30 the turn waits on two helper reviews and two commands, and runs nothing itself", () => {
  const now = nowAt(EVENTS, at("10:26:30"));
  assert.equal(now.turn, "running");
  assert.equal(now.said?.text, "Two readers and one price run are out. I rest until the first is back.");
  assert.equal(now.doing, null);
  assert.deepEqual(
    now.jobs.map((each) => [each.what, each.label]),
    [
      ["command", "A command"],
      ["command", "A command"],
      ["helper", "Standards review of task diff"],
      ["helper", "Ticket review of task diff"],
    ],
  );
});

test("at 10:36:50 Claude rests after its report while two background commands still run", () => {
  const now = nowAt(EVENTS, at("10:36:50"));
  assert.equal(now.turn, "resting");
  assert.equal(now.doing, null);
  assert.equal(now.said?.text, "I sent the Built report, and the shop's check now runs on the last commit.");
  assert.equal(now.jobs.length, 2);
  assert.equal(now.earlier.length, 12);
});

test("a fold keeps the seq of the last event it folded, for the next read to ask after", () => {
  const fold = startFold();
  for (const event of EVENTS.slice(0, 40)) foldEvent(fold, event);
  assert.equal(fold.seq, EVENTS[39]!.seq);
  assert.equal(nowOf(fold).turn, "running");
});

test("the turn that runs is named by its start, else by what it starts, and none is at rest", () => {
  const of = (seq: number, type: string, turnId: string, item?: { type: string; id: string }): ThreadEvent => ({ seq, type, createdAt: seq, scope: { kind: "turn", turnId }, ...(item ? { data: { item } } : {}) });
  const fold = startFold();
  foldEvent(fold, of(1, "turn/started", "t1"));
  assert.equal(nowOf(fold).turnId, "t1");
  foldEvent(fold, of(2, "turn/completed", "t1"));
  assert.equal(nowOf(fold).turnId, null);
  foldEvent(fold, of(3, "turn/started", "t2"));
  // The end of a command that t1 left in the background is t1's own event.
  foldEvent(fold, of(4, "item/backgroundTask/completed", "t1", { type: "backgroundTask", id: "job" }));
  assert.equal(nowOf(fold).turnId, "t2");
  const late = { ...startFold(), turn: TurnState.running };
  foldEvent(late, of(5, "item/started", "t3", { type: "commandExecution", id: "c" }));
  assert.equal(nowOf(late).turnId, "t3");
});

/** A fake bb serving these stored events, oldest first, and the thread's status. */
function served(t: Parameters<typeof workHost>[0], stored: ThreadEvent[], status: string, gate: Promise<void> = Promise.resolve()) {
  const asked: number[] = [];
  return { asked, ...workHost(t, {
    sdk: {
      threads: {
        get: async () => ({ id: THREAD, status }),
        events: {
          list: async ({ afterSeq, beforeSeq, order, limit }: { afterSeq?: number; beforeSeq?: number; order: "asc" | "desc"; limit: number }) => {
            // The page is what bb holds when it is asked; its answer comes once the gate opens.
            const kept = stored.filter((each) => (afterSeq === undefined || each.seq > afterSeq) && (beforeSeq === undefined || each.seq < beforeSeq));
            asked.push(Date.now());
            await gate;
            return order === "desc" ? kept.reverse().slice(0, limit) : kept.slice(0, limit);
          },
        },
      },
    } as never,
  }) };
}

test("a turn begun before the pages the first read takes runs when bb's status says the thread works", async (t) => {
  // The turn's own start lies before these events: only its items are in them.
  const inTurn = EVENTS.filter((each) => each.createdAt > at("10:05:00") && each.createdAt <= at("10:12:00"));
  assert.equal(inTurn.some((each) => each.type.startsWith("turn/")), false);
  const { bb } = served(t, inTurn, "active");
  const now = createNow(bb);
  const read = (await now.handlers.sessions_now({ threadIds: [THREAD] }))[THREAD]!;
  assert.equal(read.turn, "running");
  assert.equal(read.doing?.what, "command");
});

test("a push while the first read runs is read after it", async (t) => {
  const stored = EVENTS.filter((each) => each.createdAt <= at("10:12:00"));
  let open!: () => void;
  const gate = new Promise<void>((resolve) => (open = resolve));
  const { bb, harness, asked } = served(t, stored, "active", gate);
  const now = createNow(bb);
  const first = now.handlers.sessions_now({ threadIds: [THREAD] });
  for (let turn = 0; turn < 50 && asked.length === 0; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  // bb stores the turn's next events while the first read waits, and pushes their sequence.
  stored.push(...EVENTS.filter((each) => each.createdAt > at("10:12:00") && each.createdAt <= at("10:26:30")));
  await harness.emitThreadEvent("experimental_thread.events", { thread: makeThreadResponse({ id: THREAD }), sequence: stored.at(-1)!.seq });
  open();
  await first;
  for (let turn = 0; turn < 50 && !harness.realtimeSignals.some((each) => each.channel === NOW_CHANGED); turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual((await now.handlers.sessions_now({ threadIds: [THREAD] }))[THREAD], nowAt(EVENTS, at("10:26:30")));
});

test("the host answers for a live thread from its stored events, and folds the events bb pushes after", async (t) => {
  const stored = EVENTS.filter((each) => each.createdAt <= at("10:12:00"));
  const reads: { afterSeq?: number; beforeSeq?: number; order: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        events: {
          list: async ({ afterSeq, beforeSeq, order, limit }: { afterSeq?: number; beforeSeq?: number; order: "asc" | "desc"; limit: number }) => {
            reads.push({ afterSeq, beforeSeq, order });
            const kept = stored.filter((each) => (afterSeq === undefined || each.seq > afterSeq) && (beforeSeq === undefined || each.seq < beforeSeq));
            return order === "desc" ? kept.reverse().slice(0, limit) : kept.slice(0, limit);
          },
        },
      },
    } as never,
  });
  const now = createNow(bb);

  const first = (await now.handlers.sessions_now({ threadIds: [THREAD] }))[THREAD];
  assert.deepEqual(first, nowAt(EVENTS, at("10:12:00")));
  // The first read goes back page by page until a short page: the thread's start.
  assert.equal(
    reads.every((each) => each.order === "desc"),
    true,
  );
  assert.equal(reads.length, Math.ceil(stored.length / 100));

  // bb pushes the thread's latest sequence: the host reads only what came after, and tells the page once it changed.
  stored.push(...EVENTS.filter((each) => each.createdAt > at("10:12:00") && each.createdAt <= at("10:26:30")));
  reads.length = 0;
  await harness.emitThreadEvent("experimental_thread.events", { thread: makeThreadResponse({ id: THREAD }), sequence: stored.at(-1)!.seq });
  for (let turn = 0; turn < 50 && !harness.realtimeSignals.some((each) => each.channel === NOW_CHANGED); turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    harness.realtimeSignals.filter((each) => each.channel === NOW_CHANGED).map((each) => each.payload),
    [{ threadId: THREAD }],
  );
  assert.equal(reads[0]?.order, "asc");
  assert.equal(reads[0]?.afterSeq, EVENTS.filter((each) => each.createdAt <= at("10:12:00")).at(-1)!.seq);
  assert.deepEqual((await now.handlers.sessions_now({ threadIds: [THREAD] }))[THREAD], nowAt(EVENTS, at("10:26:30")));
});

test("a working row says Claude runs a command on its step once that command has run 2 min, with its time, and not at 1 min", () => {
  // At 10:12 the turn's command started at 10:05:28: read 1 and 3 minutes after it started.
  const live = nowAt(EVENTS, at("10:12:00"));
  const started = live.doing!.since;
  const task = taskSchema.parse({ steps: [{ title: "Fold each finished phase", owner: "claude", state: "doing" }, { title: "Drag the list wider", owner: "claude" }] });
  const move = { group: "working", text: "Claude works on step 1", ask: null, action: null, tab: "plan", since: null, timed: null } as Move;
  const minute = 60_000;
  assert.equal(longNowOf(move, task, live, started + minute), move);
  assert.deepEqual(longNowOf(move, task, live, started + 3 * minute), { ...move, text: "Claude runs a command on step 1", since: started, timed: null });
  // A row that waits, or a turn that thinks, keeps its own line.
  assert.equal(longNowOf({ ...move, group: "waiting" }, task, live, started + 3 * minute).text, "Claude works on step 1");
  assert.equal(longNowOf(move, task, nowAt(EVENTS, at("10:26:30")), at("10:36:00")), move);
  // With every step done, the line names no step.
  const done = taskSchema.parse({ steps: [{ title: "Fold each finished phase", owner: "claude", state: "done" }] });
  assert.equal(longNowOf(move, done, live, started + 3 * minute).text, "Claude runs a command");
});

test("Thinks counts from the last thing the turn said or did, across reasoning items that start and end", () => {
  const fold = startFold();
  const item = (type: string, id: string) => ({ data: { item: { type, id } } });
  const events: ThreadEvent[] = [
    { seq: 1, type: "turn/started", createdAt: 1_000 },
    { seq: 2, type: "item/started", createdAt: 2_000, ...item("commandExecution", "c1") },
    { seq: 3, type: "item/completed", createdAt: 5_000, ...item("commandExecution", "c1") },
    { seq: 4, type: "item/started", createdAt: 6_000, ...item("reasoning", "r1") },
    { seq: 5, type: "item/completed", createdAt: 9_000, ...item("reasoning", "r1") },
    { seq: 6, type: "item/started", createdAt: 10_000, ...item("reasoning", "r2") },
  ];
  for (const event of events) foldEvent(fold, event);
  assert.deepEqual([nowOf(fold).doing?.label, nowOf(fold).doing?.since], ["Thinks", 5_000]);
  foldEvent(fold, { seq: 7, type: "item/completed", createdAt: 12_000, ...item("reasoning", "r2") });
  assert.deepEqual([nowOf(fold).doing?.label, nowOf(fold).doing?.since], ["Thinks", 5_000]);
});

test("a helper agent keeps its own line, by its name, while the turn thinks beside it", () => {
  const fold = startFold();
  const helper = { data: { item: { type: "delegation", id: "d1", label: "Prior art: capture tools" } } };
  const reasoning = { data: { item: { type: "reasoning", id: "r1" } } };
  const lines = () => [nowOf(fold).doing?.label ?? null, nowOf(fold).jobs.map((each) => [each.what, each.label, each.since])];
  foldEvent(fold, { seq: 1, type: "turn/started", createdAt: 1_000 });
  foldEvent(fold, { seq: 2, type: "item/started", createdAt: 2_000, ...helper });
  assert.deepEqual(lines(), [null, [["helper", "Prior art: capture tools", 2_000]]]);
  foldEvent(fold, { seq: 3, type: "item/started", createdAt: 3_000, ...reasoning });
  assert.deepEqual(lines(), ["Thinks", [["helper", "Prior art: capture tools", 2_000]]]);
  foldEvent(fold, { seq: 4, type: "item/completed", createdAt: 4_000, ...reasoning });
  assert.deepEqual(lines(), [null, [["helper", "Prior art: capture tools", 2_000]]]);
});

test("a helper sent to the background shows once, as its background task, and leaves no line once it ends", () => {
  const fold = startFold();
  const delegation = { type: "delegation", id: "d1", label: "Prior art: capture tools", background: true };
  foldEvent(fold, { seq: 1, type: "turn/started", createdAt: 1_000 });
  foldEvent(fold, { seq: 2, type: "item/started", createdAt: 2_000, data: { item: delegation } });
  foldEvent(fold, { seq: 3, type: "item/started", createdAt: 2_100, data: { item: { type: "backgroundTask", id: "b1", taskType: "local_agent", description: "Prior art: capture tools", parentToolCallId: "d1" } } });
  foldEvent(fold, { seq: 4, type: "item/delegation/completed", createdAt: 2_200, data: { item: delegation } });
  assert.deepEqual(nowOf(fold).jobs.map((each) => [each.what, each.label]), [["helper", "Prior art: capture tools"]]);
  foldEvent(fold, { seq: 5, type: "item/backgroundTask/completed", createdAt: 9_000, data: { item: { type: "backgroundTask", id: "b1", taskType: "local_agent" } } });
  assert.deepEqual([nowOf(fold).doing?.label, nowOf(fold).doing?.since, nowOf(fold).jobs], ["Thinks", 9_000, []]);
});

test("beside its background work, the turn thinks after it ran something, and waits once it said a line", () => {
  const fold = startFold();
  foldEvent(fold, { seq: 1, type: "turn/started", createdAt: 1_000 });
  foldEvent(fold, { seq: 2, type: "item/started", createdAt: 2_000, data: { item: { type: "backgroundTask", id: "b1", taskType: "local_agent", description: "Review the diff" } } });
  foldEvent(fold, { seq: 3, type: "item/started", createdAt: 3_000, data: { item: { type: "commandExecution", id: "c1" } } });
  foldEvent(fold, { seq: 4, type: "item/completed", createdAt: 4_000, data: { item: { type: "commandExecution", id: "c1" } } });
  assert.deepEqual([nowOf(fold).doing?.label, nowOf(fold).doing?.since, nowOf(fold).jobs.length], ["Thinks", 4_000, 1]);
  foldEvent(fold, { seq: 5, type: "item/completed", createdAt: 5_000, data: { item: { type: "agentMessage", id: "m1", text: "I continue when the review reports." } } });
  assert.deepEqual([nowOf(fold).doing, nowOf(fold).jobs.length], [null, 1]);
});

test("each line said is plain, and one whose message holds more keeps the seq that opens it", () => {
  const said = (seq: number, text: string): ThreadEvent => ({ seq, type: "item/completed", createdAt: seq, data: { item: { type: "agentMessage", id: `m${seq}`, text } } });
  const now = nowAt([said(7, "Four faults stay:\n- **One** note.\n- **Two** cards."), said(8, "The `check` **passes**.")], 9);
  assert.deepEqual(now.earlier, [{ text: "Four faults stay.", at: 7, messageSeq: 7 }]);
  assert.deepEqual(now.said, { text: "The check passes.", at: 8, messageSeq: null });
});

test("each finished turn's last line keeps the seq that opens its message, and its others lose it, as bb folds them away", () => {
  const said = (seq: number): ThreadEvent => ({ seq, type: "item/completed", createdAt: seq, data: { item: { type: "agentMessage", id: `m${seq}`, text: "Four faults stay:\n- **One** note.\n- **Two** cards." } } });
  const turn = (seq: number, type: string): ThreadEvent => ({ seq, type, createdAt: seq });
  const now = nowAt([turn(1, "turn/started"), said(2), said(3), turn(4, "turn/completed"), turn(5, "turn/started"), said(6), said(7), turn(8, "turn/completed")], 9);
  assert.deepEqual([now.said, ...now.earlier].map((line) => [line?.at, line?.messageSeq]), [[7, 7], [6, null], [3, 3], [2, null]]);
});

const MIN = 60_000;
const jobEvent = (seq: number, id: string, taskType: string, description: string): ThreadEvent => ({ seq, type: "item/started", createdAt: seq, data: { item: { type: "backgroundTask", id, taskType, description } } });
const said = (events: ThreadEvent[], stands = false, at = 12 * MIN) => runsSaid(nowAt(events, at), stands, at).map(({ claim, code, status }) => [claim, code, status.replaceAll("\u00a0", " ")]);

test("each command and helper Claude waits for says so, with how long it has run", () => {
  const jobs = [jobEvent(1, "b1", "local_bash", "The nightly test run on main"), jobEvent(2, "b2", "local_agent", "Standards review")];
  assert.deepEqual(said(jobs), [
    ["The nightly test run on main", null, "Claude waits for this command, for 12 min"],
    ["Standards review", null, "Claude waits for this helper, for 12 min"],
  ]);
});

test("beside a turn that does something else, and on a task that is paused, Claude waits for no command", () => {
  const job = jobEvent(1, "b1", "local_bash", "The nightly test run on main");
  const turn: ThreadEvent[] = [{ seq: 2, type: "turn/started", createdAt: 11 * MIN }, { seq: 3, type: "item/started", createdAt: 12 * MIN - 9_000, data: { item: { type: "commandExecution", id: "c1", command: "npm test" } } }];
  assert.deepEqual(said([job, ...turn]), [
    ["Runs a command", "npm test", "For 9 s"],
    ["The nightly test run on main", null, "This command runs meanwhile, for 12 min"],
  ]);
  assert.deepEqual(said([job], true), [["The nightly test run on main", null, "This command still runs, for 12 min"]]);
});

test("a command told by its shell shows it, without the folder it goes to first", () => {
  const codeOf = (shell: string) => said([jobEvent(1, "b1", "local_bash", shell)])[0]!.slice(0, 2);
  assert.deepEqual(codeOf("cd /Users/me/worktrees/shop; npm test -- --all"), ["A command", "npm test -- --all"]);
  assert.deepEqual(codeOf('cd "/Users/me/my shop" && npm test'), ["A command", "npm test"]);
  assert.deepEqual(codeOf("cd '/Users/me/my shop'\nnpm test"), ["A command", "npm test"]);
  assert.deepEqual(codeOf("cd /Users/me/shop"), ["A command", "cd /Users/me/shop"]);
});

const thinks = (seq: number, content: string[], parentToolCallId: string | null = null): ThreadEvent => ({ seq, type: "item/completed", createdAt: seq, data: { item: { type: "reasoning", id: `r${seq}`, content, parentToolCallId } } });

test("the latest thought of the turn is its last paragraph in plain words, and the next one takes its place", () => {
  const events: ThreadEvent[] = [{ seq: 1, type: "turn/started", createdAt: 1 }, thinks(2, ["The rates differ.\n\nThe first is right. I'm checking **both** `rates` files."])];
  assert.deepEqual(nowAt(events, 9).thought, { text: "The first is right. I'm checking both rates files.", at: 2 });
  // A thought with no words, and a helper's own, leave the turn's last one.
  assert.equal(nowAt([...events, thinks(3, []), thinks(4, ["I read the prices."], "helper")], 9).thought?.at, 2);
  const next = nowAt([...events, thinks(5, ["Next is the total."])], 9);
  assert.deepEqual(next.thought, { text: "Next is the total.", at: 5 });
  assert.deepEqual([next.said, next.earlier], [null, []]);
  // A thought that is a title alone is told by it.
  assert.equal(nowAt([...events, thinks(6, ["**Checking the rates**"])], 9).thought?.text, "Checking the rates");
});

test("a thought goes once its turn ends, and the next turn starts with none", () => {
  const events: ThreadEvent[] = [{ seq: 1, type: "turn/started", createdAt: 1 }, thinks(2, ["Next is the total."]), { seq: 3, type: "turn/completed", createdAt: 3 }];
  assert.equal(nowAt(events, 9).thought, null);
  assert.equal(nowAt([...events, { seq: 4, type: "turn/started", createdAt: 4 }], 9).thought, null);
});

test("the line over the title names the step after a landing with no word on what runs, and names none on another move", () => {
  const task = taskSchema.parse({ finished: null, land: { state: "landed", tries: 1, detail: null, at: 1 }, steps: [{ title: "Move the button", owner: "claude", state: "done" }, { title: "Read the nightly run", owner: "claude", state: "doing", afterLanding: true }] });
  assert.equal(atStep(task, { text: "Claude runs a command on step 2" }), "Merged. Step 2 of 2");
  assert.equal(atStep(task, { text: "Claude drafts the plan" }), null);
});

test("a time stays on one line, and what the turn does is cut to one, as its next act takes its place", () => {
  const reads: ThreadEvent[] = [{ seq: 1, type: "turn/started", createdAt: 1 }, { seq: 2, type: "item/started", createdAt: 2, data: { item: { type: "imageView", id: "v1", path: "/a/long/path.png" } } }, jobEvent(3, "b1", "local_bash", "The nightly test run on main")];
  const [doing, job] = runsSaid(nowAt(reads, 9), false, 12 * MIN + 3);
  assert.deepEqual([doing?.claim, doing?.cut, job?.cut], ["Works: /a/long/path.png", true, false]);
  assert.equal(runsSaid(nowAt([jobEvent(1, "b1", "local_bash", "npm test && npm run lint")], 9), false, 9)[0]?.cut, true);
  assert.equal(job?.status, "This command runs meanwhile, for\u00a012\u00a0min");
});

test("a background job bb counts no more is not said to run, and the turn's own helper still is", () => {
  const helper: ThreadEvent = { seq: 3, type: "item/started", createdAt: 3, data: { item: { type: "delegation", id: "d1", label: "Prior art" } } };
  const now = nowAt([jobEvent(1, "b1", "local_bash", "The nightly test run on main"), { seq: 2, type: "turn/started", createdAt: 2 }, helper], 9);
  assert.deepEqual(countedNow(now, true).jobs.map((job) => job.id), ["d1", "b1"]);
  assert.deepEqual(countedNow(now, false).jobs.map((job) => job.id), ["d1"]);
  // With that job alone, a turn that said its line thinks since then.
  const line: ThreadEvent = { seq: 3, type: "item/completed", createdAt: 3, data: { item: { type: "agentMessage", id: "m1", text: "The run is out." } } };
  const lost = countedNow(nowAt([jobEvent(1, "b1", "local_bash", "The nightly test run on main"), { seq: 2, type: "turn/started", createdAt: 2 }, line], 9), false);
  assert.deepEqual([lost.doing?.label, lost.doing?.since, lost.jobs], ["Thinks", 3, []]);
});

test("each command the turn runs at once has its own row, the last one first", () => {
  const runs = (seq: number, command: string): ThreadEvent => ({ seq, type: "item/started", createdAt: 12 * MIN - seq * 1_000, data: { item: { type: "commandExecution", id: `c${seq}`, command } } });
  const events: ThreadEvent[] = [{ seq: 1, type: "turn/started", createdAt: 1 }, runs(9, "npm test"), runs(4, "npm run lint")];
  assert.deepEqual(said(events), [["Runs a command", "npm run lint", "For 4 s"], ["Runs a command", "npm test", "For 9 s"]]);
});

test("a command moved to the background keeps the time it ran before", () => {
  const command: ThreadEvent = { seq: 2, type: "item/started", createdAt: 5_000, data: { item: { type: "commandExecution", id: "c1", command: "npm test" } } };
  const moved: ThreadEvent = { seq: 3, type: "item/started", createdAt: 20_000, data: { item: { type: "backgroundTask", id: "b1", taskType: "local_bash", description: "The whole test run", parentToolCallId: "c1" } } };
  assert.equal(nowAt([{ seq: 1, type: "turn/started", createdAt: 1 }, command, moved], 30_000).jobs.find((job) => job.id === "b1")?.since, 5_000);
});

test("between two acts of a turn no background command is said to hold Claude, and a helper of the turn is", () => {
  const line: ThreadEvent = { seq: 3, type: "item/completed", createdAt: 3, data: { item: { type: "agentMessage", id: "m1", text: "The run is out." } } };
  const events = [jobEvent(1, "b1", "local_bash", "The nightly test run on main"), { seq: 2, type: "turn/started", createdAt: 2 }, line];
  assert.deepEqual(said(events), [["The nightly test run on main", null, "This command still runs, for 12 min"]]);
  const helper: ThreadEvent = { seq: 4, type: "item/started", createdAt: 4, data: { item: { type: "delegation", id: "d1", label: "Prior art" } } };
  assert.equal(said([...events, helper])[0]?.[2], "Claude waits for this helper, for 12 min");
});

const M = 60_000;
/** A turn from 0 on, whose events the test gives. */
const inTurn = (...events: ThreadEvent[]) => nowAt([{ seq: 1, type: "turn/started", createdAt: 0 }, ...events], 60 * M);
const runs = (seq: number, at: number): ThreadEvent => ({ seq, type: "item/started", createdAt: at, data: { item: { type: "commandExecution", id: `c${seq}`, command: "npm test" } } });
const background = (seq: number, description: string, taskType = "local_bash"): ThreadEvent => ({ seq, type: "item/started", createdAt: seq * M, data: { item: { type: "backgroundTask", id: `b${seq}`, description, taskType } } });
const ended = (seq: number): ThreadEvent => ({ seq, type: "turn/completed", createdAt: seq * M });

test("a chat's line says the turn's latest thought with the turn's clock, and never one it cannot tell", () => {
  const thinking = (text: string) => ({ waits: false, text, notYours: false, since: 0 });
  assert.deepEqual(liveLineOf(inTurn(), null, M), thinking("Thinking"));
  assert.deepEqual(liveLineOf(inTurn(thinks(2, ["Next is the total."])), null, M), thinking("Next is the total."));
  assert.deepEqual(liveLineOf(inTurn(thinks(2, ["Next is the total."]), thinks(3, ["Then the tips."])), null, M), thinking("Then the tips."));
  assert.deepEqual(liveLineOf(inTurn(thinks(2, ["Next is the total."]), thinks(3, ["I read src/Total.tsx."])), null, M), thinking("Thinking"));
});

test("a chat's line says what Claude waits for: one long command, its background work after the reply, then nothing", () => {
  const long = inTurn(thinks(2, ["I run the tests."]), runs(3, M));
  assert.equal(liveLineOf(long, null, 2 * M)?.text, "I run the tests.");
  assert.deepEqual(liveLineOf(long, null, 3 * M), { waits: true, text: "Waiting for a command to end", notYours: true, since: M });
  assert.deepEqual(liveLineOf(inTurn(background(2, "Measure both pages"), ended(3)), null, 4 * M), { waits: true, text: "Waiting for a command: Measure both pages", notYours: true, since: 2 * M });
  assert.equal(liveLineOf(inTurn(background(2, "Read the docs", "local_agent"), background(3, "Measure both pages"), ended(4)), null, 5 * M)?.text, "Waiting for a helper agent: Read the docs, and 1 more");
  // Its own words can hold what the line never shows.
  assert.equal(liveLineOf(inTurn(background(2, "Run app/walk.ts"), ended(3)), null, 4 * M)?.text, "Waiting for a command to end");
  assert.equal(liveLineOf(inTurn(background(2, "npm test | tail"), ended(3)), null, 4 * M)?.text, "Waiting for a command to end");
  assert.equal(liveLineOf(inTurn(ended(3)), null, 4 * M), null);
  // A turn that runs and does nothing itself waits on its helper, whatever it thought last.
  assert.equal(liveLineOf(inTurn(thinks(2, ["I wait for the review."]), { seq: 3, type: "item/started", createdAt: 3 * M, data: { item: { type: "delegation", id: "d3", label: "Read the docs" } } }), null, 4 * M)?.text, "Waiting for a helper agent: Read the docs");
});

test("a chat's line says what waits on the user once the turn is over, and at once for a card in the chat", () => {
  const asks = { text: "Approve the plan", card: false, since: null };
  assert.deepEqual(liveLineOf(inTurn(ended(3)), asks, 4 * M), { waits: true, text: "Waiting for you: Approve the plan", notYours: false, since: 3 * M });
  assert.equal(liveLineOf(inTurn(ended(3)), { ...asks, since: M }, 4 * M)?.since, M);
  assert.equal(liveLineOf(inTurn(), asks, 4 * M)?.waits, false);
  assert.equal(liveLineOf(inTurn(), { ...asks, card: true }, 4 * M)?.waits, true);
});

test("a session at rest works on nothing, whatever it said before, until something runs beside it", () => {
  const rests = { ...nowAt(EVENTS, at("10:26:30")), turn: TurnState.resting, doing: null };
  assert.ok(rests.earlier.length > 0);
  assert.equal(worksNow(rests), true);
  assert.equal(worksNow({ ...rests, jobs: [] }), false);
  assert.equal(worksNow({ ...rests, jobs: [], turn: TurnState.running }), true);
});
