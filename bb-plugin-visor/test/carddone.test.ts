// A task's own Trello cards move to the board's done list once the task ended: at its merge, its landing, a mechanic
// task's finish, and its close. A card another open task still works on waits for the last of them. bb is the SDK's fake host;
// its host calls are stand-ins that record what they were asked.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { call, workHost, listedOpen } from "./support/host.js";

const TASK = "thr_task";
const OTHER = "thr_other";
const CHIEF = "thr_chief";
const OWN = { key: "BAKE-7", url: "https://trello.com/c/abc123/7-build-the-shop" };
const TRACKER = { kind: "trello", board: "board1", prefix: "BAKE", done: "Done" };
const MERGED = { repo: "shop", url: "https://github.com/acme/shop/pull/1", state: "merged" };

/** The plugin on a Trello project that sets createTicket, holding one task; done answers or refuses each move to done. */
async function setUp(t: TestContext, task: Record<string, unknown>, done: () => unknown = () => ({ moved: true, note: "Moved to Done." }), other: Record<string, unknown> | null = null) {
  const moves: unknown[] = [];
  const comments: unknown[] = [];
  const takes: unknown[] = [];
  /** The list the card is in, as the board holds it. */
  const card = { list: "In Progress" };
  const sent: { threadId: string; text: string }[] = [];
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/work/perso": { tracker: TRACKER, createTicket: true, takeTicket: true } }) },
    experimental_callHostRpc: async ({ method, input }) => {
      if (method === "ticketDone") return (moves.push(input), (card.list = "Done"), done());
      if (method === "ticketTake") return (takes.push(input), (card.list = "In Progress"), { taken: true, note: "Yours, moved to In Progress." });
      if (method === "ticketChecklist") return { checklist: "list1", items: [], problem: null };
      if (method === "ticketComment") return (comments.push(input), { posted: true });
      if (method === "repoRoot") return { root: "/work/perso/cs", checkout: "/work/perso/cs", name: "shop", branch: "main" };
      if (method === "ticketRead") return { summary: "Build the shop", status: card.list, url: OWN.url, text: "", urls: [], links: [] };
      throw new Error(`no stand-in for ${method}`);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_cs", environmentId: "env_1", title: threadId === OTHER ? "Build the whole shop" : threadId, status: "idle", archivedAt: null, parentThreadId: threadId === CHIEF ? null : CHIEF }),
        stop: async () => ({}),
        archive: async ({ threadId }: { threadId: string }) => ({ archivedThreadIds: [threadId] }),
        update: async () => ({}),
        list: listedOpen,
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        interactions: { list: async () => [] },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/work/perso/cs" }) },
      projects: { list: async () => [{ id: "proj_cs", name: "cs", sources: [{ type: "local_path", hostId: "host_1", path: "/work/perso/cs" }] }] },
    } as never,
  });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ kind: "change", keys: [OWN.key], tickets: [OWN], ...task }));
  await bb.storage.kv.set("index", other ? [TASK, OTHER] : [TASK]);
  if (other) await bb.storage.kv.set(`task:${OTHER}`, taskSchema.parse({ kind: "change", keys: [OWN.key], tickets: [OWN], ...other }));
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const archive = () => harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: TASK }) } as never);
  const read = async () => (await bb.storage.kv.get(`task:${TASK}`)) as Task;
  return { bb, harness, moves, comments, takes, card, sent, archive, read };
}

const ENDED: [string, Record<string, unknown>][] = [
  ["landed on main", { land: { state: "landed", tries: 1, detail: null, at: 1 } }],
  ["merged", { opened: [MERGED] }],
  ["finished every step", { steps: [{ title: "Build", owner: "claude", state: "done" }] }],
];
for (const [how, shape] of ENDED) {
  test(`a change task that ${how} moves its own card to the done list when it closes`, async (t) => {
    const { moves, archive, read } = await setUp(t, shape);
    await archive();
    assert.equal((await read()).tickets[0]?.status, "Done");
    assert.deepEqual(moves, [{ key: OWN.key, tracker: { ...TRACKER, command: "trelly" } }]);
    assert.equal((await read()).tickets[0]?.problem, null);
  });
}

test("a change task whose accepted report changed no repo moves its own card when it closes", async (t) => {
  const built = { kind: "built", version: 1, status: "approved", ahead: [], body: { outcome: "The shop sells.", visible: false } };
  const { moves, archive } = await setUp(t, { landing: "pull-request", built });
  await archive();
  assert.equal(moves.length, 1);
});

test("a task closed before it ended moves no card, and moves it once it closes again after it ended", async (t) => {
  const { bb, moves, archive, read } = await setUp(t, { steps: [{ title: "Build", owner: "claude", state: "doing" }], opened: [{ ...MERGED, state: "open" }] });
  await archive();
  assert.deepEqual(moves, []);
  await bb.storage.kv.set(`task:${TASK}`, { ...(await read()), opened: [MERGED] });
  await archive();
  assert.equal(moves.length, 1);
});

test("an answer task moves no card, as it owns none", async (t) => {
  const { bb, moves, archive, read } = await setUp(t, { kind: "answer", steps: [{ title: "Read", owner: "claude", state: "done" }] });
  await archive();
  assert.deepEqual(moves, []);
  await bb.storage.kv.set(`task:${TASK}`, { ...(await read()), kind: "change" });
  await archive();
  assert.equal(moves.length, 1);
});

test("a move to done that fails shows on the ticket and reaches the chief", async (t) => {
  const { sent, archive, read } = await setUp(t, { opened: [MERGED] }, () => {
    throw new Error("No list on the board is named Done: To Do, Doing");
  });
  await archive();
  assert.match((await read()).tickets[0]?.problem ?? "", /^Not moved to done: No list on the board is named Done/);
  assert.match(sent.find((each) => each.threadId === CHIEF)?.text ?? "", new RegExp(`Task ${TASK} ended, but a write to its own card failed: BAKE-7: Not moved to done`));
});

test("a merged task that stays open moves its own card at the merge, with no close", async (t) => {
  const { harness, moves, read } = await setUp(t, { opened: [MERGED] });
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  assert.equal(moves.length, 1);
  assert.equal((await read()).tickets[0]?.status, "Done");
});

test("a card another open task still works on stays until the last of them ends", async (t) => {
  const working = { steps: [{ title: "Build", owner: "claude", state: "doing" }] };
  const { bb, moves, archive } = await setUp(t, { opened: [MERGED] }, undefined, working);
  await archive();
  assert.deepEqual(moves, []);
  // The other task lands: the card moves at the next end.
  await bb.storage.kv.set(`task:${OTHER}`, taskSchema.parse({ kind: "change", keys: [OWN.key], tickets: [OWN], land: { state: "landed", tries: 1, detail: null, at: 1 } }));
  await archive();
  assert.equal(moves.length, 1);
});

test("a card stays while another task on it has every step done but has not landed", async (t) => {
  const built = { steps: [{ title: "Build", owner: "claude", state: "done" }], opened: [{ ...MERGED, state: "open" }] };
  const { moves, archive } = await setUp(t, { opened: [MERGED] }, undefined, built);
  await archive();
  assert.deepEqual(moves, []);
});

test("a mechanic task's card moves at its finish, but is not its session's own to write to", async (t) => {
  const { harness } = await setUp(t, { kind: "mechanic" });
  assert.deepEqual(await harness.runCli(["own-card", TASK]), { exitCode: 0, stdout: "", stderr: "" });
});

test("an answer task on the same card does not hold it back", async (t) => {
  const { moves, archive } = await setUp(t, { opened: [MERGED] }, undefined, { kind: "answer" });
  await archive();
  assert.equal(moves.length, 1);
});

test("a mechanic task moves its own card when it finishes, with no close", async (t) => {
  const { harness, moves, read } = await setUp(t, { kind: "mechanic" });
  await call(harness, "visor_finish", { report: "Moved the records and read them back.", left: [] }, { threadId: TASK });
  assert.equal(moves.length, 1);
  assert.equal((await read()).tickets[0]?.status, "Done");
});

test("a held task the chief archives as covered by a landed task moves its card, with a comment naming that task", async (t) => {
  const held = { how: "stopped", by: "chief", why: "Covered", at: 1, resumes: "chief" };
  const landed = { land: { state: "landed", tries: 1, detail: null, at: 1 } };
  const { bb, harness, moves, comments } = await setUp(t, { hold: held, steps: [{ title: "Build", owner: "claude", state: "doing" }] }, undefined, landed);
  await bb.storage.kv.set("automatic", true);
  const archived = await call(harness, "visor_chief_hold", { task: TASK, reason: "It built the shop's cart too", now: true, archive: true, coveredBy: OTHER }, { threadId: CHIEF });
  assert.match(archived, /the task that landed its whole scope/);
  assert.equal(moves.length, 1);
  assert.deepEqual(comments, [{ key: OWN.key, body: `Done in Build the whole shop (${OTHER}), which landed this card's whole scope: It built the shop's cart too`, tracker: { ...TRACKER, command: "trelly" } }]);
});

test("a step's start takes a card the task left in To Do, and takes none already in progress", async (t) => {
  const steps = [{ title: "Build", owner: "claude", state: "todo" }, { title: "Ship", owner: "claude", state: "todo" }];
  const { harness, takes, card, read } = await setUp(t, { steps, tickets: [{ ...OWN, status: "To Do" }] });
  card.list = "To Do";
  await call(harness, "visor_step", { number: 1, state: "doing" }, { threadId: TASK });
  assert.equal(takes.length, 1);
  assert.equal((await read()).tickets[0]?.status, "In Progress");
  await call(harness, "visor_step", { number: 2, state: "doing" }, { threadId: TASK });
  assert.equal(takes.length, 1);
});

test("visor_chief_tasks lists a landed open task's card that is not in the done list, and none once it is", async (t) => {
  const tickets = [{ ...OWN, status: "In Progress" }];
  const { bb, harness, read } = await setUp(t, { tickets, land: { state: "landed", tries: 1, detail: null, at: 1 }, steps: [{ title: "Clean up", owner: "claude", state: "todo", afterLanding: true }] });
  const behind = async () => (JSON.parse(await call(harness, "visor_chief_tasks", {}, { threadId: CHIEF })) as { tasks: { task: string; cardsBehind: unknown }[] }).tasks.find((row) => row.task === TASK)?.cardsBehind;
  assert.deepEqual(await behind(), [{ key: OWN.key, list: "In Progress" }]);
  await bb.storage.kv.set(`task:${TASK}`, { ...(await read()), tickets: [{ ...(await read()).tickets[0], status: "Done" }] });
  assert.deepEqual(await behind(), []);
});
