// The sessions the plugin starts run in Full Access, apart from a folder whose
// projects setting names "auto" (the work repos, whose checker reads the user's
// go in the chat). The chief's own messages carry its project's mode.
// bb is the SDK's fake host, with two projects and the chief.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { PermissionMode } from "../model/index.js";
import { createChief, type ChiefDeps } from "../domains/chief/index.js";
import plugin from "../server.js";
import { aRepo, call, INSTALLED_HERE, noticeVia, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const SETUP = "/code/visor";
const PRO = "/code/work";

async function host(t: TestContext) {
  const spawned: { projectId: string; permissionMode?: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_code", parentThreadId: null, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        list: async () => [],
        update: async () => ({}),
        spawn: async (args: { projectId: string; permissionMode?: string }) => (spawned.push(args), { id: `thr_new${spawned.length}` }),
      },
      projects: {
        list: async () => [
          { id: "proj_code", name: "code", sources: [{ type: "local_path", hostId: "host_1", path: "/code" }] },
          { id: "proj_setup", name: "visor", sources: [{ type: "local_path", hostId: "host_1", path: SETUP }] },
          { id: "proj_pro", name: "pro", sources: [{ type: "local_path", hostId: "host_1", path: PRO }] },
        ],
      },
    } as never,
    settings: { projects: JSON.stringify({ [SETUP]: { landing: "main", check: "none" }, [PRO]: { landing: "pull-request", permissionMode: "auto" } }) },
    experimental_callHostRpc: ({ method, input }) => {
      if (method === "readFiles") return { files: [] };
      if (method === "repoRoot") return aRepo(input);
      // Every folder reads as the setup's, so the chief starts a task in each with no quote.
      if (method === "missingFiles") return { missing: [] };
      if (method === "originAhead") return { base: "main", ahead: 0 };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("automatic", true);
  await plugin(bb);
  return { harness, spawned };
}

test("a task starts in Full Access, and in auto in a folder that names auto", async (t) => {
  const { harness, spawned } = await host(t);
  for (const project of ["visor", "pro"]) {
    await call(harness, "visor_chief_start", { goal: { fit: "none" }, project, title: "Start a task", summary: "The work you asked for is done.", ask: "Fix the quote check", kind: "change" }, { threadId: CHIEF });
  }
  assert.deepEqual(
    spawned.map(({ projectId, permissionMode }) => ({ projectId, permissionMode })),
    [
      { projectId: "proj_setup", permissionMode: "full" },
      { projectId: "proj_pro", permissionMode: "auto" },
    ],
  );
});

test("the chief starts in its project's mode, and its wake and notices carry that mode, so a chief made before switches", async () => {
  const kv = new Map<string, unknown>();
  const spawned: { projectId: string; permissionMode?: string }[] = [];
  const sent: { threadId: string; permissionMode?: string }[] = [];
  const bb = {
    storage: { kv: { get: async (key: string) => kv.get(key), set: async (key: string, value: unknown) => void kv.set(key, value) } },
    realtime: { publish: () => undefined },
    onDispose: () => undefined,
    events: { on: () => undefined },
    agents: { registerTool: () => undefined, configure: () => undefined },
    background: { schedule: () => undefined },
    sdk: {
      plugins: INSTALLED_HERE,
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_code", archivedAt: null, deletedAt: null }),
        spawn: async (args: { projectId: string; permissionMode?: string }) => (spawned.push(args), { id: CHIEF }),
        send: async (args: { threadId: string; permissionMode?: string }) => void sent.push(args),
      },
    },
  } as unknown as BbPluginApi;
  const modes: Record<string, PermissionMode> = { proj_code: "full", proj_pro: "auto" };
  const deps = {
    bb,
    notice: noticeVia(bb),
    records: { all: async () => [] },
    readTask: async () => null,
    updateTask: async (_threadId: string, change: (task: unknown) => unknown) => change({}),
    openThreads: async () => [],
    remember: async () => undefined,
    asSaid: (_quote: string, work: () => Promise<unknown>) => work(),
    asChief: (_reason: string, work: () => Promise<unknown>) => work(),
    holdsSetup: async () => false,
    handlers: {},
    modeOf: async (projectId: string) => modes[projectId] ?? "full",
    sessions: async () => ({}),
    runAs: async () => undefined,
    onSettingsChange: () => undefined,
    startedAs: async () => undefined,
  } as unknown as ChiefDeps;
  const chief = await createChief(deps);
  await chief.start("proj_code");
  await chief.wake();
  await chief.notify("thr_task", { title: "A task changed" });
  assert.deepEqual(spawned.map((each) => each.permissionMode), ["full"]);
  assert.deepEqual(sent.map((each) => each.permissionMode), ["full", "full"]);
  // The chief's project now names auto: its next message carries auto.
  modes.proj_code = "auto";
  await chief.wake();
  assert.equal(sent.at(-1)?.permissionMode, "auto");
});
