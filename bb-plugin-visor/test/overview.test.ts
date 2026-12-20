// The Overview page's top line and its On you deck, read from the chief's queue and the Slack conversations.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type ChiefState, type SlackTalkRow, type Task } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { queueOf, type QueueRow } from "../read/queue.js";
import { deckOf, heldOf, slackWaitsOf, topLineOf } from "../read/overview.js";

const idle = { working: false, pending: false };
const HOUR = 3_600_000;
const NOW = 100 * HOUR;
const chief: ChiefState = { threadId: "thr_chief", brought: [], carry: [], sent: {}, automatic: false, crunch: [] };
const row = (id: string, task: Task): QueueRow => ({
  thread: { id, parentThreadId: null, hasPendingInteraction: false, status: "idle" },
  task: { ...task, work: false },
  move: moveOf(task, idle),
});
const deckOfRows = (...rows: QueueRow[]) => deckOf(queueOf(rows, chief));

const steps = (done: number, open: number) => [
  ...Array.from({ length: done }, (_, i) => ({ title: `Done ${i}`, owner: "claude", state: "done", proof: "seen" })),
  ...Array.from({ length: open }, (_, i) => ({ title: `Open ${i}`, owner: "claude" })),
];
const go = taskSchema.parse({
  steps: steps(1, 3),
  decisions: [{ id: "g1", question: "Run the reindex script", options: [{ label: "Go", effect: "Runs." }, { label: "No", effect: "Not." }], reversible: false, status: "waiting", askedAt: NOW - 5 * HOUR, command: "cd /tmp || exit 1\nreindex" }],
});
const built = taskSchema.parse({
  steps: steps(3, 0),
  phases: [{ phase: "building", at: NOW - 3 * HOUR }, { phase: "user", at: NOW - 2 * HOUR }],
  built: { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } },
});

test("a one-press act is a press, holds the task's open steps, and waits since it was asked", () => {
  assert.deepEqual(deckOfRows(row("thr_go", go)), [
    { key: "thr_go:question:g1", threadId: "thr_go", ask: "Go or no: Run the reindex script", how: "press", holds: 3, since: NOW - 5 * HOUR },
  ]);
});

test("a Built report is a read, and waits since its task's phase on the user began", () => {
  const [item] = deckOfRows(row("thr_built", built));
  assert.deepEqual([item?.ask, item?.how, item?.holds, item?.since], ["Accept the work", "read", 0, NOW - 2 * HOUR]);
  // A task in no phase on the user says no time.
  const unstamped = deckOfRows(row("thr_unstamped", { ...built, phases: [] }));
  assert.equal(unstamped[0]?.since, null);
});

test("the steps held count each task once, however many of its items wait", () => {
  const twoGos = taskSchema.parse({ ...go, decisions: [...go.decisions, { ...go.decisions[0]!, id: "g2", question: "Post the comment" }] });
  const deck = deckOfRows(row("thr_gos", twoGos), row("thr_built", built));
  assert.deepEqual(deck.map((item) => item.holds), [3, 3, 0]);
  assert.equal(heldOf(deck), 3);
});

const talk = (channel: string, waits: boolean, at: number): SlackTalkRow => ({
  channel,
  kind: "im",
  people: ["Hannah (designer)"],
  tasks: [],
  last: { author: "Hannah (designer)", text: "Can you look at the promo endpoint?", mine: false, ts: String(at / 1000) },
  at,
  waits,
});

test("the top line counts the decisions with the oldest wait, then the conversations that wait on a reply", () => {
  const deck = deckOfRows(row("thr_go", go), row("thr_built", built));
  const slack = slackWaitsOf([talk("D1", true, NOW - HOUR), talk("D2", false, NOW - 2 * HOUR)]);
  assert.deepEqual(slack.map((each) => [each.channel, each.who]), [["D1", "Hannah (designer)"]]);
  const words = (parts: ReturnType<typeof topLineOf>) => parts.map((part) => part.text).join("");
  assert.equal(words(topLineOf(deck, slack, NOW)), "2 decisions wait on you, the oldest for 5 h. 1 Slack conversation waits on your reply.");
  assert.deepEqual(topLineOf(deck, null, NOW).map((part) => part.tone), ["you", null]);
});

test("an empty queue with no reply waiting says nothing waits, and Slack not read here says nothing of Slack", () => {
  assert.deepEqual(deckOfRows(), []);
  assert.deepEqual(topLineOf([], [], NOW), [{ text: "Nothing waits on you.", tone: "ok" }]);
  assert.deepEqual(topLineOf([], null, NOW), [{ text: "Nothing waits on you.", tone: "ok" }]);
});

test("the top line ends on the fault that holds the most tasks up, and says nothing of one that holds none", () => {
  const words = (parts: ReturnType<typeof topLineOf>) => parts.map((part) => part.text).join("");
  const red = { what: "Main of svc-mono-repo is red", holds: ["thr_a", "thr_b", "thr_c"] };
  const parts = topLineOf([], [], NOW, red);
  assert.equal(words(parts), "Nothing waits on you. Main of svc-mono-repo is red and holds 3 tasks.");
  assert.deepEqual(parts.map((part) => part.tone), ["ok", "bad", null]);
  assert.equal(words(topLineOf([], [], NOW, { ...red, holds: [] })), "Nothing waits on you.");
});

test("with Slack not read yet or failed, an empty queue is no all-clear", () => {
  assert.deepEqual(topLineOf([], "unread", NOW), [{ text: "No decision waits on you.", tone: null }]);
});
