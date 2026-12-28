// What a task's row says, state by state: the redesign's 77 states and one saved for later, through the plugin's own reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { taskSchema, type ChiefState } from "../model/index.js";
import { claudeDoes, freeToMerge, goesOnSaid, moveOf, Nobody, sentKeyOf, stageInHand, waitedSaid, type MoveGroup } from "../read/move.js";
import { byTask, queueOf, takenBy, type QueueRow } from "../read/queue.js";
import { isStop, rowSaid, TakenBy, type RowSaid } from "../read/row.js";
import { MoveFact } from "../read/move.js";
import { HOLD_OF_QUEUE, HOLD_OF_STATUS, TurnHold, turnOf } from "../read/turn.js";
import { partsOf } from "../read/parts.js";
import { clockOf } from "../read/time.js";
import { FACT_STATES, NOW, TASK_STATES, type TaskState, UNTIL } from "./support/states.js";
import { comingSaid } from "../read/time.js";

const CHIEF: ChiefState = { threadId: "thr_chief", brought: [], asks: [], carry: [], sent: {}, handed: {}, automatic: false, crunch: [] };
const rowFor = ({ task, thread }: TaskState): QueueRow & { turn: TaskState["thread"]["turn"] } => ({
  thread: { id: "thr_t", parentThreadId: "thr_chief", hasPendingInteraction: thread.pending, status: thread.working ? "active" : "idle" },
  task: task && { ...task, work: false },
  move: moveOf(task, thread),
  turn: thread.turn,
});
/** The row as the sidebar reads it: what the plugin sends on by itself is said as going on. */
function saidOf(state: TaskState): RowSaid & { group: MoveGroup } {
  const row = rowFor(state);
  const by = takenBy(row, CHIEF);
  const [queued] = byTask(queueOf([row], CHIEF));
  return { ...rowSaid(queued ?? row, by), group: by ? "working" : row.move.group };
}

test("a row whose taker was not told yet waits for it, by name", () => {
  const row = rowFor(TASK_STATES.find((each) => each.name === "ask: the plan")!);
  const said = (by: TakenBy) => { const { mark, say, fact } = rowSaid(row, by); return [mark, say, fact]; };
  assert.deepEqual(said(TakenBy.waits), ["wait", "Waits for the chief", "for the chief"]);
  assert.deepEqual(said(TakenBy.lead), ["work", "The lead decides it", "lead has it"]);
  assert.deepEqual(said(TakenBy.leadWaits), ["wait", "Waits for the lead", "for the lead"]);
});

test("a row says a question without its marks, and keeps a file's pattern", () => {
  const state = TASK_STATES.find((each) => each.name === "ask: one question")!;
  const asked = state.task!.decisions.map((each) => ({ ...each, short: null, plain: null, question: "Does `purge` drop **each** ticket in src/**?" }));
  assert.equal(saidOf({ ...state, task: { ...state.task!, decisions: asked } }).say, "Does purge drop each ticket in src/**?");
});

/** A state's group, its mark and its sentence. The group is the one the task stands in today. */
type Line = [MoveGroup, RowSaid["mark"], string];
const SAID: Record<string, Line> = {
  "thread closed, never landed": ["resting", "past", "Ended by you"],
  "thread closed, landed": ["resting", "past", "Merged"],
  "deferred, the session still works": ["working", "work", "Put off by you, Claude is stopping"],
  deferred: ["waiting", "aside", "Put off by you"],
  "saved for later, never begun": ["waiting", "aside", "Not started yet"],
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
  "the intent written back, the session works": ["working", "work", "Works on the answers"],
  "brainstorm: round one is drawn": ["working", "work", "Draws possibilities for you"],
  "brainstorm: the session rests before round one": ["working", "work", "Goes on by itself"],
  "ask: a round of a brainstorm": ["needs-you", "you", "1 scene to look at"],
  "a round of a brainstorm waits, the session works": ["working", "work", "Works on round 1"],
  "brainstorm: the next round is drawn": ["working", "work", "Draws round 2 from what you said"],
  "brainstorm: the session rests before the next round": ["working", "work", "Goes on by itself"],
  "ask: the draft of a brainstorm, alone": ["needs-you", "you", "Is this what you want?"],
  "ask: the plan": ["needs-you", "you", "Plan ready"],
  "ask: the report, lands by pull request": ["needs-you", "you", "Finished, all checked"],
  "ask: the report, lands on main": ["needs-you", "you", "Finished, all checked"],
  "a report waits, the session works": ["working", "work", "Works on the report"],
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
  "the plan was sent back, the session works": ["working", "work", "Changes the plan as asked"],
  "the plan was sent back, the session rests": ["working", "work", "Goes on by itself"],
  "the intent is found, no step yet, at rest": ["working", "work", "Goes on by itself"],
  "the intent is found, no step yet, at work": ["working", "work", "Plans the change"],
  "on main: waits for Claude to rest": ["working", "work", "Merges once Claude is done"],
  "on main: behind another task": ["waiting", "wait", "Its turn, after Staff calendar view"],
  "on main: the check runs": ["working", "work", "Last check before main"],
  "on main: blocked, the session at work": ["working", "work", "Not on main yet: fixing it"],
  "on main: blocked, the session rests": ["working", "work", "Not on main yet: tries again"],
  "on main: stopped": ["needs-you", "stop", "Not merged: the check fails"],
  "on main: stopped, waits on a fix": ["waiting", "wait", "For Leaf icons, then it merges"],
  "on main: landed": ["resting", "past", "Merged"],
  "at work on step 1": ["working", "work", "Step 1 of 1"],
  "a background command runs after the turn": ["working", "work", "Step 1 of 1: a command runs"],
  "the run waits for a slot": ["waiting", "wait", "Its turn to test, after Staff…"],
  "the session told the plugin what it waits on": ["waiting", "wait", "For Leaf icons"],
  "the plugin reads tickets for it": ["waiting", "work", "Reads the tickets"],
  "PR: the plugin pushes": ["working", "work", "Pushes the fix"],
  "PR: checks fail": ["working", "work", "Fixing its failed checks"],
  "PR: conflict": ["working", "work", "Brings it up to date with main"],
  "PR: a review comment": ["working", "work", "1 comment: writes a reply"],
  "PR: changes asked": ["working", "work", "Changes asked: works on them"],
  "PR: failed checks wait on someone outside": ["waiting", "wait", "The DevOps team: failed checks"],
  "PR: a branch rule blocks it": ["needs-you", "you", "GitHub blocks the merge"],
  "PR: checks run": ["needs-you", "you", "GitHub's checks run past a day"],
  "PR: the review waits": ["waiting", "wait", "The review"],
  "PR: no review asked": ["needs-you", "you", "Who reviews it?"],
  "PR: closed without a merge": ["needs-you", "stop", "Closed, not merged"],
  "PR: merged": ["resting", "past", "Merged"],
  "a tier above light with no plan in force": ["working", "work", "Goes on by itself"],
  "a stored step waited on your word": ["needs-you", "you", "Your yes: go on?"],
  "the next step waits on someone, linked": ["waiting", "wait", "For Leaf icons"],
  "the next step waits on someone, no link": ["needs-you", "you", "The design team: did it come?"],
  "the next step waits for a time": ["waiting", "wait", `Until ${comingSaid(UNTIL)}`],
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
 * stand in For later. Their sentence is plain already.
 */
const LATER_RULE: Record<string, string> = {
  deferred: "For later",
  "deferred, the session still works": "For later",
  "the plugin reads tickets for it": "Working",
};

test("each of the 86 states is said in one plain sentence, in the group it stands in", () => {
  assert.equal(TASK_STATES.length, 86);
  assert.deepEqual(
    Object.fromEntries(TASK_STATES.map((state) => [state.name, (({ group, mark, say }) => [group, mark, say])(saidOf(state))])),
    SAID,
  );
  for (const name of Object.keys(LATER_RULE)) assert.ok(SAID[name], `${name} is no state`);
});

const FACT_SAID: Record<string, Line> = {
  "a command runs in the terminal": ["working", "work", "The command for the gallery runs"],
  "a command runs, the session works beside it": ["working", "work", "Step 1 of 1"],
  "a command runs, a question waits": ["needs-you", "you", "Which rate holds on a refund?"],
  "a command runs, a wait written by hand names it": ["working", "work", "The command for the gallery runs"],
  "a command runs, the task is paused": ["working", "work", "The command for the gallery runs"],
  "the terminal asks for a password": ["needs-you", "you", "The terminal asks: Password:"],
  "the terminal asks, a question waits": ["needs-you", "you", "The terminal asks: Password:"],
  "a command ended, the session rests": ["working", "work", "Goes on by itself"],
  "the session came to rest a moment ago": ["working", "work", "Goes on by itself"],
  "helper agents work after the turn": ["working", "work", "Step 1 of 1: 2 helpers at work"],
  "the session stopped on an error": ["needs-you", "stop", "Stopped on an error"],
  "the session stopped on an error, a question waits": ["needs-you", "you", "Which rate holds on a refund?"],
  "a limit of Claude's is reached": ["waiting", "wait", `At Claude's limit, goes on at ${clockOf(NOW + 3600_000)}`],
  "Claude's service failed, bb tries again": ["waiting", "wait", "Tries again, after an error"],
  "the laptop's sleep cut the turn": ["waiting", "wait", "The laptop slept, goes on once it is awake"],
  "a message waits for a place among the sessions": ["waiting", "wait", "For another task to end its turn"],
  "a message is about to start a turn": ["working", "work", "Starts its next turn"],
  "a message did not reach the session": ["needs-you", "stop", "A message did not reach Claude"],
  "the session stops": ["working", "work", "Claude is stopping"],
  "bb makes the task's folder": ["working", "work", "Makes the folder it works in"],
  "the task's machine does not answer": ["waiting", "wait", "For its machine to answer"],
  "it rests on the user's reaction": ["needs-you", "you", "Your reaction to round two"],
  "it rests on the user, a moment after its turn": ["needs-you", "you", "Your reaction to round two"],
  "it rests on the chief's word": ["waiting", "wait", "The chief: a steer on the scope"],
  "a mechanic task rests on the user": ["needs-you", "you", "Your reaction to the drawing"],
  "a mechanic task stopped on an error": ["needs-you", "stop", "Stopped on an error"],
  "it rests on someone no link ends": ["needs-you", "you", "The supplier's answer: did it come?"],
  "it said why it rests, and works again": ["working", "work", "Step 1 of 1"],
  "a thread with no task stopped on an error": ["resting", "stop", "Stopped on an error"],
};

test("a command in the terminal and what holds a session's turn are said as they are, and none reads as Claude at rest", () => {
  assert.deepEqual(Object.fromEntries(FACT_STATES.map((state) => [state.name, (({ group, mark, say }) => [group, mark, say])(saidOf(state))])), FACT_SAID);
  // A rest with no reason has a test of its own, below. Each other fact a move can be read from has a state here, so a new one fails until its row is written.
  const facts = new Set(FACT_STATES.map((state) => moveOf(state.task, state.thread).fact));
  assert.deepEqual(Object.values(MoveFact).filter((fact) => fact !== MoveFact.quiet && fact !== MoveFact.unsaid && !facts.has(fact)), []);
});

test("while a command runs or its terminal asks, nothing offers to send Claude on, and the stage in hand says so", () => {
  for (const state of FACT_STATES.filter(({ task }) => task?.decisions.some((each) => each.terminal && each.goEnd === null))) {
    const move = moveOf(state.task, state.thread);
    assert.equal(move.action, null, state.name);
    if (!move.fact) continue;
    const [placed, ...more] = partsOf(state.task!, state.thread, NOW).filter((part) => part.holdsFact);
    assert.deepEqual([placed?.say, more.length], [saidOf(state).say, 0], state.name);
  }
});

/** The values of an enum in bb's own types, by the name bb gives it. */
function bbValues(name: string): string[] {
  const types = readFileSync(new URL("../node_modules/@get-bb/plugin-sdk/bundled-types/bb-plugin-sdk-app.d.ts", import.meta.url), "utf8");
  const body = new RegExp(`${name}: z\\$?1?\\.ZodEnum<\\{([^}]*)\\}>`).exec(types)?.[1];
  assert.ok(body, `bb's types hold no ${name}`);
  return [...body.matchAll(/"?([\w-]+)"?:/g)].map((found) => found[1]!).sort();
}
test("every status and queue bb can give a thread has its meaning here", () => {
  assert.deepEqual(Object.keys(HOLD_OF_STATUS).sort(), bbValues("displayStatus"));
  assert.deepEqual(Object.keys(HOLD_OF_QUEUE).sort(), bbValues("queuedWork"));
});

test("a failed turn is Claude's again once bb queues its retry, and a queue behind a running turn holds nothing", () => {
  const retry = { threadId: "t", kind: "retry" as const, reason: "Rate limited", until: 5 };
  assert.equal(turnOf({ status: "error", queuedWork: "none" })?.hold, TurnHold.failed);
  assert.equal(turnOf({ status: "error", queuedWork: "waiting" })?.hold, TurnHold.retries);
  assert.deepEqual(turnOf({ status: "error", queuedWork: "waiting" }, retry), { hold: TurnHold.retries, reason: "Rate limited", until: 5, since: null });
  assert.equal(turnOf({ status: "error", queuedWork: "none" }, { ...retry, kind: "asleep" })?.hold, TurnHold.asleep);
  assert.equal(turnOf({ status: "active", queuedWork: "waiting" }), null);
  assert.equal(turnOf({ status: "idle", queuedWork: "none" }), null);
});

test("a mechanic task that holds no step yet names its ask, at rest too, and never a ticket read for its intent", () => {
  const { task } = TASK_STATES.find((each) => each.name === "mechanic task, not finished")!;
  assert.equal(claudeDoes(task!, stageInHand(task, false)), "Claude does what you asked");
});

test("no sentence names the machine, and each fits its row", () => {
  for (const state of [...TASK_STATES, ...FACT_STATES]) {
    const { say, fact } = saidOf(state);
    // What the chief gave as its reason stands in its own words.
    const ours = state.task?.hold ? say.replace(state.task.hold.why, "") : say;
    assert.doesNotMatch(ours, /\b(Landing|PR|slot|plugin|session|Send Claude on|Go or no)\b/, state.name);
    assert.ok(say.length > 0 && fact.length > 0, state.name);
  }
});

/** The moves that only send Claude on: every state whose move the plugin takes by itself. */
const SENT_ON_STATES = TASK_STATES.filter((state) => takenBy(rowFor(state), CHIEF) === "plugin");

test("the plugin sends on every task that rests with work left, whoever started it, and asks nothing of the user", () => {
  assert.equal(SENT_ON_STATES.length, 19);
  for (const state of SENT_ON_STATES) {
    const own = { ...rowFor(state), thread: { ...rowFor(state).thread, parentThreadId: null } };
    for (const chief of [CHIEF, { ...CHIEF, automatic: true }, null]) assert.deepEqual([takenBy(own, chief), queueOf([own], chief)], ["plugin", []], state.name);
    // The task's own page says the same, on the stage in hand.
    const move = moveOf(state.task, { ...state.thread, sent: null });
    assert.deepEqual([move.group, move.action], ["working", null], state.name);
    assert.ok(partsOf(state.task!, { ...state.thread, sent: null }, NOW).some((part) => part.mark === "work"), state.name);
  }
});

test("a session that rests again where it was sent on, with no reason given, needs the user, says where, and is no failure", () => {
  const stopped = (state: TaskState) => {
    const row = rowFor(state);
    const own = { ...row, thread: { ...row.thread, parentThreadId: null } };
    const chief = { ...CHIEF, sent: { thr_t: sentKeyOf(row.move) } };
    const [queued] = queueOf([own], chief);
    assert.ok(queued, state.name);
    assert.deepEqual([rowSaid(queued).mark, isStop(queued.task, queued.move), queued.move.fact], ["you", false, MoveFact.unsaid], state.name);
    const thread = { ...state.thread, sent: sentKeyOf(row.move) };
    assert.equal(moveOf(state.task, thread).fact, MoveFact.unsaid, state.name);
    assert.ok(partsOf(state.task!, thread, NOW).some((part) => part.mark === "you"), state.name);
    return rowSaid(queued).say;
  };
  for (const state of SENT_ON_STATES) assert.match(stopped(state), /Claude rests$|^Rests/, state.name);
  const named = (name: string) => stopped(TASK_STATES.find((state) => state.name === name)!);
  assert.equal(named("the next step is in doing, the session rests"), "Rests on step 1, no reason given");
  assert.equal(named("every step done, no report"), "Rests, no reason given");
  assert.equal(named("PR: checks fail"), "Its checks fail on GitHub, Claude rests");
  assert.equal(named("the check refused the report, the session rests"), "Its checks failed, Claude rests");
});

test("what nobody is on needs the user: each of the six calm cases has its row there, and the stage that holds it says so", () => {
  const state = (name: string) => TASK_STATES.find((each) => each.name === name)!;
  const finished = state("ask: the report, lands on main");
  const cases: Record<string, TaskState> = {
    "no-link": state("the next step waits on someone, no link"),
    unasked: state("PR: no review asked"),
    blocked: state("PR: a branch rule blocks it"),
    checks: state("PR: checks run"),
    "closed-pull": state("PR: closed without a merge"),
    "closed-thread": { ...finished, thread: { ...finished.thread, archived: true } },
  };
  assert.deepEqual(Object.keys(cases).sort(), Object.values(Nobody).sort());
  for (const [nobody, { name, task, thread }] of Object.entries(cases)) {
    const row = rowFor({ name, task, thread });
    assert.deepEqual([row.move.group, row.move.nobody, queueOf([row], CHIEF).length], ["needs-you", nobody, 1], nobody);
    assert.ok(partsOf(task!, thread, NOW).some((part) => part.mark === "you" || part.mark === "stop"), nobody);
  }
  // Checks that began a moment ago are GitHub's, and so are those whose start nobody kept.
  const { task } = cases.checks!;
  for (const landTrail of [[{ stage: "checks" as const, at: Date.now() }], []]) assert.equal(moveOf({ ...task!, landTrail }, state("PR: checks run").thread).group, "waiting");
  // Work the user ended, set aside or landed asks nothing more once its thread is closed.
  const closed = cases["closed-thread"]!;
  for (const settled of [{ ended: 1 }, { hold: { by: "user", how: "paused", why: "", at: 1, resumes: "user", quote: null } }, { built: null }] as const)
    assert.equal(moveOf({ ...closed.task!, ...settled }, closed.thread).group, "resting");
});

test("the plugin sends on no task the user paused, stopped or put off", () => {
  for (const state of SENT_ON_STATES)
    for (const how of ["paused", "stopped", "deferred"] as const) {
      const move = moveOf({ ...state.task!, hold: { by: "user", how, why: "", at: 1, resumes: "user", quote: null } }, state.thread);
      assert.equal(move.action, null, `${how}: ${state.name}`);
    }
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

const stateOf = (name: string): TaskState => TASK_STATES.find((each) => each.name === name)!;

test("a merge that no ask names is the user's to take only once nothing is Claude's to do first", () => {
  const free = (name: string, more: object = {}) => { const { task, thread } = stateOf(name); return freeToMerge(task!, moveOf(task, { ...thread, ...more }))?.number; };
  assert.equal(free("PR: no review asked"), 12);
  // The row says that Claude rests with a comment to answer, or answers it: the page offers no merge over it.
  assert.equal(free("PR: a review comment"), undefined);
  const { task, thread } = stateOf("PR: a review comment");
  assert.equal(freeToMerge(task!, moveOf(task, { ...thread, sent: sentKeyOf(moveOf(task, thread)) })), undefined);
});

test("what follows a step is the next one, and after the last one what the task ends in", () => {
  const { task } = stateOf("the next step is to start");
  const step = task!.steps[0]!;
  assert.equal(goesOnSaid({ ...task!, steps: [step, { ...step, title: "Then this" }] }), "Claude does it, then goes on to the next.");
  assert.equal(goesOnSaid(task!), "Claude does it, then the finished work comes to you.");
  assert.equal(goesOnSaid({ ...task!, kind: "answer" }), "Claude does it, then the answer comes to you.");
  assert.equal(goesOnSaid(stateOf("held by the user").task!), "Claude takes it up where it stopped.");
});

test("a task set aside says how long ago, and one that waits how long it has", () => {
  assert.deepEqual([waitedSaid(true, "2 d"), waitedSaid(false, "4 h"), waitedSaid(true, null), waitedSaid(false, null)], ["Set aside 2 d ago", "Waits for 4 h", "Set aside", "Waits"]);
});

test("a task whose steps no plan in force covers is at its plan, not at its step", () => {
  const { task } = stateOf("a tier above light with no plan in force");
  assert.equal(claudeDoes(task!, stageInHand(task, false)), "Claude drafts the plan");
  const { task: covered } = stateOf("at work on step 1");
  assert.equal(claudeDoes(covered!, stageInHand(covered, false)), "Claude works on step 1");
});
