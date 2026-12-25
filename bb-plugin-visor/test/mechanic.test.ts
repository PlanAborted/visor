// A mechanic task: an ask that names every act and changes no repo. The chief starts it on a fresh worktree in a
// git project, in the folder itself otherwise; its session runs the ask with no intent, plan or steps, asks through Go and question cards, and the plugin
// closes it once the session reported it done and rests. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { storedTaskSchema, type Task } from "../model/index.js";
import { moveOf, STOPPED_SHORT } from "../read/move.js";
import { workflowOf } from "../read/workflow.js";
import { sessionKindOf } from "../read/tier.js";
import plugin from "../server.js";
import { GO, REASONS, call, DRAWN, refusal, WORK_PLUGIN_THREAD, workHost } from "./support/host.js";
import { SENDER_KEY } from "../kernel/notice.js";
import { GO_READ_MS } from "../domains/decisions/index.js";

const CHIEF = "thr_chief";
const CHECKOUT = "/code/api";
const ASK = "Move SHOP-2990 to Blocked and comment that it waits on the partner key";

/** What the fake bb terminal of a Go shows: its command still running, or ended with its end line. */
const goOutput = { ended: false };

async function host(t: TestContext) {
  goOutput.ended = false;
  const spawned: { environment: unknown; prompt: string }[] = [];
  const closed: string[] = [];
  const sent: { threadId: string; text: string }[] = [];
  let onArchived: () => void = () => undefined;
  const archived = new Promise<void>((resolve) => (onArchived = resolve));
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_api", environmentId: "env_1", parentThreadId: CHIEF, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        list: async () => [],
        update: async () => ({}),
        spawn: async (args: { environment: unknown; prompt: string }) => (spawned.push(args), { id: `thr_new${spawned.length}` }),
        send: async (input: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId: input.threadId, text: input.input[0]?.text ?? "" }), {}),
        archive: async ({ threadId }: { threadId: string }) => (closed.push(threadId), onArchived(), { archivedThreadIds: [threadId] }),
        stop: async () => ({}),
      },
      // The real-system hook runs on the host of the thread's environment.
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: CHECKOUT }) },
      terminals: {
        create: async () => ({ id: "term_go00000001" }),
        list: async () => ({ sessions: [] }),
        output: async () => ({
          chunks: [{ seq: 1, dataBase64: Buffer.from(goOutput.ended ? "moved\n[Go finished: exit 0]\n% " : "moving...").toString("base64") }],
          closeReason: null,
          exitCode: null,
          nextSeq: 2,
          status: "running",
          truncated: false,
        }),
      },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: CHECKOUT, isDefault: true }] }] },
    } as never,
    settings: { projects: JSON.stringify({}) },
    experimental_callHostRpc: ({ method }) => {
      if (method === "repoRoot") return { root: CHECKOUT, checkout: CHECKOUT, name: "api", branch: "feat/an-old-branch" };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  // The Visor plugin thread exists already: the closes counted here are the tasks' alone.
  await bb.storage.kv.set(SENDER_KEY, WORK_PLUGIN_THREAD);
  await plugin(bb);
  const taskNow = async (threadId: string) => (await harness.callRpc("task_get", { threadId })) as Task;
  return { harness, spawned, closed, archived, taskNow, sent };
}

test("the chief starts a mechanic task in a git project on a worktree of the default branch, never the checkout's branch, and the task is mechanic from its first moment", async (t) => {
  const { harness, spawned, taskNow } = await host(t);
  const started = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "api", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "mechanic", quote: ASK }, { threadId: CHIEF });
  assert.match(String(started), /Started a mechanic task on thread thr_new1/);
  assert.deepEqual(spawned[0]?.environment, { type: "host", hostId: "host_1", workspace: { type: "managed-worktree", baseBranch: { kind: "default" } } });
  assert.equal((await taskNow("thr_new1")).kind, "mechanic");
  assert.match(String(await harness.callAgentTool("visor_begin", { keys: ["SHOP-2990"], title: "Block SHOP-2990" }, { threadId: "thr_new1" })), /This is a mechanic task: it runs the ask at once/);
});

test("a mechanic task refuses an intent, a plan, a step and a report, and edits no repo", async (t) => {
  const { harness } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "api", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "mechanic", quote: ASK }, { threadId: CHIEF });
  const on = { threadId: "thr_new1" };
  const refused = async (tool: string, input: Record<string, unknown>) => assert.match(await refusal(harness, tool, input, on), /This is a mechanic task/, tool);
  await refused("visor_intent", { asStated: true, ask: ASK, intent: "SHOP-2990 reads Blocked.", done: ["It reads Blocked."] });
  await refused("visor_propose_plan", {
    intent: "SHOP-2990 reads Blocked.",
    context: [{ text: "It reads In Progress." }],
    approach: [{ text: "Move it." }],
    steps: [{ title: "Move the ticket", owner: "claude" }],
    ...DRAWN, risk: { reversible: true, undo: "Move it back.", reach: "One ticket." },
    stakes: { approachOpen: false, wideReach: false },
    changesData: false, renames: [], realSystems: [],
  });
  await refused("visor_step", { number: 1, state: "doing" });
  await refused("visor_report_answer", { drafts: [], answer: "It reads Blocked.", findings: [{ text: "It reads Blocked.", source: "SHOP-2990" }], read: ["The ticket."] });
  const edits = await harness.runCli(["edits", "thr_new1"]);
  assert.match(edits.stdout ?? "", /^no\nThis is a mechanic task/);
});

test("a mechanic task with no brief asks a question card, which waits on the user until answered", async (t) => {
  const { harness, taskNow } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "api", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "mechanic", quote: ASK }, { threadId: CHIEF });
  const on = { threadId: "thr_new1" };
  const asked = await harness.callAgentTool("visor_ask", { ...REASONS, plain: "Which status do you want?", question: "Which status?", options: [{ label: "Blocked", effect: "a" }, { label: "On hold", effect: "b" }], reversible: true }, on);
  assert.match(String(asked), /The question is in the task's panel/);
  const task = await taskNow("thr_new1");
  assert.equal(task.brief, null);
  assert.equal(task.decisions[0]?.status, "waiting");
  assert.equal(moveOf(task, { working: false, pending: false }).group, "needs-you");
  assert.match(await refusal(harness, "visor_finish", { report: "Moved SHOP-2990 to Blocked.", left: [] }, on), /still waits on the user/);
});

test("a mechanic task finishes on its report once no Go waits, and closes once its session rests", async (t) => {
  const { harness, closed, archived, taskNow } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "api", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "mechanic", quote: ASK }, { threadId: CHIEF });
  const on = { threadId: "thr_new1" };
  // Until it finishes, a mechanic task at rest is sent on to finish its ask: it never waits to be sized.
  assert.equal(moveOf(await taskNow("thr_new1"), { working: false, pending: false }).text, "Send Claude on to finish the ask");
  await call(harness, "visor_go", { ...GO, command: "acli jira workitem transition --key SHOP-2990 --status Blocked", folder: CHECKOUT, why: "Move SHOP-2990 to Blocked." }, on);
  assert.match(await refusal(harness, "visor_finish", { report: "Moved SHOP-2990 to Blocked.", left: [] }, on), /still waits on the user/);
  assert.match(await refusal(harness, "visor_finish", { report: "x", left: [] }, { threadId: "thr_change" }), /ends only a mechanic task/);
  const card = (await taskNow("thr_new1")).decisions[0];
  await harness.callRpc("decision_answer", { threadId: "thr_new1", id: card?.id, choice: 1, note: null });
  await call(harness, "visor_finish", { report: "Moved SHOP-2990 to Blocked; it reads Blocked.", left: [] }, on);
  assert.deepEqual(closed, [], "it closes once its session rests, not during its turn");
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: "thr_new1" }) } as never);
  await Promise.race([archived, new Promise((_, reject) => setTimeout(() => reject(new Error("the task did not close")), 10_000).unref())]);
  assert.deepEqual(closed, ["thr_new1"]);
  // Its closed row ends on its report.
  assert.equal(moveOf(await taskNow("thr_new1"), { working: false, pending: false, archived: true }).text, "Moved SHOP-2990 to Blocked; it reads Blocked.");
});

test("a mechanic task that stops short of its ask stays open on the user, and the chief is told what is left", async (t) => {
  const { harness, closed, taskNow, sent } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "api", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "mechanic", quote: ASK }, { threadId: CHIEF });
  const on = { threadId: "thr_new1" };
  const left = ["Make the repo and its first commit: a mechanic task writes no repo."];
  assert.match(await call(harness, "visor_finish", { report: "Scrubbed the copy; stopped before git init.", left }, on), /stays open in the user's On you/);
  const toChief = sent.filter((each) => each.threadId === CHIEF);
  assert.equal(toChief.length, 1);
  assert.match(toChief[0]?.text ?? "", /stopped short of its ask/);
  assert.match(toChief[0]?.text ?? "", /ends this one from the menu on its page/);
  assert.match(toChief[0]?.text ?? "", /Make the repo and its first commit/);
  // It brings what is left to the user, and never starts another task for it.
  assert.match(toChief[0]?.text ?? "", /Bring what is left to the user with visor_chief_bring/);
  assert.doesNotMatch(toChief[0]?.text ?? "", /Start the task/);
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: "thr_new1" }) } as never);
  for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(closed, [], "a task that stopped short never closes by itself");
  const move = moveOf(await taskNow("thr_new1"), { working: false, pending: false });
  assert.deepEqual([move.group, move.text], ["needs-you", STOPPED_SHORT]);
  assert.match(await refusal(harness, "visor_finish", { report: "Again.", left: [] }, on), /finished already/);
  assert.equal(sent.filter((each) => each.threadId === CHIEF).length, 1, "a second finish tells the chief nothing more");
  // The words of its first ask start no task for what it left: that is the user's to start.
  assert.match(
    await refusal(harness, "visor_chief_start", { goal: { fit: "none" }, project: "api", title: "Make the repo", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK }, { threadId: CHIEF }),
    /stopped short of the ask this word of the user's made: bring what it left to the user/,
  );
  const rows = workflowOf(await taskNow("thr_new1"), { working: false, pending: false });
  assert.deepEqual(rows.filter((row) => row.key.startsWith("left-")).map((row) => [row.state, row.title]), [["you", left[0]]]);
});

test("a task stored under the kind's older name, quick, reads back as mechanic", () => {
  assert.equal(storedTaskSchema.parse({ kind: "quick" }).kind, "mechanic");
});

test("a mechanic task runs on the answer task's session values: it changes no repo, and has no tier", () => {
  assert.equal(sessionKindOf({ kind: "mechanic", tier: null, swarm: null }), "answer");
  assert.equal(sessionKindOf({ kind: "change", tier: null, swarm: null }), "light");
  // A quick change has no session values of its own: it runs on light's.
  assert.equal(sessionKindOf({ kind: "change", tier: { level: "quick", why: "named" }, swarm: null }), "light");
});

// A close that never comes fails at the time limit, not by hanging the run.
test("a mechanic task whose Go ends after its report closes only once the plugin recorded the Go's end", { timeout: 10_000 }, async (t) => {
  const { harness, closed, archived, taskNow } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "api", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "mechanic", quote: ASK }, { threadId: CHIEF });
  const on = { threadId: "thr_new1" };
  await call(harness, "visor_go", { ...GO, command: "acli jira workitem transition --key SHOP-2990 --status Blocked", folder: CHECKOUT, why: "Move SHOP-2990 to Blocked." }, on);
  const card = (await taskNow("thr_new1")).decisions[0];
  // The Go watcher's clock is the test's: its read of the terminal comes at a tick, never after a real wait.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await harness.callRpc("decision_answer", { threadId: "thr_new1", id: card?.id, choice: 0, note: null });
  assert.match(await refusal(harness, "visor_finish", { report: "Moved SHOP-2990 to Blocked.", left: [] }, on), /A Go command still runs in term_go00000001/);
  // The terminal prints the end line, and the watcher has not read it yet: closing now would send its notice to an archived thread.
  goOutput.ended = true;
  assert.match(await refusal(harness, "visor_finish", { report: "Moved SHOP-2990 to Blocked.", left: [] }, on), /A Go command still runs in term_go00000001/);
  t.mock.timers.tick(GO_READ_MS);
  for (let turn = 0; (await taskNow("thr_new1")).decisions[0]?.goEnd === null && turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await taskNow("thr_new1")).decisions[0]?.goEnd, 0);
  assert.deepEqual(closed, []);
  await call(harness, "visor_finish", { report: "Moved SHOP-2990 to Blocked.", left: [] }, on);
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: "thr_new1" }) } as never);
  await archived;
  assert.deepEqual(closed, ["thr_new1"]);
});
