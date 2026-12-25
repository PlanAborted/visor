// The session cap through the real plugin: under Automatic, at most the cap of the chief's children work at once,
// the highest-ranked ones. A lower-ranked child past the cap pauses at a safe point and resumes when a place frees.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Task } from "../model/index.js";
import { CAP_WHY } from "../domains/chief/cap.js";
import plugin from "../server.js";
import { listedOpen, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
/** Oldest first: with nothing else to go by, the oldest ranks first. */
const TASKS = ["thr_first", "thr_second", "thr_third"];

async function host(t: TestContext, sessionCap: number, stored: (id: string) => Task = () => taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] })) {
  const status: Record<string, string> = Object.fromEntries(TASKS.map((id) => [id, "active"]));
  const archived = new Set<string>();
  /** What reached each task's session. */
  const told: Record<string, string[]> = {};
  const { bb, harness } = workHost(t, {
    settings: { sessionCap },
    sdk: {
      threads: {
        list: listedOpen,
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: threadId === CHIEF ? null : CHIEF, status: status[threadId] ?? "idle", archivedAt: archived.has(threadId) ? 1 : null, createdAt: TASKS.indexOf(threadId) }),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => {
          (told[threadId] ??= []).push(input.map((each) => each.text).join("\n"));
          return {};
        },
        update: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  // Listed in another order than their ranks: only the rank picks which one pauses.
  await bb.storage.kv.set("index", ["thr_third", "thr_first", "thr_second"]);
  for (const id of TASKS) await bb.storage.kv.set(`task:${id}`, stored(id));
  await plugin(bb);
  const hold = async (id: string) => ((await harness.callRpc("task_get", { threadId: id })) as Task).hold;
  const settled = async () => {
    for (let turn = 0; turn < 300; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  const event = async (name: "thread.active" | "thread.idle", id: string) => {
    await harness.emitThreadEvent(name, { thread: makeThreadResponse({ id }) } as never);
    await settled();
  };
  return { harness, status, archived, told, hold, settled, event };
}

test("with a cap of 2 and 3 working children, the lowest-ranked pauses; a short rest frees no place, a closed task does", async (t) => {
  const { harness, status, archived, told, hold, settled, event } = await host(t, 2);
  // Off, the cap holds nothing: Automatic turns it on.
  await event("thread.active", "thr_third");
  assert.equal(await hold("thr_third"), null);
  await harness.callRpc("chief_automatic", { on: true });
  await settled();
  assert.deepEqual([await hold("thr_first"), await hold("thr_second")], [null, null]);
  assert.deepEqual([(await hold("thr_third"))?.how, (await hold("thr_third"))?.why, (await hold("thr_third"))?.resumes], ["paused", CAP_WHY, "chief"]);
  assert.match(told.thr_third?.at(-1) ?? "", /safe point[^]*resumes you when a place frees under the session cap/);

  // The paused one winds down, and the first rests between turns on a move the plugin sends it on with: no place frees.
  status.thr_third = "idle";
  status.thr_first = "idle";
  await event("thread.idle", "thr_first");
  assert.equal((await hold("thr_third"))?.why, CAP_WHY, "a short rest of a higher-ranked task resumes nothing");

  // The first closes: its place frees, and the third resumes.
  archived.add("thr_first");
  await event("thread.idle", "thr_first");
  assert.equal(await hold("thr_third"), null);
  assert.match(told.thr_third?.at(-1) ?? "", /resumes this task/);
});

test("the user's Urgent on a task the cap paused resumes it, and pauses the last working one in the order in its place", async (t) => {
  const { harness, told, hold, settled } = await host(t, 2);
  await harness.callRpc("chief_automatic", { on: true });
  await settled();
  assert.equal((await hold("thr_third"))?.why, CAP_WHY);
  await harness.callRpc("priority_set", { threadId: "thr_third", level: "urgent" });
  await settled();
  assert.equal(await hold("thr_third"), null);
  assert.equal((await hold("thr_second"))?.why, CAP_WHY);
  assert.match(told.thr_third?.at(-1) ?? "", /resumes this task/);
});

test("with the cap at 0, every task the cap paused resumes", async (t) => {
  const pausedThird = (id: string) =>
    taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }], hold: id === "thr_third" ? { how: "paused", by: "chief", why: CAP_WHY, at: 1, resumes: "chief" } : null });
  const { harness, hold, settled } = await host(t, 0, pausedThird);
  await harness.callRpc("chief_automatic", { on: true });
  await settled();
  assert.deepEqual([await hold("thr_first"), await hold("thr_second"), await hold("thr_third")], [null, null, null]);
});

test("a swarm holds one place while its parts build, its lead at rest or not, and none once they are in", async (t) => {
  const part = (name: string) => ({ name, builds: `The ${name}.`, repo: null, owns: [`src/${name}`], needs: [] });
  const swarmOf = (landed: string[]) => ({ branch: "swarm/thr_first", split: [part("store"), part("page")], threads: {}, landed });
  const steps = [{ title: "Build it", owner: "claude" }];
  for (const [landed, held] of [[["store"], CAP_WHY], [["store", "page"], undefined]] as const) {
    const { harness, status, hold, settled } = await host(t, 2, (id) => taskSchema.parse(id === "thr_first" ? { steps: [{ ...steps[0], state: "waiting", note: "its parts", onUser: false }], swarm: swarmOf([...landed]) } : { steps }));
    status.thr_first = "idle";
    await harness.callRpc("chief_automatic", { on: true });
    await settled();
    assert.equal(await hold("thr_first"), null);
    assert.equal((await hold("thr_third"))?.why, held, `with ${landed.join(" and ")} in`);
  }
});

test("the cap pauses a task in place of a lower-ranked swarm whose parts are out, and sends on such a lead it had paused", async (t) => {
  const split = [{ name: "store", builds: "The store.", repo: null, owns: ["src/store"], needs: [] }];
  const steps = [{ title: "Build it", owner: "claude" }];
  const capped = { how: "paused", by: "chief", why: CAP_WHY, at: 1, resumes: "chief", quote: null };
  for (const before of [null, capped]) {
    const { harness, status, hold, settled } = await host(t, 2, (id) => taskSchema.parse(id === "thr_third" ? { steps, hold: before, swarm: { branch: "swarm/thr_third", split, threads: {}, landed: [] } } : { steps }));
    status.thr_third = "idle";
    await harness.callRpc("chief_automatic", { on: true });
    await settled();
    assert.deepEqual([(await hold("thr_first"))?.why, (await hold("thr_second"))?.why, (await hold("thr_third"))?.why], [undefined, CAP_WHY, undefined]);
  }
});
