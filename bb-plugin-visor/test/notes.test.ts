// The user's notes on the lines of a change: kept for every device, and sent at once to the task's session, before a landing and after it.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import plugin from "../server.js";
import { builtSchema, taskSchema, type ChangeState, type Task } from "../model/index.js";
import { notesWay, NotesWay } from "../read/notes.js";
import { workHost } from "./support/host.js";

const TASK = "thr_1";
const built = (status: string) => ({ kind: "built", version: 2, status, at: 1, note: null, body: builtSchema.parse({ outcome: "It works.", visible: false }) });
const NOTE = { repo: "web", path: "src/a.ts", side: "new", line: 5, code: "  const a = 1;", text: "Name it days." };

const CHIEF = "thr_chief";
const LANDED = { landing: "main", built: built("approved"), land: { state: "landed", tries: 1, detail: null, at: 1 } };

async function plugged(t: TestContext, task: object, { archivedAt = null, chief = false }: { archivedAt?: number | null; chief?: boolean } = {}) {
  const sent: string[] = [];
  const to: string[] = [];
  const rows: object[] = [];
  let fails = false;
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", environmentId: null, parentThreadId: null, archivedAt }),
        list: async () => [],
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        update: async () => ({}),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => {
          if (fails) throw new Error("bb is away");
          sent.push(input[0]!.text);
          to.push(threadId);
          rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: input[0]!.text, createdAt: Date.now() });
          return {};
        },
      },
    } as never,
  });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ kind: "change", intent: "x", ...task }));
  await bb.storage.kv.set("index", [TASK]);
  if (chief) await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const rpc = (name: string, input: object = {}) => harness.callRpc(name, { threadId: TASK, ...input });
  return { sent, to, harness, rpc, notes: async () => ((await rpc("change_state")) as ChangeState).notes, fail: (now: boolean) => (fails = now) };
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
  const { rpc, sent, harness } = await plugged(t, LANDED);
  await rpc("change_note", { note: NOTE });
  await rpc("change_send");
  assert.match(sent[0]!, /^Change this in what landed/);
  // The session opens its task again on the note's own words, and on none of the plugin's round them.
  const reopen = (quote: string) => harness.callAgentTool("visor_reopen", { quote }, { threadId: TASK, projectId: "proj_1", turnId: "turn_1" } as never);
  assert.match(JSON.stringify(await reopen("Change this in what landed")), /not in what the user wrote/);
  await reopen("Name it days.");
  assert.equal(((await rpc("task_get")) as Task).reopened?.quote, "Name it days.");
});

test("a send that fails keeps the notes", async (t) => {
  const { rpc, notes, fail } = await plugged(t, {});
  await rpc("change_note", { note: NOTE });
  fail(true);
  await assert.rejects(rpc("change_send"), /bb is away/);
  assert.equal((await notes()).length, 1);
});

test("a closed task's notes go to the chief, who starts a task for them, and stay kept while there is none", async (t) => {
  const alone = await plugged(t, LANDED, { archivedAt: 5 });
  await alone.rpc("change_note", { note: NOTE });
  await assert.rejects(alone.rpc("change_send"), /no chief/);
  assert.deepEqual([(await alone.notes()).length, alone.sent.length], [1, 0]);

  const { rpc, notes, sent, to } = await plugged(t, LANDED, { archivedAt: 5, chief: true });
  await rpc("change_note", { note: NOTE });
  await rpc("change_send");
  assert.deepEqual([to, await notes()], [[CHIEF], []]);
  assert.match(sent[0]!, /^Start a task that changes this in what "thr_1" \(@thread:thr_1\) built\.[^]*Name it days\./);
});

test("merged pull requests send notes to the chief, and a change on its way to main takes none", () => {
  const task = (fields: object) => taskSchema.parse({ kind: "change", ...fields });
  const merged = task({ opened: [{ repo: "web", url: "https://github.com/me/web/pull/1", number: 1, state: "merged" }] });
  assert.deepEqual(notesWay(merged, false), { way: NotesWay.chief });
  const accepted = { landing: "main", built: built("approved") };
  for (const land of [null, { ...LANDED.land, state: "landing" }]) assert.match((notesWay(task({ ...accepted, land }), false) as { refusal: string }).refusal, /landing now/);
  assert.deepEqual(notesWay(task({ ...accepted, land: { ...LANDED.land, state: "blocked" } }), false), { way: NotesWay.steer });
});
