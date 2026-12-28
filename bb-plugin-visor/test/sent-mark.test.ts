// The mark of the move a session was last sent on (domains/sessions/index.ts#markSent): it alone tells a row that goes on
// by itself from one that rests there again, so each change of what the chief's state says of it is published. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { CHIEF_CHANGED, taskSchema, type Rest } from "../model/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

const TASK = "thr_task";
const MARK = `sent-on:${TASK}`;
const SENT = "Start step 1";
const RECORD = { steps: [{ title: "Paint the shed", owner: "claude" }] };

/** The plugin on one task at rest, with the mark it was sent on, and how to wait until something holds. rows: what its chat holds. */
async function resting(t: TestContext, mark: string, { rest = null as Rest | null, rows = [] as object[] } = {}) {
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: null }),
        update: async () => ({}),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map((id) => makeThreadResponse({ id, archivedAt: null })),
        send: async () => ({}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ ...RECORD, rest }));
  await bb.storage.kv.set("index", [TASK]);
  await bb.storage.kv.set(MARK, mark);
  await plugin(bb);
  const told = () => harness.realtimeSignals.filter(({ channel }) => channel === CHIEF_CHANGED).length;
  const until = async (holds: () => boolean) => { for (let turn = 0; turn < 200 && !holds(); turn += 1) await new Promise((resolve) => setImmediate(resolve)); };
  const sent = async () => ((await harness.callRpc("chief_get", null)) as { sent: Record<string, string> }).sent[TASK];
  return { bb, harness, told, until, sent };
}

test("a task opened again brings its mark back, and each window is told to read it", async (t) => {
  const { harness, told, until, sent } = await resting(t, SENT);
  const thread = { thread: makeThreadResponse({ id: TASK }) } as never;
  await harness.emitThreadEvent("thread.archived", thread);
  assert.equal(await sent(), undefined);
  const before = told();
  await harness.emitThreadEvent("thread.unarchived", thread);
  await until(() => told() > before);
  assert.ok(told() > before, "no window was told");
  assert.equal(await sent(), SENT);
});

test("a task replaced by bb visor set is one no session was sent on, and each window is told", async (t) => {
  const { harness, told, sent } = await resting(t, SENT);
  const before = told();
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify(RECORD)])).exitCode, 0);
  assert.equal(await sent(), undefined);
  assert.ok(told() > before, "no window was told");
  // With no mark left, the next one changes nothing a window draws.
  const after = told();
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify(RECORD)])).exitCode, 0);
  assert.equal(told(), after);
});

test("the user's word that ends a rest forgets the mark with it, and each window is told", async (t) => {
  const rows: object[] = [];
  const at = Date.now();
  const { harness, told, until, sent } = await resting(t, SENT, { rows, rest: { on: "user", needs: "Your reaction", why: "It decides what comes next.", by: "session", at, move: SENT } });
  assert.equal(await sent(), SENT);
  const before = told();
  rows.push({ kind: "conversation", role: "user", initiator: "user", text: "I like it.", createdAt: at + 1 });
  await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: TASK }) } as never);
  await until(() => told() > before);
  assert.ok(told() > before, "no window was told");
  assert.equal(await sent(), undefined);
});
