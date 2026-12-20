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

**Standing order**:
The same bread, put aside for a customer each week.
_Avoid_: bread plan, weekly bag

**Tray tag**:
A paper slip that says when a tray left the oven.
_Avoid_: oven slip

**FOH (Front of House)**:
The rooms a customer may enter.
_Avoid_: counter side, salon (use only in the cake room's notes)
`;
const glossary = parseGlossary("/w/CONTEXT.md", CONTEXT);

test("a glossary's terms are its bold lines, both names of a term with an aside, and its avoided aliases name their term", () => {
  assert.deepEqual(glossary.terms, ["Standing order", "Tray tag", "FOH", "Front of House"]);
  assert.deepEqual(glossary.avoid.find((each) => each.alias === "salon"), { alias: "salon", term: "FOH" });
});

test("a brief word is a term or its plural; one the glossary lacks, or avoids, refuses and says how to add it", () => {
  assert.equal(wordsRefusal(glossary, { words: ["Tray tag", "standing orders", "Front of House"], texts: [] }), null);
  const refused = wordsRefusal(glossary, { words: ["Crust", "bread plan"], texts: [] }) ?? "";
  assert.match(refused, /"Crust" is no term of \/w\/CONTEXT\.md/);
  assert.match(refused, /"bread plan" is an alias \/w\/CONTEXT\.md avoids: write Standing order/);
  assert.match(refused, /ask the user with visor_ask to add it: "Add to CONTEXT\.md/);
});

test("a word that looks like code is refused unless it is a term, plain prose passes", () => {
  assert.deepEqual(codeWords("The app reads `crust` and doughRestHours, tray_tag and DoughRestHours on GitHub with TypeScript on iOS."), [
    "crust", "doughRestHours", "tray_tag", "DoughRestHours",
  ]);
  assert.deepEqual(codeWords("GET /ovens/shelves reads oven_trays.empty; see https://x.com/a_b/c"), ["/ovens/shelves", "oven_trays.empty"]);
  // A product name, a web address and a plain sentence end are no code.
  assert.deepEqual(codeWords("It runs on macOS, watchOS and iOS (https://example.com/a_b), as before. The store opens at 9.30."), []);
  assert.equal(wordsRefusal(glossary, { texts: ["The baker reads the `Tray tag` of each Standing order."] }), null);
  assert.match(wordsRefusal(glossary, { texts: ["The oven reads crustId on each tray."] }) ?? "", /"crustId" look like code/);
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
  await call(harness, "visor_begin", { title: "Tags on trays" }, on);
  await call(harness, "visor_context", {}, on);
  await call(harness, "visor_ground", GROUNDING, on);
  return { harness, file };
}

const WORDS = [{ word: "Standing order", meaning: "The same bread, put aside each week." }];

test("visor_brief holds its words to the workspace's CONTEXT.md, read as it stands", async (t) => {
  const { harness, file } = await host(t);
  const crust = [{ word: "Crust", meaning: "The outside of a loaf." }];
  assert.match(await refusal(harness, "visor_brief", { ...BRIEF, words: crust }, on), /"Crust" is no term of .*CONTEXT\.md/);
  assert.match(await refusal(harness, "visor_brief", { ...BRIEF, build: "The oven reads DoughRestHours.", words: WORDS }, on), /"DoughRestHours" look like code/);
  // The glossary is read at each call: a term the user added since passes.
  writeFileSync(file, `${CONTEXT}\n**Crust**:\nThe outside of a loaf.\n`);
  await call(harness, "visor_brief", { ...BRIEF, words: [...WORDS, ...crust] }, on);
});

test("visor_intent and visor_propose_plan refuse a code word in what the user reads", async (t) => {
  const { harness } = await host(t);
  await call(harness, "visor_brief", { ...BRIEF, words: WORDS }, on);
  const branch = { id: "ink", title: "The colour of a tag", plain: "Is a tag blue or black?", question: "Does the printer read inkColour?", why: "The two inks cost the same.", changes: [{ answer: "Blue", effect: "A tag stands out on a floury tray." }, { answer: "Black", effect: "A tag reads well in the dark yard." }], take: "Blue." };
  assert.match(await refusal(harness, "visor_intent", { ask: "Put a tag on every tray.", branches: [branch] }, on), /"inkColour" look like code/);
  await call(harness, "visor_intent", { ask: "Put a tag on every tray.", asStated: true }, on);
  const plan = { intent: "The oven reads doughRestHours.", steps: [{ title: "Read the hours", owner: "claude", check: "A test passes." }], ...DRAWN, risk: { reversible: true, undo: "A revert.", reach: "One oven." }, stakes: { approachOpen: false, wideReach: false }, changesData: false, renames: [], realSystems: [] };
  assert.match(await refusal(harness, "visor_propose_plan", plan, on), /"doughRestHours" look like code/);
});

test("a glossary the machine cannot read refuses the brief instead of passing every word", async (t) => {
  const { harness, file } = await host(t);
  rmSync(file);
  assert.match(await refusal(harness, "visor_brief", { ...BRIEF, words: WORDS }, on), /glossary .*CONTEXT\.md cannot be read/);
});
