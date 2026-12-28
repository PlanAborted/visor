// The bb visor command line, command by command, and the two registrations beside it: a card of bb's
// own that notifies, and the tools each thread gets. bb is the SDK's fake host; its host calls run
// the plugin's own host on a real repo in a temporary folder, with the GitHub reads answered here.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { makePluginAgentConfigurationContext, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import entry from "../host.js";
import plugin from "../server.js";
import type { Row } from "../kernel/said.js";
import { TASK_COMMAND } from "../read/move.js";
import { commit, fixture, git } from "./support/repo.js";
import { BRIEF, GROUNDING, workHost } from "./support/host.js";

const TASK = "thr_task";
const shop = fixture("cli-", (dir) => {
  git(dir, "init", "-q", "-b", "main", "shop");
  commit(join(dir, "shop"), "README.md", "shop\n");
});

/** A plugin on one repo, whose project's check passes, with what it pushed to the user's channels. */
async function host(t: TestContext, place: { isWorktree: boolean } = { isWorktree: false }, rows: Row[] = []) {
  const repo = join(shop(t), "shop");
  const pushed: unknown[] = [];
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const github: Record<string, unknown> = {
    reviewThreads: { description: "", threads: [{ thread: "c1", where: "README.md:1", author: "ana", reviewer: { login: "ana", name: "Ana", avatar: "https://avatars.githubusercontent.com/u/1?s=64&v=4" }, body: "Say more.", url: "https://github.com/o/shop/pull/1#c1" }] },
    pullFacts: { facts: "merged by ana" },
  };
  const { bb, harness } = workHost(t, {
    agentSkillIds: ["run-task", "grilling"],
    settings: { projects: JSON.stringify({ [repo]: { landing: "main", check: "true" } }) },
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) =>
      method in github ? Promise.resolve(github[method]) : handlers[method]!(input),
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => {
          if (threadId === "thr_elsewhere") throw new Error("404 Not Found");
          return { id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: null, visibility: "visible" };
        },
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        interactions: { list: async () => [{ status: "pending" }] },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: repo, managed: place.isWorktree, isGitRepo: true, isWorktree: place.isWorktree, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: repo }] }] },
      plugins: {
        callRpc: async ({ input }: { input: unknown }) => (pushed.push(input), { ok: true, channels: ["web"] }),
        getSettings: async () => ({ ok: true, schema: {}, values: {} }),
      },
    } as never,
  } as never);
  await plugin(bb);
  return { harness, repo, pushed };
}

const out = (result: { stdout?: string }) => result.stdout ?? "";
const json = (result: { stdout?: string }) => JSON.parse(out(result));
const STEPS = { steps: [{ title: "Build it", owner: "claude" }] };

test("bb visor alone prints the usage, and a command without its thread or unknown fails with it", async (t) => {
  const { harness } = await host(t);
  const bare = await harness.runCli([]);
  assert.equal(bare.exitCode, 0);
  assert.match(out(bare), /^Usage:/);
  for (const line of ["bb visor show <thread-id>", "bb visor plan <thread-id> <json>", "bb visor records [words]", "bb visor chief adopt <thread-id>..."]) {
    assert.ok(out(bare).includes(line), line);
  }
  assert.equal((await harness.runCli(["show"])).exitCode, 1);
  assert.match((await harness.runCli(["show"])).stderr ?? "", /^Usage:/);
  assert.equal((await harness.runCli(["nothing", TASK])).exitCode, 1);
  assert.equal((await harness.runCli(["keys", TASK])).exitCode, 1);
});

test("set replaces a task, show prints it, and keys sets its ticket keys", async (t) => {
  const { harness } = await host(t);
  assert.equal(json(await harness.runCli(["show", TASK])), null);
  assert.equal((await harness.runCli(["set", TASK, "{not json"])).exitCode, 1);
  const interview = { ask: "Build it.", asStated: true, branches: [] };
  assert.equal(out(await harness.runCli(["set", TASK, JSON.stringify({ ...STEPS, interview })])), "Set.");
  assert.equal(out(await harness.runCli(["keys", TASK, "SHOP-1", "SHOP-2"])), "Set.");
  const shown = json(await harness.runCli(["show", TASK]));
  assert.deepEqual(shown.steps.map((step: { title: string }) => step.title), ["Build it"]);
  assert.deepEqual(shown.keys, ["SHOP-1", "SHOP-2"]);
  assert.equal(shown.interview.ask, "Build it.");
});

test("edits says yes with no task, and no with why for an answer task", async (t) => {
  const { harness, repo } = await host(t);
  assert.equal(out(await harness.runCli(["edits", TASK])), "yes");
  assert.equal(out(await harness.runCli(["edits", TASK, repo])), "yes", "a thread with no task writes in a main checkout");
  await harness.runCli(["set", TASK, JSON.stringify({ kind: "answer" })]);
  assert.match(out(await harness.runCli(["edits", TASK])), /^no\nThis is an answer task/);
});

test("wrote says yes to a question the user typed in a task's chat, and no to its ask, to words nobody typed and with no task", async (t) => {
  const typed = (text: string): Row => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text });
  const { harness } = await host(t, undefined, [typed("Which rate holds?"), typed("Why is the list empty?")]);
  assert.equal(out(await harness.runCli(["wrote", TASK, "Why is the list empty?"])), "no");
  await harness.runCli(["set", TASK, JSON.stringify(STEPS)]);
  assert.equal(out(await harness.runCli(["wrote", TASK, "Why is the list empty?"])), "yes");
  assert.equal(out(await harness.runCli(["wrote", TASK, "Which rate holds?"])), "no");
  assert.equal(out(await harness.runCli(["wrote", TASK, "Who asked this?"])), "no");
  assert.equal((await harness.runCli(["wrote", TASK])).exitCode, 1);
});

test("part names the swarm's branch of a part, says when it runs a suite in full, and says no for any other thread", async (t) => {
  const { harness } = await host(t);
  assert.equal(out(await harness.runCli(["part", TASK])), "no");
  await harness.runCli(["set", TASK, JSON.stringify(STEPS)]);
  assert.equal(out(await harness.runCli(["part", TASK])), "no");
  const part = { lead: "thr_lead", branch: "swarm/thr_lead", name: "page", repo: null, owns: ["src/page"], gives: [], needs: [] };
  await harness.runCli(["set", TASK, JSON.stringify({ ...STEPS, part })]);
  assert.equal(out(await harness.runCli(["part", TASK])), "swarm/thr_lead");
  await harness.runCli(["set", TASK, JSON.stringify({ ...STEPS, part: { ...part, wholeRuns: true } })]);
  assert.equal(out(await harness.runCli(["part", TASK])), "swarm/thr_lead\nwhole");
});

test("edits says no to a change task in force that runs in the project's git checkout, and yes on a worktree of its own", async (t) => {
  const inForce = JSON.stringify({ ...STEPS, interview: { ask: "Build it.", asStated: true, branches: [] } });
  const checkout = await host(t);
  await checkout.harness.runCli(["set", TASK, inForce]);
  assert.match(out(await checkout.harness.runCli(["edits", TASK])), /^no\nThis change task runs in the project's checkout, not on a worktree of its own/);
  const worktree = await host(t, { isWorktree: true });
  await worktree.harness.runCli(["set", TASK, inForce]);
  assert.equal(out(await worktree.harness.runCli(["edits", TASK])), "yes");
});

test("link records a worktree that exists, and a checkout bb does not know fails with why", async (t) => {
  const { harness } = await host(t);
  await harness.runCli(["set", TASK, JSON.stringify(STEPS)]);
  assert.equal(out(await harness.runCli(["link", TASK, "api", "/tmp/api-task", "main"])), "Linked.");
  assert.deepEqual(json(await harness.runCli(["show", TASK])).repos, [{ name: "api", path: "/tmp/api-task", base: "main" }]);
  const unknown = await harness.runCli(["link", TASK, "nowhere"]);
  assert.equal(unknown.exitCode, 1);
  assert.ok((unknown.stderr ?? "").length > 0);
  assert.equal((await harness.runCli(["link", TASK, "a", "b"])).exitCode, 1);
});

test("design prints a task's goal, facts and repos, and never its ask nor what its brief builds", async (t) => {
  const { harness, repo } = await host(t);
  await harness.runCli(["set", TASK, JSON.stringify(STEPS)]);
  assert.match((await harness.runCli(["design", TASK])).stderr ?? "", /no grounding and no brief yet/);
  // The task's own ticket is the ask in another place.
  const ticket = { id: "ticket", kind: "ticket", ref: "SHOP-1", seen: "It asks for a crawler of our own." };
  const interview = { ask: "Press every button with a crawler.", asStated: true, branches: [] };
  const brief = { ...BRIEF, build: "A crawler of our own that presses each button.", version: 1, at: 1 };
  await harness.runCli(["set", TASK, JSON.stringify({ ...STEPS, keys: ["SHOP-1"], repos: [{ name: "api", path: "/tmp/api-task", base: "main" }], interview, brief, grounding: { ...GROUNDING, sources: [...GROUNDING.sources, ticket], facts: [{ ...GROUNDING.facts[0], sources: ["export-code", "ticket"] }], at: 1 } })]);
  const printed = out(await harness.runCli(["design", TASK]));
  for (const text of [BRIEF.problem, GROUNDING.end.after, GROUNDING.end.today, GROUNDING.end.who, GROUNDING.consumers[0]!.who, GROUNDING.consumers[0]!.via, "/tmp/api-task", GROUNDING.facts[0]!.text, GROUNDING.sources[0]!.seen, repo]) assert.ok(printed.includes(text), text);
  assert.doesNotMatch(printed, /crawler|Build it|SHOP-1/);
});

test("plan proposes a plan and refuses one that does not parse", async (t) => {
  const { harness } = await host(t);
  await harness.runCli(["set", TASK, JSON.stringify(STEPS)]);
  assert.equal((await harness.runCli(["plan", TASK, JSON.stringify({ intent: "Half a plan." })])).exitCode, 1);
  const plan = {
    intent: "The shop exports its time entries.",
    steps: [{ title: "Build the export", owner: "claude", check: "It works." }],
    risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop repo only." },
    stakes: { approachOpen: false, wideReach: false },
    changesData: false, renames: [], realSystems: [],
  };
  assert.equal(out(await harness.runCli(["plan", TASK, JSON.stringify(plan)])), "Proposed v1, light.");
  assert.equal(json(await harness.runCli(["show", TASK])).plan.version, 1);
  // Sent back by the user and proposed again, it keeps the version they read, with what they asked.
  await harness.callRpc("plan_decide", { threadId: TASK, version: 1, decision: "send-back", choices: [], note: "Name the file" });
  await harness.runCli(["plan", TASK, JSON.stringify(plan)]);
  const { version, before } = json(await harness.runCli(["show", TASK])).plan;
  assert.deepEqual([version, before.version, before.note, before.body.intent], [2, 1, "Name the file", plan.intent]);
});

test("built runs the project's check, reports what was built, and refuses a report that does not parse", async (t) => {
  const { harness } = await host(t);
  await harness.runCli(["set", TASK, JSON.stringify({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "I ran it." }] })]);
  assert.equal((await harness.runCli(["built", TASK, "{}"])).exitCode, 1);
  const built = { outcome: "The shop exports its entries.", approach: ["A command writes the entries."], changes: [{ text: "An export command." }], visible: false };
  assert.equal(out(await harness.runCli(["built", TASK, JSON.stringify(built)])), "Reported v1.");
  assert.equal(json(await harness.runCli(["show", TASK])).built.version, 1);
  await harness.callRpc("built_decide", { threadId: TASK, version: 1, decision: "send-back", note: "Name the file" });
  await harness.runCli(["built", TASK, JSON.stringify(built)]);
  const { version, before } = json(await harness.runCli(["show", TASK])).built;
  assert.deepEqual([version, before.version, before.note, before.body.outcome], [2, 1, "Name the file", built.outcome]);
});

test("comments and pr-facts read the task's repo on GitHub", async (t) => {
  const { harness } = await host(t);
  await harness.runCli(["set", TASK, JSON.stringify(STEPS)]);
  // The session reads who wrote a comment by login; the reviewer's name and picture are the reply card's.
  assert.deepEqual(json(await harness.runCli(["comments", TASK])), [{ thread: "c1", where: "README.md:1", author: "ana", body: "Say more.", url: "https://github.com/o/shop/pull/1#c1", replies: [] }]);
  assert.equal(out(await harness.runCli(["pr-facts", TASK])), "merged by ana");
});

test("context prints what a thread's session must hold", async (t) => {
  const { harness } = await host(t);
  const context = json(await harness.runCli(["context", TASK]));
  assert.deepEqual(Object.keys(context).sort(), ["always", "held", "mustHold"]);
});

test("acts says when nothing left the laptop", async (t) => {
  const { harness } = await host(t);
  assert.equal(out(await harness.runCli(["acts"])), "No outward act yet.");
});

test("record-import adds decisions once, and records prints them and what matches the words", async (t) => {
  const { harness } = await host(t);
  assert.equal((await harness.runCli(["record-import", "{not json"])).exitCode, 1);
  assert.equal((await harness.runCli(["record-import", JSON.stringify([{ at: "not a time", kind: "question", question: "Q?", choice: "A" }])])).exitCode, 1);
  const entries = [{ at: "2026-01-02", kind: "question", question: "Which colour is the shed?", choice: "Red" }];
  assert.equal(out(await harness.runCli(["record-import", JSON.stringify(entries)])), "Added 1 of 1.");
  assert.equal(out(await harness.runCli(["record-import", JSON.stringify(entries)])), "Added 0 of 1.");
  assert.deepEqual(json(await harness.runCli(["records"])).map((each: { choice: string }) => each.choice), ["Red"]);
  assert.equal(json(await harness.runCli(["records", "colour", "shed"])).length, 1);
});

test("reviews prints the user's reviews and replies since a date, and refuses one that is no date", async (t) => {
  const { harness } = await host(t);
  assert.equal((await harness.runCli(["reviews", "someday"])).exitCode, 1);
  assert.deepEqual(json(await harness.runCli(["reviews", "2026-01-01"])), { since: "2026-01-01T00:00:00.000Z", myCommentsOnOthers: [], repliesOnMine: [] });
});

test("a write by hand from a thread bb does not know is no session's, and runs", async (t) => {
  const { harness } = await host(t);
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify(STEPS)], { threadId: "thr_elsewhere" })).exitCode, 0);
  const refused = await harness.runCli(["keys", TASK, "SHOP-1"], { threadId: TASK });
  assert.equal(refused.exitCode, 1);
  assert.match(refused.stderr ?? "", /bb visor keys writes by hand/);
});

test("help is a read from a session's shell: it prints the usage and acts on nothing", async (t) => {
  const { harness } = await host(t);
  const session = { threadId: TASK };
  for (const argv of [["--help"], ["-h"], ["help"]]) {
    const result = await harness.runCli(argv, session);
    assert.equal(result.exitCode, 0, argv.join(" "));
    assert.match(out(result), /bb visor keys <thread-id> <KEY>\.\.\. +Set the task's ticket keys/);
    assert.match(out(result), /--desc <text>\] +Create a further card/);
  }
  for (const argv of [["keys", "--help"], ["help", "keys"], ["keys", TASK, "SHOP-1", "-h"]]) {
    const result = await harness.runCli(argv, session);
    assert.equal(result.exitCode, 0, argv.join(" "));
    assert.equal(out(result), "Usage:\n  bb visor keys <thread-id> <KEY>...             Set the task's ticket keys");
  }
  assert.match((await harness.runCli(["keys", TASK, "SHOP-1"], session)).stderr ?? "", /bb visor keys writes by hand/);
});

test("a card of bb's own in a task's thread notifies the user once it settles", async (t) => {
  const { harness, pushed } = await host(t);
  await harness.runCli(["set", TASK, JSON.stringify(STEPS)]);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await harness.emitThreadEvent("interaction.pending", { thread: makeThreadResponse({ id: TASK }) } as never);
  t.mock.timers.tick(2000);
  t.mock.timers.reset();
  for (let wait = 0; wait < 100 && pushed.length === 0; wait += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(pushed.length, 1);
  assert.match(JSON.stringify(pushed[0]), /Asks you in its chat/);
});

test("a task's thread gets the session's tools, skills and instructions", async (t) => {
  const { harness } = await host(t);
  const session = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  const names = session.tools.map((tool) => tool.name);
  for (const name of ["visor_show", "visor_step", "visor_propose_plan", "visor_context", "review_read"]) assert.ok(names.includes(name), name);
  assert.deepEqual(session.skills, ["run-task", "grilling"]);
  assert.match(session.instructions ?? "", /the task's record is your memory/);
  // The skill's name comes from its one constant, and a first message under an older name still starts the task.
  assert.ok(session.instructions?.includes(`A task runs on the ${TASK_COMMAND} skill.`), session.instructions ?? "");
  assert.match(session.instructions ?? "", /starts with the command \/work followed by a space, an older name of that skill, it is a task's ask/);
});
