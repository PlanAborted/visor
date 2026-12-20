// The words a session writes to the user, held to its workspace's glossary (CONTEXT.md): the brief's own
// words are its terms, an alias it avoids names the term instead, and a word that looks like code is never
// the domain's word. A workspace that keeps no CONTEXT.md checks none. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import entry from "../host.js";
import { codeWords, parseGlossary, wordsRefusal } from "../read/glossary.js";
import plugin from "../server.js";
import { BRIEF, call, DRAWN, GROUNDING, refusal, workHost } from "./support/host.js";
import { tempDir } from "./support/repo.js";

// An excerpt of a workspace's CONTEXT.md, in its own format.
const CONTEXT = `# Bakery

## Language

**Single bake coupon**:
A one-time bake bought in the bakery shop.
_Avoid_: coupon, grant, bakery coupon

**Bake code**:
The code issued to a Client to start a bake at the machine.
_Avoid_: activation code, bakery code

**BU (Business Unit)**:
A brand's market.
_Avoid_: market, scheme (use only inside iOS-specific context)
`;
const glossary = parseGlossary("/w/CONTEXT.md", CONTEXT);

test("a glossary's terms are its bold lines, both names of a term with an aside, and its avoided aliases name their term", () => {
  assert.deepEqual(glossary.terms, ["Single bake coupon", "Bake code", "BU", "Business Unit"]);
  assert.deepEqual(glossary.avoid.find((each) => each.alias === "scheme"), { alias: "scheme", term: "BU" });
});

test("a brief word is a term or its plural; one the glossary lacks, or avoids, refuses and says how to add it", () => {
  assert.equal(wordsRefusal(glossary, { words: ["Bake code", "single bake coupons", "Business Unit"], texts: [] }), null);
  const refused = wordsRefusal(glossary, { words: ["Holding", "bakery coupon"], texts: [] }) ?? "";
  assert.match(refused, /"Holding" is no term of \/w\/CONTEXT\.md/);
  assert.match(refused, /"bakery coupon" is an alias \/w\/CONTEXT\.md avoids: write Single bake coupon/);
  assert.match(refused, /ask the user with visor_ask to add it: "Add to CONTEXT\.md/);
});

test("a word that looks like code is refused unless it is a term, plain prose passes", () => {
  assert.deepEqual(codeWords("The app reads `holding` and validForStore, bake_code and ValidForStore on GitHub with TypeScript on iOS."), [
    "holding", "validForStore", "bake_code", "ValidForStore",
  ]);
  assert.deepEqual(codeWords("GET /bakery/stores reads bake_plans.remaining; see https://x.com/a_b/c"), ["/bakery/stores", "bake_plans.remaining"]);
  // A product name, a web address and a plain sentence end are no code.
  assert.deepEqual(codeWords("It runs on macOS, watchOS and iOS (https://example.com/a_b), as before. The store opens at 9.30."), []);
  assert.equal(wordsRefusal(glossary, { texts: ["The Client sees the `Bake code` of each Single bake coupon."] }), null);
  assert.match(wordsRefusal(glossary, { texts: ["The app reads holdingId per store."] }) ?? "", /"holdingId" look like code/);
});

const TASK = "thr_task";
const on = { threadId: TASK };

/** The plugin in a workspace whose standing files hold a CONTEXT.md as a pointer, its host calls answered by the real host entry. */
async function host(t: TestContext) {
  const workspace = tempDir(t, "words-");
  const file = join(workspace, "CONTEXT.md");
  writeFileSync(file, CONTEXT);
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    settings: {
      projects: JSON.stringify({}),
      contextFiles: JSON.stringify({ folders: { [workspace]: [{ path: file, when: "a domain word is unclear" }] } }),
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_api", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: join(workspace, "api") }] }] },
    } as never,
    experimental_callHostRpc: ({ method, input }) => handlers[method]!(input),
  });
  await plugin(bb);
  await call(harness, "visor_begin", { title: "Coupons per store" }, on);
  await call(harness, "visor_context", {}, on);
  await call(harness, "visor_ground", GROUNDING, on);
  return { harness, file };
}

const WORDS = [{ word: "Single bake coupon", meaning: "A one-time bake the Client bought." }];

test("visor_brief holds its words to the workspace's CONTEXT.md, read as it stands", async (t) => {
  const { harness, file } = await host(t);
  const holding = [{ word: "Holding", meaning: "What the Client holds." }];
  assert.match(await refusal(harness, "visor_brief", { ...BRIEF, words: holding }, on), /"Holding" is no term of .*CONTEXT\.md/);
  assert.match(await refusal(harness, "visor_brief", { ...BRIEF, build: "The API reads ValidForStore.", words: WORDS }, on), /"ValidForStore" look like code/);
  // The glossary is read at each call: a term the user added since passes.
  writeFileSync(file, `${CONTEXT}\n**Holding**:\nA plan or a Single bake coupon the Client holds.\n`);
  await call(harness, "visor_brief", { ...BRIEF, words: [...WORDS, ...holding] }, on);
});

test("visor_intent and visor_propose_plan refuse a code word in what the user reads", async (t) => {
  const { harness } = await host(t);
  await call(harness, "visor_brief", { ...BRIEF, words: WORDS }, on);
  const branch = { id: "flag", title: "The store's flag", plain: "Which stores take the coupon?", question: "Does the API read storeFlags?", why: "It decides the source.", changes: [{ answer: "Yes", effect: "The app shows the coupon where it works." }, { answer: "No", effect: "The app shows it everywhere." }], take: "Yes." };
  assert.match(await refusal(harness, "visor_intent", { ask: "Honour coupons per store.", branches: [branch] }, on), /"storeFlags" look like code/);
  await call(harness, "visor_intent", { ask: "Honour coupons per store.", asStated: true }, on);
  const plan = { intent: "The app reads validForStore.", steps: [{ title: "Read the flag", owner: "claude", check: "A test passes." }], ...DRAWN, risk: { reversible: true, undo: "A revert.", reach: "The API." }, stakes: { approachOpen: false, wideReach: false }, changesData: false, renames: [], realSystems: [] };
  assert.match(await refusal(harness, "visor_propose_plan", plan, on), /"validForStore" look like code/);
});

test("a glossary the machine cannot read refuses the brief instead of passing every word", async (t) => {
  const { harness, file } = await host(t);
  rmSync(file);
  assert.match(await refusal(harness, "visor_brief", { ...BRIEF, words: WORDS }, on), /glossary .*CONTEXT\.md cannot be read/);
});
