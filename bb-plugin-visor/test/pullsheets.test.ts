// What the sheets of a task's pull requests say, and what takes the user's tick away.
import assert from "node:assert/strict";
import { test } from "node:test";
import { taskSchema, type Pull, type Task } from "../model/index.js";
import { approvedDraft } from "../read/asks.js";
import { differsWords, draftsUnchecked, isTicked, mergeAsked, mergeClaims, mergeWords, openWords } from "../read/pullsheets.js";

const draft = (repo: string, more: object = {}) => ({
  repo, title: `feat: print the price list in ${repo}`, why: "Staff copy it by hand.", changes: ["A page prints."],
  risk: { reversible: true, undo: "A revert removes it.", reach: "Staff." }, body: "The page prints.", ...more,
});
const drafted = (version: number, pulls: object[], more: object = {}): Task =>
  taskSchema.parse({ keys: ["SHOP-36"], pulls: { kind: "pulls", version, status: "waiting", body: { pulls } }, ...more });
const pull = (repo: string, more: object = {}) => ({ repo, url: `https://github.com/demo/${repo}/pull/7`, number: 7, base: "main", head: "7d3a9c1e42", checks: "passing", ...more });
const opened = (more: object = {}, task: object = {}): { task: Task; pull: Pull } => {
  const parsed = taskSchema.parse({ keys: ["SHOP-36"], opened: [pull("shop", more)], ...task });
  return { task: parsed, pull: parsed.opened[0]! };
};

test("the open sheet names every repo it reaches, who it asks, and where the ticket goes", () => {
  const words = openWords(drafted(1, [draft("shop", { reviewers: ["marie-dev"] }), draft("staff-app", { reviewers: ["marie-dev", "omar-dev"] })]), "In review");
  assert.equal(words.question, "Open 2 pull requests?");
  assert.equal(`${words.target!.label} ${words.target!.name}`, "Opens on shop and staff-app");
  assert.equal(words.target!.detail, "On GitHub, under your name. Asks marie-dev and omar-dev for review.");
  assert.match(words.follows, /Then moves SHOP-36 to In review\.$/);
  assert.doesNotMatch(words.follows, /Press again/);
});

test("the open sheet asks nobody and moves no ticket when the drafts and the project name none", () => {
  const words = openWords(drafted(1, [draft("shop")]), "");
  assert.match(words.target!.detail, /Asks nobody for review\.$/);
  assert.doesNotMatch(words.follows, /moves/);
});

test("a draft for an open pull request updates it by its number, and says it overwrites what others added", () => {
  const alone = openWords(drafted(2, [draft("shop")], { opened: [pull("shop", { draftVersion: 1 })] }), "In review");
  assert.equal(`${alone.target!.label} ${alone.target!.name}`, "Updates shop #7");
  assert.match(alone.follows, /what others added there included/);
  const both = openWords(drafted(2, [draft("shop"), draft("web")], { opened: [pull("shop", { draftVersion: 1 })] }), "");
  assert.equal(`${both.target!.label} ${both.target!.name}`, "Opens or updates on web and shop #7");
});

test("a new version of the drafts, or one opened by a press that failed half way, takes the tick away", () => {
  const drafts = [draft("shop"), draft("web")];
  const key = (task: Task) => openWords(task, "").target!.key;
  const first = key(drafted(1, drafts));
  assert.equal(key(drafted(1, drafts)), first);
  assert.notEqual(key(drafted(2, drafts)), first);
  assert.notEqual(key(drafted(1, drafts, { opened: [pull("shop", { draftVersion: 1 })] })), first);
});

test("the merge names its branch and its commit, and a new commit takes the tick away", () => {
  const before = opened();
  const words = mergeWords(before.task, before.pull, "Done");
  assert.equal(words.question, "Merge shop #7 into main?");
  assert.equal(`${words.target!.label} ${words.target!.name}`, "Merges into main of shop");
  assert.equal(words.target!.detail, "Pull request #7, at commit 7d3a9c1");
  const after = opened({ head: "91f3e2d0aa" });
  assert.notEqual(mergeWords(after.task, after.pull, "Done").target!.key, words.target!.key);
});

test("only the last merge says where the ticket goes", () => {
  const last = opened({}, { opened: [pull("shop"), pull("web", { state: "merged" })] });
  assert.match(mergeWords(last.task, last.pull, "Done").follows, /SHOP-36 then moves to Done, and the QA plan goes to it/);
  assert.doesNotMatch(mergeWords(last.task, last.pull, "").follows, /moves/);
  const more = opened({}, { opened: [pull("shop"), pull("web")] });
  assert.equal(mergeWords(more.task, more.pull, "Done").follows, "Squash-merges it on GitHub.");
});

test("before a merge, what nobody confirmed reads as not checked", () => {
  const claims = (more: object) => mergeClaims(opened(more).pull).map((each) => `${each.state}: ${each.claim}`);
  assert.deepEqual(claims({ review: "approved", approvedBy: ["marie-dev", "omar-dev"] }), ["seen: marie-dev and omar-dev approved it", "seen: Every check passed"]);
  assert.deepEqual(claims({ review: "approved" }), ["seen: It is approved", "seen: Every check passed"]);
  assert.deepEqual(claims({ checks: "none" }), ["unchecked: GitHub shows no approval", "unchecked: No check ran"]);
  assert.deepEqual(claims({ review: "waiting", approvedBy: ["marie-dev"] }), ["seen: marie-dev approved it", "unchecked: GitHub still waits for a review", "seen: Every check passed"]);
  assert.deepEqual(claims({ changesAsked: true }), ["unchecked: GitHub shows no approval", "unmet: A reviewer asked for changes", "seen: Every check passed"]);
});

test("a text that differs is written only from an approved draft, and a new difference takes the tick away", () => {
  const settled = (title: string, status = "approved") => {
    const { task, pull: each } = opened({ differs: { title, body: null, reviewers: ["omar-dev"], refused: null } }, { pulls: { kind: "pulls", version: 1, status, body: { pulls: [draft("shop")] } } });
    return differsWords(each, each.differs!, approvedDraft(task, "shop"));
  };
  const words = settled("feat: old words");
  assert.equal(words.question, "Put the draft's title and text on shop #7?");
  assert.equal(`${words.target?.label} ${words.target?.name}`, "Changes shop #7");
  assert.match(words.target?.detail ?? "", /Asks omar-dev for review\.$/);
  assert.notEqual(settled("feat: other words").target?.key, words.target?.key);
  assert.equal(settled("feat: old words", "waiting").target, null);
});

test("a pull request that only lacks a reviewer asks for the review by name", () => {
  const { task, pull: each } = opened({ differs: { title: null, body: null, reviewers: ["omar-dev"], refused: null } }, { pulls: { kind: "pulls", version: 1, status: "approved", body: { pulls: [draft("shop")] } } });
  assert.equal(differsWords(each, each.differs!, approvedDraft(task, "shop")).question, "Ask omar-dev to review shop #7?");
});

test("a tick given on one commit or branch does not hold for the next", () => {
  const target = (more: object = {}) => {
    const { task, pull: each } = opened(more);
    return mergeWords(task, each, "").target;
  };
  const held = target()!.key;
  assert.equal(isTicked(held, target()), true);
  assert.equal(isTicked(held, target({ head: "91f3e2d0aa" })), false);
  assert.equal(isTicked(held, target({ base: "release" })), false);
  assert.equal(isTicked(null, target()), false);
  assert.equal(isTicked(null, null), false);
});

test("a merge whose branch or commit the record lacks names no target", () => {
  for (const lacks of [{ base: null }, { head: null }]) {
    const { task, pull: each } = opened(lacks);
    const words = mergeWords(task, each, "");
    assert.equal(words.target, null);
    assert.match(words.follows, /press Read GitHub again first/);
  }
  const { task, pull: each } = opened({ number: null });
  assert.equal(mergeWords(task, each, "").target?.detail, "Pull request, at commit 7d3a9c1");
});

test("a merge asks nothing while the session works, nor on a closed or deferred task", () => {
  const { task } = opened({ review: "approved" });
  const rest = { working: false, archived: false };
  assert.equal(mergeAsked(task, rest)?.repo, "shop");
  assert.equal(mergeAsked(task, { ...rest, working: true }), null);
  assert.equal(mergeAsked(task, { ...rest, archived: true }), null);
  assert.equal(mergeAsked({ ...task, hold: { how: "deferred", by: "user", at: 1 } as Task["hold"] }, rest), null);
});

test("the open sheet names each drafted repo no check ran on", () => {
  const ran = (checks: object[]) => ({ built: { ran: checks } }) as unknown as Partial<Task>;
  const task = drafted(1, [draft("shop"), draft("web")]);
  const line = (...checks: object[]) => draftsUnchecked({ ...task, ...ran(checks) });
  assert.match(line({ repo: "shop", command: "npm test" }) ?? "", /on record for web\.$/);
  assert.match(line({ repo: "shop", command: "npm test" }, { repo: "web", command: "none" }) ?? "", /on record for web\.$/);
  assert.equal(line({ repo: "shop", command: "npm test" }, { repo: "web", command: "npm test" }), null);
});
