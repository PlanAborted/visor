// A fact the session could look up is its own to find: an interview question or a card that proposes asking a person
// (the PO, a colleague, a partner) is refused until it carries what the session tried and why that cannot settle it, or
// why it asks no fact. bb is the SDK's fake host; the message draft's check runs in slack.test.ts.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import plugin from "../server.js";
import { proposesAsking } from "../read/tried.js";
import { REASONS, BRIEF, call, GROUNDING, refusal, workHost } from "./support/host.js";

const TASK = "thr_task";
const ASK = "Bill each renewal to the store that sold it";
const on = { threadId: TASK };
/** A case from 2026-12-21: the session proposed asking the partner what its own read of staging could show. */
const ASKS_PARTNER = {
  id: "renewal-store",
  title: "The renewal's store",
  plain: "Which store does a monthly renewal bill to?",
  question: "Which store does the partner bill a monthly renewal to?",
  why: "It decides which store the report counts.",
  changes: [{ answer: "The first store", effect: "Each renewal counts for the store that sold it." }, { answer: "The last store", effect: "Each renewal counts where the client shopped last." }],
  take: "Ask the partner through the PO which store a renewal bills to.",
  rests: ["today"],
};
const TRIED = [{ did: "Read the partner's API reference, the renewal receipt object", found: "A receipt names no store" }];
const QUESTION = { ...REASONS, plain: "Do we ask the PO?", question: "Do we confirm with the PO which store a renewal bills to?", options: [{ label: "Yes", effect: "The PO asks the partner." }, { label: "No", effect: "The report keeps the first store." }], rests: ["today"] };

async function host(t: TestContext) {
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_api", parentThreadId: "thr_chief", status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map((id) => ({ id, archivedAt: null, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } })),
        update: async () => ({}),
        send: async () => ({}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/code/api", isDefault: true }] }] },
    } as never,
    settings: { projects: JSON.stringify({}) },
    experimental_callHostRpc: ({ method }) => {
      if (method === "repoRoot") return { root: "/code/api", checkout: "/code/api", name: "api", branch: "main" };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  await plugin(bb);
  await call(harness, "visor_begin", { title: "Bill renewals by store" }, on);
  await call(harness, "visor_ground", GROUNDING, on);
  await call(harness, "visor_brief", BRIEF, on);
  return harness;
}

test("an interview question that proposes asking a person is refused with nothing tried, and kept with the tries and why", async (t) => {
  const harness = await host(t);
  const refused = await refusal(harness, "visor_intent", { ask: ASK, branches: [ASKS_PARTNER] }, on);
  assert.match(refused, /Question renewal-store asks a person\. A fact you could look up is yours to find/);
  assert.match(refused, /API reference/);
  assert.match(await refusal(harness, "visor_intent", { ask: ASK, branches: [{ ...ASKS_PARTNER, tried: TRIED }] }, on), /after one try: say in whyNot why they cannot settle it/);
  await call(harness, "visor_intent", { ask: ASK, branches: [{ ...ASKS_PARTNER, tried: TRIED, whyNot: "Only the partner's billing rules say it, and they are not published." }] }, on);
});

test("a card that proposes asking a person is refused with nothing tried, and one that asks the user's own decision passes", async (t) => {
  const harness = await host(t);
  assert.match(await refusal(harness, "visor_ask", QUESTION, on), /The question asks a person/);
  await call(harness, "visor_ask", { ...QUESTION, tried: TRIED, whyNot: "The receipts and the API reference name no store." }, on);
  await call(harness, "visor_ask", { ...REASONS, plain: "Which file do you want?", question: "Which format does the export use?", options: [{ label: "CSV", effect: "A sheet opens it." }, { label: "PDF", effect: "It prints." }], rests: ["today"] }, on);
});

test("asking a person is read from a verb of asking near who is asked, not from a person named alone", () => {
  for (const text of ["Ask the partner through the PO", "Confirm with the product owner", "Message the client about it", "Check with the team"]) assert.ok(proposesAsking([text]), text);
  for (const text of ["The partner's API returns the store", "The PO owns the scope", "Ask nothing: the receipt shows it"]) assert.ok(!proposesAsking([text]), text);
});
