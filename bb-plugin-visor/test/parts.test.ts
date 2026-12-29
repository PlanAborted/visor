// The four stages as the task's page lists them: one mark and one short line each, on every seeded state.
import assert from "node:assert/strict";
import { test } from "node:test";
import { taskSchema, type Task } from "../model/index.js";
import type { ThreadState } from "../read/move.js";
import { ownSheetOf, partsOf } from "../read/parts.js";
import { questionKey, stepKey } from "../read/workflow.js";
import { SEEDS, seedTask } from "./support/seeds.js";

const NOW = Date.now();
function seeded(name: string): { task: Task; thread: ThreadState } {
  const seed = SEEDS[name]!;
  return { task: seedTask(name), thread: { working: seed.working === true, pending: false, archived: seed.archive === true } };
}

const says = (name: string) => {
  const { task, thread } = seeded(name);
  return Object.fromEntries(partsOf(task, thread, NOW).map((part) => [part.key, `${part.mark}: ${part.say ?? ""}`]));
};

test("a stage's line fits one line of the column, on every seeded task", () => {
  for (const name of Object.keys(SEEDS)) {
    const { task, thread } = seeded(name);
    for (const part of partsOf(task, thread, NOW)) assert.ok((part.say ?? "").length <= 60, `${name}: ${part.say}`);
  }
});

test("a plan that waits says its choices, and lists no step under it", () => {
  assert.equal(says("heavy-plan")["build"], "you: Plan ready, 2 choices");
  const { task, thread } = seeded("heavy-plan");
  assert.deepEqual(partsOf(task, thread, NOW).find((part) => part.key === "build")!.subs, []);
});

test("a report that waits says what is not met, and a merge that it is approved", () => {
  assert.match(says("built")["built"]!, /^you: Finished, 1 requirement not met$/);
  assert.equal(says("x-merge-ready")["land"], "you: Approved, not merged");
});

test("a stage to come says what it brings", () => {
  const plan = says("heavy-plan");
  assert.equal(plan["built"], "todo: You accept the result");
  assert.match(plan["land"]!, /^todo: (Straight to main|By pull request, you merge|)$/);
});

test("a question lists the steps under its stage, the one in hand as a plain dot", () => {
  const { task, thread } = seeded("question");
  const build = partsOf(task, thread, NOW).find((part) => part.key === "build")!;
  assert.equal(build.mark, "you");
  assert.ok(build.subs.some((row) => row.mark === "here"));
  assert.ok(build.subs.every((row) => row.mark !== "you"));
});

test("a stage that waits on a drafted message says whom it is for, and lists the message first", () => {
  const { task, thread } = seeded("message");
  const stage = partsOf(task, thread, NOW).find((part) => part.subs.some((row) => row.opens === "message"))!;
  assert.equal(stage.mark, "you");
  assert.match(stage.say ?? "", /^A message for /);
  assert.equal(stage.subs[0]!.opens, "message");
});

test("a mechanic task, which has no stages, lists its drafted message as a row of its own, before its report", () => {
  const { task, thread } = seeded("x-message-mechanic");
  const listed = (hold: Task["hold"], archived = false) => partsOf({ ...task, hold }, { ...thread, archived }, NOW);
  const parts = listed(null);
  const at = parts.findIndex((part) => part.opens === "message");
  assert.deepEqual([parts[at]?.mark, parts[at]?.name, parts[at + 1]?.name], ["you", "The message", "Report"]);
  assert.match(parts[at]!.say ?? "", /^A message for /);
  assert.equal(parts.filter((part) => part.opens === "message").length, 1);
  // The other rows stand as they do on the same task with no message, on a closed one too.
  const bare = (archived: boolean) => partsOf({ ...task, outgoing: null }, { ...thread, archived }, NOW);
  assert.deepEqual(parts.filter((part) => part.opens !== "message"), bare(false));
  assert.deepEqual(listed(null, true), bare(true));
  const deferred = listed({ how: "deferred", by: "user", why: "Later.", at: NOW, resumes: "user", quote: null });
  assert.ok(deferred.every((part) => part.opens !== "message"));
});

test("an accepted report says when, once the decision record gives it", () => {
  const { task, thread } = seeded("x-merge-ready");
  const said = (acceptedAt: number | null) => partsOf({ ...task, built: { ...seeded("built").task.built!, status: "approved", by: "user" } }, thread, NOW, acceptedAt).find((part) => part.key === "built")!.say;
  assert.equal(said(null), "You accepted it");
  assert.match(said(NOW) ?? "", /^You accepted it at \d\d:\d\d$/);
});

test("several pull requests are each a small row under the landing, by where they stand", () => {
  const { task, thread } = seeded("waiting-review");
  const [shown] = task.opened;
  const land = partsOf({ ...task, opened: [{ ...shown!, repo: "kit", number: 40, state: "merged", url: "https://github.com/demo/kit/pull/40" }, shown!] }, thread, NOW).find((part) => part.key === "land")!;
  assert.deepEqual(land.subs.map((row) => row.text), ["kit #40, merged", "shop #131, in review"]);
});

test("a pull request whose words differ from its draft is the user's, as its sheet asks", () => {
  assert.equal(says("x-pulls-differs")["land"], "you: New words to approve");
  const { task, thread } = seeded("x-pulls-differs");
  const land = (opened: Task["opened"]) => partsOf({ ...task, opened }, thread, NOW).find((part) => part.key === "land")!;
  const asked = land(task.opened.map((pull) => ({ ...pull, differs: { ...pull.differs!, title: null, body: null } })));
  assert.deepEqual([asked.mark, asked.say], ["you", "A reviewer was not asked"]);
  assert.equal(land(task.opened.map((pull) => ({ ...pull, differs: null }))).mark, "wait");
});

test("a closed task claims no acceptance and no landing it never had", () => {
  const closed = (name: string) => Object.fromEntries(partsOf(seedTask(name), { working: false, pending: false, archived: true }, NOW).map((part) => [part.key, `${part.mark}: ${part.say ?? ""}`]));
  assert.equal(closed("built")["built"], "aside: Closed before you accepted it");
  assert.equal(closed("built")["land"], "stop: Closed before it landed");
  assert.equal(closed("waiting-review")["land"], "stop: Closed before it landed");
  assert.match(closed("merged")["land"]!, /^past: Merged/);
  assert.equal(closed("answer")["answer"], "aside: Closed before you read it");
  const early = partsOf({ ...seedTask("answer"), answer: null }, { working: false, pending: false, archived: true }, NOW).find((part) => part.key === "answer")!;
  assert.deepEqual([early.mark, early.say], ["aside", "Closed before an answer"]);
});

test("a step has a sheet of its own but while it is in hand, and an open question but the one asked now", () => {
  const step = (title: string, state: string) => ({ title, owner: "claude", state });
  const branch = (id: string, needs: string[] = []) => ({ id, question: `Which ${id}?`, state: "open", take: "x", needs });
  const task = taskSchema.parse({ steps: [step("One", "done"), step("Two", "doing"), step("Three", "todo")], interview: { ask: "x", branches: [branch("now"), branch("later", ["now"])], criteria: [] } });
  const own = (key: string) => ownSheetOf(task, partsOf(task, { working: true, pending: false }, NOW), key)?.stage ?? null;
  assert.deepEqual([stepKey(0), stepKey(1), stepKey(2)].map(own), ["build", null, "build"]);
  assert.deepEqual([questionKey("now"), questionKey("later")].map(own), [null, "intent"]);
  assert.equal(own("built"), null);
});
