// Why a session rests: said once with visor_rest, it holds the send-on back, stays through a reset of the context, and
// ends once someone writes to the session or its record moves on.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import plugin from "../server.js";
import { taskSchema, type Rest, type Task } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { workHost } from "./support/host.js";
import { until } from "./support/until.js";

const TASK = "thr_task";
const REACTION = { on: "user", needs: "Your reaction to round two", why: "Round two is on the page, and what you like decides round three." };
type Row = { kind: string; role: string; initiator: string; senderThreadId?: string; text: string; createdAt: number };

/** The idle handler runs its work without awaiting it: let it finish. */
async function settled(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let turn = 0; turn < 300 && !(await done()); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** A plugin on a throwaway host, with one task on its second step. Each message sent reaches the timeline at once. */
async function host(t: TestContext, { resetAt = 0, usedTokens = 1, rest = null as Rest | null, wrote = null as string | null } = {}) {
  const rows: Row[] = [];
  const sent: string[] = [];
  const cleared = { count: 0 };
  let clock = Date.now();
  const reach = (text: string, senderThreadId?: string) => rows.push({ kind: "conversation", role: "user", initiator: senderThreadId ? "agent" : "user", senderThreadId, text, createdAt: (clock += 1000) });
  const { bb, harness } = workHost(t, {
    settings: { resetAt },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", parentThreadId: null }),
        update: async () => ({}),
        list: async () => [{ id: TASK, archivedAt: null, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } }],
        send: async ({ threadId, input, senderThreadId }: { threadId: string; input: { text: string }[]; senderThreadId?: string }) => {
          if (threadId === TASK) {
            sent.push(input[0]!.text);
            reach(input[0]!.text, senderThreadId);
          }
          return {};
        },
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: { usedTokens, modelContextWindow: 100 } }),
        clearContext: async () => ((cleared.count += 1), {}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  const steps = [{ title: "Read the page", owner: "claude", state: "done", proof: "Read." }, { title: "Draw the page", owner: "claude", state: "doing" }];
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps, rest }));
  if (wrote) reach(wrote);
  await bb.storage.kv.set("index", [TASK]);
  await bb.storage.kv.set("index:open", [TASK]);
  await plugin(bb);
  // The load sends on what it finds at rest, but past no reason.
  if (!rest || wrote) await until(() => sent.length, (count) => count > 0, "the session sent on at load");
  const atLoad = sent.splice(0);
  await bb.storage.kv.set(`sent-on:${TASK}`, "");
  const task = async () => (await bb.storage.kv.get(`task:${TASK}`)) as Task;
  const event = (name: "thread.idle" | "thread.active") => harness.emitThreadEvent(name, { thread: makeThreadResponse({ id: TASK }) } as never);
  const rests = (reason: object) => harness.callAgentTool("visor_rest", reason, { threadId: TASK });
  return { bb, atLoad, sent, cleared, reach, task, event, rests, call: (name: string, input: object) => harness.callAgentTool(name, input, { threadId: TASK }) };
}

/** What a tool answered, as one text: a refusal is an object. */
const refused = (answer: unknown) => JSON.stringify(answer);

/** Long enough for the idle handler's whole work, where a test proves that nothing was sent. */
const quiet = () => settled(() => false);

test("a session that says why it rests is not sent on, and one that says nothing is, with the way to say it", async (t) => {
  const { sent, event, rests, task } = await host(t);
  assert.match(String(await rests(REACTION)), /^Kept/);
  await event("thread.idle");
  await quiet();
  assert.deepEqual(sent, []);
  const move = moveOf(await task(), { working: false, pending: false, settling: true, sent: null });
  assert.deepEqual([move.group, move.text, move.action], ["needs-you", REACTION.needs, null]);

  const silent = await host(t);
  await silent.event("thread.idle");
  await settled(() => silent.sent.length > 0);
  assert.match(silent.sent[0]!, /Go on with step 2.*visor_rest/s);
});

test("the reason stays through a reset of the context, whose ask for notes answers nothing", async (t) => {
  const { sent, cleared, event, rests, task, call } = await host(t, { resetAt: 50, usedTokens: 90 });
  await rests(REACTION);
  await event("thread.idle");
  await settled(() => sent.length > 0);
  assert.match(sent[0]!, /context is cleared at the end of this turn/);
  await event("thread.active");
  await call("visor_carry_over", { notes: ["The page is at port 4000."] });
  await event("thread.idle");
  await settled(() => cleared.count > 0);
  await quiet();
  assert.equal(cleared.count, 1);
  assert.equal((await task()).rest?.needs, REACTION.needs);
  assert.equal(sent.length, 1, "nothing sends the session on past its reason");
});

test("the reason ends once the user writes, and the session is sent on again if it then stops with none", async (t) => {
  const { sent, reach, event, rests, task } = await host(t);
  await rests(REACTION);
  await event("thread.idle");
  reach("I like the second one.");
  await event("thread.active");
  await settled(async () => (await task()).rest === null);
  assert.equal((await task()).rest, null);
  await event("thread.idle");
  await settled(() => sent.length > 0);
  assert.match(sent[0]!, /Go on with step 2/);
});

test("the reason explains one move: it ends as the task's record moves on", async (t) => {
  const { rests, task, call } = await host(t);
  await rests(REACTION);
  await call("visor_step", { number: 2, state: "waiting", note: "The supplier" });
  assert.equal((await task()).rest, null);
});

test("visor_rest refuses what the record already says, a needs too long for a row, and a chief who is not there", async (t) => {
  const { bb, rests, call } = await host(t);
  assert.match(refused(await rests({ ...REACTION, needs: "Your reaction to the whole of round two" })), /at most 32 characters/);
  assert.match(refused(await rests({ ...REACTION, on: "chief" })), /No chief has this task/);
  // A chief wakes for its own children alone: a task another thread started would wait on nobody.
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  assert.match(refused(await rests({ ...REACTION, on: "chief" })), /No chief has this task/);
  await call("visor_step", { number: 2, state: "waiting", note: "The supplier" });
  assert.match(refused(await rests(REACTION)), /already says what it waits for: .*Waits on The supplier/);
});

test("a message that came while the plugin was not loaded ends the reason at its start", async (t) => {
  const rest: Rest = { ...REACTION, on: "user", by: "session", at: 1, move: "Go on with step 2" };
  const { atLoad, task } = await host(t, { rest, wrote: "I like the second one." });
  assert.equal((await task()).rest, null);
  assert.match(atLoad[0]!, /Go on with step 2/);
});
