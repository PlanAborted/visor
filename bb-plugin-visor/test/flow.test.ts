// Each project's start-to-landing time over the last 14 days, split into five parts, from its tasks' phases and
// the machine's waits for the heavy-suite slot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type Phase, type Task } from "../model/index.js";
import { createFlow } from "../domains/flow/index.js";
import { FLOW_WINDOW_MS, flowOf } from "../read/flow.js";

const NOW = 1_000;
const phases = (...entries: [Phase["phase"], number][]): Phase[] => entries.map(([phase, at]) => ({ phase, at }));

test("a project's landed tasks sum into building, user, slot, landing and stops, beside the median time to landing", () => {
  const tasks = [
    {
      threadId: "thr_a",
      projectId: "proj_cs",
      phases: phases(["building", 0], ["user", 100], ["building", 150], ["landing", 300], ["stop", 320], ["landing", 340], ["landed", 360]),
    },
    { threadId: "thr_b", projectId: "proj_cs", phases: phases(["building", 0], ["landed", 40]) },
    // Landed before the window, or not landed yet: neither counts.
    { threadId: "thr_old", projectId: "proj_cs", phases: phases(["building", -FLOW_WINDOW_MS - 500], ["landed", -FLOW_WINDOW_MS - 100]) },
    { threadId: "thr_open", projectId: "proj_cs", phases: phases(["building", 0], ["user", 500]) },
    { threadId: "thr_c", projectId: "proj_setup", phases: phases(["building", 0], ["landed", 80]) },
  ];
  const waits = [
    // thr_a's worktree waited 50 for the slot while it built: slot time, cut out of building.
    { start: 200, got: 250, folder: "/w/thr_a-1/.config" },
    // Another thread's wait is not thr_c's.
    { start: 10, got: 30, folder: "/w/thr_other-1/.config" },
  ];
  assert.deepEqual(flowOf(tasks, waits, NOW), [
    { projectId: "proj_cs", tasks: 2, parts: { building: 240, user: 50, others: 0, slot: 50, landing: 40, stops: 20 }, median: 200 },
    { projectId: "proj_setup", tasks: 1, parts: { building: 80, user: 0, others: 0, slot: 0, landing: 0, stops: 0 }, median: 80 },
  ]);
});

test("the flow reads every task that landed in the window, open or closed, and names each machine whose slot waits it could not read", async () => {
  const now = Date.now();
  const tasks: Record<string, Task> = {
    // Closed after it landed: only the index of every task holds it.
    thr_closed: taskSchema.parse({ phases: phases(["building", now - 300], ["landed", now - 100]) }),
    thr_open: taskSchema.parse({ phases: phases(["building", now - 50]) }),
  };
  const asked: string[] = [];
  const bb = {
    sdk: {
      projects: { list: async () => [{ id: "proj_cs", name: "Orbit", sources: [{ hostId: "host_1", path: "/a" }, { hostId: "host_2", path: "/b" }] }] },
    },
    log: { warn: () => undefined },
  } as never;
  const host = {
    call: async (_method: string, input: { since: number }, { hostId }: { hostId: string }) => {
      asked.push(`${hostId}@${now - input.since}`);
      if (hostId === "host_2") throw new Error("offline");
      return { waits: [{ start: now - 250, got: now - 200, folder: "/w/thr_closed-1/orbit" }] };
    },
  } as never;
  const flow = createFlow(bb, { host, wholeTasks: async () => Object.entries(tasks).map(([threadId, task]) => ({ threadId, task, thread: { id: threadId, projectId: "proj_cs" } as never })) });
  const read = await flow.read(now);
  assert.deepEqual(read, {
    projects: [{ projectId: "proj_cs", tasks: 1, parts: { building: 150, user: 0, others: 0, slot: 50, landing: 0, stops: 0 }, median: 200 }],
    unreadHosts: ["host_2"],
  });
  assert.deepEqual(asked, [`host_1@${FLOW_WINDOW_MS}`, `host_2@${FLOW_WINDOW_MS}`]);
});

test("time marked on others counts as on others, no longer as building", () => {
  const phases: Phase[] = [{ phase: "building", at: 0 }, { phase: "building", at: 100, on: "others" }, { phase: "building", at: 400 }, { phase: "landed", at: 500 }];
  assert.deepEqual(flowOf([{ threadId: "thr_a", projectId: "proj_cs", phases }], [], NOW), [
    { projectId: "proj_cs", tasks: 1, parts: { building: 200, user: 0, others: 300, slot: 0, landing: 0, stops: 0 }, median: 500 },
  ]);
});

test("held time counts in no part, nor in the time to landing", () => {
  const held: Phase[] = [{ phase: "building", at: 0 }, { phase: "user", at: 100, held: true }, { phase: "building", at: 400 }, { phase: "landed", at: 500 }];
  const [flow] = flowOf([{ threadId: "thr_a", projectId: "proj_cs", phases: held }], [], NOW);
  assert.deepEqual([flow!.parts.building, flow!.parts.user, flow!.median], [200, 0, 200]);
});
