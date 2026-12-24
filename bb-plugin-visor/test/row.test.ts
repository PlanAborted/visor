// What a task's row says, state by state: the 76 states of the redesign's table, through the plugin's own reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type ChiefState } from "../model/index.js";
import { moveOf, type MoveGroup } from "../read/move.js";
import { byTask, queueOf, takenBy, type QueueRow } from "../read/queue.js";
import { rowSaid, type RowSaid } from "../read/row.js";
import { TASK_STATES, type TaskState } from "./support/states.js";

const CHIEF: ChiefState = { threadId: "thr_chief", brought: [], carry: [], sent: {}, automatic: false, crunch: [] };
const rowFor = ({ task, thread }: TaskState): QueueRow => ({
  thread: { id: "thr_t", parentThreadId: "thr_chief", hasPendingInteraction: thread.pending, status: thread.working ? "active" : "idle" },
  task: task && { ...task, work: false },
  move: moveOf(task, thread),
});
/** The row as the sidebar reads it: what the plugin sends on by itself is said as going on. */
function saidOf(state: TaskState): RowSaid & { group: MoveGroup } {
  const row = rowFor(state);
  const by = takenBy(row, CHIEF);
  const [queued] = byTask(queueOf([row], CHIEF));
  return { ...rowSaid(queued ?? row, by), group: by ? "working" : row.move.group };
}

/** A state's group, its mark and its sentence. The group is the one the task stands in today. */
type Line = [MoveGroup, RowSaid["mark"], string];
const SAID: Record<string, Line> = {
  "thread closed, never landed": ["resting", "past", "Ended by you"],
  "thread closed, landed": ["resting", "past", "Merged"],
  "deferred, the session still works": ["working", "work", "Put off by you, Claude is stopping"],
  deferred: ["waiting", "aside", "Put off by you"],
  "a card of bb's own waits in the chat": ["needs-you", "you", "Asks you in its chat"],
  "the thread starts, no record yet": ["working", "work", "Reads what you asked"],
  "a thread with no task, at work": ["working", "work", "Working"],
  "a thread with no task, at rest": ["resting", "none", "Done"],
  "bb could not set up the workspace": ["needs-you", "stop", "Did not start"],
  "ask: one question": ["needs-you", "you", "Which rate holds on a refund?"],
  "ask: two questions": ["needs-you", "you", "Which rate holds on a refund?"],
  "ask: a command": ["needs-you", "you", "Which rate holds on a refund?"],
  "ask: an interview question": ["needs-you", "you", "Which plants get a reminder?"],
  "ask: the intent written back": ["needs-you", "you", "Is this what you want?"],
  "the intent written back, the session works": ["working", "work", "Writes back what you want"],
  "ask: the plan": ["needs-you", "you", "Plan ready"],
  "ask: the report, lands by pull request": ["needs-you", "you", "Finished, all checked"],
  "ask: the report, lands on main": ["needs-you", "you", "Finished, all checked"],
  "ask: an answer": ["needs-you", "you", "The answer is ready"],
  "ask: one pull request draft": ["needs-you", "you", "1 pull request to open"],
  "ask: a reply to post": ["needs-you", "you", "1 reply to post"],
  "ask: a merge": ["needs-you", "you", "Approved, not merged"],
  "held by the user": ["needs-you", "aside", "Paused by you"],
  "held by the chief": ["waiting", "wait", "Paused by the chief: frees the slot"],
  "mechanic task, not finished": ["working", "work", "Goes on by itself"],
  "mechanic task, stopped short": ["needs-you", "you", "Left undone: The third one"],
  "mechanic task, finished": ["resting", "past", "Done as you asked"],
  "the check of a report runs": ["working", "work", "Checking the finished work"],
  "the check refused the report, the session rests": ["working", "work", "Fixing its failed checks"],
  "interview: the next question is prepared": ["working", "work", "Prepares the next question"],
  "interview: the session stopped": ["working", "work", "Goes on by itself"],
  "the plan was withdrawn, the session works": ["working", "work", "Writes the plan again"],
  "the plan was withdrawn, the session rests": ["working", "work", "Goes on by itself"],
  "the plan was sent back, the session works": ["working", "work", "Changes what you asked"],
  "the plan was sent back, the session rests": ["working", "work", "Goes on by itself"],
  "the intent is found, no step yet, at rest": ["working", "work", "Goes on by itself"],
  "the intent is found, no step yet, at work": ["working", "work", "Plans the change"],
  "on main: waits for Claude to rest": ["working", "work", "Last check before main"],
  "on main: behind another task": ["waiting", "wait", "Its turn, after Staff calendar view"],
  "on main: the check runs": ["working", "work", "Last check before main"],
  "on main: blocked, the session at work": ["working", "work", "Not on main yet: fixing it"],
  "on main: blocked, the session rests": ["working", "work", "Not on main yet: tries again"],
  "on main: stopped": ["needs-you", "stop", "Not merged: the check fails"],
  "on main: stopped, waits on a fix": ["waiting", "wait", "For Leaf icons, then it merges"],
  "on main: landed": ["resting", "past", "Merged"],
  "at work on step 1": ["working", "work", "Step 1 of 1"],
  "a background command runs after the turn": ["working", "work", "Step 1 of 1: a check runs"],
  "the run waits for a slot": ["waiting", "wait", "For Staff… to end its test run"],
  "the session told the plugin what it waits on": ["waiting", "wait", "For Leaf icons"],
  "the plugin reads tickets for it": ["waiting", "work", "Reads the tickets"],
  "PR: the plugin pushes": ["working", "work", "Pushes the fix"],
  "PR: checks fail": ["working", "work", "Fixing its failed checks"],
  "PR: conflict": ["working", "work", "Brings it up to date with main"],
  "PR: a review comment": ["working", "work", "1 comment: writes a reply"],
  "PR: changes asked": ["working", "work", "Changes asked: works on them"],
  "PR: failed checks wait on someone outside": ["waiting", "wait", "The DevOps team: failed checks"],
  "PR: a branch rule blocks it": ["waiting", "wait", "GitHub blocks the merge"],
  "PR: checks run": ["waiting", "wait", "GitHub: the checks"],
  "PR: the review waits": ["waiting", "wait", "The review"],
  "PR: no review asked": ["waiting", "wait", "No review asked"],
  "PR: closed without a merge": ["resting", "past", "Closed, not merged"],
  "PR: merged": ["resting", "past", "Merged"],
  "a tier above light with no plan in force": ["working", "work", "Goes on by itself"],
  "the next step waits on your word": ["needs-you", "you", "Needs your word: your yes"],
  "the next step waits on someone, linked": ["waiting", "wait", "For Leaf icons"],
  "the next step waits on someone, no link": ["waiting", "wait", "For the design team"],
  "the next step is yours": ["needs-you", "you", "Yours: Build the export"],
  "the next step is in doing, the session rests": ["working", "work", "Goes on by itself"],
  "the next step is to start": ["working", "work", "Goes on by itself"],
  "the answer is agreed": ["resting", "past", "Answered"],
  "the answer is not written": ["working", "work", "Goes on by itself"],
  "the report was sent back, at rest": ["working", "work", "Goes on by itself"],
  "every step done, no report": ["working", "work", "Goes on by itself"],
  "accepted, no repo changed": ["resting", "past", "Done, no code changed"],
  "accepted, no way to land named": ["needs-you", "you", "How does it reach main?"],
  "accepted, no draft yet": ["working", "work", "Goes on by itself"],
};

/**
 * The states the redesign puts in another group by a rule of its own, not by a sentence: a pause and a put-off task
 * stand in For later, and what nobody is on stands in Needs you. Their sentence is plain already.
 */
const LATER_RULE: Record<string, string> = {
  deferred: "For later",
  "deferred, the session still works": "For later",
  "held by the user": "For later",
  "the plugin reads tickets for it": "Working",
  "PR: a branch rule blocks it": "Needs you",
  "PR: no review asked": "Needs you",
  "PR: closed without a merge": "Needs you",
};

test("each of the 76 states is said in one plain sentence, in the group it stands in", () => {
  assert.equal(TASK_STATES.length, 76);
  assert.deepEqual(
    Object.fromEntries(TASK_STATES.map((state) => [state.name, (({ group, mark, say }) => [group, mark, say])(saidOf(state))])),
    SAID,
  );
  for (const name of Object.keys(LATER_RULE)) assert.ok(SAID[name], `${name} is no state`);
});

test("no sentence names the machine, and each fits its row", () => {
  for (const state of TASK_STATES) {
    const { say, fact } = saidOf(state);
    // What the chief gave as its reason stands in its own words.
    const ours = state.task?.hold ? say.replace(state.task.hold.why, "") : say;
    assert.doesNotMatch(ours, /\b(Landing|PR|slot|plugin|session|Send Claude on|Go or no)\b/, state.name);
    assert.ok(say.length > 0 && fact.length > 0, state.name);
  }
});

test("a session that rests outside the chief's care says that Claude stopped, and where", () => {
  const alone = (name: string) => rowSaid(rowFor(TASK_STATES.find((state) => state.name === name)!)).say;
  assert.equal(alone("the next step is in doing, the session rests"), "Claude stopped at step 1 of 1");
  assert.equal(alone("the next step is to start"), "Claude stopped before step 1 of 1");
  assert.equal(alone("every step done, no report"), "Claude stopped. Next: write the report");
  assert.equal(alone("PR: checks fail"), "Its checks fail on GitHub");
  assert.equal(alone("the check refused the report, the session rests"), "Claude stopped: its checks failed");
});

test("a report says what is not met first, then what nobody checked", () => {
  const state = TASK_STATES.find((each) => each.name === "ask: the report, lands on main")!;
  const with_ = (body: object) => saidOf({ ...state, task: { ...state.task!, built: { ...state.task!.built!, body: { ...state.task!.built!.body, ...body } } } }).say;
  const [line] = state.task!.built!.body.doneWhen;
  assert.equal(with_({ unverified: ["A phone"], doneWhen: [{ ...line!, met: false }] }), "Finished, 1 requirement not met");
  assert.equal(with_({ unverified: ["A phone", "Safari"] }), "Finished, 2 things not checked");
});

test("a command names the system it reaches, and a second command keeps its own", () => {
  const go = (id: string, name: string) => ({
    id, question: `Run ${id}`, options: [{ label: "Go", effect: "Runs." }, { label: "No", effect: "Not." }], reversible: false, status: "waiting", askedAt: 1, command: id,
    go: { target: { name, id: "db-1", read: "echo", at: 1 }, changes: "Adds a column.", takes: "a minute", wayBack: null, checks: [] },
  });
  const task = taskSchema.parse({ decisions: [go("a", "the staging database"), go("b", "production")] });
  const queue = queueOf([rowFor({ name: "", task, thread: { working: false, pending: false } })], CHIEF);
  assert.deepEqual(queue.map((each) => rowSaid(each).say), ["A command for the staging database", "A command for production"]);
});

test("a question asked with its short form says it on its row, and an older one says its own words", () => {
  const asked = (more: object) => ({ id: "q1", question: "Does the receipt print the count of bakes left when it is 0?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible: false, status: "waiting", askedAt: 1, ...more });
  const said = (more: object) => saidOf({ name: "", task: taskSchema.parse({ decisions: [asked(more)] }), thread: { working: false, pending: false } }).say;
  assert.equal(said({ short: "What shows at 0 bakes left?", plain: "What does the receipt show once no bake is left?" }), "What shows at 0 bakes left?");
  assert.equal(said({ plain: "What does the receipt show once no bake is left?" }), "What does the receipt show once no bake is left?");
  assert.equal(said({}), "Does the receipt print the count of bakes left when it is 0?");
  // The interview names each question in a few words already.
  const branch = { id: "who", title: "Who exports", plain: "Who exports the price list?", question: "Who exports?", take: "Staff.", state: "open", at: 1 };
  assert.equal(saidOf({ name: "", task: taskSchema.parse({ interview: { ask: "Export", branches: [branch], changedAt: 1 } }), thread: { working: false, pending: false } }).say, "Who exports");
});
