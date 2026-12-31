// No length cap on what a session or the chief writes: every text field of every tool the plugin registers, and of
// the task record that stores it, takes a 100-word value whole. A word count, a one-sentence rule or a character cap
// costs the session a refusal and a retry; the tools' descriptions ask for short writing, as guidance. Only an
// identifier keeps a bound or a format: an id, a ticket key, a path, a web address, a repo name, a pull request's title.
// One text keeps a limit: the summary that heads a task, a sentence or two.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { z } from "zod";
import { taskSchema } from "../model/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

/** The characters of each word: 100 of them run past 20000 characters, past every character cap a text field ever had (visor_go text, 20000). */
const WORD_CHARS = 250;
/** A 100-word value past every word and character cap the tools ever had on a text field. */
const HUNDRED_WORDS = Array.from({ length: 100 }, (_, index) => `paragraph${String(index).padStart(3, "0")}`.padEnd(WORD_CHARS, "x")).join(" ");

/** The text fields that name a thing in another system, and keep that system's format or bound. */
const IDENTIFIERS = new Set([
  "visor_begin.keys[]",
  "visor_step.waitsOn",
  "visor_wait.on",
  "visor_chief_start.unblocks[]",
  "visor_chief_start.later.on",
  "visor_chief_start.slack[]",
  "visor_chief_start.show",
  "visor_chief_start.newRepo.path",
  "visor_ask.rests[]",
  "visor_go.folder",
  "visor_report_built.landTitles[].repo",
  "visor_act.folder",
  "visor_chief_act.folder",
  "visor_chief_act.task",
  ...["sources[].id", "sources[].ref", "sources[].image", "consumers[].id", "consumers[].sources[]", "facts[].id", "facts[].sources[]", "end.sources[]", "dismissed[].key"].map((path) => `visor_ground.${path}`),
  ...["where.screen.figma", "where.before[].key", "where.after[].key", "links[].url"].map((path) => `visor_brief.${path}`),
  "visor_brainstorm.round.scenes[].picture",
  "visor_intent.branches[].id",
  "visor_intent.branches[].dependsOn[]",
  "visor_intent.branches[].rests[]",
  "visor_intent.branches[].changes[].rests[]",
  ...["approach[].repo", "structure[].elements[].id", "outline.units[].id", "steps[].repo", "steps[].files[]", "split[].repo", "renames[].name", "renames[].left[].path", "states[].field", "design.tools[].doc"].map((path) => `visor_propose_plan.${path}`),
  ...["changes[].repo", "structure[].elements[].id", "outline.units[].id", "doneWhen[].evidence[].file", "media[].file", "media[].before", "document", "states[].field"].map((path) => `visor_report_built.${path}`),
  ...["document", "mockups[].file", "media[].file", "media[].before"].map((path) => `visor_report_answer.${path}`),
  "visor_propose_pulls.pulls[].repo",
  "visor_propose_pulls.pulls[].title",
  "visor_propose_pulls.pulls[].reviewers[]",
  "review_propose.comments[].path",
  "visor_chief_goal.owner",
  "visor_chief_keep.setup",
  "visor_chief_slack_route.message",
  "visor_propose_message.person",
]);

/** The one text field with a limit: the head of a task's page, stated in its description (read/asked.ts, SUMMARY_RULE). */
const LIMITED = "visor_chief_start.summary";

/** A stored field named as an identifier: an id, a repo, a web address, a file path. */
const ID_NAMES = /\.(id|repo|url|path|files\[\])$/;
/** The task record's other text fields that hold an identifier, as the tools' do. */
const STORED_IDENTIFIERS = new Set([
  ...["branches[].dependsOn[]", "branches[].rests[]", "branches[].changes[].rests[]"].map((path) => `task.interview.${path}`),
  ...["where.screen.figma", "where.before[].key", "where.after[].key"].map((path) => `task.brief.${path}`),
  ...["sources[].ref", "sources[].image", "consumers[].sources[]", "facts[].sources[]", "end.sources[]", "dismissed[].key"].map((path) => `task.grounding.${path}`),
  "task.decisions[].rests[]",
  "task.outgoing.body.person",
  "task.plan.body.renames[].name",
  "task.plan.body.states[].field",
  "task.plan.body.design.tools[].doc",
  ...["body.doneWhen[].evidence[].file", "body.media[].file", "body.media[].before", "body.document", "body.states[].field", "body.landTitles[].repo", "ahead[]"].map((path) => `task.built.${path}`),
  // A report whose check runs keeps the same body until the plugin records it.
  ...["doneWhen[].evidence[].file", "media[].file", "media[].before", "document", "states[].field", "landTitles[].repo"].map((path) => `task.checking.body.${path}`),
  ...["answer", "replaced.answer"].flatMap((at) => ["document", "mockups[].file", "media[].file", "media[].before"].map((path) => `task.${at}.body.${path}`)),
  "task.pulls.body.pulls[].title",
  "task.pulls.body.pulls[].reviewers[]",
  "task.pulls.left[]",
  "task.replies.body.replies[].reviewer.avatar",
  "task.repos[].name",
]);

/** Each text field of a schema, by its path, and whether it takes a 100-word value unchanged. */
function textFields(schema: z.ZodType, path: string, found: Map<string, boolean>): void {
  const def = (schema as unknown as { _zod: { def: Record<string, unknown> & { type: string } } })._zod.def;
  const inner = (key: string) => def[key] as z.ZodType;
  switch (def.type) {
    case "object":
      for (const [key, field] of Object.entries(def.shape as Record<string, z.ZodType>)) textFields(field, `${path}.${key}`, found);
      return;
    case "array":
      return textFields(inner("element"), `${path}[]`, found);
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "readonly":
    case "catch":
    case "nonoptional":
      return textFields(inner("innerType"), path, found);
    case "pipe":
      return textFields(inner("in"), path, found);
    case "union":
      for (const option of def.options as z.ZodType[]) textFields(option, path, found);
      return;
    case "string": {
      const parsed = schema.safeParse(HUNDRED_WORDS);
      found.set(path, (found.get(path) ?? true) && parsed.success && parsed.data === HUNDRED_WORDS);
    }
  }
}

/** Every tool the plugin registers, with the zod schema of its parameters. */
async function registered(t: TestContext): Promise<{ name: string; parameters: z.ZodType }[]> {
  const { bb } = workHost(t, {
    sdk: {
      threads: { list: async () => [], get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, status: "idle", archivedAt: null }) },
      projects: { list: async () => [] },
    } as never,
  });
  const tools: { name: string; parameters: z.ZodType }[] = [];
  const register = bb.agents.registerTool.bind(bb.agents);
  bb.agents.registerTool = ((tool: { name: string; parameters: z.ZodType }) => {
    tools.push(tool);
    return register(tool as never);
  }) as unknown as typeof bb.agents.registerTool;
  await plugin(bb);
  return tools;
}

test("every text field of every tool takes 100 words whole, but the identifiers and the summary", async (t) => {
  const tools = await registered(t);
  assert.ok(tools.some((tool) => tool.name === "visor_intent") && tools.some((tool) => tool.name === "visor_chief_decide"));
  const found = new Map<string, boolean>();
  for (const tool of tools) textFields(tool.parameters, tool.name, found);
  const refused = [...found].filter(([path, took]) => !took && !IDENTIFIERS.has(path) && path !== LIMITED).map(([path]) => path);
  assert.deepEqual(refused, [], "These fields refuse or cut a 100-word value");
  assert.equal(found.get(LIMITED), false);
  // The fields a session fills most are among those checked.
  for (const path of ["visor_brief.problem", "visor_brief.build", "visor_intent.branches[].plain", "visor_intent.branches[].why", "visor_intent.branches[].changes[].answer", "visor_intent.branches[].changes[].effect", "visor_intent.branches[].take", "visor_intent.branches[].title", "visor_intent.understanding.purpose", "visor_intent.understanding.done[]", "visor_propose_plan.steps[].title", "visor_chief_decide.reason", "visor_chief_bring.guess", "visor_chief_carry_over.notes[].note", "visor_chief_goal.purpose"]) {
    assert.equal(found.get(path), true, path);
  }
});

test("the stored task record holds each text field of 100 words whole", () => {
  const found = new Map<string, boolean>();
  textFields(taskSchema, "task", found);
  // The version a report or a plan is read against holds the fields of the one that waits.
  const identifier = (path: string) => STORED_IDENTIFIERS.has(path.replace(".before.body.", ".body.")) || ID_NAMES.test(path);
  const refused = [...found].filter(([path, took]) => !took && !identifier(path)).map(([path]) => path);
  assert.deepEqual(refused, [], "These stored fields refuse or cut a 100-word value");
  assert.equal(found.get("task.steps[].title"), true);
});
