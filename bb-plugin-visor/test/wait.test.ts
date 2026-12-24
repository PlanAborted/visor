// What a task's open pull request waits on, as its page says it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { taskSchema } from "../model/index.js";
import { landWaitOf, pullRowSaid } from "../read/wait.js";

const pull = (more: object = {}) => ({ repo: "shop", url: "https://github.com/demo/shop/pull/131", number: 131, state: "open", checks: "passing", review: "waiting", ...more });
const task = (more: object = {}, reviewers: string[] = ["julia"]) =>
  taskSchema.parse({
    opened: [pull(more)],
    pulls: {
      kind: "pulls", version: 1, status: "approved",
      body: { pulls: [{ repo: "shop", title: "[SHOP-33] feat(tv): show the queue", why: "Customers wait.", changes: ["A page."], risk: { reversible: true, undo: "A revert.", reach: "Customers." }, body: "The page.", reviewers }] },
    },
  });

test("a pull request in review names who has it, from the reviewers its draft asked", () => {
  const { pull: _, ...said } = landWaitOf(task(), [])!;
  assert.deepEqual(said, { who: "julia", question: "Julia reads the pull request", why: "shop #131. The checks passed." });
  assert.equal(landWaitOf(task({}, ["julia", "sam"]), [])!.question, "Julia and sam read the pull request");
  assert.equal(landWaitOf(task({}, []), [])!.question, "The reviewer reads the pull request");
  assert.equal(landWaitOf(task({ approvedBy: ["julia"] }, ["julia", "sam"]), [])!.who, "sam");
});

test("checks that run wait on GitHub, and a merged pull request waits on nobody", () => {
  assert.equal(landWaitOf(task({ checks: "running" }), [])!.who, "GitHub");
  assert.equal(landWaitOf(task({ state: "merged" }), []), null);
});

test("a pull request's row reads by its plain title", () => {
  const each = task();
  assert.deepEqual(pullRowSaid(each, each.opened[0]!, []), { name: "shop #131", about: "show the queue", state: "Julia has it. The checks passed." });
});
