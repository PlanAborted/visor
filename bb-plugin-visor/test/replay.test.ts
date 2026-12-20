// A first brief and first questions written from a ticket's text alone meet each refusal in turn; then a grounding that
// maps every consumer, and a brief and questions in the glossary's words, pass. The data is test/replay/first-brief.json.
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
const REPLAY = JSON.parse(readFileSync(new URL("./replay/first-brief.json", import.meta.url), "utf8")) as Replay;

const TASK = "thr_jars000001";
const on = { threadId: TASK };

/** The plugin in a workspace that keeps the glossary, its tracker a stand-in acli with BAKE-71's links as Jira holds them. */
async function host(t: TestContext) {
  const workspace = tempDir(t, "jars-");
  const glossary = join(workspace, "CONTEXT.md");
  writeFileSync(glossary, REPLAY.glossary);
  const acli = join(workspace, "acli");
  // BAKE-71 as Jira returns it: BAKE-69 blocks it, it blocks BAKE-75, and its epic is BAKE-60.
  writeFileSync(acli, `#!/bin/bash
case "$4" in
  BAKE-71) echo '{"fields":{"summary":"Pay a jar deposit back","status":{"name":"To Do"},"description":null,
    "issuelinks":[{"type":{"inward":"is blocked by","outward":"blocks"},"inwardIssue":{"key":"BAKE-69","fields":{"summary":"Print a code under each jar"}}},
      {"type":{"inward":"is blocked by","outward":"blocks"},"outwardIssue":{"key":"BAKE-75","fields":{"summary":"Evening list of jars to wash"}}}],
    "parent":{"key":"BAKE-60","fields":{"summary":"Less packaging"}}}}' ;;
  BAKE-69|BAKE-75|BAKE-60) echo '{"fields":{"summary":"S","status":{"name":"To Do"},"description":null}}' ;;
  *) exit 1 ;;
esac
`);
  chmodSync(acli, 0o755);
  // What the session opens: the screen's design export and the code that adds up a bill today.
  const design = join(workspace, "jar-return.png");
  writeFileSync(design, "the design export");
  const bills = join(workspace, "bills.ts");
  writeFileSync(bills, "A bill adds up its lines, and refuses one below zero.");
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
        timeline: askNaming("/run-task BAKE-71"),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: join(workspace, "api") }] }] },
    } as never,
    experimental_callHostRpc: ({ method, input }) => handlers[method]!(input),
  });
  await plugin(bb);
  return { harness, design, bills };
}

const ticket = (key: string, seen: string) => ({ id: key.toLowerCase(), kind: "ticket", ref: key, seen });

test("BAKE-71's first brief and questions meet each refusal, and a grounded brief in the glossary's words passes", async (t) => {
  const { harness, design, bills } = await host(t);
  await call(harness, "visor_begin", { keys: ["BAKE-71"], title: "Pay jars back" }, on);
  await call(harness, "visor_context", {}, on);

  // 1. The first brief came from the ticket's text alone: no grounding.
  assert.match(await refusal(harness, "visor_brief", REPLAY.brief, on), /Record the grounding with visor_ground first/);

  // 2. A grounding on the ticket alone: the counter is its only consumer, and the linked tickets go unread.
  const own = ticket("BAKE-71", "Scan a jar, pay its deposit back once, count the jars to wash.");
  const onTicket = {
    sources: [own],
    consumers: [{ id: "counter", who: "The counter staff", via: "the till", sources: ["bake-71"] }],
    facts: [{ id: "no-minus", text: "The till has no button for a jar.", sources: ["bake-71"] }],
    end: { who: "The Shopper", today: "Carries the jar home again.", after: "Leaves the jar and pays less for the bread.", sources: ["bake-71"] },
  };
  const refused = await refusal(harness, "visor_ground", onTicket, on);
  assert.match(refused, /consumer counter rests on the task's own ticket alone/);
  assert.match(refused, /the end person rests on the task's own ticket alone/);
  assert.match(refused, /link to BAKE-69, BAKE-75, BAKE-60: open each/);

  // 3. A grounding from what the session opened: the linked tickets, the design, the code that adds up a bill today.
  const grounding = {
    sources: [
      own,
      ticket("BAKE-69", "The printer puts a number under each jar."),
      ticket("BAKE-75", "A list at closing time: how many jars wait for the sink."),
      { id: "jar-return", kind: "page", ref: "https://www.figma.com/design/Zz98Yy76Xx54Ww32Vv10Uu/Till-design?node-id=7-81", image: design, seen: "Jar return: a large sum in green, and one button to close." },
      { id: "bill-code", kind: "file", ref: bills, seen: "A bill refuses a line below zero." },
    ],
    consumers: [
      { id: "till", who: "The counter staff", via: "the jar return screen", sources: ["jar-return"] },
      { id: "sink", who: "Whoever washes up", via: "the evening list", sources: ["bake-75"] },
    ],
    facts: [{ id: "no-minus", text: "A bill takes no line below zero today.", sources: ["bill-code"] }],
    end: { who: "The Shopper", today: "Carries the jar home again.", after: "Reads on the till what the jar is worth.", sources: ["jar-return"] },
    dismissed: [{ key: "BAKE-60", why: "The epic only groups the tickets." }],
  };
  await call(harness, "visor_ground", grounding, on);

  // 4. The first brief's words were not the glossary's: Empties, Wash crate and a field name.
  const words = await refusal(harness, "visor_brief", REPLAY.brief, on);
  for (const word of ["Empties", "JarPaidBack", "Wash crate"]) assert.match(words, new RegExp(`"${word}" is no term`));
  assert.doesNotMatch(words, /"Deposit"|"Jar code"/);

  // 5. The brief in the glossary's words passes.
  const termed = REPLAY.brief.words.filter((each) => ["Deposit", "Jar code"].includes(each.word));
  await call(harness, "visor_brief", { ...REPLAY.brief, words: [...termed, { word: "Voucher", meaning: "A paper worth money on a later visit." }] }, on);

  // 6. The first questions named fields in code and nothing they rest on.
  assert.match(await refusal(harness, "visor_intent", { ask: REPLAY.ask, branches: REPLAY.branches }, on), /look like code/);
  const plain = REPLAY.branches.map((branch) => ({
    ...branch,
    plain: "Some people bring a jar and buy nothing.",
    question: "Does a Shopper with no bill get the Deposit as a Voucher?",
    take: "Yes: a Voucher for the whole Deposit.",
  }));
  assert.match(await refusal(harness, "visor_intent", { ask: REPLAY.ask, branches: plain }, on), /Question worn-code names nothing it rests on/);
  await call(harness, "visor_intent", { ask: REPLAY.ask, branches: plain.map((branch) => ({ ...branch, rests: ["no-minus", "till"] })) }, on);
});
