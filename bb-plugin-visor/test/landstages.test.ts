// The stages of a landing on main, as the task records them while the plugin lands it: the row names the stage it is
// in, and the Evaluate tab lists each one with its time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { moveOf } from "../read/move.js";
import { landingStages, landText } from "../read/landing.js";
import { taskSchema } from "../model/index.js";
import { commit, git, tempDir, whileGate } from "./support/repo.js";
import { taskOnMain, until } from "./support/task-on-main.js";

const AT_REST = { working: false, pending: false };
/** The most a stage on the row may lag behind the landing: the wait the plugin asks of the host, LAND_WAIT_MS in domains/landing/index.ts. */
const LATEST_STAGE_MS = 5_000;

test("a landing on main records its wait for rest, its turn, rebase, check and fast-forward with times, and the row names the stage it is in", async (t) => {
  // The landing's check runs until the test removes its gate, so the test reads the task while the check runs.
  const gate = join(tempDir(t, "gate-"), "gate");
  const { checkout, worktree, harness, taskNow, report, landWaits } = await taskOnMain(t, undefined, undefined, {
    check: `${whileGate(gate)}`,
    quickCheck: "true",
  });
  commit(worktree, "PRICES.md", "a price\n");
  commit(checkout, "OTHER.md", "main moved on\n");
  const version = await report();
  writeFileSync(gate, "");
  await harness.callRpc("built_decide", { threadId: "thr_task", version, decision: "approve", drifts: [], note: null });

  const checking = await until(taskNow, (task) => moveOf(task, AT_REST).text === "Landing: check", "the row's check stage");
  const move = moveOf(checking, AT_REST);
  assert.equal(move.since, checking.landTrail.at(-1)!.at, "the row's clock counts from the check's start");
  assert.deepEqual(checking.landTrail.map((entry) => entry.stage), ["rest", "turn", "rebase", "check"]);
  assert.deepEqual(
    landingStages(checking).map((row) => [row.stage, row.state]),
    [["rest", "done"], ["turn", "done"], ["rebase", "done"], ["check", "now"], ["fast-forward", "to come"]],
  );

  rmSync(gate);
  const landed = await until(taskNow, (task) => task.land?.state === "landed", "the landing's end");
  const stages = landed.landTrail.map((entry) => entry.stage);
  assert.deepEqual(stages, ["rest", "turn", "rebase", "check", "fast-forward"]);
  const times = landed.landTrail.map((entry) => entry.at);
  assert.deepEqual(times, [...times].sort((a, b) => a - b), "each stage starts after the one before it");
  assert.deepEqual(landed.land?.stages, ["turn", "rebase", "check", "fast-forward"]);
  const rows = landingStages(landed);
  assert.ok(rows.every((row) => row.state === "done" && row.ms !== null && row.ms >= 0), JSON.stringify(rows));
  assert.ok(landWaits.length > 0 && landWaits.every((ms) => ms <= LATEST_STAGE_MS), `the plugin asked for waits of ${landWaits.join(", ")} ms`);
});

test("a landing that waits its turn behind another task's landing on its repo names that task on the row and in the Evaluate tab", async (t) => {
  const gate = join(tempDir(t, "gate-"), "gate");
  writeFileSync(gate, "");
  t.after(() => rmSync(gate, { force: true }));
  let checkoutOf = "";
  // Another task's landing holds the repo first: its land command runs until the test removes its gate.
  const hostCall = async (method: string, input: { job?: string }, real: (input: unknown) => Promise<unknown>) => {
    if (method === "land") {
      const other = join(checkoutOf, "..", "other");
      git(checkoutOf, "worktree", "add", "-q", "-b", "other", other);
      await real({ job: "thr_other@1", repos: [{ name: "shop", worktree: other, checkout: checkoutOf, check: null, checked: null, base: null, land: `${whileGate(gate)}`, crunch: false, timeoutMs: 60_000, title: null }] });
    }
    return real(input);
  };
  const { checkout, worktree, harness, taskNow, report } = await taskOnMain(t, undefined, hostCall);
  checkoutOf = checkout;
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  await harness.callRpc("built_decide", { threadId: "thr_task", version, decision: "approve", drifts: [], note: null });

  const waiting = await until(taskNow, (task) => moveOf(task, AT_REST).text === "Lands after thr_other", "the row naming the task ahead");
  assert.deepEqual(waiting.land?.ahead, { threadId: "thr_other", title: "thr_other" });
  assert.equal(landingStages(waiting).find((row) => row.stage === "turn")?.label, "Wait for the repo's turn, behind thr_other");

  // The other landing ends: this one takes its turn, and names no task ahead.
  rmSync(gate);
  const landed = await until(taskNow, (task) => task.land?.state === "landed" || task.land?.state === "stopped", "the landing's end");
  assert.equal(landed.land?.ahead, null);
});

test("while a landing's check runs, the record holds each new last line it printed, with no terminal codes, and none once it ended", async (t) => {
  const dir = tempDir(t, "gates-");
  const [first, second] = [join(dir, "first"), join(dir, "second")];
  const { worktree, harness, taskNow, report } = await taskOnMain(t, undefined, undefined, {
    check: `[ -e ${first} ] || exit 0; echo "suite one"; ${whileGate(first)}; printf '\\033[32msuite two\\033[0m\\n\\n'; ${whileGate(second)}`,
    quickCheck: "true",
  });
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  writeFileSync(first, "");
  writeFileSync(second, "");
  await harness.callRpc("built_decide", { threadId: "thr_task", version, decision: "approve", drifts: [], note: null });

  const one = await until(taskNow, (task) => task.land?.line === "suite one", "the check's first line");
  assert.equal(landingStages(one).find((row) => row.state === "now")?.line, "suite one", "the running stage shows the line");
  assert.deepEqual(one.land?.lines, ["suite one"], "the record holds the last lines for the Land view");
  rmSync(first);
  await until(taskNow, (task) => task.land?.line === "suite two", "the check's next line, its colour codes and the blank line after it left out");
  rmSync(second);
  const landed = await until(taskNow, (task) => task.land?.state === "landed", "the landing's end");
  assert.equal(landed.land?.line, null);
  assert.deepEqual(landed.land?.lines, []);
});

/** A land command's landing of the branch: rebase on main, then fast-forward the main checkout. */
const LAND = `git rebase -q main && git -C "$(git rev-parse --git-common-dir)/.." merge -q --ff-only "$(git rev-parse HEAD)"`;

test("a land command that prints its stage list and each stage is followed stage by stage, on the row and in the Evaluate tab", async (t) => {
  const gate = join(tempDir(t, "gate-"), "gate");
  const { worktree, harness, taskNow, report } = await taskOnMain(t, undefined, undefined, {
    check: "true",
    land: `echo "bb-land-stages: Sync main | Recheck | Push"; echo "bb-land-stage: Sync main"; echo "bb-land-stage: Recheck"; echo "pnpm check: 12 suites"; ${whileGate(gate)}; echo "bb-land-stage: Push"; ${LAND}`,
  });
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  writeFileSync(gate, "");
  await harness.callRpc("built_decide", { threadId: "thr_task", version, decision: "approve", drifts: [], note: null });

  const recheck = await until(taskNow, (task) => moveOf(task, AT_REST).text === "Landing: Recheck", "the row's Recheck stage");
  assert.deepEqual(recheck.land?.stages, ["turn", "land:Sync main", "land:Recheck", "land:Push"]);
  assert.deepEqual(
    landingStages(recheck).map((row) => [row.label, row.state]),
    [["Wait for Claude to rest", "done"], ["Wait for the repo's turn", "done"], ["Sync main", "done"], ["Recheck", "now"], ["Push", "to come"]],
  );
  await until(taskNow, (task) => task.land?.line === "pnpm check: 12 suites", "the command's last line, which is no stage line");

  rmSync(gate);
  const landed = await until(taskNow, (task) => task.land?.state === "landed", "the landing's end");
  assert.deepEqual(landed.landTrail.map((entry) => entry.stage), ["rest", "turn", "land", "land:Sync main", "land:Recheck", "land:Push"]);
  assert.ok(landingStages(landed).every((row) => row.state === "done"));
});

test("a land command that prints no stage lines shows one stage, the land command runs", async (t) => {
  const gate = join(tempDir(t, "gate-"), "gate");
  const { worktree, harness, taskNow, report } = await taskOnMain(t, undefined, undefined, {
    check: "true",
    land: `${whileGate(gate)}; ${LAND}`,
  });
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  writeFileSync(gate, "");
  await harness.callRpc("built_decide", { threadId: "thr_task", version, decision: "approve", drifts: [], note: null });

  const running = await until(taskNow, (task) => moveOf(task, AT_REST).text === "Landing: land command", "the row's land command stage");
  await until(taskNow, (task) => task.land?.stages.length !== 0, "the host's stage list");
  assert.deepEqual((await taskNow()).land?.stages, ["turn", "land"]);
  assert.equal(landingStages(running).find((row) => row.state === "now")?.label, "Run the land command");
  rmSync(gate);
  await until(taskNow, (task) => task.land?.state === "landed", "the landing's end");
});

test("a failed check's stop shows on the check stage with its cause, and the session's fix starts a fresh list on the next try", async (t) => {
  const marks = tempDir(t, "marks-");
  const fixed = join(marks, "fixed");
  const { worktree, harness, taskNow, report, accept } = await taskOnMain(t, undefined, undefined, { check: `test -e ${fixed}`, quickCheck: "true" });
  commit(worktree, "PRICES.md", "a price\n");
  assert.equal(await accept(await report()), "blocked");

  const stopped = await taskNow();
  const rows = landingStages(stopped);
  const check = rows.find((row) => row.stage === "check");
  assert.equal(check?.state, "stopped", JSON.stringify(rows));
  assert.match(landText(stopped.land!), /^Claude fixes what stopped the landing \(try 1 of 3\): shop: its check failed on [0-9a-f]{7}\n/);
  assert.deepEqual(rows.map((row) => row.state), ["done", "done", "done", "stopped", "to come"]);

  // The session fixes it and rests: the next try's list starts again, with none of the stopped try's stages.
  writeFileSync(fixed, "");
  const tryStarted = Date.now();
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: "thr_task" }) } as never);
  const landed = await until(taskNow, (task) => task.land?.state === "landed" || task.land?.state === "stopped", "the next try's end");
  assert.equal(landed.land?.state, "landed");
  assert.deepEqual(landed.landTrail.map((entry) => entry.stage), ["rest", "turn", "rebase", "check", "fast-forward"]);
  assert.ok(landed.landTrail.slice(1).every((entry) => entry.at >= tryStarted), "the trail is the new try's");
});

test("a hold's stop shows on the stage it stopped as on purpose, with the hold's reason", async (t) => {
  const gate = join(tempDir(t, "gate-"), "gate");
  const { worktree, harness, taskNow, report } = await taskOnMain(t, undefined, undefined, { check: "true", land: `${whileGate(gate)}; ${LAND}` });
  t.after(() => rmSync(gate, { force: true }));
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  writeFileSync(gate, "");
  await harness.callRpc("built_decide", { threadId: "thr_task", version, decision: "approve", drifts: [], note: null });
  await until(taskNow, (task) => moveOf(task, AT_REST).text === "Landing: land command", "the land command's run");

  await harness.callRpc("task_defer", { threadId: "thr_task" } as never);
  const held = await until(taskNow, (task) => task.land?.state === "blocked", "the hold's stop");
  const land = landingStages(held).find((row) => row.stage === "land");
  assert.equal(land?.state, "stopped");
  assert.match(landText(held.land!), /^Stopped on purpose: .+\. It lands again once the hold ends\.$/);
});

test("a stage a land command starts that its list does not name, or with no list, is a row of its own, the one that runs", () => {
  const task = taskSchema.parse({
    landing: "main",
    built: { kind: "built", version: 1, status: "approved", body: { outcome: "x", changes: [{ text: "x" }], tryIt: ["x"], visible: false, doneWhen: [], checks: [], reviewedBy: [] } },
    land: { state: "landing", tries: 1, detail: null, stages: ["turn", "land"], at: 2 },
    landTrail: [{ stage: "rest", at: 1 }, { stage: "turn", at: 2 }, { stage: "land", at: 3 }, { stage: "land:Push", at: 4 }],
  });
  assert.equal(moveOf(task, AT_REST).text, "Landing: Push");
  assert.deepEqual(landingStages(task).map((row) => [row.label, row.state]), [
    ["Wait for Claude to rest", "done"], ["Wait for the repo's turn", "done"], ["Run the land command", "done"], ["Push", "now"],
  ]);
});

test("a check the landing skips, as on a commit the report checked whole, reads skipped once a later stage ran", () => {
  const task = taskSchema.parse({
    landing: "main",
    built: { kind: "built", version: 1, status: "approved", body: { outcome: "x", changes: [{ text: "x" }], tryIt: ["x"], visible: false, doneWhen: [], checks: [], reviewedBy: [] } },
    land: { state: "landing", tries: 1, detail: null, stages: ["turn", "rebase", "check", "fast-forward"], at: 2 },
    landTrail: [{ stage: "rest", at: 1 }, { stage: "turn", at: 2 }, { stage: "rebase", at: 3 }, { stage: "fast-forward", at: 4 }],
  });
  assert.deepEqual(landingStages(task).map((row) => row.state), ["done", "done", "done", "skipped", "now"]);
});
