// What a test does with a plugin's tools, and the fixtures a task's first tools take, with no plugin of its own: a
// domain's test host (domain.ts) and the whole plugin's (host.ts) share them, and neither loads the other.
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import type { CreateFakePluginHostOptions, FakePluginHarness } from "@get-bb/plugin-sdk/testing";
import { folding } from "./timeline.js";

type ToolContext = Parameters<FakePluginHarness["callAgentTool"]>[2];
type Refusal = Exclude<Awaited<ReturnType<FakePluginHarness["callAgentTool"]>>, string>;

/** A tool's answer; a refusal fails the test with its text. */
export async function call(harness: FakePluginHarness, tool: string, input: unknown, context?: ToolContext): Promise<string> {
  const result = await harness.callAgentTool(tool, input, context);
  if (typeof result !== "string") assert.fail(`${tool} refused: ${textOf(result)}`);
  return result;
}

/** A tool's refusal text; an answer fails the test. */
export async function refusal(harness: FakePluginHarness, tool: string, input: unknown, context?: ToolContext): Promise<string> {
  const result = await harness.callAgentTool(tool, input, context);
  if (typeof result === "string" || !result.isError) assert.fail(`${tool} did not refuse: ${typeof result === "string" ? result : textOf(result)}`);
  return textOf(result);
}

const textOf = (result: Refusal) => result.content.map((part) => ("text" in part ? part.text : "")).join("");

/** The least views a test's Built report draws: a C4 view of the part the work changed, and its code outline. */
export const DRAWN = {
  structure: [
    {
      level: "container",
      scope: "the price page",
      elements: [
        { id: "web", name: "Shop web", kind: "container", does: "Shows the prices", change: "changed" },
        { id: "api", name: "Shop API", kind: "container", does: "Serves the prices", change: "untouched" },
      ],
      links: [{ from: "web", to: "api", label: "reads prices" }],
    },
  ],
  outline: { units: [{ id: "page", name: "PricePage", kind: "screen", change: "changed" }] },
};

/** A brief a test's task writes before its first question: the plugin refuses a question without one. */
export const BRIEF = {
  problem: "The shop owner cannot get the month's time entries out of the app.",
  build: "An export of the time entries, as a file the owner opens.",
  words: [{ word: "export", meaning: "A file that holds the entries, made on demand." }],
};

/** A test's question in a few words, why it comes now, and why its first option is the recommended one: visor_ask takes no question without them. */
export const REASONS = { short: "Which one do you want?", whyNow: "The next step needs the answer.", reason: "it is what the owner does today" };

/** What a test's Go says of its command beside the command: the test host answers the target's read with its id. */
export const GO = {
  whyNow: "The step in hand needs it.",
  target: { name: "the demo system", id: "demo-system", read: "printenv DEMO_SYSTEM" },
  changes: "It changes one thing there.",
  takes: "about 1 minute",
  wayBack: null,
};

/** A file of this repo, which a grounding cites as a source the session opened. */
export const OPENED = fileURLToPath(new URL("../../package.json", import.meta.url));

/** What a test's brief rests on: one consumer, one fact and the end person, each on a file of this repo. */
export const GROUNDING = {
  sources: [{ id: "export-code", kind: "file", ref: OPENED, seen: "The app lists time entries and offers no export." }],
  consumers: [{ id: "owner", who: "The shop owner", via: "The month's time entries in the app", sources: ["export-code"] }],
  facts: [{ id: "today", text: "The owner copies each entry out of the app by hand.", sources: ["export-code"] }],
  end: { who: "The shop owner", today: "Copies each entry by hand.", after: "Opens one file of the month's entries.", sources: ["export-code"] },
};

/** bb's plugins area as it answers for a plugin installed from this folder, which holds every skill a session selects. */
export const INSTALLED_HERE = {
  getSource: async () => ({ requested: PLUGIN_SOURCE, resolved: PLUGIN_SOURCE }),
};
const PLUGIN_SOURCE = `path:${fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "")}`;

/** The id the fake host gives the Visor plugin thread. */
export const WORK_PLUGIN_THREAD = "thr_work_plugin";

/**
 * A test's fake bb SDK over what every plugin start needs: bb's personal project and the Visor plugin thread, which
 * the kernel sends each notice from, and a thread's storage on this machine. The test's own stubs come first. bb sends a
 * runtime with every thread it gives, so a test's thread without one gets one that did not fail.
 */
export function fakeSdk(given: CreateFakePluginHostOptions["sdk"] = {}): never {
  const sdk = given as { threads?: Record<string, unknown>; plugins?: Record<string, unknown>; projects?: { list?: (args?: { includePersonal?: boolean }) => Promise<unknown[]> } };
  const listed = sdk.projects?.list;
  const get = sdk.threads?.get as ((args: unknown) => Promise<object>) | undefined;
  const timeline = sdk.threads?.timeline as ((args: object) => Promise<{ rows: unknown[] }>) | undefined;
  return {
    ...sdk,
    plugins: { ...INSTALLED_HERE, ...sdk.plugins },
    projects: {
      ...sdk.projects,
      // bb lists its implicit personal project, where the Visor plugin thread is made, only when asked to.
      list: async (args?: { includePersonal?: boolean }) => [...(listed ? await listed(args) : []), ...(args?.includePersonal ? [{ id: "proj_personal", kind: "personal" }] : [])],
    },
    threads: {
      storageLocation: async () => ({ hostId: "host_1", storageRootPath: tmpdir() }),
      // The Visor plugin thread every notice is sent from: made on the first notice.
      spawn: async ({ projectId, title }: { projectId: string; title: string }) => ({ id: WORK_PLUGIN_THREAD, projectId, title, archivedAt: null, deletedAt: null }),
      archive: async ({ threadId }: { threadId: string }) => ({ archivedThreadIds: [threadId] }),
      // A sender thread a test's own threads.get titles otherwise is retitled before its notice.
      update: async ({ threadId, title }: { threadId: string; title: string }) => ({ id: threadId, title }),
      queuedMessages: { list: async () => [] },
      ...sdk.threads,
      ...(get ? { get: async (args: unknown) => ({ runtime: { failure: null }, ...(await get(args)) }) } : {}),
      ...(timeline ? { timeline: folding(timeline) } : {}),
    },
  } as never;
}

/** How a test's large plan was shaped, and what doubted it: a swarm's split gives both. */
export const SHAPED = {
  design: {
    shapes: [
      { shape: "One store serves every price, and each page reads it.", cost: "Four files, and one page to change later." },
      { shape: "Each page keeps its own prices.", cost: "Twelve files, and every page to change later." },
    ],
    why: "One price is changed in one place.",
    tools: [{ tool: "PriceDesk", doc: "https://pricedesk.example/docs/lists", verdict: "Ours wins: it holds no price per loaf." }],
    proof: "The store's rules are tested once on the store, and one press proves the page. A run takes a minute.",
  },
  doubts: [{ claim: "Each page can read the store.", holds: true, reason: "They run in one app." }],
};
