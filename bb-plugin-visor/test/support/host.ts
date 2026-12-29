// The SDK's fake host for the visor plugin, disposed once the test ends, and its tool calls read
// as text: a refusal is a value the SDK returns, so a set-up call made through `call` that bb
// refuses fails the test where it happens.
import { pictureHandlers } from "../../host/pictures.js";
import type { TestContext } from "node:test";
import { createFakePluginHost, type CreateFakePluginHostOptions, type FakePluginHarness, type FakePluginHost } from "@get-bb/plugin-sdk/testing";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { buildHandlers } from "../../host/build.js";
import { noticePart, type Kernel } from "../../kernel/index.js";
import { until } from "./until.js";
import { BRIEF, call, fakeSdk, GO, GROUNDING, WORK_PLUGIN_THREAD } from "./tools.js";

export { BRIEF, call, DRAWN, GO, GROUNDING, INSTALLED_HERE, OPENED, REASONS, refusal, SHAPED, WORK_PLUGIN_THREAD } from "./tools.js";


type HostCall = Parameters<NonNullable<CreateFakePluginHostOptions["experimental_callHostRpc"]>>[0];
const pictureSizes = pictureHandlers.pictureSizes as unknown as (input: unknown) => Promise<unknown>;
const unseenFiles = buildHandlers.unseenFiles as unknown as (input: unknown) => Promise<{ missing: string[] }>;


/**
 * The kernel's notice for a hand-made bb, which has no Visor plugin thread to make: the real builder's text, sent
 * as the kernel sends it, from the Visor plugin thread or the task it is about.
 */
export const noticeVia =
  (bb: BbPluginApi): Kernel["notice"] =>
  async (threadId, content, { mode = "queue-if-active", about, permissionMode, agentOnly = false } = {}) =>
    void (await bb.sdk.threads.send({
      threadId,
      mode,
      ...(permissionMode ? { permissionMode } : {}),
      originPluginId: "visor",
      senderThreadId: about ?? WORK_PLUGIN_THREAD,
      input: [noticePart(content, agentOnly)],
    }));

/** What the host's repoRoot answers for a folder that is a repo's main checkout, on main. */
export const aRepo = (input: unknown) => {
  const { path } = input as { path: string };
  return { root: path, checkout: path, name: path.split("/").pop() ?? path, branch: "main" };
};

/**
 * A fake host for the plugin "visor", disposed after the test, which removes its storage folder. Whether a
 * grounding's files are on the machine is answered by the real host entry, on the thread's storage machine,
 * unless the test stubs storageLocation itself.
 */
export function workHost(t: TestContext, options: CreateFakePluginHostOptions = {}): FakePluginHost {
  const stub = options.experimental_callHostRpc;
  const host = createFakePluginHost({
    pluginId: "visor",
    ...options,
    sdk: fakeSdk(options.sdk),
    experimental_callHostRpc: (call: HostCall) => {
      if (call.method === "unseenFiles") return unseenFiles(call.input);
      // The host's watch of the standing context files sends no signal on its own here: a test emits it.
      if (call.method === "watchContext") return { unwatched: [] };
      // Each Go card these tests ask is for a command the real-system hook holds: go.test.ts asks the hook itself.
      if (call.method === "gateHolds") return { held: true };
      // The laptop is ready for each Go a press runs here: go.test.ts asks the hook itself with 1Password closed.
      // The read of a test Go's target only reads, and prints it.
      if (call.method === "gateClass") return { kind: (call.input as { command: string }).command === GO.target.read ? "pass" : "asked", what: "" };
      // No test Go needs a password store: go.test.ts reads the stores with the hook itself.
      if (call.method === "gateStores") return { stores: [] };
      if (call.method === "actRun" && (call.input as { command: string }).command === GO.target.read) return { exitCode: 0, stdout: `${GO.target.id}\n`, stderr: "" };
      // No policy file names a work account: go.test.ts asks with its own.
      if (call.method === "workAccounts") return { accounts: [] };
      // A test with no stub of its own starts its tasks in a git project: answer.test.ts reads the other folders.
      if (!stub && call.method === "repoRoot") return aRepo(call.input);
      if (!stub && call.method === "pictureSizes") return pictureSizes(call.input);
      if (!stub) throw new Error(`fake plugin host has no experimental_callHostRpc stub for "${call.method}"`);
      return stub(call);
    },
  });
  t.after(() => host.harness.dispose());
  return host;
}

/**
 * What the session hears of a Built report: a refusal as it is, else the outcome the plugin sends once the
 * report's check, in the background, ended (the record's answer or the refusal), which the task keeps.
 */
export async function settled(harness: FakePluginHarness, answer: Awaited<ReturnType<FakePluginHarness["callAgentTool"]>>, threadId: string): Promise<Awaited<ReturnType<FakePluginHarness["callAgentTool"]>>> {
  if (typeof answer !== "string" || !answer.startsWith("The plugin took your report")) return answer;
  const read = async () => ((await harness.callRpc("task_get", { threadId })) as { checking: { state: string; outcome: string | null } | null }).checking;
  const checking = await until(read, (each) => each !== null && each.state !== "running", "the report's check's end");
  return checking?.outcome ?? "";
}

/**
 * bb's threads.list over threads that all exist, open and with no background work: each thread asked for, as bb
 * lists it. The plugin's start reads the open tasks from it.
 */
export const listedOpen = async ({ threadIds = [] }: { threadIds?: readonly string[] }) =>
  threadIds.map((id) => ({ id, archivedAt: null, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } }));

/** bb's threads with a list over what their get answers, each thread's environment at the folder given. */
export const listing = <Threads extends { get: (input: { threadId: string }) => Promise<object> }>(threads: Threads, folderOf: (threadId: string) => string = (threadId) => `/${threadId}`) => ({
  ...threads,
  list: async ({ threadIds = [] }: { threadIds?: readonly string[] }) =>
    Promise.all((await listedOpen({ threadIds })).map(async (listed) => ({ ...listed, environmentHostId: "host_1", environmentPath: folderOf(listed.id), ...(await threads.get({ threadId: listed.id })) }))),
});

/** bb's threads.timeline of a thread whose ask, its first message, is the text given: visor_begin takes only the keys an ask names. */
export const askNaming = (text: string) => async () => ({
  rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text, createdAt: 1 }],
  timelinePage: { olderCursor: null },
});

/** Name a task, ground it and write its brief, as a session does before its first question; a refusal fails the test. */
export async function briefed(harness: FakePluginHarness, threadId: string, title = "Add the export"): Promise<void> {
  await call(harness, "visor_begin", { title }, { threadId });
  await call(harness, "visor_ground", GROUNDING, { threadId });
  await call(harness, "visor_brief", BRIEF, { threadId });
}
