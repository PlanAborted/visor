// The Overview's words: the day since the user left, the question of the first ask, what comes next, and how many Slack conversations wait.
import { test } from "node:test";
import assert from "node:assert/strict";
import { doneTaskSchema, recordSchema, taskSchema, type ChiefState, type Task } from "../model/index.js";
import { createOverview } from "../domains/overview/index.js";
import { dayOf, daySaid, endSaid, githubReadAt, nextForYou, opensSaid, questionOf } from "../read/home.js";
import { moveOf } from "../read/move.js";
import { queueOf, type QueueRow } from "../read/queue.js";
import { leftSaid } from "../read/time.js";
import { weekOf } from "../read/timeline.js";
import { DRAWN, workHost } from "./support/host.js";

const HOUR = 3_600_000;
const NOW = new Date(2026, 11, 24, 15, 42).getTime();
const chief: ChiefState = { threadId: "thr_chief", brought: [], asks: [], carry: [], sent: {}, handed: {}, automatic: false, crunch: [] };
const row = (id: string, task: Task, working = false): QueueRow => ({
  thread: { id, parentThreadId: null, hasPendingInteraction: false, status: working ? "active" : "idle" },
  task: { ...task, work: false },
  move: moveOf(task, { working, pending: false }),
});
const done = (hoursAgo: number, over: object = {}) => doneTaskSchema.parse({ threadId: `thr_${hoursAgo}`, title: "Text the receipt", projectId: "p", phases: [], ended: "landed", end: NOW - hoursAgo * HOUR, how: "pulls", steps: 1, ...over });
const decided = (hoursAgo: number, over: object = {}) => recordSchema.parse({ id: `r${hoursAgo}`, at: NOW - hoursAgo * HOUR, threadId: "thr_a", kind: "question", question: "Which words?", choice: "No tip", by: "chief", ...over });

test("the day counts what ended and what the chief decided since the user left, and no more", () => {
  const day = dayOf(NOW - 4 * HOUR, [done(5), done(3), done(1)], [decided(5), decided(2), decided(1, { overruled: true }), decided(1, { by: "user" }), decided(1, { kind: "plan-choice" })]);
  assert.deepEqual([day.done.map((task) => task.threadId), day.decided.map((record) => record.id)], [["thr_1", "thr_3"], ["r1", "r2"]]);
  // One they took back is listed on the page, and is no decision of the chief's any more.
  assert.equal(daySaid(day, NOW), "Since 11:42: 2 done, the chief decided 1 for you");
  assert.equal(daySaid(dayOf(NOW - HOUR / 2, [done(3)], []), NOW), null);
  assert.equal(leftSaid(NOW - 26 * HOUR, NOW), "Wednesday 13:42");
});

test("each done task says how it ended", () => {
  assert.equal(endSaid(done(1), NOW), "Merged at 14:42");
  assert.equal(endSaid(done(1, { how: "main" }), NOW), "On main at 14:42");
  assert.equal(endSaid(done(1, { ended: "closed" }), NOW), "Ended at 14:42");
});

const PLAN = {
  intent: "The page lists each price.",
  context: [{ text: "No list exists." }],
  approach: [{ text: "Add the list." }],
  steps: [{ title: "Add the list", owner: "claude" }],
  ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop only." },
  decisions: [{ plain: "Should the cheapest show first?", question: "Sort by price?", options: [{ label: "Yes", effect: "Cheapest first." }, { label: "No", effect: "By name." }] }],
};

const steps = (doneOnes: number, open: number, last: object = {}) => [
  ...Array.from({ length: doneOnes }, (_, i) => ({ title: `Done ${i}`, owner: "claude", state: "done", proof: "seen" })),
  ...Array.from({ length: open }, (_, i) => ({ title: `Open ${i}`, owner: "claude", state: i === 0 ? "doing" : "todo", ...last })),
];

test("what comes next is the work with the fewest steps left that Claude builds now", () => {
  const building = (left: number, over: object = {}) => taskSchema.parse({ kind: "change", steps: steps(1, left), ...over });
  const rows = [row("thr_far", building(4), true), row("thr_near", building(1), true), row("thr_rests", building(1)), row("thr_yours", building(1, { steps: steps(1, 1, { owner: "you" }) }), true)];
  const next = nextForYou(rows);
  assert.deepEqual([next?.row.thread.id, next?.last], ["thr_near", 2]);
  // A step after the landing is no step before the user judges the work.
  const after = building(1, { steps: [...steps(1, 1), { title: "Clean up", owner: "claude", afterLanding: true }] });
  assert.equal(nextForYou([row("thr_after", after, true)])?.last, 2);
  assert.equal(nextForYou([row("thr_rests", building(1))]), null);
});

const first = (task: object) => queueOf([row("thr_a", taskSchema.parse(task))], chief)[0]!;

test("the first ask is named by its own sheet's question", () => {
  const options = [{ label: "Go", effect: "Runs." }, { label: "No", effect: "Not." }];
  const question = first({ steps: steps(0, 1), decisions: [{ id: "q", question: "Do gold customers keep it?", short: "Gold keeps it?", options, reversible: true, status: "waiting", askedAt: NOW }] });
  assert.equal(questionOf(question, "Rename loyalty tiers", []), "Do gold customers keep it?");
  assert.equal(opensSaid(question.kind), "Answer it");
  const waits = first({ steps: steps(0, 1), plan: { kind: "plan", version: 1, status: "waiting", body: { ...PLAN, purpose: "refund a cancelled bake" } } });
  assert.equal(questionOf(waits, "Refund a bake", []), "Approve the plan to refund a cancelled bake?");
  // What no ask stands for is named by its row.
  const own = first({ steps: [{ title: "Walk the shop", owner: "you" }] });
  assert.equal(own.kind, null);
  assert.ok(questionOf(own, "Walk", []).length > 0);
  assert.equal(opensSaid(null), "Open the task");
});

test("GitHub's age is that of its oldest read of an open pull request", () => {
  const pull = (readAt: number | null, state = "open") => ({ repo: "shop", url: `https://github.com/a/b/pull/${readAt}`, number: 1, state, readAt });
  const task = (...opened: object[]) => taskSchema.parse({ opened });
  assert.equal(githubReadAt([task(pull(NOW - HOUR)), task(pull(NOW), pull(1, "merged"))]), NOW - HOUR);
  assert.equal(githubReadAt([task(pull(NOW, "merged"))]), null);
});

test("a task closed while it is set aside until a date counts no wait on the user from when it was set aside, and its project's usual time is read beside it", async (t) => {
  const now = Date.now();
  const task = taskSchema.parse({ phases: [{ phase: "building", at: now - 60 * HOUR }, { phase: "user", at: now - 50 * HOUR }] });
  const flow = { projectId: "p", tasks: 3, parts: { building: 0, user: 0, others: 0, slot: 0, landing: 0, stops: 0 }, median: 2 * HOUR };
  const overview = createOverview(workHost(t, {}).bb, {
    mains: async () => [],
    flow: async () => [flow],
    usage: async () => ({ accounts: [], failed: [] }),
    wholeTasks: async () => [{ threadId: "thr_a", task, thread: { id: "thr_a", title: "Text the receipt", projectId: "p", archivedAt: now - HOUR } }] as never,
    deferrals: async () => ({ thr_a: { until: now + 24 * HOUR, ownLevel: null, at: now - 48 * HOUR } }),
    openThreads: async () => [],
  });
  const { done: ended, flow: flows } = await overview.handlers.overview_get();
  assert.ok(ended.ok);
  assert.deepEqual(weekOf(ended.value, [], now).shares, { claude: 10 / 12, you: 2 / 12, other: 0, stop: 0 });
  assert.deepEqual(flows, { ok: true, value: [flow] });
});
