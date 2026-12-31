// A Built report draws each diagram its plan drew, as built, and How it flows names only the parts the other diagrams
// have: the tools refuse a report that drops one, and a flow with a part no C4 element or unit has. bb is the SDK's
// fake host.
import { test } from "node:test";
import assert from "node:assert/strict";

import { c4Schema, flowSchema, outlineSchema, planSchema, rulesSchema } from "../model/index.js";
import { derivedBuilt } from "../read/derive.js";
import { asBuiltRefusal, viewsRefusal } from "../read/plan.js";
import plugin from "../server.js";
import { BRIEF, GROUNDING, call, refusal, settled, workHost } from "./support/host.js";

const TASK = "thr_task";
const OUTLINE = {
  units: [
    { id: "screen", name: "PriceScreen", kind: "screen", domain: "app", change: "changed" },
    { id: "share", name: "ShareService", kind: "service", domain: "prices", change: "added" },
  ],
  calls: [{ from: "screen", to: "share", label: "share(list)", change: "added" }],
};
const FLOW = { participants: ["screen", "share"], messages: [{ from: "screen", to: "share", label: "share(list)", change: "added" }] };
const RULES = { conditions: ["Who opens it"], cases: [{ when: ["a customer"], outcome: "Sees the list", line: 1 }, { when: ["a stranger"], outcome: "Sees nothing", line: 1 }] };
const STATUS_ER = { entities: [{ name: "lists", change: "changed", fields: [{ name: "state", type: "text", change: "added", values: ["draft", "shared"] }] }] };
const C4_COMPONENT = {
  level: "component",
  scope: "price list sharing",
  elements: [
    { id: "screen", name: "PriceScreen", kind: "component", does: "Shows the prices", change: "changed" },
    { id: "share", name: "ShareService", kind: "component", does: "Makes a share link", change: "added" },
    { id: "store", name: "Prices", kind: "database", does: "Holds the prices", change: "untouched" },
  ],
  links: [
    { from: "screen", to: "share", label: "asks a link" },
    { from: "share", to: "store", label: "reads prices" },
  ],
};
const PLAN = {
  intent: "The shop shares its price list.",
  steps: [{ title: "Share the price list", owner: "claude", check: "A link opens the list." }],
  changesData: false, renames: [], realSystems: [],
  risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
  stakes: { approachOpen: false, wideReach: false },
  outline: OUTLINE,
  flow: FLOW,
  rules: RULES,
  structure: [C4_COMPONENT],
};
const BUILT = {
  drafts: [],
  outcome: "The shop shares its price list.",
  result: [{ what: "The page", now: "It shows each price", was: "No page" }],
  approach: ["The page reads the prices from the shop."],
  changes: [{ text: "A share link." }],
  visible: false,
  doneWhen: [{ line: 1, met: true, proof: "The link opened the list.", evidence: [{ kind: "run", command: "curl -s localhost:3000/s/1", output: "coffee 2.00" }] }],
  reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
};

test("visor_report_built refuses a report without the outline and the flow its plan drew, and takes it with them", async (t) => {
  let away = false;
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/code/shop": { landing: "pull-request", check: "npm test" } }) },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/code/shop" }] }] },
    } as never,
    experimental_callHostRpc: ({ method }: { method: string }) => {
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: "/code/shop", name: "shop", branch: "task" };
      if (method === "checkStart") return { files: 0, commit: "abc1234", job: { state: "ended", exit: 0, output: "12 pass" } };
      if (method === "checkWait") return { state: "ended", exit: 0, output: "12 pass" };
      if (method === "readFiles") return { files: [] };
      if (method === "repoChanges" && away) throw new Error("Could not resolve host: github.com");
      if (method === "repoChanges") return { branch: "task", files: ["a", "b", "c", "d", "e", "f"].map((name) => ({ path: `src/${name}.ts`, patch: `--- a/src/${name}.ts\n+++ b/src/${name}.ts\n@@ -1 +1,20 @@\n${"+line\n".repeat(20)}` })) };
      throw new Error(`no host method ${method} in this test`);
    },
  } as never);
  await plugin(bb);
  const context = { threadId: TASK };
  await call(harness, "visor_begin", { title: "Share the price list" }, context);
  await call(harness, "visor_ground", GROUNDING, context);
  await call(harness, "visor_brief", BRIEF, context);
  await call(harness, "visor_intent", { ask: "Share the price list", asStated: true }, context);
  // A flow that names a part no other diagram has is refused before the plan is recorded.
  assert.match(await refusal(harness, "visor_propose_plan", { ...PLAN, flow: { ...FLOW, participants: ["screen", "share", "mailer"] } }, context), /"mailer", which no C4 element or outline unit has/);
  // A rule case on a line the task lacks is refused on the plan too: with no agreed lines, the intent is line 1.
  assert.match(await refusal(harness, "visor_propose_plan", { ...PLAN, rules: { ...RULES, cases: [...RULES.cases, { when: ["staff"], outcome: "Edits it", line: 2 }] } }, context), /Rule case 3 serves done-when line 2, and the intent has 1/);
  await call(harness, "visor_propose_plan", PLAN, context);
  await call(harness, "visor_step", { number: 1, state: "done", proof: "Opened the link and saw the list." }, context);

  // A case on a done-when line the task lacks is refused: with no agreed lines, the intent is line 1.
  const late = { ...RULES, cases: [...RULES.cases, { when: ["staff"], outcome: "Edits it", line: 2 }] };
  assert.match(await refusal(harness, "visor_report_built", { ...BUILT, outline: OUTLINE, flow: FLOW, rules: late }, context), /Rule case 3 serves done-when line 2, and the intent has 1/);
  // The report's flow is checked against the report's own outline: a participant no part has or is named is refused.
  const stranger = { participants: ["screen", "share", "mailer"], messages: [...FLOW.messages, { from: "share", to: "mailer", label: "mails it" }] };
  assert.match(await refusal(harness, "visor_report_built", { ...BUILT, outline: OUTLINE, flow: stranger, rules: RULES }, context), /"mailer", which no C4 element or outline unit has/);
  // A state the report's own ER field does not hold is refused.
  const machine = { field: "lists.state", states: [{ name: "draft" }, { name: "public" }], transitions: [] };
  assert.match(await refusal(harness, "visor_report_built", { ...BUILT, outline: OUTLINE, flow: FLOW, rules: RULES, er: STATUS_ER, states: [machine] }, context), /names "public", which lists\.state does not hold/);
  // A container the plan never drew asks for the design that plan does not hold.
  const mailer = { level: "container", scope: "the shop", elements: [{ id: "mail", name: "Mailer", kind: "container", does: "Mails the link", change: "added" }, { id: "shop-web", name: "Shop web", kind: "container", does: "Shows the prices", change: "changed" }], links: [] };
  assert.match(await refusal(harness, "visor_report_built", { ...BUILT, structure: [C4_COMPONENT, mailer] }, context), /The work adds Mailer, which the plan did not draw and holds no design for/);
  // A change of six files is told in chapters, whose files it holds.
  assert.match(await refusal(harness, "visor_report_built", BUILT, context), /6 files beside its tests and small edits/);
  const chapters = [{ title: "The list opens by its link", why: "A client reads the prices with no account.", files: ["src"] }];
  assert.match(await refusal(harness, "visor_report_built", { ...BUILT, chapters: [{ ...chapters[0], files: ["lib"] }] }, context), /does not touch: lib/);
  // With no network the change cannot be read: the report goes on, and its session hears that nothing checked its chapters.
  away = true;
  const unchecked = await harness.callAgentTool("visor_report_built", BUILT, context);
  assert.match(String(unchecked), /chapters are not checked, as the change could not be read: .*Could not resolve host/);
  await settled(harness, unchecked, TASK);
  away = false;
  // A report that leaves out the plan's outline, flow and rules takes them from the plan, as built.
  await settled(harness, await harness.callAgentTool("visor_report_built", { ...BUILT, chapters }, context), TASK);
  const shown = (await harness.callRpc("task_get", { threadId: TASK })) as { built: { body: { outline: unknown; flow: unknown; chapters: unknown; rules: { cases: unknown[] } } } };
  assert.deepEqual(shown.built.body.chapters, chapters);
  assert.deepEqual(shown.built.body.outline, outlineSchema.parse(OUTLINE));
  assert.deepEqual(shown.built.body.flow, flowSchema.parse(FLOW));
  assert.equal(shown.built.body.rules.cases.length, 2);
});

test("a report answers each C4 level and the tables its plan drew, and a plan with none asks for none", () => {
  const level = (name: string) => ({ level: name, scope: "shop", elements: [{ id: "api", name: "API", kind: "container", does: "Serves.", change: "changed" }, { id: "db", name: "DB", kind: "database", does: "Stores.", change: "untouched" }] });
  const er = { entities: [{ name: "links", change: "added" }] };
  const plan = planSchema.parse({
    intent: "x",
    steps: [{ title: "Do it", owner: "claude" }],
    changesData: true, renames: [], realSystems: [],
    er,
    structure: [level("context"), level("container")],
    risk: { reversible: true, undo: "x", reach: "x" },
  });
  const none = { structure: [], outline: null, er: null, diagram: null, flow: null, states: [] };
  assert.equal(
    asBuiltRefusal(plan, { ...none, structure: [level("container")] } as never),
    "The plan drew diagrams this report does not: structure at the context level (Where it changes), er (Data it changes). Give each as built; a part that departs from the plan is also a drift.",
  );
  assert.equal(asBuiltRefusal(plan, { ...none, structure: [level("context"), level("container")], er } as never), null);
  assert.equal(asBuiltRefusal(null, none as never), null);
});

test("a stored plan's Mermaid flow asks the report for its flow", () => {
  const plan = { structure: [], outline: null, er: null, changesData: false, diagram: "sequenceDiagram\n  A->>B: x", flow: null, states: [] };
  const none = { structure: [], outline: null, er: null, diagram: null, flow: null, states: [] };
  assert.match(asBuiltRefusal(plan as never, none as never) ?? "", /flow \(How it flows\)/);
  assert.equal(asBuiltRefusal(plan as never, { ...none, flow: FLOW } as never), null);
});


test("a report with no C4 view of a changed part is refused, whatever else it draws", () => {
  const none = { structure: [], outline: null, er: null, diagram: null, flow: null, rules: null, states: [] };
  const before = rulesSchema.parse({ ...RULES, cases: [{ ...RULES.cases[0], was: "Sees nothing" }, RULES.cases[1]] });
  for (const body of [none, { ...none, rules: before }, { ...none, outline: outlineSchema.parse(OUTLINE) }]) {
    assert.match(viewsRefusal(derivedBuilt(null, body as never)) ?? "", /draws no C4 view of the parts it changes/);
  }
  const untouched = { ...C4_COMPONENT, elements: C4_COMPONENT.elements.map((element) => ({ ...element, change: "untouched" })) };
  assert.match(viewsRefusal({ structure: [untouched], outline: outlineSchema.parse(OUTLINE), flow: flowSchema.parse(FLOW) } as never) ?? "", /draws no C4 view/);
  const drawn = { ...none, structure: [c4Schema.parse(C4_COMPONENT)], outline: outlineSchema.parse(OUTLINE), flow: flowSchema.parse(FLOW) };
  assert.equal(viewsRefusal(derivedBuilt(null, drawn as never)), null);
});

test("a changed component asks for the outline, and two linked changed parts ask for a flow", () => {
  const none = { structure: [c4Schema.parse(C4_COMPONENT)], outline: null, er: null, diagram: null, flow: null, rules: null, states: [] };
  const refused = viewsRefusal(derivedBuilt(null, none as never)) ?? "";
  assert.match(refused, /marks the components PriceScreen, ShareService changed: give outline/);
  assert.match(refused, /structure links changed parts: "asks a link" from screen to share\. Give flow/);
  // A link between a changed part and an untouched one asks for no flow, and a container asks for no outline.
  const one = { ...C4_COMPONENT, level: "container", elements: C4_COMPONENT.elements.map((element, index) => ({ ...element, kind: "container", change: index === 1 ? "added" : "untouched" })) };
  assert.equal(viewsRefusal(derivedBuilt(null, { ...none, structure: [c4Schema.parse(one)] } as never)), null);
  // A changed link sends its own message through derive, so it needs no flow of the session's.
  const sent = { ...C4_COMPONENT, links: [{ ...C4_COMPONENT.links[0], change: "added" }] };
  assert.equal(viewsRefusal(derivedBuilt(null, { ...none, structure: [c4Schema.parse(sent)], outline: outlineSchema.parse(OUTLINE) } as never)), null);
});
