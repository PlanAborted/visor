// The user's notes on the lines of a change: kept for every device, and sent at once to the task's session, before a landing and after it.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import plugin from "../server.js";
import { builtSchema, taskSchema, type ChangeState, type Task } from "../model/index.js";
import { notesWay } from "../read/notes.js";
import { workHost } from "./support/host.js";

const TASK = "thr_1";
const built = (status: string) => ({ kind: "built", version: 2, status, at: 1, note: null, body: builtSchema.parse({ outcome: "It works.", visible: false }) });
const NOTE = { repo: "web", path: "src/a.ts", side: "new", line: 5, code: "  const a = 1;", text: "Name it days." };

async function plugged(t: TestContext, task: object, archivedAt: number | null = null) {
  const sent: string[] = [];
  let fails = false;
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", environmentId: null, parentThreadId: null, archivedAt }),
        list: async () => [],
        update: async () => ({}),
        send: async ({ input }: { input: { text: string }[] }) => {
          if (fails) throw new Error("bb is away");
          sent.push(input[0]!.text);
          return {};
        },
      },
    } as never,
  });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ kind: "change", intent: "x", ...task }));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  const rpc = (name: string, input: object = {}) => harness.callRpc(name, { threadId: TASK, ...input });
  return { sent, rpc, notes: async () => ((await rpc("change_state")) as ChangeState).notes, fail: (now: boolean) => (fails = now) };
}

test("a note is kept until it is removed, and one press sends the rest with their lines and forgets them", async (t) => {
  const { rpc, notes, sent } = await plugged(t, {});
  await rpc("change_note", { note: NOTE });
  await rpc("change_note", { note: { ...NOTE, side: "old", line: 9, text: "Keep this one." } });
  await rpc("change_note", { note: { ...NOTE, text: "Never mind me." } });
  await rpc("change_unnote", { id: (await notes())[2]!.id });
  await rpc("change_send");
  assert.equal(sent.length, 1);
  assert.match(sent[0]!, /web\/src\/a\.ts, line 5 \("const a = 1;"\): Name it days\.\n.*removed line 9.*: Keep this one\./);
  assert.doesNotMatch(sent[0]!, /Never mind me/);
  assert.deepEqual(await notes(), []);
  await assert.rejects(rpc("change_send"), /sent already/);
});

test("a report that waits is sent back with the notes, as Ask for changes does", async (t) => {
  const { rpc, sent } = await plugged(t, { built: built("waiting") });
  await rpc("change_note", { note: NOTE });
  await rpc("change_send");
  const task = (await rpc("task_get")) as Task;
  assert.equal(task.built?.status, "sent-back");
  assert.match(task.built?.note ?? "", /Name it days\./);
  assert.match(sent[0]!, /is sent back/);
});

test("after a landing the notes ask for a change of what landed, in the user's own words", async (t) => {
  const { rpc, sent } = await plugged(t, { landing: "main", built: built("approved"), land: { state: "landed", tries: 1, detail: null, at: 1 } });
  await rpc("change_note", { note: NOTE });
  await rpc("change_send");
  assert.match(sent[0]!, /^Change this in what landed/);
});

test("a send that fails keeps the notes", async (t) => {
  const { rpc, notes, fail } = await plugged(t, {});
  await rpc("change_note", { note: NOTE });
  fail(true);
  await assert.rejects(rpc("change_send"), /bb is away/);
  assert.equal((await notes()).length, 1);
});

test("a closed task and merged pull requests take no notes, and say what does", async (t) => {
  const merged = taskSchema.parse({ kind: "change", opened: [{ repo: "web", url: "https://github.com/me/web/pull/1", number: 1, state: "merged" }] });
  assert.match((notesWay(merged, false) as { refusal: string }).refusal, /pull requests merged/);
  const { rpc, notes, sent } = await plugged(t, {}, 5);
  await rpc("change_note", { note: NOTE });
  await assert.rejects(rpc("change_send"), /closed/);
  assert.deepEqual([(await notes()).length, sent.length], [1, 0]);
});
