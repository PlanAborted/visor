// The task store as the panes and a session reach it: every task in the index, closing a task, and the notes a
// session keeps for after a reset. bb is the SDK's fake host; the host answers workLeft with filesLeft.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { storedTaskSchema, taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { call, refusal, workHost } from "./support/host.js";
import { createNameCheck, NAME_BUDGET, NAME_RULE } from "../domains/tasks/name.js";

/** The title a routine's script opens its card with: two words, as the time report's own. */
const ASK_TITLE = "Report meetings";

const TASK = "thr_task";
const OTHER = "thr_other";

type Row = { kind: string; role: string; initiator: string; senderThreadId: string | null; text: string; createdAt: number };
const said = (text: string, senderThreadId: string | null = null): Row => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId, text, createdAt: 1 });

async function plugged(t: TestContext, filesLeft = 0, projects = "{}", rows: Row[] = []) {
  const archived: string[] = [];
  const stopped: string[] = [];
  const titled: string[] = [];
  /** The visible children bb lists under each thread, and each parent the plugin gave a thread. */
  const children: Record<string, { id: string; status: string }[]> = {};
  const parents: Record<string, string | null> = {};
  const { bb, harness } = workHost(t, {
    settings: { projects },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", environmentId: "env_1", parentThreadId: null, archivedAt: archived.includes(threadId) ? 1 : null }),
        update: async ({ threadId, title, parentThreadId }: { threadId: string; title?: string; parentThreadId?: string | null }) => {
          if (title) titled.push(title);
          if (parentThreadId !== undefined) parents[threadId] = parentThreadId;
          return {};
        },
        list: async ({ parentThreadId }: { parentThreadId?: string }) => (parentThreadId ? (children[parentThreadId] ?? []) : []),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        archive: async ({ threadId }: { threadId: string }) => (archived.push(threadId), { archivedThreadIds: [threadId] }),
        unarchive: async ({ threadId }: { threadId: string }) => (archived.splice(archived.indexOf(threadId), 1), {}),
        stop: async ({ threadId }: { threadId: string }) => (stopped.push(threadId), {}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }) },
      projects: { list: async () => [] },
    } as never,
    experimental_callHostRpc: ({ method }) => {
      if (method === "workLeft") return { branch: "task", base: "main", files: filesLeft, commits: 0 };
      if (method === "readFiles") return { files: [] };
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: "/code/shop", name: "shop", branch: "task" };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await plugin(bb);
  return { bb, harness, archived, stopped, titled, children, parents };
}

test("tasks_all gives each open task by its thread, and skips one the open index names but the store lacks", async (t) => {
  const { bb, harness } = await plugged(t);
  await bb.storage.kv.set("index", [TASK, OTHER, "thr_gone", "thr_closed"]);
  await bb.storage.kv.set("index:open", [TASK, OTHER, "thr_gone"]);
  await bb.storage.kv.set("task:thr_closed", taskSchema.parse({ intent: "A closed task." }));
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ intent: "The first task." }));
  await bb.storage.kv.set(`task:${OTHER}`, taskSchema.parse({ intent: "The second task.", kind: "answer" }));
  const all = (await harness.callRpc("tasks_all", null)) as Record<string, Task>;
  assert.deepEqual(Object.keys(all), [TASK, OTHER]);
  assert.equal(all[TASK]?.intent, "The first task.");
  assert.equal(all[OTHER]?.kind, "answer");
});

test("a task visor_begin starts enters the index", async (t) => {
  const { harness } = await plugged(t);
  assert.deepEqual(await harness.callRpc("tasks_all", null), {});
  await call(harness, "visor_begin", { title: "Check the price lists" }, { threadId: TASK });
  assert.deepEqual(Object.keys((await harness.callRpc("tasks_all", null)) as Record<string, Task>), [TASK]);
});

test("visor_begin refuses a name wider than its sidebar row, measured in bb's font, and takes a short one", async (t) => {
  const { harness, titled } = await plugged(t, 0, "{}", [said("Work on SHOP-3025")]);
  // A ticket's whole title, as a session would copy it: its width, never its count of characters, is refused.
  const whole = await refusal(harness, "visor_begin", { keys: ["SHOP-3025"], title: "Let a customer who booked through the partner app still see the booking" }, { threadId: TASK });
  assert.match(whole, /does not fit on one line of the sidebar: it is \d+ px too wide at \d+ px/);
  // Narrow letters fit where as many wide ones do not.
  assert.equal(typeof (await call(harness, "visor_begin", { title: "illi ".repeat(7).trim() }, { threadId: OTHER })), "string");
  await refusal(harness, "visor_begin", { title: "WWWW ".repeat(7).trim() }, { threadId: OTHER });
  // A character bb's font lacks is drawn in another font, whose width cannot be read.
  // Each refusal names the characters its own name holds; letters of Inter's other subsets are drawn and measured.
  assert.match(await refusal(harness, "visor_begin", { title: "修复" }, { threadId: OTHER }), /holds "修", "复", which bb's font does not draw/);
  assert.match(await refusal(harness, "visor_begin", { title: "Ship it 🚀" }, { threadId: OTHER }), /holds "🚀", which/);
  await call(harness, "visor_begin", { title: "Popravi čitanje" }, { threadId: OTHER });
  assert.deepEqual(titled, ["illi illi illi illi illi illi illi", "Popravi čitanje"]);
  await call(harness, "visor_begin", { keys: ["SHOP-3025"], title: "Partner bookings" }, { threadId: TASK });
  assert.equal(titled.at(-1), "SHOP-3025 Partner bookings");
});

test("visor_begin takes the title a routine's script opens its card with", async (t) => {
  const { harness, titled } = await plugged(t);
  await call(harness, "visor_begin", { title: ASK_TITLE, kind: "mechanic" }, { threadId: TASK });
  assert.deepEqual(titled, [ASK_TITLE]);
});

test("visor_begin refuses in a worktree of a frozen repo and names the live folder", async (t) => {
  const { harness } = await plugged(t, 0, JSON.stringify({ "/code/shop": { frozen: "/live/shop" } }));
  const refused = await refusal(harness, "visor_begin", { title: "Check the price lists" }, { threadId: TASK });
  assert.match(refused, /\/code\/shop is frozen: its work moved to \/live\/shop/);
  assert.deepEqual(await harness.callRpc("tasks_all", null), {}, "a refused begin keeps no task");
});

test("visor_begin names again a task that began before its repo was frozen", async (t) => {
  const { bb, harness } = await plugged(t, 0, JSON.stringify({ "/code/shop": { frozen: "/live/shop" } }));
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ kind: "change" }));
  await call(harness, "visor_begin", { title: "Check the price lists" }, { threadId: TASK });
});

test("visor_begin refuses a key neither the ask nor the user in the thread names, and takes it once the user names it", async (t) => {
  const rows = [said("/run-task shop-1240: show the price lists"), said("Drop SHOP-1241, it is not this task's.", "thr_chief")];
  const { harness } = await plugged(t, 0, "{}", rows);
  const refused = await refusal(harness, "visor_begin", { keys: ["SHOP-1240", "SHOP-1241"], title: "Show the price lists" }, { threadId: TASK });
  assert.match(refused, /^SHOP-1241: neither the ask nor the user in this thread names it/);
  assert.deepEqual(await harness.callRpc("tasks_all", null), {}, "a refused begin keeps no task");
  await call(harness, "visor_begin", { keys: ["SHOP-1240"], title: "Show the price lists" }, { threadId: TASK });
  rows.push(said("Add SHOP-124 too."));
  assert.match(await refusal(harness, "visor_begin", { keys: ["SHOP-1240", "SHOP-1241"], title: "Show the price lists" }, { threadId: TASK }), /^SHOP-1241:/, "SHOP-124 names no SHOP-1241");
  rows.push(said("Add SHOP-1241_fix too."));
  await call(harness, "visor_begin", { keys: ["SHOP-1240", "SHOP-1241"], title: "Show the price lists" }, { threadId: TASK });
  assert.deepEqual(((await harness.callRpc("tasks_all", null)) as Record<string, Task>)[TASK]?.keys, ["SHOP-1240", "SHOP-1241"]);
});

test("task_close archives and stops a thread with no work left", async (t) => {
  const { bb, harness, archived, stopped } = await plugged(t, 0);
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ intent: "A finished task." }));
  assert.deepEqual(await harness.callRpc("task_close", { threadId: TASK, anyway: false }), { closed: true, left: [] });
  assert.deepEqual(archived, [TASK]);
  assert.deepEqual(stopped, [TASK]);
});

test("task_close keeps a thread whose worktree holds work, unless the user closes it anyway", async (t) => {
  const { bb, harness, archived, stopped } = await plugged(t, 2);
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ intent: "A task with edits left." }));
  const left = [{ branch: "task", base: "main", files: 2, commits: 0, repo: "task", problem: null }];
  assert.deepEqual(await harness.callRpc("task_close", { threadId: TASK, anyway: false }), { closed: false, left });
  assert.deepEqual(archived, []);
  assert.deepEqual(await harness.callRpc("task_close", { threadId: TASK, anyway: true }), { closed: true, left });
  assert.deepEqual(archived, [TASK]);
  assert.deepEqual(stopped, [TASK]);
});

test("work closed in bb before it landed is ended by the user's press, which archives nothing again, or opens again", async (t) => {
  const { bb, harness, archived, stopped } = await plugged(t, 2);
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ intent: "A finished task." }));
  const ended = async () => ((await harness.callRpc("task_get", { threadId: TASK })) as Task).ended;
  archived.push(TASK);
  assert.deepEqual(await harness.callRpc("task_close", { threadId: TASK, anyway: true }), { closed: true, left: [] });
  assert.deepEqual([archived, stopped, typeof (await ended())], [[TASK], [], "number"]);
  await harness.callRpc("task_open", { threadId: TASK });
  assert.deepEqual([archived, await ended()], [[], null]);
  // Opened again in bb itself, it is no longer ended either: closed there once more, its work asks again.
  await harness.callRpc("task_close", { threadId: TASK, anyway: true });
  assert.equal(typeof (await ended()), "number");
  await harness.emitThreadEvent("thread.unarchived", { thread: { id: TASK } } as never);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(await ended(), null);
});

test("task_close with no chief makes a child task still open a top thread before the archive, and leaves a finished child", async (t) => {
  const { bb, harness, archived, children, parents } = await plugged(t, 0);
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ intent: "A research that ended." }));
  await bb.storage.kv.set(`task:${OTHER}`, taskSchema.parse({ intent: "The change it started." }));
  await bb.storage.kv.set("index:open", [TASK, OTHER]);
  children[TASK] = [{ id: OTHER, status: "idle" }, { id: "thr_finished", status: "idle" }];
  assert.deepEqual(await harness.callRpc("task_close", { threadId: TASK, anyway: false }), { closed: true, left: [] });
  assert.deepEqual(parents, { [OTHER]: null });
  assert.deepEqual(archived, [TASK]);
});

test("visor_carry_over replaces the notes kept before, and visor_show gives them back", async (t) => {
  const { harness } = await plugged(t);
  await call(harness, "visor_begin", { title: "Check the price lists" }, { threadId: TASK });
  await call(harness, "visor_carry_over", { notes: ["The old note."] }, { threadId: TASK });
  const kept = await harness.callAgentTool("visor_carry_over", { notes: ["npm test runs the suite.", "The list lives in prices/."] }, { threadId: TASK });
  assert.match(String(kept), /^Kept\./);
  assert.deepEqual(((await harness.callRpc("task_get", { threadId: TASK })) as Task).carry, ["npm test runs the suite.", "The list lives in prices/."]);
  const shown = JSON.parse(String(await harness.callAgentTool("visor_show", {}, { threadId: TASK }))) as { carryOver: string[] };
  assert.deepEqual(shown.carryOver, ["npm test runs the suite.", "The list lives in prices/."]);
});

test("visor_carry_over refuses an empty list, and keeps any count of notes", async (t) => {
  const { harness } = await plugged(t);
  await call(harness, "visor_begin", { title: "Check the price lists" }, { threadId: TASK });
  await assert.rejects(harness.callAgentTool("visor_carry_over", { notes: [] }, { threadId: TASK }));
  assert.equal(typeof (await harness.callAgentTool("visor_carry_over", { notes: Array.from({ length: 20 }, (_, at) => `Note ${at}.`) }, { threadId: TASK })), "string");
});

test("a task part the store cannot read is logged once and keeps its stored value through a write", async (t) => {
  const { bb, harness } = await plugged(t);
  await call(harness, "visor_begin", { title: "Check the price lists" }, { threadId: TASK });
  const badPlan = { kind: "plan", version: "two", status: "waiting" };
  const stored = await bb.storage.kv.get<Record<string, unknown>>(`task:${TASK}`);
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, plan: badPlan });
  assert.equal(((await harness.callRpc("task_get", { threadId: TASK })) as Task).plan, null);
  await call(harness, "visor_carry_over", { notes: ["The list lives in prices/."] }, { threadId: TASK });
  const written = await bb.storage.kv.get<Record<string, unknown>>(`task:${TASK}`);
  assert.deepEqual(written?.plan, badPlan);
  assert.deepEqual(written?.carry, ["The list lives in prices/."]);
  const warnings = harness.logEntries.filter((entry) => entry.level === "warn" && entry.message.includes(`the plan of ${TASK} cannot be read`));
  assert.equal(warnings.length, 1);
});

test("the stored task holds every field of the task, so a read never strips one", () => {
  assert.deepEqual(Object.keys(storedTaskSchema.shape).sort(), Object.keys(taskSchema.shape).sort());
});

test("a name states its budget in characters, and a refused name says how many of its characters fit", () => {
  const check = createNameCheck();
  assert.match(NAME_RULE, new RegExp(`at most ${NAME_BUDGET} characters of plain words`));
  // Names the sidebar refused in use, cut to the budget, fit.
  for (const logged of ["Check settings profiles against schema", "Hide billing buttons when Stripe is off", "Chief resets itself on the user's word"]) {
    assert.equal(check(logged.slice(0, NAME_BUDGET)), null, logged);
  }
  const name = "Hide billing buttons when Stripe is off";
  const [, fit, of, prefix] = /Its first (\d+) of (\d+) characters fit \("([^"]*)"\)/.exec(check(name) ?? "") ?? [];
  assert.equal(Number(of), name.length);
  assert.equal(prefix, name.slice(0, Number(fit)));
  assert.equal(check(name.slice(0, Number(fit))), null);
  assert.notEqual(check(name.slice(0, Number(fit) + 1)), null);
});
