// Every state a task can stand in, one record each: the states of the redesign's table ("Whose turn a task is") and a brainstorm's,
// under the names the table gives them. A test that reads each of them holds a surface to the whole shape of a task.
import { taskSchema, type Rest, type Task } from "../../model/index.js";
import type { ThreadState } from "../../read/move.js";
import { withoutTypedWaits } from "../../read/typedwait.js";
import { TurnHold, type TurnFacts } from "../../read/turn.js";
import { BRIEF, DRAWN, GROUNDING } from "./host.js";
import { threadsOf } from "./threads.js";

/** The moment the states are read at. */
export const NOW = 100 * 3600_000;
/** The time a step waits for. */
export const UNTIL = NOW + 5 * 3600_000;
const H = 3600_000;
const q = (id: string, command: string | null = null) => ({ id, question: `Which rate holds on a refund?`, options: [{ label: "Yes", effect: "It goes." }, { label: "No", effect: "It stays." }], reversible: true, status: "waiting", askedAt: 1, command });
const PLAN = { intent: "The shop exports its entries.", context: [{ text: "No export exists." }], approach: [{ text: "Add an export." }], steps: [{ title: "Build the export", owner: "claude" }], ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop only." } };
const BUILT = { ...DRAWN, drafts: [], outcome: "It exports.", approach: ["The page reads the prices."], changes: [{ text: "An export." }], tryIt: ["Export a month."], visible: false, doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl", output: "coffee 2.00" }] }], reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }] };
const ANSWER = { answer: "Both apps sign in by email code.", findings: [{ text: "iOS signs in by code.", source: "Login.swift:4" }], read: ["The login code."] };
const PULL = { repo: "shop", number: 12, url: "https://github.com/me/shop/pull/12", state: "open" };
const agreed = { ask: "Add an export", branches: [], changedAt: 2, understanding: { purpose: "Export as CSV.", done: ["A CSV downloads."] }, statedAt: 3, agreed: { quote: "yes", at: 4 } };
const plan = (status: string, extra = {}) => ({ kind: "plan", version: 1, status, body: PLAN, ...extra });
const built = (status: string, extra = {}) => ({ kind: "built", version: 1, status, body: BUILT, ...extra });
const step = (extra = {}) => ({ title: "Build the export", owner: "claude", state: "todo", ...extra });
const base = { grounding: { ...GROUNDING, at: 1 }, brief: { ...BRIEF, version: 1, at: 1 }, interview: agreed };
const round = (fields = {}) => ({ title: "What could bring people back?", scenes: [{ name: "The warm tray", moment: "Tuesday, 16:40.", picture: "/tmp/tray.png", possible: "Warm bread.", couldFail: "Two messages a day." }], shownAt: 2, ...fields });
const DRAFTED = { purpose: "Bread is warm.", lines: [{ state: "wanted", text: "Warm bread", scene: "The warm tray", quote: null }] };
/** A task whose intent a brainstorm finds, by the rounds shown so far. */
const drawing = (...rounds: object[]) => ({ ...base, interview: { ask: "Show me what is possible", changedAt: 2, brainstorm: { rounds } } });
const REACTED = round({ reactedAt: 3, words: "The tray." });
const PULLS = { kind: "pulls", version: 1, status: "waiting", body: { pulls: [{ repo: "shop", title: "feat: export", why: "x", changes: ["x"], ...DRAWN, risk: { reversible: true, undo: "x", reach: "x" } }] } };
const doneBuild = { ...base, plan: plan("approved"), steps: [step({ state: "done", proof: "ok" })], buildStarted: 1 };
const acceptedPR = { ...doneBuild, built: built("approved"), landing: "pull-request" };
const openPR = (fields: object) => ({ ...acceptedPR, pulls: { ...PULLS, status: "approved" }, opened: [{ ...PULL, ...fields }], landTrail: [{ stage: "pr-checks", at: NOW - 26 * H }] });
const main = { ...doneBuild, built: built("approved"), landing: "main" };
const rest = { working: false, pending: false };
const work = { working: true, pending: false };

/** A Go the user pressed whose command runs in the terminal, and what its terminal asks. */
const running = (goAsks: object | null = null) => ({ ...q("go", "gallery update"), status: "answered", choice: 0, answeredAt: NOW - 40_000, terminal: "term_1", goEnd: null, goAsks, go: { target: { name: "the gallery", id: "gallery-1", read: "cat gallery.json", at: 1 }, changes: "It draws each picture again.", takes: "about a minute", wayBack: null, checks: [] } });
const doing = { ...doneBuild, steps: [step({ state: "doing" })] };
/** A step in hand whose session, or the chief, said why it rests. */
const resting = (on: Rest["on"], needs: string, why: string) => ({ ...doing, rest: { on, needs, why, by: "session", at: NOW - 2 * H, move: "Go on with step 1" } });
/** What bb says holds the session's turn. */
const held = (hold: TurnHold, more: Partial<TurnFacts> = {}): ThreadState => ({ ...rest, turn: { hold, reason: null, until: null, since: NOW - 60_000, ...more } });

/** A state: its name, its task's record (null for a thread with none), and what bb says of its thread. */
export interface TaskState {
  name: string;
  task: Task | undefined;
  thread: ThreadState;
}

const CASES: [string, object | null, ThreadState][] = [
  ["thread closed, never landed", { ...base }, { ...rest, archived: true }],
  ["thread closed, landed", { ...main, land: { state: "landed", tries: 1, detail: null, at: 1, commits: [{ repo: "shop", commit: "abcdef123" }] } }, { ...rest, archived: true }],
  ["deferred, the session still works", { ...doneBuild, hold: { how: "deferred", by: "user", why: "later", at: NOW - 48 * H } }, work],
  ["deferred", { ...doneBuild, hold: { how: "deferred", by: "user", why: "later", at: NOW - 48 * H } }, rest],
  ["saved for later, never begun", { hold: { how: "deferred", by: "chief", why: "later", at: NOW - 48 * H, quote: "Later", saved: true } }, rest],
  ["a card of bb's own waits in the chat", { ...doneBuild }, { ...rest, pending: true }],
  ["the thread starts, no record yet", null, { ...rest, starting: true }],
  ["a thread with no task, at work", null, work],
  ["a thread with no task, at rest", null, rest],
  ["bb could not set up the workspace", { ...base, setupFailed: { reason: "git worktree add failed", at: NOW - 3 * H } }, rest],
  ["ask: one question", { ...doneBuild, decisions: [q("a")] }, rest],
  ["ask: two questions", { ...doneBuild, decisions: [q("a"), q("b")] }, rest],
  ["ask: a command", { ...doneBuild, decisions: [q("a", "npm run migrate")] }, rest],
  ["ask: an interview question", { ...base, interview: { ask: "x", branches: [{ id: "b1", question: "Which plants get a reminder?", whose: "user", state: "open", at: 2, take: "All of them", why: "x", options: [], after: [] }], changedAt: 2 } }, rest],
  ["ask: the intent written back", { ...base, interview: { ...agreed, agreed: null, branches: [{ id: "b1", question: "Which plants get a reminder?", whose: "user", state: "answered", answer: "All", answeredBy: "user", at: 1, settledAt: 2, take: "All of them", why: "x", options: [], after: [] }] } }, rest],
  ["the intent written back, the session works", { ...base, interview: { ...agreed, agreed: null, branches: [{ id: "b1", question: "Which plants get a reminder?", whose: "user", state: "answered", answer: "All", answeredBy: "user", at: 1, settledAt: 2, take: "All of them", why: "x", options: [], after: [] }] } }, work],
  ["brainstorm: round one is drawn", { ...base, interview: null, asked: { quote: "Show me what is possible", ask: "Show me what is possible", brainstorm: true } }, work],
  ["brainstorm: the session rests before round one", { ...base, interview: null, asked: { quote: "Show me what is possible", ask: "Show me what is possible", brainstorm: true } }, rest],
  ["ask: a round of a brainstorm", drawing(round()), rest],
  ["a round of a brainstorm waits, the session works", drawing(round()), work],
  ["brainstorm: the next round is drawn", drawing(REACTED), work],
  ["brainstorm: the session rests before the next round", drawing(REACTED), rest],
  ["ask: the draft of a brainstorm, alone", drawing(REACTED, round({ title: "Is this what you want?", scenes: [], shownAt: 4, draft: DRAFTED })), rest],
  ["ask: the plan", { ...base, plan: plan("waiting") }, rest],
  ["ask: the report, lands by pull request", { ...doneBuild, landing: "pull-request", built: built("waiting") }, rest],
  ["ask: the report, lands on main", { ...doneBuild, landing: "main", built: built("waiting") }, rest],
  ["a report waits, the session works", { ...doneBuild, landing: "main", built: built("waiting") }, work],
  ["ask: an answer", { ...base, kind: "answer", steps: [step({ state: "done" })], answer: { kind: "answer", version: 1, status: "waiting", body: ANSWER } }, rest],
  ["ask: one pull request draft", { ...acceptedPR, pulls: PULLS }, rest],
  ["ask: a reply to post", { ...openPR({ review: "waiting" }), replies: { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: [{ thread: "t1", where: "a.ts:1", comment: "x", reply: "Done." }] } } }, rest],
  ["ask: a merge", openPR({ review: "approved", checks: "passing" }), rest],
  ["held by the user", { ...doneBuild, steps: [step({ state: "doing" })], hold: { how: "paused", by: "user", why: "later", at: NOW - 5 * H } }, rest],
  ["held by the chief", { ...doneBuild, steps: [step({ state: "doing" })], hold: { how: "paused", by: "chief", why: "frees the slot", at: NOW - 5 * H, resumes: "chief" } }, rest],
  ["mechanic task, not finished", { kind: "mechanic" }, rest],
  ["mechanic task, stopped short", { kind: "mechanic", finished: { report: "Two of three done.", at: 1, left: ["The third one"] } }, rest],
  ["mechanic task, finished", { kind: "mechanic", finished: { report: "Renamed.", at: 1 } }, rest],
  ["the check of a report runs", { ...doneBuild, checking: { body: BUILT, at: NOW - 0.2 * H } }, rest],
  ["the check refused the report, the session rests", { ...doneBuild, checking: { body: BUILT, at: NOW - 1 * H, state: "refused", endedAt: NOW, outcome: "refused" } }, rest],
  ["interview: the next question is prepared", { ...base, interview: { ask: "x", branches: [{ id: "b1", question: "Which plants get a reminder?", whose: "session", state: "open", at: 1, take: "All of them", why: "x", options: [], after: [] }], changedAt: 2 } }, work],
  ["interview: the session stopped", { ...base, interview: { ask: "x", branches: [{ id: "b1", question: "Which plants get a reminder?", whose: "session", state: "open", at: 1, take: "All of them", why: "x", options: [], after: [] }], changedAt: 2 } }, rest],
  ["the plan was withdrawn, the session works", { ...base, plan: plan("withdrawn") }, work],
  ["the plan was withdrawn, the session rests", { ...base, plan: plan("withdrawn") }, rest],
  ["the plan was sent back, the session works", { ...base, plan: plan("sent-back", { note: "Too wide" }) }, work],
  ["the plan was sent back, the session rests", { ...base, plan: plan("sent-back", { note: "Too wide" }) }, rest],
  ["the intent is found, no step yet, at rest", { ...base, interview: { ...agreed, asStated: true } }, rest],
  ["the intent is found, no step yet, at work", { ...base, interview: { ...agreed, asStated: true } }, work],
  ["on main: waits for Claude to rest", { ...main, landTrail: [{ stage: "rest", at: NOW - 0.1 * H }] }, work],
  ["on main: behind another task", { ...main, land: { state: "landing", tries: 1, detail: null, at: NOW - 0.5 * H, ahead: { threadId: "thr_x", title: "Staff calendar view" } }, landTrail: [{ stage: "turn", at: NOW - 0.5 * H }] }, rest],
  ["on main: the check runs", { ...main, land: { state: "landing", tries: 1, detail: null, at: NOW - 0.1 * H }, landTrail: [{ stage: "turn", at: NOW - 0.2 * H }, { stage: "check", at: NOW - 0.1 * H }] }, rest],
  ["on main: blocked, the session at work", { ...main, land: { state: "blocked", tries: 1, detail: "a conflict in cart.ts", at: NOW - 5 * H }, landTrail: [{ stage: "turn", at: NOW - 6 * H }, { stage: "rebase", at: NOW - 5 * H }] }, work],
  ["on main: blocked, the session rests", { ...main, land: { state: "blocked", tries: 1, detail: "a conflict in cart.ts", at: NOW - 5 * H }, landTrail: [{ stage: "turn", at: NOW - 6 * H }, { stage: "rebase", at: NOW - 5 * H }] }, rest],
  ["on main: stopped", { ...main, land: { state: "stopped", tries: 3, detail: "the check fails", at: NOW - 5 * H }, landTrail: [{ stage: "turn", at: NOW - 6 * H }, { stage: "check", at: NOW - 5.5 * H }] }, rest],
  ["on main: stopped, waits on a fix", { ...main, land: { state: "stopped", tries: 3, detail: "the check fails", at: NOW - 5 * H }, landTrail: [{ stage: "turn", at: NOW - 6 * H }], waits: [{ on: "thr_y", onName: "Leaf icons", until: "lands", reason: "x", since: NOW - 4 * H }] }, rest],
  ["on main: landed", { ...main, land: { state: "landed", tries: 1, detail: null, at: 1, commits: [{ repo: "shop", commit: "abcdef123" }] } }, rest],
  ["at work on step 1", { ...doneBuild, steps: [step({ state: "doing" })] }, work],
  ["a background command runs after the turn", { ...doneBuild, steps: [step({ state: "doing" })] }, { ...rest, background: true }],
  ["the run waits for a slot", { ...doneBuild, steps: [step({ state: "doing" })] }, { ...work, slotWait: { holder: "Staff calendar view", since: NOW - H } }],
  ["the session told the plugin what it waits on", { ...doneBuild, steps: [step({ state: "doing" })], waits: [{ on: "thr_y", onName: "Leaf icons", until: "lands", reason: "x", since: NOW - 4 * H }] }, rest],
  ["the plugin reads tickets for it", { ...doneBuild, steps: [step({ state: "doing" })], reads: { keys: ["SHOP-1"], since: NOW - H } }, rest],
  ["PR: the plugin pushes", openPR({ review: "waiting", push: { from: "a", to: "b", forced: false } }), rest],
  ["PR: checks fail", openPR({ review: "waiting", checks: "failing", failedRun: "abc\nrun-1" }), rest],
  ["PR: conflict", openPR({ review: "waiting", checks: "passing", conflict: true }), rest],
  ["PR: a review comment", openPR({ review: "waiting", checks: "passing", comments: threadsOf(1) }), rest],
  ["PR: changes asked", openPR({ review: "changes", checks: "passing", changesAsked: true }), rest],
  ["PR: failed checks wait on someone outside", openPR({ review: "waiting", checks: "failing", failedRun: "abc\nrun-1", outside: { who: "the DevOps team", evidence: "x", run: "abc\nrun-1", at: NOW - 26 * H } }), rest],
  ["PR: a branch rule blocks it", openPR({ review: "approved", checks: "passing", blocked: true }), rest],
  ["PR: checks run", openPR({ review: "waiting", checks: "running" }), rest],
  ["PR: the review waits", { ...openPR({ review: "waiting", checks: "passing" }), landTrail: [{ stage: "review", at: NOW - 60 * H }] }, rest],
  ["PR: no review asked", { ...openPR({ review: "none", checks: "passing" }), landTrail: [{ stage: "merge", at: NOW - 60 * H }] }, rest],
  ["PR: closed without a merge", openPR({ state: "closed", review: "waiting" }), rest],
  ["PR: merged", { ...openPR({ state: "merged" }), mergeHandled: true }, rest],
  ["a tier above light with no plan in force", { ...base, tier: { level: "heavy", why: "x" }, steps: [step()] }, rest],
  ["a stored step waited on your word", withoutTypedWaits(taskSchema.parse({ ...doneBuild, steps: [step({ state: "waiting", note: "your yes", onUser: true })] })), rest],
  ["the next step waits on someone, linked", { ...doneBuild, steps: [step({ state: "waiting", note: "Leaf icons", waitsOn: "thr_y", waitsOnName: "Leaf icons", since: NOW - 26 * H })] }, rest],
  ["the next step waits on someone, no link", { ...doneBuild, steps: [step({ state: "waiting", note: "the design team", since: NOW - 26 * H })] }, rest],
  ["the next step waits for a time", { ...doneBuild, steps: [step({ state: "waiting", note: "tonight's run", since: NOW - 4 * H })], waits: [{ until: "time", at: UNTIL, holds: step().title, reason: "read the night's run", since: NOW - 4 * H }] }, rest],
  ["the next step is yours", { ...doneBuild, steps: [step({ owner: "you" })] }, rest],
  ["the next step is in doing, the session rests", { ...doneBuild, steps: [step({ state: "doing" })] }, rest],
  ["the next step is to start", { ...doneBuild, steps: [step()] }, rest],
  ["the answer is agreed", { ...base, kind: "answer", steps: [step({ state: "done" })], answer: { kind: "answer", version: 1, status: "approved", body: ANSWER } }, rest],
  ["the answer is not written", { ...base, kind: "answer", steps: [step({ state: "done" })] }, rest],
  ["the report was sent back, at rest", { ...doneBuild, landing: "main", built: built("sent-back", { note: "Not yet" }) }, rest],
  ["every step done, no report", { ...doneBuild }, rest],
  ["accepted, no repo changed", { ...acceptedPR, built: built("approved", { ahead: [] }) }, rest],
  ["accepted, no way to land named", { ...doneBuild, built: built("approved") }, rest],
  ["accepted, no draft yet", { ...acceptedPR }, rest],
];

/** The states a fact beside the stages gives: the command of a Go in its terminal, and what holds the session's turn. */
const FACTS: [string, object | null, ThreadState][] = [
  ["a command runs in the terminal", { ...doing, decisions: [running()] }, rest],
  ["a command runs, the session works beside it", { ...doing, decisions: [running()] }, work],
  ["a command runs, a question waits", { ...doing, decisions: [running(), q("a")] }, rest],
  ["a command runs, a wait written by hand names it", { ...doneBuild, steps: [step({ state: "waiting", note: "two exit codes" })], decisions: [running()] }, rest],
  ["a command runs, the task is paused", { ...doing, hold: { how: "paused", by: "user", why: "later", at: NOW - 5 * H }, decisions: [running()] }, rest],
  ["the terminal asks for a password", { ...doing, decisions: [running({ text: "Password:", at: NOW - 20_000 })] }, rest],
  ["the terminal asks, a question waits", { ...doing, decisions: [running({ text: "Password:", at: NOW - 20_000 }), q("a")] }, rest],
  ["a command ended, the session rests", { ...doing, decisions: [{ ...running(), goEnd: 0 }] }, rest],
  ["the session came to rest a moment ago", doing, { ...rest, settling: true }],
  ["helper agents work after the turn", doing, { ...rest, background: true, helpers: 2 }],
  ["the session stopped on an error", doing, held(TurnHold.failed)],
  ["the session stopped on an error, a question waits", { ...doing, decisions: [q("a")] }, held(TurnHold.failed)],
  ["a limit of Claude's is reached", doing, held(TurnHold.retries, { reason: "Rate limited", until: NOW + H })],
  ["Claude's service failed, bb tries again", doing, held(TurnHold.retries, { reason: "Provider overloaded" })],
  ["the laptop's sleep cut the turn", doing, held(TurnHold.asleep)],
  ["a message waits for a place among the sessions", doing, held(TurnHold.queued, { reason: "3 of 3 threads run" })],
  ["a message is about to start a turn", doing, held(TurnHold.queued)],
  ["a message did not reach the session", doing, held(TurnHold.undelivered)],
  ["the session stops", doing, held(TurnHold.stopping)],
  ["bb makes the task's folder", doing, { ...held(TurnHold.setsUp), working: true }],
  ["the task's machine does not answer", doing, { ...held(TurnHold.host), working: true }],
  ["it rests on the user's reaction", resting("user", "Your reaction to round two", "Round two is on the page."), rest],
  ["it rests on the user, a moment after its turn", resting("user", "Your reaction to round two", "Round two is on the page."), { ...rest, settling: true }],
  ["it rests on the chief's word", resting("chief", "A steer on the scope", "The export could hold the prices too."), rest],
  ["a mechanic task rests on the user", { ...resting("user", "Your reaction to the drawing", "It is in the chat."), kind: "mechanic", steps: [], rest: { ...resting("user", "Your reaction to the drawing", "It is in the chat.").rest, move: "Send Claude on to finish the ask" } }, rest],
  ["a mechanic task stopped on an error", { kind: "mechanic" }, held(TurnHold.failed)],
  ["it rests on someone no link ends", resting("other", "The supplier's answer", "They hold the key."), rest],
  ["it said why it rests, and works again", resting("user", "Your reaction to round two", "Round two is on the page."), work],
  ["a thread with no task stopped on an error", null, held(TurnHold.failed)],
];

const states = (cases: typeof CASES): readonly TaskState[] => cases.map(([name, record, thread]) => ({ name, task: record ? taskSchema.parse(record) : undefined, thread }));
export const TASK_STATES = states(CASES);
export const FACT_STATES = states(FACTS);
