// Every state a task can stand in, one record each: the 76 states of the redesign's table ("Whose turn a task is"),
// under the names the table gives them. A test that reads each of them holds a surface to the whole shape of a task.
import { taskSchema, type Task } from "../../model/index.js";
import type { ThreadState } from "../../read/move.js";
import { BRIEF, DRAWN, GROUNDING } from "./host.js";
import { threadsOf } from "./threads.js";

/** The moment the states are read at. */
export const NOW = 100 * 3600_000;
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
const PULLS = { kind: "pulls", version: 1, status: "waiting", body: { pulls: [{ repo: "shop", title: "feat: export", why: "x", changes: ["x"], ...DRAWN, risk: { reversible: true, undo: "x", reach: "x" } }] } };
const doneBuild = { ...base, plan: plan("approved"), steps: [step({ state: "done", proof: "ok" })], buildStarted: 1 };
const acceptedPR = { ...doneBuild, built: built("approved"), landing: "pull-request" };
const openPR = (fields: object) => ({ ...acceptedPR, pulls: { ...PULLS, status: "approved" }, opened: [{ ...PULL, ...fields }], landTrail: [{ stage: "pr-checks", at: NOW - 26 * H }] });
const main = { ...doneBuild, built: built("approved"), landing: "main" };
const rest = { working: false, pending: false };
const work = { working: true, pending: false };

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
  ["ask: the plan", { ...base, plan: plan("waiting") }, rest],
  ["ask: the report, lands by pull request", { ...doneBuild, landing: "pull-request", built: built("waiting") }, rest],
  ["ask: the report, lands on main", { ...doneBuild, landing: "main", built: built("waiting") }, rest],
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
  ["the next step waits on your word", { ...doneBuild, steps: [step({ state: "waiting", note: "your yes", onUser: true })] }, rest],
  ["the next step waits on someone, linked", { ...doneBuild, steps: [step({ state: "waiting", note: "Leaf icons", waitsOn: "thr_y", waitsOnName: "Leaf icons", since: NOW - 26 * H })] }, rest],
  ["the next step waits on someone, no link", { ...doneBuild, steps: [step({ state: "waiting", note: "the design team", since: NOW - 26 * H })] }, rest],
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

export const TASK_STATES: readonly TaskState[] = CASES.map(([name, record, thread]) => ({ name, task: record ? taskSchema.parse(record) : undefined, thread }));
