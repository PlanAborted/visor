// A Built report and its project check: the report call answers at once, the check runs as one host job per
// commit in the background, even across a reload of the plugin, and its outcome reaches the session as a notice.
// The check is real: it counts its runs in a file and waits for a release file the test writes.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { taskSchema, type Task } from "../model/index.js";
import { moveOf } from "../read/move.js";
import plugin from "../server.js";
import { commit, git, tempDir } from "./support/repo.js";
import { DRAWN, refusal } from "./support/host.js";
import { TASK, listThreads, taskOnMain, until } from "./support/task-on-main.js";

/** How long the test gives a second start to show in the count, had it spawned a check: far above the 0.1 s the count takes. */
const SECOND_RUN_MS = 1000;

const REPORT = {
  ...DRAWN, drafts: [], outcome: "The shop shows its price list.",
  result: [{ what: "The page", now: "It shows each price", was: "No page" }],
  approach: ["The page reads the prices from the shop."],
  changes: [{ text: "The page lists each price." }],
  tryIt: ["Open the shop."],
  visible: false,
  doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
  checks: [{ command: "true", passed: true, saw: "It passed." }],
  reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
  landTitle: "shop - show the price list",
};

const PASSED = "**The check passed, and the plugin recorded your Built report**";
const REFUSED = "**The plugin did not record your Built report**";

/** A check that counts its runs and runs until the test releases it. */
function heldCheck(t: TestContext, end = "echo checked") {
  const dir = tempDir(t, "longcheck-");
  const counter = join(dir, "counter");
  const release = join(dir, "release");
  return {
    // The check also ends once its folder is gone, so a test that ends while it holds leaves no process behind.
    command: `echo run >> ${counter}; while [ ! -f ${release} ] && [ -d ${dir} ]; do sleep 0.1; done; ${end}`,
    runs: () => (existsSync(counter) ? readFileSync(counter, "utf8").split("\n").filter(Boolean).length : 0),
    release: () => writeFileSync(release, ""),
  };
}

const taken = (answer: unknown) => assert.match(String(answer), /^The plugin took your report and runs the project check on shop [0-9a-f]{7}\./);

test("a report answers while its check runs, a second report starts no second check, and the outcome arrives as one notice", async (t) => {
  const check = heldCheck(t);
  const { worktree, harness, taskNow, sent } = await taskOnMain(t, undefined, undefined, { check: check.command });
  commit(worktree, "PRICES.md", "a price\n");

  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  await until(check.runs, (runs) => runs === 1, "the check's start");
  const running = await taskNow();
  assert.equal(running.built, null, "nothing is recorded while the check runs");
  assert.equal(running.checking?.state, "running");
  assert.equal(running.checking?.commits[0]?.commit, git(worktree, "rev-parse", "HEAD"));
  // The session reads the running check, its commit and start, from visor_show.
  const shown = JSON.parse(String(await harness.callAgentTool("visor_show", {}, { threadId: TASK }))) as { check: { state: string; commits: { repo: string; commit: string }[]; startedAt: number } };
  assert.deepEqual(
    { state: shown.check.state, commits: shown.check.commits.map(({ repo, commit }) => ({ repo, commit })), startedAt: shown.check.startedAt },
    { state: "running", commits: [{ repo: "shop", commit: git(worktree, "rev-parse", "HEAD") }], startedAt: running.checking?.at },
  );

  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  await new Promise((resolve) => setTimeout(resolve, SECOND_RUN_MS));
  assert.equal(check.runs(), 1, "a second report on the same commit runs no second check");

  check.release();
  const recorded = await until(taskNow, (task) => task.built !== null, "the report's record");
  assert.equal(recorded.built?.version, 1);
  assert.equal(recorded.built?.ran[0]?.exit, 0);
  await until(taskNow, (task) => task.checking?.state === "passed", "the check's end on the task");
  const ended = JSON.parse(String(await harness.callAgentTool("visor_show", {}, { threadId: TASK }))) as { check: { state: string; endedAt: number | null; outcome: string | null } };
  assert.equal(ended.check.state, "passed");
  assert.ok(ended.check.endedAt);
  assert.match(ended.check.outcome ?? "", /What was built, v1/);
  await until(() => sent.filter((text) => text.startsWith(PASSED)).length, (count) => count > 0, "the session's notice");
  assert.equal(sent.filter((text) => text.startsWith(PASSED)).length, 1, "the replaced report sends nothing");
});

test("a reload of the plugin mid-check starts no second check, and the report records once the check passes", async (t) => {
  const check = heldCheck(t);
  const { worktree, harness, sent } = await taskOnMain(t, undefined, undefined, { check: check.command });
  commit(worktree, "PRICES.md", "a price\n");
  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  await until(check.runs, (runs) => runs === 1, "the check's start");

  listThreads(t);
  const after = (await harness.reload(plugin)).harness;
  const taskNow = async () => (await after.callRpc("task_get", { threadId: TASK })) as Task;
  await new Promise((resolve) => setTimeout(resolve, SECOND_RUN_MS));
  assert.equal(check.runs(), 1, "the reload runs no second check");

  check.release();
  const recorded = await until(taskNow, (task) => task.built !== null, "the report's record after the reload");
  assert.equal(recorded.built?.version, 1);
  await until(() => sent.some((text) => text.startsWith(PASSED)), Boolean, "the session's notice");
});

test("a report on a new commit stops the earlier report's check, which sends no word, and records once its own passes", async (t) => {
  const check = heldCheck(t);
  const { worktree, harness, taskNow, sent } = await taskOnMain(t, undefined, undefined, { check: check.command });
  commit(worktree, "PRICES.md", "a price\n");
  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  await until(check.runs, (runs) => runs === 1, "the first check's start");

  commit(worktree, "PRICES.md", "a price\nanother price\n");
  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  await until(check.runs, (runs) => runs === 2, "the second check's start");
  check.release();
  const recorded = await until(taskNow, (task) => task.built !== null, "the report's record");
  assert.equal(recorded.built?.ran[0]?.commit, git(worktree, "rev-parse", "HEAD"));
  await until(() => sent.some((text) => text.startsWith(PASSED)), Boolean, "the session's notice");
  assert.ok(!sent.some((text) => text.startsWith(REFUSED)), sent.join("\n---\n"));
});

test("a report with files not committed is refused at once, and the task keeps the refusal", async (t) => {
  const check = heldCheck(t);
  const { worktree, harness, taskNow } = await taskOnMain(t, undefined, undefined, { check: check.command });
  writeFileSync(join(worktree, "LOOSE.md"), "not committed\n");
  assert.match(await refusal(harness, "visor_report_built", REPORT, { threadId: TASK }), /1 files in shop are not committed/);
  const task = await taskNow();
  assert.equal(task.checking?.state, "refused");
  assert.equal(check.runs(), 0);
});

test("a check that ends twice with no exit runs once more, then refuses the report in a notice", async (t) => {
  // The real check runs on, so the start again finds it running and never reuses an end.
  const check = heldCheck(t);
  let starts = 0;
  /** The host's own read of the job, past the stand-in: the test waits on it before the job's folder goes. */
  let readJob: (() => Promise<unknown>) | null = null;
  const { worktree, harness, taskNow, sent } = await taskOnMain(
    t,
    undefined,
    async (method, input, real) => {
      if (method === "checkStart") starts += 1;
      // The host reads the job as gone with no exit, each time: as when the machine went down under it.
      if (method === "checkWait") {
        readJob = () => real({ ...input, waitMs: 0 });
        return { state: "lost", exit: null, output: "suite started" };
      }
      return real(input);
    },
    { check: check.command },
  );
  commit(worktree, "PRICES.md", "a price\n");
  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  const told = await until(() => sent.find((text) => text.startsWith(REFUSED)), Boolean, "the refusal's notice");
  assert.match(told!, /ended twice with no exit, so the plugin runs it no more/);
  assert.equal(starts, 2, "the report's start, and one start again");
  assert.equal((await taskNow()).checking?.state, "refused");
  // The job still runs: it writes its exit into the worktree's git folder, so it ends before that folder goes.
  check.release();
  await until(() => readJob!(), (job) => (job as { state: string }).state === "ended", "the held check's end");
});

test("a replaced report whose wait ends on an error sends no word", async (t) => {
  const check = heldCheck(t);
  let replaced!: () => void;
  const replacedNow = new Promise<void>((resolve) => (replaced = resolve));
  let first = "";
  let lostRead = false;
  const { worktree, harness, taskNow, sent } = await taskOnMain(
    t,
    undefined,
    async (method, input, real) => {
      const asked = input as { commit?: string; path?: string };
      // The first report's wait holds until a later report took its place, then reads its job as lost, and its start
      // again fails: the wait ends on an error, after its report was replaced.
      if (method === "checkWait" && asked.commit === first) {
        await replacedNow;
        lostRead = true;
        return { state: "lost", exit: null, output: "" };
      }
      if (method === "checkStart" && lostRead) throw new Error("the host went down");
      return real(input);
    },
    { check: check.command },
  );
  commit(worktree, "PRICES.md", "a price\n");
  first = git(worktree, "rev-parse", "HEAD");
  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  commit(worktree, "PRICES.md", "a price\nanother price\n");
  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  replaced();
  check.release();
  await until(taskNow, (task) => task.built !== null, "the later report's record");
  await until(() => sent.some((text) => text.startsWith(PASSED)), Boolean, "the later report's notice");
  assert.ok(!sent.some((text) => text.startsWith(REFUSED)), sent.join("\n---\n"));
});

test("a check that fails after the answer refuses the report in a notice, and nothing is recorded", async (t) => {
  const check = heldCheck(t, "echo 1 test failed; exit 1");
  const { worktree, harness, taskNow, sent } = await taskOnMain(t, undefined, undefined, { check: check.command });
  commit(worktree, "PRICES.md", "a price\n");
  taken(await harness.callAgentTool("visor_report_built", REPORT, { threadId: TASK }));
  check.release();
  await until(() => sent.find((text) => text.startsWith(REFUSED)), Boolean, "the refusal's notice");
  assert.match(sent.find((text) => text.startsWith(REFUSED))!, /The check of shop failed \(exit 1\)/);
  const task = await taskNow();
  assert.equal(task.built, null);
  assert.equal(task.checking?.state, "refused");
});

test("a task whose report's check runs at rest is the plugin's move, never a send-on", () => {
  const steps = [{ title: "Show the price list", owner: "claude", check: "The list loads.", state: "done", proof: "Saw it." }];
  const body = { ...REPORT, diagram: null };
  const rest = { working: false, pending: false };
  assert.equal(moveOf(taskSchema.parse({ steps, checking: { body, at: 1 } }), rest).text, "The plugin runs the check");
  assert.notEqual(moveOf(taskSchema.parse({ steps, checking: { body, at: 1, state: "passed" } }), rest).text, "The plugin runs the check");
  assert.notEqual(moveOf(taskSchema.parse({ steps }), rest).text, "The plugin runs the check");
});
