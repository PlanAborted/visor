// The pages a window showed, and where the row at the top of a task's page leads (read/trail.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLUGIN_PANELS, rowOfPage, rowPath } from "../read/page.js";
import { entryOf, recorded, stepsTo, visitAt, type Visit, wayOf, type Shown, type Trail } from "../read/trail.js";

const [OVERVIEW, LEAD, PART] = ["overview", "task/thr_lead", "task/thr_part"].map((path) => PLUGIN_PANELS + path) as [string, string, string];
/** A window that showed these pages one after the other; undefined for one visor was not told of. */
const showed = (...pages: (string | undefined)[]): Trail => pages.reduce<Trail>((trail, path, at) => (path === undefined ? trail : recorded(trail, at, path)), {});
const sheet: Shown = { threadId: "thr_part", part: null, file: null, row: null };
const wayFrom = (pages: (string | undefined)[], shown: Partial<Shown> = {}, lead: string | null = null) => wayOf(showed(...pages), pages.length - 1, { ...sheet, ...shown }, lead, "overview");
const task = (threadId: string) => ({ kind: "task", threadId });

test("a part opened from its swarm leads back to the swarm, past the pages of the part itself", () => {
  assert.deepEqual(wayFrom([OVERVIEW, LEAD, PART]), { to: "out", by: 1, place: task("thr_lead") });
  assert.deepEqual(wayFrom([OVERVIEW, LEAD, PART, `${PART}/chat`, PART]), { to: "out", by: 3, place: task("thr_lead") });
});

test("a first page leads one level up: a part to its swarm, another task to the Overview", () => {
  assert.deepEqual(wayFrom([PART], {}, "thr_lead"), { to: "out", by: null, place: task("thr_lead") });
  assert.deepEqual(wayFrom([PART]), { to: "out", by: null, place: { kind: "panel", panel: "overview" } });
  assert.deepEqual(wayOf({}, null, sheet, null, "overview"), { to: "out", by: null, place: { kind: "panel", panel: "overview" } });
});

test("bb's own view of the task's thread is no other page", () => {
  assert.deepEqual(wayFrom([LEAD, PART, "/threads/thr_part", PART]), { to: "out", by: 3, place: task("thr_lead") });
});

test("a page visor was not told of has no name, and keeps its place", () => {
  assert.deepEqual(wayFrom([LEAD, undefined, PART]), { to: "out", by: 1, place: { kind: "other" } });
});

test("the chat goes back to the task, and to the page it was opened from when that is another one", () => {
  assert.deepEqual(wayFrom([OVERVIEW, PART, `${PART}/chat`], { part: "chat" }), { to: "task", path: "thr_part" });
  assert.deepEqual(wayFrom([`${PART}/chat`], { part: "chat" }), { to: "task", path: "thr_part" });
  assert.deepEqual(wayFrom([OVERVIEW, `${PART}/chat`], { part: "chat" }), { to: "out", by: 1, place: { kind: "panel", panel: "overview" } });
});

test("a file leads to the list of the change, and a step to the stage it stands in", () => {
  assert.deepEqual(wayFrom([OVERVIEW, PART], { part: "change", file: { repo: "shop", path: "a.ts" } }), { to: "change", path: "thr_part/change" });
  assert.deepEqual(wayFrom([OVERVIEW, PART], { row: "step-0" }), { to: "stage", path: "thr_part" });
});

test("what is around a task, and its chat, go back to the step they were opened over", () => {
  const step = PLUGIN_PANELS + "task/" + rowPath("thr_part", "step-1");
  const toStep = { to: "task", path: "thr_part/row/step-1" };
  assert.deepEqual(wayFrom([OVERVIEW, PART, step, `${PART}/about`], { part: "about" }), toStep);
  assert.deepEqual(wayFrom([OVERVIEW, PART, step, `${PART}/chat`], { part: "chat" }), toStep);
  assert.deepEqual(wayFrom([OVERVIEW, PART, step, `${PART}/about`, `${PART}/chat`], { part: "chat" }), toStep);
  assert.deepEqual(wayFrom([OVERVIEW, step, PART, `${PART}/chat`], { part: "chat" }), { to: "task", path: "thr_part" });
  assert.deepEqual(wayFrom([OVERVIEW, PART, `${PART}/about`], { part: "about" }), { to: "task", path: "thr_part" });
});

test("a thread of bb's is named by its id, in a project or not", () => {
  for (const path of ["/threads/thr_chief", "/projects/p/threads/thr_chief"]) assert.deepEqual(wayFrom([path, PART]), { to: "out", by: 1, place: { kind: "thread", threadId: "thr_chief" } });
});

test("the way back to a page counts the entries to it, over the same task or panel alone", () => {
  const trail = showed(PART, `${PART}/about`, `${PART}/change`, LEAD, `${LEAD}/chat`);
  assert.equal(stepsTo(trail, 2, PART), 2);
  assert.equal(stepsTo(trail, 4, LEAD), 1);
  assert.equal(stepsTo(trail, 4, PART), null);
  assert.equal(stepsTo(showed(undefined, `${PART}/chat`), 1, PART), null);
  assert.equal(stepsTo(trail, null, PART), null);
});

test("a page that takes the place of another leaves nothing after it", () => {
  assert.deepEqual(recorded(showed(OVERVIEW, LEAD, PART), 1, PART), { 0: OVERVIEW, 1: PART });
});

test("an entry has a number where bb's router made it", () => {
  assert.equal(entryOf({ idx: 3, usr: null }), 3);
  assert.equal(entryOf(null), null);
  assert.equal(entryOf({ usr: null }), null);
});

test("the address of a row's own sheet reads back to its key", () => {
  assert.equal(rowOfPage(rowPath("thr_part", "step-2")), "step-2");
  for (const path of ["thr_part", "thr_part/chat", "thr_part/row"]) assert.equal(rowOfPage(path), null);
});

/** The visits of a window that goes through these entries of the history: each its number, its page and, once it was shown, the visit it holds. */
function visitsOf(...entries: { at: number; bare?: boolean; threadId?: string; kept?: string }[]): string[] {
  let last: Visit | null = null;
  return entries.map(({ at, bare = true, threadId = "thr_part", kept }, index) => {
    last = visitAt(last, { threadId, key: `k${index}`, at, bare }, kept ?? null);
    return last.id;
  });
}

test("each press on a task starts a visit, from another page, from its open page and from its chat", () => {
  const [first, other, back, again, chat, fromChat] = visitsOf({ at: 1 }, { at: 2, threadId: "thr_lead" }, { at: 3 }, { at: 4 }, { at: 5, bare: false }, { at: 6 });
  assert.equal(new Set([first, other, back, again, fromChat]).size, 5);
  assert.equal(chat, again);
});

test("the chat of another task is no part of this one's visit", () => {
  const [first, other] = visitsOf({ at: 1 }, { at: 2, threadId: "thr_lead", bare: false });
  assert.notEqual(other, first);
});

test("the parts of a page, and what takes the place of an entry, stay in its visit", () => {
  const [first, about, shut, anew] = visitsOf({ at: 1, bare: false }, { at: 2, bare: false }, { at: 2 }, { at: 2 });
  assert.deepEqual([about, shut, anew], [first, first, first]);
});

test("Back and a reload find the visit the entry holds, and drawing a page twice starts none", () => {
  assert.deepEqual(visitsOf({ at: 4 }, { at: 2, kept: "earlier" }).at(-1), "earlier");
  assert.deepEqual(visitsOf({ at: 2, kept: "earlier" }), ["earlier"]);
  const here = { threadId: "thr_part", key: "k", at: 1, bare: true };
  const kept = visitAt({ ...here, id: "earlier", key: "before", bare: false }, here, null);
  assert.equal(kept.id, "earlier");
  assert.equal(visitAt(kept, here, null).id, "earlier");
});
