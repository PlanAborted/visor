// One state, one text: every state a task can stand in, read as each surface reads it (the task list, the task's page,
// On you with its notification, the chief's visor_chief_tasks), says the same of it, and red means a failure alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RestOn, taskSchema, type ChiefState } from "../model/index.js";
import { asksOf } from "../read/asks.js";
import { itemOf, MoveFact, moveOf, sentKeyOf } from "../read/move.js";
import { partsOf, type PartMark } from "../read/parts.js";
import { byTask, queueOf, saidOf, sentFor, shownMoveOf } from "../read/queue.js";
import { partWait } from "../read/partwait.js";
import { rowSaid, type RowMark } from "../read/row.js";
import { FACT_STATES, NOW, TASK_STATES, type TaskState } from "./support/states.js";

const CHIEF: ChiefState = { threadId: "thr_chief", brought: [], asks: [], carry: [], sent: {}, handed: {}, automatic: false, crunch: [] };
const STATES = [...TASK_STATES, ...FACT_STATES];

/** Each state on its first rest, and, where its move sends Claude on, again: with no one, with the chief, and brought by the chief. */
function contexts({ task, thread }: TaskState): [string, ChiefState][] {
  const move = moveOf(task, thread);
  if (!move.action) return [["first", CHIEF]];
  const item = itemOf(task, move)!.key;
  const again = { ...CHIEF, sent: { thr_t: sentKeyOf(move) } };
  const has = { ...again, automatic: true, handed: { thr_t: { item, state: "told" as const } } };
  return [["first", CHIEF], ["again", again], ["the chief has it", has], ["the chief brought it", { ...has, brought: [{ threadId: "thr_t", item, guess: null, why: "It is yours.", at: 1 }] }]];
}

/** The one state as every surface says it. */
function surfaces(state: TaskState, chief: ChiefState) {
  const task = state.task && { ...state.task, work: false };
  const row = {
    thread: { id: "thr_t", parentThreadId: "thr_chief", hasPendingInteraction: state.thread.pending, status: state.thread.working ? "active" : "idle" },
    task,
    move: moveOf(task, state.thread),
    turn: state.thread.turn,
  };
  const list = saidOf(row, chief);
  const parts = task ? partsOf(task, { ...state.thread, sent: sentFor(row.thread, chief) }, NOW, null, [], [], list) : [];
  return { row, list, parts, shown: shownMoveOf(row, chief), queued: byTask(queueOf([row], chief))[0] };
}

const each = (read: (name: string, state: TaskState, surface: ReturnType<typeof surfaces>) => void) => {
  for (const state of STATES) for (const [context, chief] of contexts(state)) read(`${state.name}, ${context}`, state, surfaces(state, chief));
};

/** The mark of a page's stage, as the list's marks name it. */
const LISTED: Partial<Record<RowMark, PartMark>> = { saw: "you", none: "todo" };
const OVER = new Set<PartMark>(["past", "todo"]);

test("the page's stage in hand says the list's own words under its mark, but where an ask waits, whose stage names it", () => {
  each((name, { task, thread }, { list, parts, row }) => {
    if (!task || thread.archived || row.move.group === "resting") return;
    const hand = parts.filter((part) => !OVER.has(part.mark));
    assert.ok(hand.length > 0, `${name}: no stage in hand`);
    assert.ok(hand.some((part) => part.mark === (LISTED[list.mark] ?? list.mark)), `${name}: the list is ${list.mark}, the page ${hand.map((part) => part.mark).join()}`);
    const asks = list.mark === "you" && asksOf(task, thread.working).some((ask) => ask.text === row.move.text);
    if (!asks) assert.ok(hand.some((part) => part.say === list.say || `${part.say}: ${part.name}` === list.say), `${name}: the list says "${list.say}", the page "${hand.map((part) => part.say).join('", "')}"`);
  });
});

test("who has a task is one answer: On you, the list's group and the chief's tool", () => {
  each((name, { task }, { queued, shown, list }) => {
    if (!task) return;
    // What the user put off or paused stands in For later, and asks nothing.
    if (list.mark === "aside") return assert.equal(queued, undefined, name);
    assert.equal(queued !== undefined, shown.group === "needs-you", `${name}: ${shown.group}`);
    if (list.mark === "you" || list.mark === "stop") assert.equal(shown.group, "needs-you", name);
    if (list.mark === "wait") assert.equal(shown.group, "waiting", name);
  });
});

/** Every state that is a failure, and so the only ones a red cross may mark. */
const FAILURES = [
  "bb could not set up the workspace",
  "on main: stopped",
  "PR: closed without a merge",
  "the session stopped on an error",
  "a mechanic task stopped on an error",
  "a message did not reach the session",
  "a thread with no task stopped on an error",
];

test("a red cross marks a failure and nothing else", () => {
  const red = new Set<string>();
  each((_, state, { list, parts }) => {
    if (list.mark === "stop" || parts.some((part) => part.mark === "stop")) red.add(state.name);
  });
  assert.deepEqual([...red].sort(), [...FAILURES].sort());
});

test("every state has words on every surface, and every reason and fact a move is read from has a state here", () => {
  each((name, _, { list, parts, shown }) => {
    assert.ok(list.say && list.fact && shown.text, name);
    for (const part of parts) if (!OVER.has(part.mark) && part.mark !== "aside") assert.ok(part.say, `${name}: ${part.name}`);
  });
  const facts = new Set<string>();
  each((_, __, { row, queued }) => [row.move.fact, queued?.move.fact].forEach((fact) => fact && facts.add(fact)));
  // How long a session said nothing is read from its live line, past its record: test/now.test.ts holds it.
  assert.deepEqual(Object.values(MoveFact).filter((fact) => fact !== MoveFact.quiet && !facts.has(fact)), []);
  const reasons = new Set(STATES.flatMap(({ task }) => task?.rest?.on ?? []));
  assert.deepEqual(Object.values(RestOn).filter((on) => !reasons.has(on)), []);
});

test("a swarm's part that rests waits for its lead by name, who hears what it needs and why", () => {
  const { task } = STATES.find(({ name }) => name === "it rests on the chief's word")!;
  const part = taskSchema.parse({ ...task!, part: { lead: "thr_lead", branch: "swarm/x", name: "page", repo: null, owns: ["src/page"], gives: [], needs: [] } });
  const move = moveOf(part, { working: false, pending: false });
  assert.deepEqual([move.text, rowSaid({ task: part, move }).say], ["Waits for the lead", "The lead: a steer on the scope"]);
  assert.deepEqual(partWait(part, move, null), { key: `rest:${task!.rest!.at}`, what: "it rests for this: A steer on the scope. The export could hold the prices too." });
});

test("a wait's long note gives way to its short form in the row's sentence", () => {
  const { task, thread } = STATES.find(({ name }) => name === "the next step waits on someone, no link")!;
  const note = "SHOP-26 and SHOP-27 reaching production, then the first French booking";
  const long = { ...task!, steps: task!.steps.map((step) => ({ ...step, note })) };
  assert.equal(rowSaid({ task: long, move: moveOf(long, thread) }).say, "SHOP-26, SHOP-27: did it come?");
});
