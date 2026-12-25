// The stages of a landing on main, as the task records them while the plugin lands it: the row names the stage it is
// in, and the Evaluate sheet lists each one with its time.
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

test("a landing on main records its wait for rest, its turn, rebase, check and fast-forward with times, and the row names the stage it is in and each new last line its check prints", async (t) => {
  // The landing's check prints a line, then runs until the test removes a gate, twice: the test reads the task while the check runs.
  const dir = tempDir(t, "gates-");
  const [first, second] = [join(dir, "first"), join(dir, "second")];
  const { checkout, worktree, harness, taskNow, report, landWaits } = await taskOnMain(t, undefined, undefined, {
    check: `echo "suite one"; ${whileGate(first)}; printf '\\033[32msuite two\\033[0m\\n\\n'; ${whileGate(second)}`,
    quickCheck: "true",
  });
  commit(worktree, "PRICES.md", "a price\n");
  commit(checkout, "OTHER.md", "main moved on\n");
  const version = await report();
  writeFileSync(first, "");
  writeFileSync(second, "");
  await harness.callRpc("built_decide", { threadId: "thr_task", version, decision: "approve", drifts: [], note: null });

  const checking = await until(taskNow, (task) => moveOf(task, AT_REST).text === "Landing: check", "the row's check stage");
  const move = moveOf(checking, AT_REST);
  assert.equal(move.since, checking.landTrail.at(-1)!.at, "the row's clock counts from the check's start");
  assert.deepEqual(checking.landTrail.map((entry) => entry.stage), ["rest", "turn", "rebase", "check"]);
  assert.deepEqual(
    landingStages(checking).map((row) => [row.stage, row.state]),
    [["rest", "done"], ["turn", "done"], ["rebase", "done"], ["check", "now"], ["fast-forward", "to come"]],
  );

  const one = await until(taskNow, (task) => task.land?.line === "suite one", "the check's first line");
  assert.equal(landingStages(one).find((row) => row.state === "now")?.line, "suite one", "the running stage shows the line");
  assert.deepEqual(one.land?.lines, ["suite one"], "the record holds the last lines for the Land view");
  rmSync(first);
  await until(taskNow, (task) => task.land?.line === "suite two", "the check's next line, its colour codes and the blank line after it left out");

  rmSync(second);
  const landed = await until(taskNow, (task) => task.land?.state === "landed", "the landing's end");
  assert.deepEqual([landed.land?.line, landed.land?.lines], [null, []], "no line stays once the check ended");
  const stages = landed.landTrail.map((entry) => entry.stage);
  assert.deepEqual(stages, ["rest", "turn", "rebase", "check", "fast-forward"]);
  const times = landed.landTrail.map((entry) => entry.at);
  assert.deepEqual(times, [...times].sort((a, b) => a - b), "each stage starts after the one before it");
  assert.deepEqual(landed.land?.stages, ["turn", "rebase", "check", "fast-forward"]);
  const rows = landingStages(landed);
  assert.ok(rows.every((row) => row.state === "done" && row.ms !== null && row.ms >= 0), JSON.stringify(rows));
  assert.ok(landWaits.length > 0 && landWaits.every((ms) => ms <= LATEST_STAGE_MS), `the plugin asked for waits of ${landWaits.join(", ")} ms`);
});

test("a landing that waits its turn behind another task's landing on its repo names that task on the row and on the Evaluate sheet", async (t) => {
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

/** A land command's landing of the branch: rebase on main, then fast-forward the main checkout. */
const LAND = `git rebase -q main && git -C "$(git rev-parse --git-common-dir)/.." merge -q --ff-only "$(git rev-parse HEAD)"`;

test("a land command that prints its stage list and each stage is followed stage by stage, on the row and on the Evaluate sheet", async (t) => {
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

test("a hold stops a running landing on purpose: the land command's one stage shows the hold's reason, no try counts, the session is told to change no code, and main stays", async (t) => {
  const gate = join(tempDir(t, "gate-"), "gate");
  // The land command prints no stage lines.
  const { checkout, worktree, harness, taskNow, report, sent } = await taskOnMain(t, undefined, undefined, { check: "true", land: `${whileGate(gate)}; ${LAND}` });
  t.after(() => rmSync(gate, { force: true }));
  commit(worktree, "PRICES.md", "a price\n");
  const version = await report();
  const main = git(checkout, "rev-parse", "main");
  writeFileSync(gate, "");
  await harness.callRpc("built_decide", { threadId: "thr_task", version, decision: "approve", drifts: [], note: null });
  const running = await until(taskNow, (task) => moveOf(task, AT_REST).text === "Landing: land command" && task.land?.stages.length !== 0, "the land command's run and the host's stage list");
  assert.deepEqual(running.land?.stages, ["turn", "land"]);
  assert.equal(landingStages(running).find((row) => row.state === "now")?.label, "Run the land command");

  await harness.callRpc("task_defer", { threadId: "thr_task" } as never);
  const held = await until(taskNow, (task) => task.land?.state !== "landing", "the hold's stop");
  assert.deepEqual([held.land?.state, held.land?.tries], ["blocked", 0]);
  assert.equal(landingStages(held).find((row) => row.stage === "land")?.state, "stopped");
  assert.match(landText(held.land!), /^Stopped on purpose: .+\. It lands again once the hold ends\.$/);
  assert.equal(git(checkout, "rev-parse", "main"), main);
  const told = sent.find((text) => text.includes("stopped this task's landing on purpose")) ?? "";
  assert.match(told, /Change no code/, sent.join("\n---\n"));
  assert.ok(!sent.some((text) => text.includes("could not land")), sent.join("\n---\n"));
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
