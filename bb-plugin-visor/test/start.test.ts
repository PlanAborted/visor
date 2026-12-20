// Where bb opens: the Overview at a fresh start, and bb's own place for a link, a page, or Home pressed later.
import { test } from "node:test";
import assert from "node:assert/strict";
import { opensOverview, type StartPlace } from "../read/start.js";

const fresh: StartPlace = { path: "/", threadId: null, projectId: null, panel: false, went: false };

test("a fresh start on bb's start screen opens the Overview", () => {
  assert.equal(opensOverview(fresh), true);
});

test("a thread's link opens its thread, and a project's its project", () => {
  assert.equal(opensOverview({ ...fresh, path: "/threads/thr_a", threadId: "thr_a", projectId: "proj_a" }), false);
  assert.equal(opensOverview({ ...fresh, path: "/projects/proj_a", projectId: "proj_a" }), false);
});

test("on the root's path, a thread, a project or a panel in view still keeps its place", () => {
  assert.equal(opensOverview({ ...fresh, threadId: "thr_a" }), false);
  assert.equal(opensOverview({ ...fresh, projectId: "proj_a" }), false);
  assert.equal(opensOverview({ ...fresh, panel: true }), false);
});

test("a page of bb, or a plugin's panel, keeps its place", () => {
  assert.equal(opensOverview({ ...fresh, path: "/settings/general" }), false);
  assert.equal(opensOverview({ ...fresh, path: "/plugins/visor/reviews", panel: true }), false);
});

test("Home pressed after the window went to the Overview once shows bb's start screen", () => {
  assert.equal(opensOverview({ ...fresh, went: true }), false);
});
