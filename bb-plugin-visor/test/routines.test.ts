// A routine that missed its work reaches the chief once. The night of 2026-12-22 is replayed from
// test/replay/triage-night.json: bb's own runs of a triage script every 5 minutes, and the Mac's power log of the same hours.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makePluginAgentConfigurationContext } from "@get-bb/plugin-sdk/testing";
import type { SleepSpan } from "../model/index.js";
import { sleepsIn } from "../host/wake.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const RUN = "thr_run";
const TASK = "thr_task";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** 2026-12-23 at 09:10 in Montreal: the morning after the night replayed. */
const NOW = Date.parse("2026-12-23T09:10:00-05:00");

interface Run {
  id: string;
  threadId: string | null;
  status: string;
  skipReason: string | null;
  error: string | null;
  startedAt: number;
  finishedAt: number | null;
}
const NIGHT = JSON.parse(readFileSync(new URL("./replay/triage-night.json", import.meta.url), "utf8")) as { runs: Run[]; events: string[] };
const NIGHT_SLEEPS = sleepsIn(NIGHT.events.join("\n"), NOW);

const run = (startedAt: number, over: Partial<Run> = {}): Run => ({ id: `run_${startedAt}`, threadId: null, status: "failed", skipReason: null, error: "Script exited with code 1: no login", startedAt, finishedAt: startedAt + MINUTE, ...over });
const worked = (startedAt: number) => run(startedAt, { status: "succeeded", error: null });

/** The laptop's one routine, daily unless a test says otherwise, with its runs newest first, on a Mac awake since 08:08. */
async function setUp(t: TestContext, runs: Run[], { sleeps = [] as SleepSpan[], routine = {} as Record<string, unknown>, threadStatus = "error", queue = [] as { state: string; payload: { kind: string }; waitingOn?: { kind: string } }[] } = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const world = {
    runs,
    sleeps,
    sleepReads: 0,
    knownFrom: 0,
    powerLogFails: false,
    wokeAt: NOW - HOUR - 2 * MINUTE,
    fullWake: true,
    chiefFails: false,
    routines: [{ id: "auto_1", projectId: "proj_1", name: "routine: nightly report", enabled: true, trigger: { triggerType: "schedule" }, nextRunAt: NOW + 3 * HOUR, updatedAt: 1, ...routine }] as Record<string, unknown>[],
  };
  const told: string[] = [];
  const pushes: string[] = [];
  const { bb, harness } = workHost(t, {
    agentSkillIds: ["run-task", "grilling"],
    experimental_callHostRpc: async ({ method, input }: { method: string; input: unknown }) => {
      if (method === "lastWake") return { at: world.wokeAt, fullWake: world.fullWake };
      if (method === "sleeps") {
        world.sleepReads += 1;
        if (world.powerLogFails) throw new Error("pmset failed");
        return { knownFrom: world.knownFrom, spans: world.sleeps.filter((span) => span.to >= (input as { since: number }).since) };
      }
      if (method === "slotQueue") return { runs: [] };
      throw new Error(`no stub for ${method}`);
    },
    sdk: {
      threads: {
        list: async () => [],
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, archivedAt: null, status: threadId === RUN ? threadStatus : "idle", originPluginId: threadId === RUN ? "automations" : null }),
        queue: { list: async () => queue },
        send: async (message: { threadId: string; input: { text: string }[] }) => {
          if (message.threadId !== CHIEF) return {};
          if (world.chiefFails) throw new Error("bb is busy");
          told.push(message.input.map((part) => part.text).join("\n"));
          return {};
        },
      },
      projects: { list: async () => [{ id: "proj_1", name: "pro", sources: [{ type: "local_path", hostId: "host_1", path: "/w/pro" }] }] },
      plugins: {
        callRpc: async ({ pluginId, method }: { pluginId: string; method: string }) => {
          if (method === "automations_overview") return { automations: world.routines.map((automation) => ({ automation, project: { id: "proj_1", name: "pro" } })) };
          if (method === "automations_runs") return { runs: world.runs, nextCursor: null };
          pushes.push(`${pluginId} ${method}`);
          return {};
        },
        getSettings: async () => ({ ok: true, schema: {}, values: {} }),
      },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  pushes.length = 0;
  const read = () => harness.runSchedule("routines");
  return { world, told, pushes, read, harness, kept: async () => [...(await bb.storage.kv.list("routine-fault:")), ...(await bb.storage.kv.list("run-failed:"))] };
}

test("the power log's sleeps last from the fall asleep to the next full wake, their DarkWakes included", () => {
  const at = (time: string) => Date.parse(`2026-12-22T${time}-05:00`);
  // The evening's full wakes, at 18:05:47 and 20:14:24, end the first two sleeps; the lid closed at 21:50:57.
  assert.deepEqual(NIGHT_SLEEPS.slice(0, 2).map((span) => span.to), [at("18:05:47"), at("20:14:24")]);
  assert.equal(NIGHT_SLEEPS[2]!.from, at("21:50:57"));
  assert.deepEqual(sleepsIn("2026-12-22 18:00:00 -0500 Wake Requests       \t[x]\n2026-12-22 18:01:00 -0500 Sleep               \tEntering", at("18:02:00")), [{ from: at("18:01:00"), to: at("18:02:00") }]);
  // A boot ends the sleep before it: no wake is logged for it.
  assert.deepEqual(sleepsIn("2026-12-22 18:01:00 -0500 Sleep               \tEntering\n2026-12-22 18:05:00 -0500 Start               \tpowerd process is started", at("19:00:00")), [{ from: at("18:01:00"), to: at("18:05:00") }]);
});

test("the night of 22 December tells nothing, though 18 of its runs failed", async (t) => {
  const failed = NIGHT.runs.filter((each) => each.status === "failed");
  assert.equal(failed.length, 18);
  // As the triage ran: every 5 minutes, with its quiet runs between.
  const night = await setUp(t, NIGHT.runs, { sleeps: NIGHT_SLEEPS, routine: { nextRunAt: NOW + 5 * MINUTE } });
  await night.read();
  // The failures alone, on a routine that runs next in 3 hours: only the sleeps keep them from the chief.
  night.world.runs = failed;
  night.world.routines[0]!.nextRunAt = NOW + 3 * HOUR;
  await night.read();
  assert.equal(night.world.sleepReads, 1);
  assert.deepEqual(night.told, []);
  // A failure a sleep explained is not read from the slow log again.
  await night.read();
  assert.equal(night.world.sleepReads, 1);
});

test("a daily run that failed awake reaches the chief once, with no notification, and again only after it worked", async (t) => {
  const first = run(NOW - 50 * MINUTE);
  const { world, told, pushes, read, kept } = await setUp(t, [first, worked(NOW - DAY)], { sleeps: NIGHT_SLEEPS });
  await read();
  await read();
  assert.equal(told.length, 1);
  assert.match(told[0]!, /routine: nightly report/);
  assert.match(told[0]!, /no login/);
  assert.match(told[0]!, /bb automation runs auto_1 --project proj_1/);
  assert.deepEqual(pushes, []);
  world.runs = [worked(NOW - 40 * MINUTE), first];
  await read();
  assert.deepEqual(await kept(), []);
  world.runs = [run(NOW - 30 * MINUTE), ...world.runs];
  await read();
  assert.equal(told.length, 2);
});

test("a daily run that failed asleep tells nothing, and one that failed awake before a later sleep is still told", async (t) => {
  const asleep = run(NOW - 5 * HOUR);
  const { world, told, read } = await setUp(t, [asleep], { sleeps: [{ from: asleep.startedAt + 1000, to: NOW - 2 * HOUR }] });
  await read();
  assert.deepEqual(told, []);
  world.runs = [asleep, run(NOW - 8 * HOUR, { error: "the awake one" })];
  await read();
  assert.equal(told.length, 1);
  assert.match(told[0]!, /the awake one/);
});

test("a run that started within a minute of a full wake tells nothing, and one that started later does", async (t) => {
  const failed = run(NOW - 2 * HOUR);
  const { world, told, read } = await setUp(t, [failed], { sleeps: [{ from: NOW - 5 * HOUR, to: failed.startedAt - MINUTE / 2 }] });
  await read();
  assert.deepEqual(told, []);
  world.runs = [run(NOW - 2 * HOUR + 2 * MINUTE)];
  await read();
  assert.equal(told.length, 1);
});

test("the hour a routine is given counts from its first failure awake, not from one a sleep explains", async (t) => {
  const asleep = run(NOW - 3 * HOUR);
  const { told, read } = await setUp(t, [run(NOW - 5 * MINUTE), asleep], { sleeps: [{ from: asleep.startedAt, to: NOW - 2 * HOUR }], routine: { nextRunAt: NOW + 5 * MINUTE } });
  await read();
  assert.deepEqual(told, []);
});

test("a failure older than the power log is not told as an awake one", async (t) => {
  const { world, told, read } = await setUp(t, [run(NOW - 9 * DAY)]);
  world.knownFrom = NOW - 7 * DAY;
  await read();
  assert.deepEqual(told, []);
});

test("a routine that is mid-run at each read is told once its failures last over an hour, and not before", async (t) => {
  const open = run(NOW - MINUTE, { status: "running", error: null, finishedAt: null });
  const { world, told, read } = await setUp(t, [open, run(NOW - 20 * MINUTE)]);
  await read();
  assert.deepEqual(told, []);
  world.runs = [...world.runs, run(NOW - 40 * MINUTE), run(NOW - 80 * MINUTE)];
  await read();
  assert.equal(told.length, 1);
  // Its first run after the told miss still goes on: it stays told.
  world.runs = [open];
  await read();
  world.runs = [run(NOW - MINUTE), run(NOW - 80 * MINUTE)];
  await read();
  assert.equal(told.length, 1);
});

test("a routine that runs again soon is told only once it failed for over an hour", async (t) => {
  const { world, told, read } = await setUp(t, [run(NOW - 5 * MINUTE), run(NOW - 50 * MINUTE)], { routine: { nextRunAt: NOW + 5 * MINUTE } });
  await read();
  assert.deepEqual(told, []);
  world.runs = [...world.runs, run(NOW - 70 * MINUTE)];
  await read();
  assert.equal(told.length, 1);
  assert.match(told[0]!, /last 3 runs failed/);
});

test("a switched-off routine tells nothing, one bb switched off at its failure does, and a run of one time does", async (t) => {
  const failed = run(NOW - 2 * HOUR);
  const { world, told, read, kept } = await setUp(t, [failed], { routine: { enabled: false, nextRunAt: null } });
  await read();
  assert.deepEqual(told, []);
  // A failure stamps the routine with its own end: that alone does not say who switched it off.
  world.routines[0]!.updatedAt = failed.finishedAt;
  await read();
  assert.deepEqual(told, []);
  world.runs = [{ ...failed, error: "Target thread thr_9 was deleted" }];
  await read();
  assert.equal(told.length, 1);
  world.runs = [failed];
  await read();
  assert.deepEqual(await kept(), []);
  world.routines[0]!.trigger = { triggerType: "once" };
  await read();
  assert.equal(told.length, 2);
});

test("a routine bb never started is told after an awake hour, and one bb cannot read is told", async (t) => {
  const { world, told, read, kept } = await setUp(t, [run(NOW - 3 * HOUR, { status: "running", error: null, finishedAt: null })], { routine: { nextRunAt: NOW - 2 * HOUR } });
  world.wokeAt = NOW - 30 * MINUTE;
  await read();
  assert.deepEqual(told, []);
  world.wokeAt = NOW - 3 * HOUR;
  await read();
  await read();
  assert.equal(told.length, 1);
  assert.match(told[0]!, /has not run/);
  world.routines = [{ id: "auto_2", projectId: "proj_1", name: "broken", problem: "invalid-stored-data" }];
  await read();
  assert.equal(told.length, 2);
  assert.match(told[1]!, /broken/);
  // The first routine is gone: nothing is kept of it.
  assert.deepEqual(await kept(), ["routine-fault:auto_2"]);
});

test("bb's skips: nothing to do and a run the user ended count as worked, a script cut by a restart does not", async (t) => {
  const skip = (skipReason: string) => run(NOW - 2 * HOUR, { status: "skipped", skipReason, error: null });
  const { world, told, read } = await setUp(t, []);
  for (const reason of ["empty output", "wakeAgent false", "interrupted: thread thr_9 was archived", "interrupted: thread thr_9 no longer exists", "cancelled: its message was deleted before it ran"]) {
    world.runs = [skip(reason), run(NOW - DAY)];
    await read();
    assert.deepEqual(told, [], reason);
  }
  world.runs = [skip("interrupted: the server restarted while the script was running")];
  await read();
  assert.equal(told.length, 1);
});

test("a failed run whose retry in its thread worked tells nothing, and one whose thread stopped on an error does", async (t) => {
  const runs = [run(NOW - HOUR, { status: "skipped", skipReason: "failed run run_1 is not re-run: a retry is due in thread thr_run", error: null }), run(NOW - 2 * HOUR, { threadId: RUN, error: "overloaded" })];
  await t.test("the retry worked", async (t) => {
    const { told, read } = await setUp(t, runs, { threadStatus: "idle" });
    await read();
    assert.deepEqual(told, []);
  });
  await t.test("the retry runs", async (t) => {
    const { told, read } = await setUp(t, runs, { threadStatus: "active" });
    await read();
    assert.deepEqual(told, []);
  });
  await t.test("the retry waits in bb's queue, as for the reset of a usage limit", async (t) => {
    const { told, read } = await setUp(t, runs.slice(1), { queue: [{ state: "scheduled", payload: { kind: "retry" } }] });
    await read();
    assert.deepEqual(told, []);
  });
  await t.test("bb gave the retry up", async (t) => {
    const { told, read } = await setUp(t, runs, { queue: [{ state: "failed_exhausted", payload: { kind: "retry" } }] });
    await read();
    assert.equal(told.length, 1);
  });
  await t.test("a newer message overtook the retry", async (t) => {
    const { told, read } = await setUp(t, runs, { queue: [{ state: "waiting", payload: { kind: "retry" }, waitingOn: { kind: "superseded" } }] });
    await read();
    assert.equal(told.length, 1);
  });
  await t.test("no retry worked", async (t) => {
    const { told, read } = await setUp(t, runs, { threadStatus: "error" });
    await read();
    assert.equal(told.length, 1);
    assert.match(told[0]!, /overloaded/);
  });
});

test("nothing is judged in a DarkWake, and a read or a notice that fails is tried again", async (t) => {
  const { world, told, read, kept } = await setUp(t, [run(NOW - 2 * HOUR)]);
  world.fullWake = false;
  await read();
  world.fullWake = true;
  world.powerLogFails = true;
  await read();
  world.powerLogFails = false;
  world.chiefFails = true;
  await read();
  assert.deepEqual(told, []);
  assert.deepEqual(await kept(), []);
  world.chiefFails = false;
  await read();
  assert.equal(told.length, 1);
});

test("a run bb marks succeeded, whose session said it failed, reaches the chief once", async (t) => {
  const { world, told, read, harness, kept } = await setUp(t, [run(NOW - 2 * HOUR, { threadId: RUN, status: "succeeded", error: null }), worked(NOW - DAY)]);
  await read();
  assert.deepEqual(told, []);
  await harness.callAgentTool("visor_run_failed", { why: "The site refused the login, so nothing was posted." }, { threadId: RUN });
  await read();
  await read();
  assert.equal(told.length, 1);
  assert.match(told[0]!, /The site refused the login/);
  // A later run did the work: the report goes with the fault.
  world.runs = [worked(NOW - HOUR), ...world.runs];
  await read();
  assert.deepEqual(await kept(), []);
});

test("only a routine's session gets the tool, and a task's call is refused", async (t) => {
  const { harness, kept } = await setUp(t, []);
  const toolsOf = async (id: string, pluginId: string | null) =>
    (await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id }, origin: { kind: null, pluginId } }))).tools.map((tool) => tool.name);
  assert.ok((await toolsOf(RUN, "automations")).includes("visor_run_failed"));
  assert.ok(!(await toolsOf(TASK, null)).includes("visor_run_failed"));
  assert.ok(!(await toolsOf(CHIEF, null)).includes("visor_run_failed"));
  const refused = await harness.callAgentTool("visor_run_failed", { why: "It failed." }, { threadId: TASK });
  assert.match(JSON.stringify(refused), /no run of a routine/);
  assert.deepEqual(await kept(), []);
});
