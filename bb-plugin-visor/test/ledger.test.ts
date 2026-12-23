// The Overview's Waiting on others ledger: a row per person, what they owe the user and what the user owes them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type ListedReview, type SlackColleague } from "../model/index.js";
import { ageShare, ledgerOf, type LedgerInput } from "../read/ledger.js";

const HOUR = 3_600_000;
const people: SlackColleague[] = [
  { id: "U0JD", name: "Omar Sample", role: "tech lead", github: "omar-dev" },
  { id: "U0HL", name: "Marie", role: "designer" },
];
const RISK = { reversible: true, undo: "A revert undoes it.", reach: "One page." };
const accepted = { built: { kind: "built", version: 1, status: "approved", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } } };
const draft = (repo: string, reviewers: string[]) => ({ repo, title: "Bakery options", why: "w", changes: ["c"], risk: RISK, reviewers });
const pull = (more: Record<string, unknown>) => ({ repo: "mono", url: "u", number: 1, state: "open", checks: "passing", review: "none", comments: [], ...more });
const inReview = taskSchema.parse({ ...accepted, pulls: { kind: "pulls", version: 1, status: "approved", body: { pulls: [draft("mono", ["omar-dev"])] } }, opened: [pull({ review: "waiting" })] });
const review = (author: string, number: number, more: Partial<ListedReview> = {}): ListedReview =>
  ({ url: `u${number}`, repo: "acme/mono", number, title: "t", author, updatedAt: new Date(10 * HOUR).toISOString(), isDraft: false, requested: true, source: { gh: "gh", cwd: "", login: "me" }, status: "none", state: "ask", threadId: null, draft: null, triage: null, submitted: null, ...more }) as ListedReview;
const none: LedgerInput = { tasks: [], reviews: [], talks: [], people };

test("a person who owes the user a review and whom the user owes one is one row, found through the people list", () => {
  const rows = ledgerOf({ ...none, tasks: [{ id: "thr_a", name: "SHOP-1304", task: inReview, since: 5 * HOUR }], reviews: [review("omar-dev", 1412)] });
  assert.deepEqual(rows, [{ key: "U0JD", who: "Omar Sample", kind: "person", theyOwe: [{ what: "review, SHOP-1304", since: 5 * HOUR }], youOwe: [{ what: "your review, #1412", since: 10 * HOUR }] }]);
  // A review the user submitted, or GitHub no longer asks, is owed no more.
  assert.deepEqual(ledgerOf({ ...none, reviews: [review("omar-dev", 1, { state: "submitted" }), review("omar-dev", 2, { requested: false })] }), []);
});

test("a Slack conversation not answered is owed to its author, by the people list's name", () => {
  const rows = ledgerOf({ ...none, talks: [{ who: "Hannah (designer)", at: 3 * HOUR }] });
  assert.deepEqual(rows.map((row) => [row.key, row.who, row.youOwe]), [["U0HL", "Hannah", [{ what: "Slack", since: 3 * HOUR }]]]);
});

test("checks that run and a ticket status awaited are rows of their own, after the people", () => {
  const checks = taskSchema.parse({ ...accepted, opened: [pull({ checks: "running" })] });
  const ticket = taskSchema.parse({ steps: [{ title: "A", owner: "claude", state: "done", proof: "p" }, { title: "QA", owner: "claude", state: "waiting", onUser: false, note: "QA", waitsOnTicket: { key: "SHOP-1312", statuses: ["Ready for QA"] }, since: HOUR }] });
  const rows = ledgerOf({ ...none, tasks: [{ id: "thr_c", name: "SHOP-1322", task: checks, since: 2 * HOUR }, { id: "thr_t", name: "SHOP-1312", task: ticket, since: null }], talks: [{ who: "Hannah (designer)", at: 0 }] });
  assert.deepEqual(rows.map((row) => [row.who, row.kind, row.theyOwe]), [
    ["Hannah", "person", []],
    ["Checks", "checks", [{ what: "SHOP-1322", since: 2 * HOUR }]],
    ["Tickets", "tickets", [{ what: "SHOP-1312, Ready for QA", since: HOUR }]],
  ]);
});

test("a name the people list lacks is a row of its own, and a step's wait on a colleague names them by the list", () => {
  const waits = (note: string) => taskSchema.parse({ steps: [{ title: "A", owner: "claude", state: "done", proof: "p" }, { title: "Copy", owner: "claude", state: "waiting", onUser: false, note, since: HOUR }] });
  const rows = ledgerOf({ ...none, tasks: [{ id: "thr_a", name: "SHOP-1320", task: waits("Hannah's copy"), since: null }, { id: "thr_b", name: "Notes", task: waits("the printer vendor"), since: null }], reviews: [review("stranger-login", 7)] });
  assert.deepEqual(rows.map((row) => [row.key, row.who, row.theyOwe.length, row.youOwe.length]), [
    ["U0HL", "Hannah", 1, 0],
    ["name:the printer vendor", "the printer vendor", 1, 0],
    ["name:stranger-login", "stranger-login", 0, 1],
  ]);
});

test("a step an open wait holds waits on a task, and owes no person a row", () => {
  const step = { title: "Copy", owner: "claude", state: "waiting", onUser: false, note: "the notes task", since: HOUR };
  const held = { on: "thr_b", onName: "Notes", until: "lands", holds: "Copy", reason: "copy them", since: HOUR };
  const rows = (waits: object[]) => ledgerOf({ ...none, tasks: [{ id: "thr_a", name: "SHOP-1320", task: taskSchema.parse({ steps: [step], waits }), since: null }] }).length;
  assert.equal(rows([held]), 0);
  assert.equal(rows([]), 1);
});

test("nobody waiting is an empty ledger, and a wait's bar grows on a log axis from an hour to a week", () => {
  assert.deepEqual(ledgerOf(none), []);
  assert.ok(ageShare(HOUR) < ageShare(24 * HOUR) && ageShare(24 * HOUR) < ageShare(168 * HOUR));
  assert.equal(ageShare(168 * HOUR), 1);
  assert.equal(ageShare(0), 0.08);
});
