// SHOP-2728 replayed: the first brief and questions its session wrote from the ticket's text alone, which the
// user rejected round after round, meet each refusal in turn; then a grounding that maps every consumer, and a
// brief and questions in the glossary's words, pass. The data is test/replay/shop-2728.json, cut from the thread.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import entry from "../host.js";
import plugin from "../server.js";
import { askNaming, call, refusal, workHost } from "./support/host.js";
import { tempDir } from "./support/repo.js";

interface Replay {
  brief: { problem: string; build: string; words: { word: string; meaning: string }[] } & Record<string, unknown>;
  branches: Record<string, unknown>[];
  glossary: string;
  ask: string;
}
const REPLAY = JSON.parse(readFileSync(new URL("./replay/shop-2728.json", import.meta.url), "utf8")) as Replay;

const TASK = "thr_shop_2728";
const on = { threadId: TASK };

/** The plugin in a workspace that keeps the glossary, its tracker a stand-in acli with SHOP-2728's links as Jira holds them. */
async function host(t: TestContext) {
  const workspace = tempDir(t, "shop-2728-");
  const glossary = join(workspace, "CONTEXT.md");
  writeFileSync(glossary, REPLAY.glossary);
  const acli = join(workspace, "acli");
  // SHOP-2728 as Jira returned it on 2026-11-25: it blocks SHOP-2767 and SHOP-2796, under the epic SHOP-2616.
  writeFileSync(acli, `#!/bin/bash
case "$4" in
  SHOP-2728) echo '{"fields":{"summary":"BE - Holdings honoured per store","status":{"name":"To Do"},"description":null,
    "issuelinks":[{"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-2767","fields":{"summary":"MOBILE - Plan not honoured here and bakes at this counter"}}},
      {"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"SHOP-2796","fields":{"summary":"ANDROID - Plan not honoured here and bakes at this counter"}}}],
    "parent":{"key":"SHOP-2616","fields":{"summary":"Bakery revamp : Bake flow (epic 2)"}}}}' ;;
  SHOP-2767|SHOP-2796|SHOP-2616) echo '{"fields":{"summary":"S","status":{"name":"To Do"},"description":null}}' ;;
  *) exit 1 ;;
esac
`);
  chmodSync(acli, 0o755);
  // What the session opens: the screen's design export and the route that lists the stores today.
  const design = join(workspace, "T28-confirm-location.png");
  writeFileSync(design, "the T28 design export");
  const stores = join(workspace, "stores.controller.ts");
  writeFileSync(stores, "GET /bakery/stores lists each store with its options, priced at that store.");
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    settings: {
      projects: JSON.stringify({ [workspace]: { tracker: { kind: "jira", site: "example.atlassian.net", command: acli } } }),
      contextFiles: JSON.stringify({ folders: { [workspace]: [{ path: glossary, when: "a domain word is unclear" }] } }),
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_api", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        timeline: askNaming("/run-task SHOP-2728"),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: join(workspace, "api") }] }] },
    } as never,
    experimental_callHostRpc: ({ method, input }) => handlers[method]!(input),
  });
  await plugin(bb);
  return { harness, design, stores };
}

const ticket = (key: string, seen: string) => ({ id: key.toLowerCase(), kind: "ticket", ref: key, seen });

test("SHOP-2728's first brief and questions meet each refusal, and a grounded brief in the glossary's words passes", async (t) => {
  const { harness, design, stores } = await host(t);
  await call(harness, "visor_begin", { keys: ["SHOP-2728"], title: "Plan honoured" }, on);
  await call(harness, "visor_context", {}, on);

  // 1. The first brief came from the ticket's text alone: no grounding.
  assert.match(await refusal(harness, "visor_brief", REPLAY.brief, on), /Record the grounding with visor_ground first/);

  // 2. A grounding on the ticket alone: the app is its only consumer, and the screens' tickets go unread.
  const own = ticket("SHOP-2728", "The criteria: per store, whether each plan or coupon is honoured, and a notice.");
  const onTicket = {
    sources: [own],
    consumers: [{ id: "app", who: "The mobile app", via: "the store list", sources: ["shop-2728"] }],
    facts: [{ id: "today", text: "The store list shows every store, with no notice.", sources: ["shop-2728"] }],
    end: { who: "The Client", today: "Drives to a store that cannot bake with their plan.", after: "Sees a notice before they choose the store.", sources: ["shop-2728"] },
  };
  const refused = await refusal(harness, "visor_ground", onTicket, on);
  assert.match(refused, /consumer app rests on the task's own ticket alone/);
  assert.match(refused, /the end person rests on the task's own ticket alone/);
  assert.match(refused, /link to SHOP-2767, SHOP-2796, SHOP-2616: open each/);

  // 3. A grounding from what the session opened: the screens' tickets, the design, the route that serves it today.
  const grounding = {
    sources: [
      own,
      ticket("SHOP-2767", "The iOS and Android screens T28 and T29: the notice, and the bakes at this counter."),
      ticket("SHOP-2796", "Android's copy of SHOP-2767, merged into it."),
      { id: "t28", kind: "page", ref: "https://www.figma.com/design/Ab12Cd34Ef56Gh78Ij90Kl/Shop-design?node-id=3703-79635", image: design, seen: "Confirm location: a store row carries the notice under its name." },
      { id: "stores-route", kind: "file", ref: stores, seen: "The store list prices each store's options at that store." },
    ],
    consumers: [
      { id: "screens", who: "The Confirm location and bakes screens", via: "SHOP-2767, on iOS and Android", sources: ["shop-2767", "t28"] },
    ],
    facts: [{ id: "today", text: "The store list prices options per store and carries no notice.", sources: ["stores-route"] }],
    end: { who: "The Client", today: "Picks a store that cannot bake with their plan, and learns it at the machine.", after: "Sees on Confirm location which stores take their plan.", sources: ["t28", "stores-route"] },
    dismissed: [{ key: "SHOP-2616", why: "The epic holds the screens' tickets, and no screen of its own." }],
  };
  await call(harness, "visor_ground", grounding, on);

  // 4. The first brief's words were not the glossary's: Holding, Honoured, Notice, Store flags and a field name.
  const words = await refusal(harness, "visor_brief", REPLAY.brief, on);
  for (const word of ["Holding", "Honoured", "Notice", "Store flags", "ValidForStore"]) assert.match(words, new RegExp(`"${word}" is no term`));
  assert.doesNotMatch(words, /"Bake tier"|"Bake code"/);

  // 5. The brief in the glossary's words passes.
  const termed = REPLAY.brief.words.filter((each) => ["Bake tier", "Bake code"].includes(each.word));
  await call(harness, "visor_brief", { ...REPLAY.brief, words: [...termed, { word: "Single bake coupon", meaning: "A one-time bake the Client holds at TillPoint." }] }, on);

  // 6. The first questions named fields in code and nothing they rest on.
  assert.match(await refusal(harness, "visor_intent", { ask: REPLAY.ask, branches: REPLAY.branches }, on), /look like code/);
  const plain = REPLAY.branches.map((branch) => ({
    ...branch,
    plain: "Confirm location lists the stores; each one says which of the Client's plans it takes.",
    question: "Does each store in the list say which of the Client's plans and Single bake coupons it takes?",
    take: "Yes: each store says whether it takes each plan or Single bake coupon of the Client.",
  }));
  assert.match(await refusal(harness, "visor_intent", { ask: REPLAY.ask, branches: plain }, on), /Question which-bake names nothing it rests on/);
  await call(harness, "visor_intent", { ask: REPLAY.ask, branches: plain.map((branch) => ({ ...branch, rests: ["today", "screens"] })) }, on);
});
