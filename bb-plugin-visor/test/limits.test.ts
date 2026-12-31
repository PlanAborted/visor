// A limit a work tool refuses is a limit its field states: a session reads each one in the tool's schema before it
// calls, never first in a refusal. Each case trips one refusal, reads the limits its text names (a count with its unit,
// an absolute path or folder), and finds each in the description bb publishes for the field the refusal is about.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makePluginAgentConfigurationContext } from "@get-bb/plugin-sdk/testing";
import { stepSchema, taskSchema } from "../model/index.js";
import plugin from "../server.js";
import { criteriaRefusal } from "../domains/intent/criteria.js";
import { applyIntent, type IntentInput } from "../domains/intent/index.js";
import { stepRefusal } from "../domains/tasks/rules.js";
import { PLAIN_MAX } from "../read/plain.js";
import { GO, GROUNDING, workHost } from "./support/host.js";

const TASK = "thr_task";

/** The limits a refusal names: "at most 18 characters", "at least 3 words", "at most 160.15 px of 15 px text on a 390 px window", "an absolute path". */
const LIMIT = /\bat (?:most|least) \d+(?:\.\d+)? [a-z]+(?: of \d+ px text on a \d+ px window)?|\babsolute (?:path|folder)\b/gi;

type JsonSchema = { properties?: Record<string, JsonSchema>; items?: JsonSchema; anyOf?: JsonSchema[]; description?: string };

/** The field at a path of property names, through arrays and nullable unions; its description is the outermost one. */
function fieldAt(schema: JsonSchema, path: readonly string[]): JsonSchema {
  return path.reduce<JsonSchema>((at, name) => {
    let inner = at;
    while (!inner.properties) inner = inner.items ?? inner.anyOf?.find((each) => each.properties || each.items) ?? assert.fail(`no field ${name} in ${JSON.stringify(at)}`);
    return inner.properties[name] ?? assert.fail(`no field ${name}`);
  }, schema);
}

/** The text of a refusal, whether the tool's parameters refuse it (bb throws) or its handler does. */
async function refused(run: () => Promise<unknown>): Promise<string> {
  try {
    const result = (await run()) as { isError?: boolean; content?: { text?: string }[] } | string;
    if (typeof result === "string" || !result.isError) return assert.fail(`not refused: ${JSON.stringify(result)}`);
    return (result.content ?? []).map((part) => part.text ?? "").join("");
  } catch (error) {
    return (error as Error).message;
  }
}

async function plugged(t: TestContext) {
  const { bb, harness } = workHost(t, {
    agentSkillIds: ["run-task", "grilling"],
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", environmentId: "env_1", parentThreadId: null }),
        update: async () => ({}),
        list: async () => [],
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await plugin(bb);
  const config = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  const schemas = new Map(config.tools.map((tool) => [tool.name, (tool as unknown as { inputSchema: JsonSchema }).inputSchema]));
  const descriptions = new Map(config.tools.map((tool) => [tool.name, (tool as unknown as { description: string }).description]));
  return { harness, schemas, descriptions };
}

const tooWide = "WWWW ".repeat(8).trim();
/** A plain line one character past its limit: words only, so its length alone refuses it. */
const overPlain = `The ${"export ".repeat(40)}`.slice(0, PLAIN_MAX + 1).trim().padEnd(PLAIN_MAX + 1, "s");
/** A Built report whose one plain field runs past the limit, every other field plain. */
const overPlainReport = (field: "outcome" | "approach" | "doneWhen") => ({
  drafts: [],
  outcome: field === "outcome" ? overPlain : "The shop exports its time entries.",
  result: [{ what: "The page", now: "It shows each price", was: "No page" }],
  approach: [field === "approach" ? overPlain : "A button writes the month as a file."],
  doneWhen: [{ line: 1, met: true, proof: field === "doneWhen" ? overPlain : "The file opened in a sheet.", evidence: [] }],
  structure: [],
  visible: false,
});
const waiting = { threadId: TASK, number: 1, state: "waiting", proof: null, waitsOn: null, quote: null, onUser: false, heard: true, openKeys: {} } as const;
const PULL = { repo: "shop", title: "x".repeat(80), why: "Why.", changes: ["A change."], risk: { reversible: true, undo: "A revert undoes all of it.", reach: "The owner." } };
/** A session's own branch: the tree-size case maps more of them than a tree holds. */
const sessionBranch = (n: number) => ({ id: `b${n}`, whose: "session", title: null, plain: null, question: `What about ${n}?`, why: null, changes: null, take: "Yes.", dependsOn: [], rests: [] });
const intent = (given: Partial<IntentInput>) =>
  ({ ask: null, criteria: null, asStated: false, branches: [], keep: [], drop: [], settled: [], answers: [], understanding: null, agreed: null, ...given }) as IntentInput;
const branch = { id: "export-format", whose: "user", question: "Which file format?", take: "CSV.", title: "Which format?", why: "The owner opens it.", plain: "Which file?", changes: [{ answer: "CSV", effect: "Opens in a sheet." }] };

test("each limit a work tool refuses is stated in the description of the field it refuses", async (t) => {
  const { harness, schemas } = await plugged(t);
  const at = { threadId: TASK };
  const cases: { tool: string; field: string[]; refusal: () => Promise<string> }[] = [
    { tool: "visor_begin", field: ["title"], refusal: () => refused(() => harness.callAgentTool("visor_begin", { title: tooWide }, at)) },
    {
      tool: "visor_step",
      field: ["note"],
      refusal: async () => stepRefusal(taskSchema.parse({}), stepSchema.parse({ title: "Wait", owner: "claude" }), { ...waiting, note: "the partner's signed key for the shop" }) ?? "",
    },
    {
      tool: "visor_ground",
      field: ["sources", "ref"],
      refusal: () => refused(() => harness.callAgentTool("visor_ground", { ...GROUNDING, sources: [{ ...GROUNDING.sources[0], ref: "package.json" }] }, at)),
    },
    {
      tool: "visor_ground",
      field: ["sources", "image"],
      refusal: () => refused(() => harness.callAgentTool("visor_ground", { ...GROUNDING, sources: [{ id: "export-code", kind: "page", ref: "https://shop.example", image: "shot.png", seen: "A page." }] }, at)),
    },
    { tool: "visor_go", field: ["folder"], refusal: () => refused(() => harness.callAgentTool("visor_go", { ...GO, command: "ls", folder: "code/shop", why: "Lists the shop." }, at)) },
    { tool: "visor_propose_pulls", field: ["pulls", "title"], refusal: () => refused(() => harness.callAgentTool("visor_propose_pulls", { pulls: [PULL] }, at)) },
    {
      tool: "visor_intent",
      field: ["criteria", "quote"],
      refusal: async () => criteriaRefusal([{ line: "Exports the month.", key: "SHOP-1", quote: "the month", terms: [] }], [], []) ?? "",
    },
    {
      tool: "visor_intent",
      field: ["branches"],
      refusal: async () => applyIntent(null, intent({ ask: "Export the month.", branches: Array.from({ length: 41 }, (_, n) => sessionBranch(n)) as never }), 1).refusal ?? "",
    },
    { tool: "visor_intent", field: ["branches", "changes"], refusal: () => refused(() => harness.callAgentTool("visor_intent", { branches: [branch] }, at)) },
    {
      tool: "visor_step",
      field: ["proof"],
      refusal: async () => stepRefusal(taskSchema.parse({}), stepSchema.parse({ title: "Build", owner: "claude" }), { ...waiting, state: "done", note: null, proof: overPlain }) ?? "",
    },
    ...(["outcome", "approach", "doneWhen"] as const).map((name) => ({
      tool: "visor_report_built",
      field: name === "doneWhen" ? ["doneWhen", "proof"] : [name],
      refusal: () => refused(() => harness.callAgentTool("visor_report_built", overPlainReport(name), at)),
    })),
  ];
  for (const { tool, field, refusal } of cases) {
    const text = await refusal();
    const limits = text.match(LIMIT) ?? [];
    assert.ok(limits.length > 0, `${tool} ${field.join(".")}: the refusal names no limit: ${text}`);
    const schema = schemas.get(tool) ?? assert.fail(`no tool ${tool}`);
    const description = fieldAt(schema, field).description ?? "";
    for (const limit of limits) {
      assert.ok(description.toLowerCase().includes(limit.toLowerCase()), `${tool} ${field.join(".")} refuses "${limit}", which its description does not state: "${description}"`);
    }
  }
});

test("the plan tool states the serves range, how a tier is set and the parts each tier needs", async (t) => {
  const { schemas, descriptions } = await plugged(t);
  const serves = fieldAt(schemas.get("visor_propose_plan") ?? assert.fail("no visor_propose_plan"), ["steps", "serves"]).description ?? "";
  assert.match(serves, /1 to the intent's count of lines, at most 4/);
  const description = descriptions.get("visor_propose_plan") ?? "";
  assert.match(description, /never a step's number; an intent taken as stated has one line, 1/);
  assert.match(description, /medium when the steps and approach name two repos or more, or the task has a linked repo/);
  assert.match(description, /medium and heavy give context and approach, heavy also gives doubts/);
});
