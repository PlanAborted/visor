// What the plugin does with a task's open pull requests: it posts the replies the user keeps, pushes what the
// worktree holds, and reads every open pull request on its schedule. bb is the SDK's fake host; its host calls
// are stand-ins that record what they were asked.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Pull, type Task } from "../model/index.js";
import { differsToSettle, mergeRefusal } from "../read/merge.js";
import plugin from "../server.js";
import { workHost, listedOpen, call, refusal } from "./support/host.js";
import { threadsOf } from "./support/threads.js";
import type { Row } from "../kernel/said.js";
import { VOICED } from "./support/voice.js";

const TASK = "thr_task";
/** The settle watch's interval and budget, as domains/pulls/live.ts names them. */
const SETTLE_READ_MS = 2 * 60_000;
const SETTLE_BUDGET_MS = 60 * 60_000;

/** Wait for what an event started in the background, up to a second. */
async function until(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < 100 && !(await done()); tries += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(await done(), "the background work finished");
}

/** Move the mocked clock and let the reads it starts finish. */
async function tick(t: TestContext, ms: number): Promise<void> {
  t.mock.timers.tick(ms);
  for (let turn = 0; turn < 50; turn++) await new Promise<void>((resolve) => setImmediate(resolve));
}
const PULL = { repo: "shop", url: "https://github.com/me/shop/pull/1", state: "open", checks: "passing", review: "waiting", head: "aaa111" };
/** The pull request as a task's record holds it, with these fields. */
const pullOf = (fields: Partial<Pull>): Pull => taskSchema.parse({ title: "Rename the price", opened: [{ ...PULL, ...fields }] }).opened[0]!;
const REPLIES = [
  { thread: "t1", where: "a.ts:1", comment: "Rename it", reply: "Renamed it.", change: "The name changed." },
  { thread: "t2", where: "b.ts:2", comment: "Why this way?", reply: "Do you want the other way?", asks: true },
  { thread: "t3", where: "c.ts:3", comment: "Drop the log", reply: "Dropped it." },
];

/** The pull request's description on GitHub: its second line is what a fix makes false. */
const DESCRIPTION = "The price has its new name.\nIt retries 3 times.\n<!-- bot summary -->";
const CORRECTION = { was: "It retries 3 times.", now: "It retries once." };

/** The reviewer GitHub gives for t1; it names no author for the other threads. */
const ANA = { login: "ana", name: "Ana Lee", avatar: "https://avatars.githubusercontent.com/u/1?s=64&v=4" };

/** The plugin with one task in the shop repo, as `task` gives it; `status` is what GitHub says of its pull request, or the error its read throws. */
async function pluginWith(
  t: TestContext,
  task: Record<string, unknown>,
  status: Partial<Pull> | Error | null = null,
  timeline: Row[] = [VOICED],
  more: Record<string, (input: Record<string, unknown>) => unknown> = {},
  settings: Record<string, string> = {},
) {
  const calls: { method: string; input: Record<string, unknown> }[] = [];
  const sent: string[] = [];
  /** The session's state as bb reports it: a test sets it working. */
  const session = { status: "idle" };
  /** The stored task at each message to the session, as the session would read it then. */
  const storedAtSend: (Task | undefined)[] = [];
  const answers: Record<string, (input: Record<string, unknown>) => unknown> = {
    repoRoot: () => ({ root: "/work/shop", checkout: "/work/shop", name: "shop", branch: "task" }),
    pullStatus: () => {
      if (status instanceof Error) throw status;
      return status ? { ...PULL, ...status } : null;
    },
    pushPull: () => ({ pushed: "abc123", seen: true }),
    mergePull: () => ({ merged: true }),
    pullMergeCommit: () => ({ commit: "merge1" }),
    postReplies: (input) => {
      const replies = input.replies as { resolve: boolean }[];
      return { posted: replies.length, resolved: replies.filter((reply) => reply.resolve).length };
    },
    correctDescription: () => ({}),
    reviewThreads: () => ({ description: DESCRIPTION, threads: REPLIES.map((reply) => ({ thread: reply.thread, where: reply.where, author: "reviewer", reviewer: reply.thread === "t1" ? ANA : null, body: reply.comment, url: PULL.url })) }),
    missingFiles: () => ({ missing: [] }),
    readFiles: (input) => ({ files: (input.paths as string[]).map((path) => ({ path, text: null })) }),
    ...more,
  };
  const { bb, harness } = workHost(t, {
    settings,
    experimental_callHostRpc: async ({ method, input }: { method: string; input: Record<string, unknown> }) => {
      calls.push({ method, input });
      const answer = answers[method];
      if (!answer) throw new Error(`no stand-in for ${method}`);
      return answer(input);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: session.status, archivedAt: null, parentThreadId: null }),
        update: async () => ({}),
        list: listedOpen,
        send: async ({ input }: { input: { text: string }[] }) => {
          sent.push(input[0]?.text ?? "");
          storedAtSend.push(await bb.storage.kv.get<Task>(`task:${TASK}`));
        },
        timeline: async () => ({ rows: timeline, timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/work/shop" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/work/shop" }] }] },
    } as never,
  } as never);
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ title: "Rename the price", ...task }));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  return { harness, calls, sent, storedAtSend, taskNow, session, called: (method: string) => calls.filter((call) => call.method === method) };
}

test("the replies are drafted only after draft-copy ran for them", async (t) => {
  const timeline: Row[] = [];
  const { harness, taskNow } = await pluginWith(t, { opened: [PULL] }, {}, timeline);
  const draft = { repo: "shop", replies: REPLIES, description: [] };
  assert.match(await refusal(harness, "visor_propose_replies", draft, { threadId: TASK }), /Write this draft with the draft-copy skill first/);
  assert.equal((await taskNow()).replies, null);
  timeline.push(VOICED);
  assert.match(await call(harness, "visor_propose_replies", draft, { threadId: TASK }), /The replies, v1 is in the Land stage/);
});

test("the replies the user keeps are posted, each resolving its conversation unless it asks back, and the rest dropped", async (t) => {
  const replies = { kind: "replies", version: 2, status: "waiting", body: { repo: "shop", replies: REPLIES }, kept: [true, true, true], note: null };
  const { harness, sent, taskNow, called } = await pluginWith(t, { opened: [PULL], replies }, {});
  await assert.rejects(harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision: "approve", kept: [], note: null }), /now v2/);

  await harness.callRpc("replies_decide", { threadId: TASK, version: 2, decision: "approve", kept: [true, true, false], note: null });
  const [post] = called("postReplies");
  assert.deepEqual(post?.input.replies, [
    { thread: "t1", body: "Renamed it.", resolve: true },
    { thread: "t2", body: "Do you want the other way?", resolve: false },
  ]);
  assert.equal(post?.input.path, "/work/shop");
  const task = await taskNow();
  assert.equal(task.replies?.status, "approved");
  assert.deepEqual(task.replies?.kept, [true, true, false]);
  const told = sent.join("\n");
  assert.match(told, /posted 2 replies on the shop pull request/);
  assert.match(told, /1 conversation is resolved; 1 stay open/);
  assert.match(told, /I dropped 1/);
  await assert.rejects(harness.callRpc("replies_decide", { threadId: TASK, version: 2, decision: "approve", kept: [], note: null }), /already approved/);
});

test("proposed replies keep the reviewer GitHub gave for each comment, the session naming none", async (t) => {
  const { harness, taskNow } = await pluginWith(t, { opened: [PULL] }, {});
  await call(harness, "visor_propose_replies", { repo: "shop", replies: REPLIES.slice(0, 2), description: [] }, { threadId: TASK });
  const stored = (await taskNow()).replies?.body.replies;
  assert.deepEqual(stored?.map((reply) => [reply.thread, reply.reviewer]), [["t1", ANA], ["t2", null]]);
});

test("an open conversation the user spoke last in is listed as waiting on the reviewer, and takes a follow-up reply", async (t) => {
  const asked = { thread: "PRRT_1", where: "sign.ts:12", author: "sam", reviewer: null, body: "Why does the sign blink at night?", url: PULL.url, waitsOn: "reviewer" };
  const { harness, taskNow } = await pluginWith(t, { opened: [PULL] }, {}, [VOICED], { reviewThreads: () => ({ description: DESCRIPTION, threads: [asked] }) });
  const listed = await call(harness, "visor_review_comments", { repo: "shop" }, { threadId: TASK });
  assert.match(listed, /1 of these conversations is open and waits on the reviewer/);
  assert.match(listed, /"thread": "PRRT_1"[\s\S]*"waitsOn": "reviewer"/);
  assert.doesNotMatch(listed, /No unresolved/);
  const followUp = { thread: asked.thread, where: asked.where, comment: "Why does the sign blink?", reply: "It shows that the ovens are on." };
  assert.match(await call(harness, "visor_propose_replies", { repo: "shop", replies: [followUp], description: [] }, { threadId: TASK }), /The reply, v1 is in the Land stage/);
  assert.deepEqual((await taskNow()).replies?.body.replies.map((reply) => reply.thread), [asked.thread]);
  assert.match(
    await refusal(harness, "visor_propose_replies", { repo: "shop", replies: [{ ...followUp, thread: "PRRT_gone", where: "b.ts:1" }], description: [] }, { threadId: TASK }),
    /Not an open conversation of this pull request \(resolved, or not of it\): b\.ts:1/,
  );
});

test("every read of a review gives the description, also with no comment open", async (t) => {
  const { harness } = await pluginWith(t, { opened: [PULL] }, {});
  const withComments = await call(harness, "visor_review_comments", { repo: "shop" }, { threadId: TASK });
  assert.ok(withComments.includes(JSON.stringify(DESCRIPTION)));
  const { harness: quiet } = await pluginWith(t, { opened: [PULL] }, {}, [VOICED], { reviewThreads: () => ({ description: DESCRIPTION, threads: [] }) });
  const withNone = await call(quiet, "visor_review_comments", { repo: "shop" }, { threadId: TASK });
  assert.match(withNone, /No unresolved review comment/);
  assert.ok(withNone.includes(JSON.stringify(DESCRIPTION)));
});

test("a correction names a passage the description holds once, and replies may be none only with one", async (t) => {
  const { harness, taskNow } = await pluginWith(t, { opened: [PULL] }, {});
  const propose = (replies: unknown[], description: unknown[]) => ({ repo: "shop", replies, description });
  assert.match(await refusal(harness, "visor_propose_replies", propose([], []), { threadId: TASK }), /Nothing to post/);
  assert.match(await refusal(harness, "visor_propose_replies", propose(REPLIES, [{ was: "It retries 5 times.", now: "x" }]), { threadId: TASK }), /Not found exactly once .*"It retries 5 times\."/);
  assert.match(await refusal(harness, "visor_propose_replies", propose(REPLIES, [{ was: "e", now: "x" }]), { threadId: TASK }), /Not found exactly once/);
  assert.equal((await taskNow()).replies, null);
  assert.match(await call(harness, "visor_propose_replies", propose([], [CORRECTION]), { threadId: TASK }), /The correction, v1 is in the Land stage/);
  assert.deepEqual((await taskNow()).replies?.body, { repo: "shop", replies: [], description: [CORRECTION] });
});

test("Post corrects the description before any reply, and the session hears it", async (t) => {
  const replies = { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: REPLIES, description: [CORRECTION] }, kept: [true, true, true], note: null };
  const { harness, sent, taskNow, calls, called } = await pluginWith(t, { opened: [PULL], replies }, {});
  await harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision: "approve", kept: [], note: null });
  assert.deepEqual(called("correctDescription").map((each) => each.input.corrections), [[CORRECTION]]);
  assert.deepEqual(calls.map((each) => each.method).filter((method) => ["correctDescription", "postReplies"].includes(method)), ["correctDescription", "postReplies"]);
  assert.match(sent.join("\n"), /posted 3 replies[\s\S]*description is corrected/);
  assert.deepEqual([(await taskNow()).replies?.status, (await taskNow()).replies?.described], ["approved", true]);
});

test("a posted correction is recorded with its text, and never as a reviewer's point the retro reads", async (t) => {
  const replies = { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: REPLIES.slice(0, 1), description: [CORRECTION] }, kept: [true], note: null };
  const { harness } = await pluginWith(t, { opened: [PULL], replies }, {});
  await harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision: "approve", kept: [], note: null });
  const records = (await harness.callRpc("records_all", null)) as { kind: string; question: string }[];
  assert.ok(records.some((each) => each.kind === "replies" && each.question.includes("It retries 3 times. -> It retries once.")));
  const { stdout } = await harness.runCli(["reviews", "2020-01-01"]);
  assert.deepEqual((JSON.parse(stdout ?? "") as { repliesOnMine: { exchange: string }[] }).repliesOnMine.map((each) => each.exchange), ["Rename it -> Renamed it."]);
});

test("Update after a correction writes the corrected description, never the draft's old passage", async (t) => {
  const draft = { repo: "shop", title: "feat: rename the price", why: "Buyers read the old name.", changes: ["The price has its new name."], risk: { reversible: true, undo: "A revert brings the old name back.", reach: "The shop's buyers." }, body: "Renames.\nIt retries 3 times." };
  const pulls = { kind: "pulls", version: 1, status: "approved", body: { pulls: [draft] }, note: null };
  const replies = { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: [], description: [CORRECTION] }, kept: [], note: null };
  const opened = [{ ...PULL, differs: { title: null, body: DESCRIPTION, reviewers: ["ana"], refused: "GitHub refused ana" } }];
  const { harness, called, taskNow } = await pluginWith(t, { opened, pulls, replies }, null, [VOICED], { updatePull: () => ({ differs: null }) });
  await harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision: "approve", kept: [], note: null });
  assert.equal((await taskNow()).opened[0]?.differs?.body, "The price has its new name.\nIt retries once.\n<!-- bot summary -->");
  await harness.callRpc("pull_update", { threadId: TASK, repo: "shop", keep: false, seen: SEEN });
  assert.equal(called("updatePull")[0]?.input.body, "Renames.\nIt retries once.");
});

test("every reply dropped still posts the correction, and a send-back after it tells the session it is already there", async (t) => {
  const body = { repo: "shop", replies: REPLIES, description: [CORRECTION] };
  const dropped = await pluginWith(t, { opened: [PULL], replies: { kind: "replies", version: 1, status: "waiting", body, kept: [], note: null } }, {});
  await dropped.harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision: "approve", kept: [false, false, false], note: null });
  assert.equal(dropped.called("correctDescription").length, 1);
  assert.deepEqual(dropped.called("postReplies")[0]?.input.replies, []);
  assert.match(dropped.sent.join("\n"), /description is corrected[\s\S]*I dropped 3/);
  const back = await pluginWith(t, { opened: [PULL], replies: { kind: "replies", version: 1, status: "waiting", body: { ...body, replies: [] }, described: true, kept: [], note: null } }, {});
  await back.harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision: "send-back", kept: [], note: "Say why" });
  assert.match(back.sent.join("\n"), /The correction of the description \(v1\) is sent back\.\nThe description's corrections are already on GitHub/);
});

test("a correction alone is posted with no reply said to have gone out", async (t) => {
  const replies = { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: [], description: [CORRECTION] }, kept: [], note: null };
  const { harness, sent, called } = await pluginWith(t, { opened: [PULL], replies }, {});
  await harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision: "approve", kept: [], note: null });
  assert.equal(called("correctDescription").length, 1);
  assert.match(sent.join("\n"), /I pushed the branch of the shop pull request\.\nThe pull request's description is corrected\./);
  assert.doesNotMatch(sent.join("\n"), /repl(y|ies) on|conversation/);
});

test("a passage GitHub no longer holds stops the post, and a post that failed after the correction does not write it again", async (t) => {
  const replies = { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: REPLIES, description: [CORRECTION] }, kept: [true, true, true], note: null };
  const decide = { threadId: TASK, version: 1, decision: "approve", kept: [], note: null };
  const gone = await pluginWith(t, { opened: [PULL], replies }, {}, [VOICED], { correctDescription: () => { throw new Error("the description changed"); } });
  await assert.rejects(gone.harness.callRpc("replies_decide", decide), /the description changed/);
  assert.equal(gone.called("postReplies").length, 0);
  assert.equal((await gone.taskNow()).replies?.status, "waiting");

  let refusing = true;
  const retried = await pluginWith(t, { opened: [PULL], replies }, {}, [VOICED], { postReplies: () => { if (refusing) throw new Error("GitHub is down"); return { posted: 3, resolved: 2 }; } });
  await assert.rejects(retried.harness.callRpc("replies_decide", decide), /GitHub is down/);
  assert.deepEqual([(await retried.taskNow()).replies?.status, (await retried.taskNow()).replies?.described], ["waiting", true]);
  refusing = false;
  await retried.harness.callRpc("replies_decide", decide);
  assert.equal(retried.called("correctDescription").length, 1);
  assert.equal((await retried.taskNow()).replies?.status, "approved");
});

test("replies sent back post nothing and go back to the session with the user's note", async (t) => {
  const replies = { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: REPLIES }, kept: [true, true, true], note: null };
  const { harness, sent, taskNow, called } = await pluginWith(t, { opened: [PULL], replies }, {});
  await harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision: "send-back", kept: [false], note: "Softer tone" });
  assert.equal(called("postReplies").length, 0);
  const task = await taskNow();
  assert.equal(task.replies?.status, "sent-back");
  assert.deepEqual(task.replies?.kept, [false, true, true]);
  assert.match(sent.join("\n"), /The replies \(v1\) are sent back\.\nChange: Softer tone\nRevise and propose again with visor_propose_replies/);
});

test("a decision is written before the session hears of it, so the task it reads then holds it", async (t) => {
  const replies = { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: REPLIES }, kept: [true, true, true], note: null };
  for (const decision of ["send-back", "approve"] as const) {
    const { harness, storedAtSend } = await pluginWith(t, { opened: [PULL], replies }, {});
    await harness.callRpc("replies_decide", { threadId: TASK, version: 1, decision, kept: [], note: decision === "approve" ? null : "Softer tone" });
    assert.deepEqual(storedAtSend.map((task) => task?.replies?.status), [decision === "approve" ? "approved" : "sent-back"], decision);
  }
  const draft = { repo: "shop", title: "feat: rename the price", why: "Buyers read the old name.", changes: ["The price has its new name."], risk: { reversible: true, undo: "A revert brings the old name back.", reach: "The shop's buyers." } };
  const pulls = { kind: "pulls", version: 1, status: "waiting", body: { pulls: [draft] }, note: null };
  const { harness, storedAtSend } = await pluginWith(t, { pulls }, {});
  await harness.callRpc("pulls_decide", { threadId: TASK, version: 1, decision: "send-back", note: "Shorter title" });
  assert.deepEqual(storedAtSend.map((task) => task?.pulls?.status), ["sent-back"]);
});

test("the plugin pushes a resting session's fix and its rebase with no press, and nothing while the session works", async (t) => {
  for (const push of [{ from: "aaa", to: "bbb", forced: false }, { from: "aaa", to: "ccc", forced: true }]) {
    let github: Partial<Pull> = { checks: "failing", failedRun: "aaa\nrun-1", head: "aaa", push };
    const { harness, called, taskNow, session, sent } = await pluginWith(t, { opened: [PULL] }, null, [VOICED], {
      pullStatus: () => ({ ...PULL, ...github }),
      pushPull: () => ((github = { checks: "running", head: push.to, push: null }), { pushed: push.to, seen: true }),
    });
    session.status = "active";
    await harness.runSchedule("pulls");
    assert.equal(called("pushPull").length, 0, "nothing pushes while the session works");
    session.status = "idle";
    await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
    await until(() => called("pushPull").length === 1);
    assert.deepEqual(called("pushPull").map((call) => call.input.path), ["/work/shop"], `pushed once: forced ${push.forced}`);
    await until(async () => (await taskNow()).opened[0]?.checks === "running");
    assert.equal((await taskNow()).opened[0]?.push, null, "the read after the push finds nothing left to push");
    assert.equal(sent.length, 0, "the old run's failure does not send the session on while its fix waits to be pushed");
    await harness.dispose();
  }
});

test("a read taken before GitHub registered the checks is read again while they run, until they settle", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let github: Partial<Pull> = { checks: "none", blocked: true, push: { from: "aaa", to: "bbb", forced: false } };
  const { harness, called, taskNow } = await pluginWith(t, { opened: [PULL] }, null, [VOICED], { pullStatus: () => ({ ...PULL, ...github }) });
  await harness.runSchedule("pulls");
  assert.deepEqual([(await taskNow()).opened[0]?.checks, (await taskNow()).opened[0]?.blocked], ["none", true]);
  const reads = called("pullStatus").length;

  github = { checks: "running", blocked: true, push: null };
  await tick(t, SETTLE_READ_MS);
  assert.equal(called("pullStatus").length, reads + 1, "the task is read again while no check finished");
  assert.equal((await taskNow()).opened[0]?.checks, "running");

  github = { checks: "passing", blocked: false, push: null };
  await tick(t, SETTLE_READ_MS);
  const pull = (await taskNow()).opened[0];
  assert.deepEqual([pull?.checks, pull?.blocked], ["passing", false]);
  await tick(t, SETTLE_READ_MS);
  assert.equal(called("pullStatus").length, reads + 2, "settled checks are not read again before the pulls schedule");
});

test("checks that never finish are followed for the budget only, until a push gives the pull request a new head", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let github: Partial<Pull> = { checks: "running", head: "aaa" };
  const { harness, called } = await pluginWith(t, { opened: [PULL] }, null, [VOICED], { pullStatus: () => ({ ...PULL, ...github }) });
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  for (let waited = 0; waited < SETTLE_BUDGET_MS + SETTLE_READ_MS; waited += SETTLE_READ_MS) await tick(t, SETTLE_READ_MS);
  const reads = called("pullStatus").length;
  assert.equal(reads, 1 + SETTLE_BUDGET_MS / SETTLE_READ_MS);
  await harness.runSchedule("pulls");
  await tick(t, SETTLE_READ_MS);
  assert.equal(called("pullStatus").length, reads + 1, "only the schedule read the same head");

  github = { checks: "none", head: "bbb" };
  await harness.runSchedule("pulls");
  await tick(t, SETTLE_READ_MS);
  assert.equal(called("pullStatus").length, reads + 3, "the new head is followed again");
});

const DRAFT = {
  repo: "shop", title: "feat: rename the price", why: "Buyers read the old name.", changes: ["The price has its new name."],
  risk: { reversible: true, undo: "A revert brings the old name back.", reach: "The shop's buyers." }, reviewers: ["ana", "bo"], body: "## Why\nBuyers read the old name.",
};
const DIFFERS = { title: "An older title", body: null, reviewers: ["bo"], refused: "Could not add requested reviewers to pull request." };

const SEEN = { title: DIFFERS.title, body: DIFFERS.body };
test("an Open over a pull request already on the branch records it with how it differs, and Update writes the draft on it", async (t) => {
  const pulls = { kind: "pulls", version: 1, status: "waiting", body: { pulls: [DRAFT] }, note: null };
  let differs: typeof DIFFERS | null = DIFFERS;
  const { harness, called, taskNow, sent } = await pluginWith(t, { landing: "pull-request", pulls }, { number: 1 }, [VOICED], {
    openPull: () => ({ url: PULL.url, number: 1, adopted: true, differs }),
    pullStatus: () => ({ ...PULL, number: 1, differs }),
    updatePull: () => ({ differs: (differs = null) }),
  });
  await harness.callRpc("pulls_decide", { threadId: TASK, version: 1, decision: "approve", note: null });
  const opened = (await taskNow()).opened;
  assert.deepEqual(opened.map((pull) => [pull.url, pull.number, pull.differs]), [[PULL.url, 1, DIFFERS]], "the press keeps the pull request and its difference");
  assert.match(sent.join("\n"), /already open on the branch: I kept it/);
  assert.match(sent.join("\n"), /shop differs from its draft on GitHub; asking the reviewers failed: Could not add requested reviewers/);

  await harness.callRpc("pull_update", { threadId: TASK, repo: "shop", keep: false, seen: SEEN });
  const [update] = called("updatePull");
  assert.deepEqual(
    { ...update?.input, login: undefined, gh: undefined },
    { path: "/work/shop", url: PULL.url, title: DRAFT.title, body: DRAFT.body, reviewers: ["ana", "bo"], seen: SEEN, login: undefined, gh: undefined },
  );
  assert.equal((await taskNow()).opened[0]?.differs, null, "a pull request that matches its draft after the update shows no difference");
  await assert.rejects(harness.callRpc("pull_update", { threadId: TASK, repo: "shop", keep: false, seen: SEEN }), /matches its draft/);
  assert.equal(called("updatePull").length, 1);
});

/** The second version of the shop's draft, which waits while the pull request opened from the first one is open. */
const SECOND = { ...DRAFT, title: "feat: rename the price and the total", body: "## Why\nBuyers read two old names." };
const secondOf = (...drafts: object[]) => ({ kind: "pulls", version: 2, status: "waiting", body: { pulls: drafts }, note: null });

test("approving a new draft of an open pull request writes it there, records how it still differs, and moves no ticket", async (t) => {
  const { harness, called, taskNow, sent } = await pluginWith(t, { landing: "pull-request", pulls: secondOf(SECOND), opened: [{ ...PULL, number: 1, draftVersion: 1, differs: DIFFERS }] }, { number: 1, differs: { title: null, body: null, reviewers: ["bo"], refused: "No such user." } }, [VOICED], {
    updatePull: () => ({ differs: { title: null, body: null, reviewers: ["bo"], refused: "No such user." } }),
  });
  await harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null });
  const [update] = called("updatePull");
  assert.deepEqual([update?.input.url, update?.input.title, update?.input.body, update?.input.reviewers], [PULL.url, SECOND.title, SECOND.body, ["ana", "bo"]]);
  const task = await taskNow();
  assert.deepEqual([task.pulls?.status, task.opened.length, task.opened[0]?.draftVersion, task.opened[0]?.differs?.reviewers], ["approved", 1, 2, ["bo"]]);
  assert.match(sent.join("\n"), /The new draft is written on the pull request:\n- shop: /);
  assert.match(sent.join("\n"), /asking the reviewers failed: No such user\./);
  const records = JSON.parse((await harness.runCli(["records"])).stdout) as { choice: string }[];
  assert.deepEqual(records.map((each) => each.choice), ["Updated"]);
});

test("a new draft GitHub did not take stays waiting with the reason, and the next press writes it", async (t) => {
  let down = true;
  const { harness, called, taskNow, sent } = await pluginWith(t, { landing: "pull-request", pulls: secondOf(SECOND), opened: [{ ...PULL, draftVersion: 1 }] }, {}, [VOICED], {
    updatePull: () => {
      if (down) throw new Error("GitHub is down");
      return { differs: null };
    },
  });
  const press = () => harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null });
  await assert.rejects(press(), /GitHub is down/);
  assert.deepEqual([(await taskNow()).pulls?.status, (await taskNow()).opened[0]?.draftVersion, sent.length], ["waiting", 1, 0]);
  down = false;
  await press();
  assert.deepEqual([(await taskNow()).pulls?.status, (await taskNow()).opened[0]?.draftVersion, called("updatePull").length], ["approved", 2, 2]);
});

test("a new draft of a merged pull request is written nowhere, and the session hears so while the open one takes its own", async (t) => {
  const api = { ...PULL, repo: "api", url: "https://github.com/me/api/pull/2", draftVersion: 1, state: "merged" };
  const { harness, called, taskNow, sent } = await pluginWith(t, { landing: "pull-request", pulls: secondOf(SECOND, { ...SECOND, repo: "api" }), opened: [{ ...PULL, draftVersion: 1 }, api] }, {}, [VOICED], { updatePull: () => ({ differs: null }) });
  await harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null });
  assert.deepEqual([called("updatePull").map((call) => call.input.url), (await taskNow()).pulls?.status], [[PULL.url], "approved"]);
  assert.match(sent.join("\n"), /- api: its pull request is merged or closed, so its draft was written nowhere\./);
});

test("a press that wrote one draft and finds the other's pull request merged records what it wrote, and says what it did not", async (t) => {
  const url = "https://github.com/me/api/pull/2";
  const { harness, called, taskNow, sent } = await pluginWith(t, { landing: "pull-request", repos: [{ name: "api", path: "/work/api", base: "main" }], pulls: secondOf(SECOND, { ...SECOND, repo: "api" }), opened: [{ ...PULL, draftVersion: 1 }, { ...PULL, repo: "api", url, draftVersion: 1 }] }, {}, [VOICED], {
    updatePull: () => ({ differs: null }),
    pullStatus: (input) => (input.path === "/work/api" ? { ...PULL, url, state: "merged" } : PULL),
  });
  await harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null });
  assert.deepEqual([called("updatePull").map((call) => call.input.url), (await taskNow()).pulls?.status], [[PULL.url], "approved"]);
  assert.deepEqual((JSON.parse((await harness.runCli(["records"])).stdout) as { choice: string }[]).map((each) => each.choice), ["Updated"]);
  assert.match(sent.join("\n"), /written on the pull request.*\n- shop: \S+\n- api: its pull request is merged or closed, so its draft was written nowhere\./);
});

test("a press that wrote one draft and failed on the other records the one it wrote and tells the session, whatever comes next", async (t) => {
  const url = "https://github.com/me/api/pull/2";
  const on = async () => {
    const now = { down: true, merged: false };
    const plugin = await pluginWith(t, { landing: "pull-request", repos: [{ name: "api", path: "/work/api", base: "main" }], pulls: secondOf(SECOND, { ...SECOND, repo: "api", title: "feat: rename the api" }), opened: [{ ...PULL, draftVersion: 1 }, { ...PULL, repo: "api", url, draftVersion: 1 }] }, {}, [VOICED], {
      updatePull: (input) => {
        if (input.path === "/work/api" && now.down) throw new Error("GitHub is down");
        return { differs: null };
      },
      pullStatus: (input) => (input.path === "/work/api" ? { ...PULL, url, state: now.merged ? "merged" : "open" } : PULL),
    });
    const press = () => plugin.harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null });
    const records = async () => (JSON.parse((await plugin.harness.runCli(["records"])).stdout) as { choice: string; question: string }[]).map((each) => `${each.choice}: ${each.question}`);
    await assert.rejects(press(), /GitHub is down/);
    return { ...plugin, now, press, records };
  };
  const shopWritten = `Updated: Pull request drafts v2: ${SECOND.title}`;
  const read = await on();
  assert.match(read.sent.join("\n"), /written on the pull request:\n- shop: \S+\n- Not written yet: api\. GitHub is down\nWait for the user's next press/);
  read.now.merged = true;
  await read.harness.runSchedule("pulls");
  assert.deepEqual([(await read.taskNow()).pulls?.status, await read.records()], ["approved", [shopWritten]]);
  const again = await on();
  again.now.down = false;
  await again.press();
  assert.deepEqual((await again.records()).sort(), ["Updated: Pull request drafts v2: feat: rename the api", shopWritten].sort());
  assert.match(again.sent.at(-1) ?? "", /written on the pull requests:\n- shop: \S+\n- api: /);
});

test("drafts whose every pull request merged while they waited are withdrawn with why, take no press, and none is drafted again", async (t) => {
  const { harness, called, taskNow } = await pluginWith(t, { landing: "pull-request", pulls: secondOf(SECOND), opened: [{ ...PULL, draftVersion: 1 }] }, { state: "merged" }, [VOICED], { updatePull: () => ({ differs: null }) }, { projects: JSON.stringify({ "/work/shop": { landing: "pull-request" } }) });
  const press = () => harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null });
  // The stored read still says open: the press reads GitHub first.
  await assert.rejects(press(), /pull request is merged: its new draft was not written/);
  assert.equal(called("updatePull").length, 0);
  const { pulls } = await taskNow();
  assert.deepEqual([pulls?.status, pulls?.note], ["withdrawn", "Every pull request these drafts are for is merged or closed, so nothing takes them."]);
  await assert.rejects(press(), /already withdrawn/);
  const { body: _body, ...handed } = SECOND;
  assert.match(await refusal(harness, "visor_propose_pulls", { pulls: [handed] }, { threadId: TASK }), /A further change is a new task/);
});

test("an update that fails opens nothing, so the press after it opens the rest and moves the ticket, which an update alone never does", async (t) => {
  const settings = { projects: JSON.stringify({ "/work/shop": { landing: "pull-request", tracker: { kind: "jira", command: "acli" } } }), ticketStatuses: JSON.stringify({ opened: "In Review", merged: "MERGED" }) };
  const ticket = { key: "SHOP-1", summary: "Rename it", status: "In Progress", text: "", url: null };
  const api = { ...SECOND, repo: "api" };
  let down = true;
  const on = (drafts: object[]) =>
    pluginWith(t, { landing: "pull-request", keys: ["SHOP-1"], tickets: [ticket], repos: [{ name: "api", path: "/work/api", base: "main" }], pulls: secondOf(...drafts), opened: [{ ...PULL, draftVersion: 1 }] }, {}, [VOICED], {
      openPull: () => ({ url: "https://github.com/me/api/pull/2", number: 2, adopted: false, differs: null }),
      updatePull: () => {
        if (down) throw new Error("GitHub is down");
        return { differs: null };
      },
      ticketRead: () => ({ summary: ticket.summary, status: ticket.status, url: null, text: "", urls: [], links: [] }),
      ticketMove: () => ({ moved: true }),
    }, settings);
  const both = await on([api, SECOND]);
  const press = (harness: typeof both.harness) => harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null });
  await assert.rejects(press(both.harness), /GitHub is down/);
  assert.equal(both.called("openPull").length, 0);
  down = false;
  await press(both.harness);
  assert.deepEqual([both.called("openPull").length, both.called("updatePull").length, both.called("ticketMove").map((call) => call.input.status)], [1, 2, ["In Review"]]);
  assert.match(both.sent.join("\n"), /The pull requests are open:\n- shop: \S+ \(already open: the new draft is written on it\)\n- api: /);
  assert.deepEqual((await both.taskNow()).opened.map((pull) => [pull.repo, pull.draftVersion]), [["shop", 2], ["api", 2]]);
  const alone = await on([SECOND]);
  await press(alone.harness);
  assert.deepEqual([alone.called("updatePull").length, alone.called("ticketMove").length], [1, 0]);
});

test("an Update over a text changed since the user read it writes nothing, and shows the new difference", async (t) => {
  const now = { ...DIFFERS, title: "Edited by a colleague" };
  const { harness, called, taskNow } = await pluginWith(t, { pulls: { ...secondOf(DRAFT), status: "approved" }, opened: [{ ...PULL, differs: DIFFERS }] }, {}, [VOICED], { updatePull: () => ({ differs: now, unseen: true }) });
  await assert.rejects(harness.callRpc("pull_update", { threadId: TASK, repo: "shop", keep: false, seen: SEEN }), /changed on GitHub since you read it/);
  assert.deepEqual(called("updatePull")[0]?.input.seen, SEEN);
  assert.deepEqual((await taskNow()).opened[0]?.differs, now);
});

test("a new draft the user did not approve is never written by the Update of an older difference", async (t) => {
  const { harness, called } = await pluginWith(t, { landing: "pull-request", pulls: secondOf(SECOND), opened: [{ ...PULL, draftVersion: 1, differs: DIFFERS }] }, {}, [VOICED], { updatePull: () => ({ differs: null }) });
  await assert.rejects(harness.callRpc("pull_update", { threadId: TASK, repo: "shop", keep: false, seen: SEEN }), /only a draft you approved is written/);
  assert.equal(called("updatePull").length, 0);
});

test("Keep it as it is over a text changed since the user read it keeps the difference, for them to read again", async (t) => {
  const now = { ...DIFFERS, title: "Edited by a colleague" };
  const { harness, taskNow } = await pluginWith(t, { opened: [{ ...PULL, differs: now }] }, {});
  await assert.rejects(harness.callRpc("pull_update", { threadId: TASK, repo: "shop", keep: true, seen: SEEN }), /changed on GitHub since you read it/);
  assert.deepEqual((await taskNow()).opened[0]?.differs, now);
});

test("Keep it as it is clears the difference and writes nothing on GitHub", async (t) => {
  const { harness, called, taskNow } = await pluginWith(t, { opened: [{ ...PULL, differs: DIFFERS }] }, {});
  await harness.callRpc("pull_update", { threadId: TASK, repo: "shop", keep: true, seen: SEEN });
  assert.equal((await taskNow()).opened[0]?.differs, null);
  assert.equal(called("updatePull").length, 0);
});

test("a stored difference that names no title, body or reviewer is no difference", () => {
  const stored = (differs: object) => taskSchema.parse({ title: "Rename the price", opened: [{ ...PULL, differs }] }).opened[0]?.differs;
  const empty = { title: null, body: null, reviewers: [], refused: "gh: Validation Failed (HTTP 422)" };
  assert.equal(stored(empty), null);
  for (const named of [{ title: "" }, { body: "" }, { reviewers: ["bo"] }]) assert.deepEqual(stored({ ...empty, ...named }), { ...empty, ...named });
});

test("a read of the pull request compares a recorded difference with the approved draft again, and clears one settled on GitHub", async (t) => {
  const pulls = { ...secondOf(DRAFT), status: "approved" };
  const github: Partial<Pull> = { differs: { ...DIFFERS, title: null } };
  const { harness, called, taskNow } = await pluginWith(t, { pulls, opened: [{ ...PULL, differs: DIFFERS }] }, github);
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  assert.deepEqual(called("pullStatus")[0]?.input.draft, { title: DRAFT.title, body: DRAFT.body, reviewers: DRAFT.reviewers, refused: DIFFERS.refused });
  assert.deepEqual((await taskNow()).opened[0]?.differs, github.differs, "the title was settled on GitHub");
  github.differs = null;
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  assert.equal((await taskNow()).opened[0]?.differs, null);
  const reads = called("pullStatus").length;
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  assert.equal(called("pullStatus")[reads]?.input.draft, null, "a cleared or kept difference is not looked for again");
});

test("a read keeps only what the record named: a body edited since asks the user nothing", async (t) => {
  const pulls = { ...secondOf(DRAFT), status: "approved" };
  const recorded = { ...DIFFERS, title: null, reviewers: ["bo"] };
  const { harness, taskNow } = await pluginWith(t, { pulls, opened: [{ ...PULL, differs: recorded }] }, { differs: { ...recorded, title: "Edited", body: DESCRIPTION, reviewers: ["ana", "bo"] } });
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  assert.deepEqual((await taskNow()).opened[0]?.differs, recorded);
});

test("a new draft written while GitHub is read keeps what it recorded", async (t) => {
  const { harness, taskNow } = await pluginWith(t, { pulls: secondOf(SECOND), landing: "pull-request", opened: [{ ...PULL, draftVersion: 1 }] }, null, [VOICED], {
    updatePull: () => ({ differs: DIFFERS }),
    pullStatus: async () => {
      if ((await taskNow()).opened[0]?.draftVersion === 1 && !pressed) {
        pressed = true;
        await harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null });
      }
      return { ...PULL, differs: DIFFERS };
    },
  });
  let pressed = false;
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  const [pull] = (await taskNow()).opened;
  assert.deepEqual([pull?.draftVersion, pull?.differs], [2, DIFFERS]);
});

test("a Keep pressed while GitHub is read stays", async (t) => {
  const pulls = { ...secondOf(DRAFT), status: "approved" };
  const { harness, taskNow } = await pluginWith(t, { pulls, opened: [{ ...PULL, differs: DIFFERS }] }, null, [VOICED], {
    pullStatus: async () => {
      await harness.callRpc("pull_update", { threadId: TASK, repo: "shop", keep: true, seen: SEEN });
      return { ...PULL, differs: DIFFERS };
    },
  });
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  assert.equal((await taskNow()).opened[0]?.differs, null);
});

test("a read of the pull request from GitHub keeps the recorded difference when no approved draft is left to compare", async (t) => {
  const { harness, taskNow } = await pluginWith(t, { opened: [{ ...PULL, differs: DIFFERS }] }, { checks: "running" });
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  const pull = (await taskNow()).opened[0];
  assert.ok(pull?.readAt, "the pull request was read");
  assert.deepEqual(pull?.differs, DIFFERS);
});

test("a press that reads GitHub says why a pull request was not read", async (t) => {
  let read: () => object | null = () => null;
  const { harness, taskNow } = await pluginWith(t, { opened: [PULL] }, null, [VOICED], { pullStatus: () => read() });
  await assert.rejects(harness.callRpc("pulls_refresh", { threadId: TASK }), /GitHub shows no shop pull request for the folder's branch/);
  read = () => {
    throw new Error("error connecting to api.github.com");
  };
  await assert.rejects(harness.callRpc("pulls_refresh", { threadId: TASK }), /the shop pull request: error connecting to api.github.com/);
  read = () => ({ ...PULL, checks: "running" });
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  assert.equal((await taskNow()).opened[0]?.checks, "running");
});

test("a press that reads GitHub names the pull request it did not read, and keeps what it read of the other", async (t) => {
  const { harness, taskNow } = await pluginWith(t, { opened: [PULL, { ...PULL, repo: "gone", url: "https://github.com/me/gone/pull/2" }] }, { checks: "running" });
  await assert.rejects(harness.callRpc("pulls_refresh", { threadId: TASK }), { message: "gone is not a repo of this task" });
  assert.deepEqual((await taskNow()).opened.map((pull) => pull.checks), ["running", "passing"]);
});

test("a push that fails is told to the resting session once per commit, with what failed", async (t) => {
  const { harness, called, sent } = await pluginWith(t, { opened: [PULL] }, { checks: "running", head: "aaa", push: { from: "aaa", to: "bbb", forced: false } }, [VOICED], {
    pushPull: () => {
      throw new Error("pre-push hook failed: lint");
    },
  });
  await harness.runSchedule("pulls");
  await harness.runSchedule("pulls");
  assert.equal(called("pushPull").length, 2, "each read offers the push again");
  assert.equal(sent.length, 1, "the session hears of it once");
  assert.match(sent[0] ?? "", /could not push your commit to the shop pull request/);
  assert.match(sent[0] ?? "", /pre-push hook failed: lint/);
});

test("a read with nothing to push, a merged pull request or a held task pushes nothing", async (t) => {
  const empty = await pluginWith(t, { opened: [PULL] }, { push: null });
  await empty.harness.runSchedule("pulls");
  assert.equal(empty.called("pushPull").length, 0);
  const merged = await pluginWith(t, { opened: [{ ...PULL, state: "merged" }] }, { state: "merged", push: { from: "aaa", to: "bbb", forced: false } });
  await merged.harness.runSchedule("pulls");
  assert.equal(merged.called("pushPull").length, 0);
  const hold = { by: "user", how: "paused", why: "Wait for the API.", at: 1 };
  const held = await pluginWith(t, { opened: [PULL], hold }, { push: { from: "aaa", to: "bbb", forced: false } });
  await held.harness.runSchedule("pulls");
  assert.equal(held.called("pushPull").length, 0);
});

test("the pulls schedule leaves a closed task alone: it reads only the open tasks", async (t) => {
  const { harness, called } = await pluginWith(t, { opened: [PULL] }, { checks: "failing" });
  await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: TASK }) } as never);
  await harness.runSchedule("pulls");
  assert.equal(called("pullStatus").length, 0);
});

test("the pulls schedule reads each open pull request and sends the session on when its checks fail", async (t) => {
  const { harness, called, sent, taskNow } = await pluginWith(t, { opened: [PULL] }, { checks: "failing" });
  await harness.runSchedule("pulls");
  assert.equal(called("pullStatus").length, 1);
  assert.equal((await taskNow()).opened[0]?.checks, "failing");
  assert.equal(sent.length, 1, "the session is sent on once");
  // The same break on the next read is not sent again.
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 1);
});

test("a new failing run, a new conflicting head or a new change request sends the resting session on again, with no wait between", async (t) => {
  const breaks: [string, Partial<Pull>, Partial<Pull>][] = [
    ["a failing run", { checks: "failing", head: "aaa", failedRun: "aaa\nhttps://github.com/me/shop/actions/runs/1/job/1" }, { head: "bbb", failedRun: "bbb\nhttps://github.com/me/shop/actions/runs/2/job/1" }],
    ["a conflict", { checks: "passing", review: "waiting", conflict: true, head: "aaa" }, { head: "bbb" }],
    ["a change request", { checks: "passing", review: "changes", changesAsked: true, head: "aaa" }, { head: "bbb" }],
  ];
  for (const [what, first, next] of breaks) {
    const status: Partial<Pull> = { ...first };
    const { harness, sent } = await pluginWith(t, { opened: [PULL] }, status);
    await harness.runSchedule("pulls");
    assert.equal(sent.length, 1, `${what}: sent once`);
    await harness.runSchedule("pulls");
    assert.equal(sent.length, 1, `${what}: the same break is not sent again`);
    // Claude's fix landed on a new head, and the next read finds it broken again: no read in between saw it wait.
    Object.assign(status, next);
    await harness.runSchedule("pulls");
    assert.equal(sent.length, 2, `${what}: the new break sends the session on again`);
  }
});

test("a reviewer's new reply in a conversation already sent on sends the resting session on again, once", async (t) => {
  const conversation = { thread: "PRRT_1", where: "src/shop.ts:1", url: `${PULL.url}#discussion_r1`, author: "ana", waitsOn: "user" } as const;
  const status: Partial<Pull> = { review: "waiting", comments: [{ ...conversation, last: "PRRC_ana_1" }] };
  // What the host reads of the conversation for visor_review_comments: its first comment, and the words since the user last spoke.
  let replies = [{ author: "ana", body: "Rename it." }];
  const reviewThreads = () => ({ description: DESCRIPTION, threads: [{ ...conversation, reviewer: null, body: "Rename the price.", replies }] });
  const { harness, sent } = await pluginWith(t, { opened: [PULL] }, status, [VOICED], { reviewThreads });
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 1, "sent on once");
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 1, "the same conversation is not sent again");
  // The reviewer replies in it before any read saw the pull request wait.
  status.comments = [{ ...conversation, last: "PRRC_ana_2" }];
  replies = [{ author: "ana", body: "Rename it." }, { author: "ana", body: "And the test that names it." }];
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 2, "the new reply sends the session on again");
  assert.match(sent[1]!, /visor_review_comments/);
  // The session, sent on, reads the new reply's text.
  assert.match(await call(harness, "visor_review_comments", { repo: "shop" }, { threadId: TASK }), /"body": "And the test that names it\."/);
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 2, "and only once");
});

test("the user's own reply in a conversation already sent on, posted as the folder's login, sends nothing", async (t) => {
  // GitHub's conversation, as the host reads it: the word is the user's when its author is the login the plugin names.
  let lastAuthor = "ana";
  let last = "PRRC_ana_1";
  const pullStatus = (input: Record<string, unknown>) => ({
    ...PULL,
    review: "waiting",
    comments: [{ thread: "PRRT_1", where: "src/shop.ts:1", url: `${PULL.url}#discussion_r1`, author: "ana", waitsOn: lastAuthor === input.login ? "reviewer" : "user", last }],
  });
  const { harness, sent } = await pluginWith(t, { opened: [PULL] }, null, [VOICED], { pullStatus }, { ghLogins: JSON.stringify({ "/work/shop": "own-login" }) });
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 1, "sent on once");
  // The user's press posts the session's reply as own-login, while gh's active account is another.
  lastAuthor = "own-login";
  last = "PRRC_me_2";
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 1, "the user's reply sends nothing");
});

test("a conversation stored before the plugin read its last comment still reads, with no last comment", () => {
  const stored = taskSchema.parse({ opened: [{ ...PULL, comments: [{ thread: "PRRT_1", where: "a.ts:1", url: PULL.url, author: "ana", waitsOn: "user" }] }] });
  assert.equal(stored.opened[0]?.comments[0]?.last, null);
});

test("failed checks recorded as waiting outside the task send nothing until a new run fails, and the record refuses passing checks", async (t) => {
  const status: Partial<Pull> = { checks: "failing", failedRun: "e2cd70c\nhttps://github.com/me/shop/actions/runs/1/job/1" };
  const { harness, sent, taskNow } = await pluginWith(t, { opened: [PULL] }, status);
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 1, "the failure is sent once before the session records the wait");
  const record = (run: string) => harness.callAgentTool(
    "visor_checks_wait",
    { repo: "shop", who: "the GitHub Actions budget", evidence: `Annotation: the spending limit was reached, ${run}` },
    { threadId: TASK },
  );
  assert.match(String(await record("job/1")), /Recorded: the checks on shop wait on the GitHub Actions budget/);
  assert.equal((await taskNow()).opened[0]?.outside?.run, status.failedRun);
  // A re-run fails again before any read saw the wait: the plugin sends the session on.
  status.failedRun = "e2cd70c\nhttps://github.com/me/shop/actions/runs/1/job/2";
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 2);
  assert.match(sent[1] ?? "", /The checks fail on the shop pull request/);
  assert.match(sent[1] ?? "", /When no commit of the task can fix it \(a spent Actions budget or billing limit, a missing secret or permission, a runner or service that is down, a check only its owner can change\), record who it waits on and what you read with visor_checks_wait instead/);
  // The wait recorded on that run holds: reads keep it and send nothing.
  await record("job/2");
  await harness.runSchedule("pulls");
  await harness.runSchedule("pulls");
  assert.equal((await taskNow()).opened[0]?.outside?.run, status.failedRun, "a read keeps the record");
  assert.equal(sent.length, 2, "nothing is sent while the wait holds");
  status.checks = "passing";
  status.failedRun = null;
  const refused = await harness.callAgentTool("visor_checks_wait", { repo: "shop", who: "x", evidence: "y" }, { threadId: TASK });
  assert.match(JSON.stringify(refused), /do not fail \(passing\)/);
  const noPull = await harness.callAgentTool("visor_checks_wait", { repo: "kit", who: "x", evidence: "y" }, { threadId: TASK });
  assert.match(JSON.stringify(noPull), /kit has no open pull request in this task/);
});

test("an outside wait on failed checks past an hour sends the session once to check it cleared and rerun the failed run", async (t) => {
  const status: Partial<Pull> = { checks: "failing", failedRun: "e2cd70c\nhttps://github.com/me/shop/actions/runs/7/job/1" };
  const { harness, sent } = await pluginWith(t, { opened: [PULL] }, status);
  await harness.runSchedule("pulls");
  await harness.callAgentTool("visor_checks_wait", { repo: "shop", who: "the GitHub Actions budget", evidence: "The budget is spent, job/1" }, { threadId: TASK });
  const before = sent.length;
  // Within the hour, the read sends nothing.
  await harness.runSchedule("pulls");
  assert.equal(sent.length, before);
  // Past the hour, the read sends the session once to check whether the wait cleared.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 61 * 60_000 });
  await harness.runSchedule("pulls");
  assert.equal(sent.length, before + 1);
  assert.match(sent[before] ?? "", /The checks on shop wait on the GitHub Actions budget for over an hour/);
  assert.match(sent[before] ?? "", /gh run rerun 7 --failed -R me\/shop/);
  await harness.runSchedule("pulls");
  assert.equal(sent.length, before + 1, "the same wait is sent once");
});

test("two outside waits on one task each send the session once, never in turn", async (t) => {
  const kit = { ...PULL, repo: "kit", url: "https://github.com/me/kit/pull/2" };
  const failing = (repo: string) => ({ checks: "failing", failedRun: `e2cd70c\nhttps://github.com/me/${repo}/actions/runs/7/job/1` });
  const { harness, sent } = await pluginWith(t, { opened: [PULL, kit], repos: [{ name: "kit", path: "/work/kit", base: "main" }] }, null, undefined, {
    pullStatus: (input) => ({ ...(String(input.path).includes("kit") ? kit : PULL), ...failing(String(input.path).includes("kit") ? "kit" : "shop") }),
  });
  await harness.runSchedule("pulls");
  for (const repo of ["shop", "kit"]) {
    await harness.callAgentTool("visor_checks_wait", { repo, who: "the GitHub Actions budget", evidence: "The budget is spent, job/1" }, { threadId: TASK });
  }
  const before = sent.length;
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 61 * 60_000 });
  await harness.runSchedule("pulls");
  await harness.runSchedule("pulls");
  await harness.runSchedule("pulls");
  assert.equal(sent.length, before + 2, sent.slice(before).join("\n---\n"));
});

test("a wait recorded on failed checks ends once the same commit's checks pass", async (t) => {
  const status: Partial<Pull> = { checks: "failing", failedRun: "e2cd70c\nhttps://github.com/me/shop/actions/runs/1/job/1" };
  const { harness, taskNow } = await pluginWith(t, { opened: [PULL] }, status);
  await harness.runSchedule("pulls");
  await harness.callAgentTool("visor_checks_wait", { repo: "shop", who: "the GitHub Actions budget", evidence: "The budget is spent, job/1" }, { threadId: TASK });
  assert.equal((await taskNow()).opened[0]?.outside?.who, "the GitHub Actions budget");
  // A re-run on the same commit passes.
  status.checks = "passing";
  status.failedRun = null;
  await harness.runSchedule("pulls");
  const pull = (await taskNow()).opened[0];
  assert.deepEqual([pull?.checks, pull?.outside], ["passing", null]);
});

test("the pulls schedule leaves a task with no open pull request unread", async (t) => {
  const { harness, called } = await pluginWith(t, { opened: [{ ...PULL, state: "merged" }] }, { checks: "failing" });
  await harness.runSchedule("pulls");
  assert.equal(called("pullStatus").length, 0);
});

test("a pull request GitHub would refuse gets one refusal, the same in the pane's rule and in pull_merge, and no merge call", async (t) => {
  for (const status of [{ blocked: true }, { conflict: true }] as Partial<Pull>[]) {
    const pull = pullOf({ review: "approved", ...status });
    const refusal = mergeRefusal(pull);
    assert.ok(refusal, JSON.stringify(status));
    const { harness, called } = await pluginWith(t, { opened: [pull] }, { review: "approved", ...status });
    await assert.rejects(harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head: PULL.head, base: null }), { message: refusal });
    assert.deepEqual(called("mergePull"), [], JSON.stringify(status));
    await harness.dispose();
  }
});

test("a Merge press merges the commit its card showed, and refuses one GitHub's head moved past", async (t) => {
  const { harness, called, taskNow } = await pluginWith(t, { opened: [{ ...PULL, review: "approved" }] }, { review: "approved", head: "bbb2222ccc" });
  for (const head of [PULL.head, null]) {
    await assert.rejects(harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head, base: null }), /now at commit bbb2222, not the one you saw/);
  }
  assert.deepEqual(called("mergePull"), []);
  const headless = await pluginWith(t, { opened: [{ ...PULL, review: "approved" }] }, { review: "approved", head: null });
  await assert.rejects(headless.harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head: null, base: null }), /GitHub names no head commit/);
  assert.deepEqual(headless.called("mergePull"), []);
  await harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head: (await taskNow()).opened[0]?.head, base: null });
  assert.deepEqual(called("mergePull").map(({ input }) => [input.url, input.head]), [[PULL.url, "bbb2222ccc"]]);
});

test("a Merge press merges into the branch its card named, and refuses one GitHub moved to another at the same commit", async (t) => {
  const { harness, called, taskNow } = await pluginWith(t, { opened: [{ ...PULL, review: "approved", base: "SHOP-1" }] }, { review: "approved", base: "main" });
  await assert.rejects(harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head: PULL.head, base: "SHOP-1" }), /now merges into main, not into SHOP-1/);
  assert.deepEqual(called("mergePull"), []);
  await harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head: PULL.head, base: (await taskNow()).opened[0]!.base });
  assert.equal(called("mergePull").length, 1);
});

test("a Merge press keeps the commit the merge put on the base, which the task's diff shows", async (t) => {
  const { harness, called, taskNow } = await pluginWith(t, { opened: [PULL] }, { review: "approved" });
  await harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head: PULL.head, base: null });
  assert.deepEqual(called("pullMergeCommit").map((call) => call.input.url), [PULL.url]);
  assert.deepEqual((await taskNow()).opened.map((pull) => [pull.state, pull.mergeCommit]), [["merged", "merge1"]]);
});

test("a Merge press goes into the decision record, by the user, with its time and the task's keys", async (t) => {
  const { harness, called } = await pluginWith(t, { keys: ["SHOP-1"], opened: [PULL] }, { review: "approved" });
  const before = Date.now();
  await harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head: PULL.head, base: null });
  assert.equal(called("mergePull").length, 1);
  const records = JSON.parse((await harness.runCli(["records"])).stdout) as { kind: string; choice: string; by: string; at: number; keys: string[]; threadId: string }[];
  const merged = records.filter((each) => each.choice === "Merged");
  assert.equal(merged.length, 1);
  assert.deepEqual({ ...merged[0], at: undefined }, { ...merged[0], at: undefined, kind: "pulls", by: "user", keys: ["SHOP-1"], threadId: TASK });
  assert.ok((merged[0]?.at ?? 0) >= before);
});

test("a merge whose pull request read fails or finds nothing refuses, and a push it would make calls nothing on GitHub", async (t) => {
  // Each stored read allows its act: only a fresh read may act on it.
  const mergeable = { ...PULL, review: "approved" };
  const pushable = { ...PULL, push: { from: "aaa", to: "bbb", forced: false } };
  for (const [status, refusal] of [
    [new Error("gh: network down"), /could not be read from GitHub, so nothing was done: gh: network down$/],
    [null, /GitHub shows no shop pull request for the branch/],
  ] as const) {
    const merge = await pluginWith(t, { opened: [mergeable] }, status);
    await assert.rejects(merge.harness.callRpc("pull_merge", { threadId: TASK, repo: "shop", head: PULL.head, base: null }), refusal);
    assert.equal(merge.called("mergePull").length, 0, String(status));
    await merge.harness.dispose();
    const push = await pluginWith(t, { opened: [pushable] }, status);
    await push.harness.runSchedule("pulls");
    assert.equal(push.called("pushPull").length, 0, String(status));
    await push.harness.dispose();
  }
});

test("a card asks the user to settle a difference while the pull request is live: an approved one only for its text", () => {
  const reviewers = { title: null, body: null, reviewers: ["bo"], refused: null };
  const text = { ...reviewers, title: "Older" };
  assert.deepEqual(differsToSettle(pullOf({ review: "waiting", differs: reviewers })), reviewers);
  assert.equal(differsToSettle(pullOf({ review: "approved", differs: reviewers })), null);
  assert.deepEqual(differsToSettle(pullOf({ review: "approved", differs: text })), text);
  assert.equal(differsToSettle(pullOf({ state: "merged", differs: text })), null);
});

test("the merge rule names the first reason a pull cannot merge, in order, and lets a clear one through", () => {
  const clear = pullOf({ review: "approved" });
  const push = { from: "a", to: "b", forced: false };
  const cases: [Partial<Pull>, RegExp | null][] = [
    [{}, null],
    [{ push, checks: "failing", conflict: true }, /^The plugin pushes the worktree's commits first/],
    [{ differs: { title: "Older", body: null, reviewers: [], refused: null }, push }, /^It differs from its draft/],
    [{ differs: { title: null, body: null, reviewers: ["bo"], refused: "No such user." } }, null],
    [{ checks: "failing", review: "changes" }, /^Its checks are failing/],
    [{ checks: "running" }, /^Its checks are running/],
    [{ review: "changes", conflict: true }, /^A reviewer asked for changes/],
    [{ conflict: true, blocked: true }, /^It conflicts with its base/],
    [{ blocked: true }, /^GitHub blocks this merge/],
  ];
  for (const [change, refusal] of cases) {
    const said = mergeRefusal({ ...clear, ...change });
    if (refusal) assert.match(said ?? "", refusal, JSON.stringify(change));
    else assert.equal(said, null);
  }
});

test("review comments the Open press read itself still send the resting session on at the next read", async (t) => {
  // A bot commented before the Open press recorded the pull request. The press's own read stored the
  // 4 comments after the session rested on its notice, so no read after it saw the move change, and nothing was sent.
  const pulls = { kind: "pulls", version: 1, status: "waiting", body: { pulls: [DRAFT] }, note: null };
  const { harness, sent, taskNow } = await pluginWith(t, { landing: "pull-request", pulls }, { number: 1, comments: threadsOf(4) }, [VOICED], {
    openPull: () => ({ url: PULL.url, number: 1, adopted: true, differs: null }),
  });
  await harness.callRpc("pulls_decide", { threadId: TASK, version: 1, decision: "approve", note: null });
  assert.equal((await taskNow()).opened[0]?.comments.length, 4, "the press's own read stored the comments");
  assert.equal(sent.length, 1, "the session heard only that the pull request is open");
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 2, "the next read sends the session on with the review");
  assert.match(sent[1] ?? "", /Reviewers commented on the shop pull request/);
  assert.match(sent[1] ?? "", /visor_review_comments, fix what is clear and commit it, then draft every reply with visor_propose_replies/);
  // The same comments on the read after send nothing again.
  await harness.runSchedule("pulls");
  assert.equal(sent.length, 2);
});

test("a new draft the user leaves out of an open pull request is told as not written, and the pull request as still open", async (t) => {
  const url = "https://github.com/me/api/pull/9";
  const { harness, sent, called } = await pluginWith(t, { landing: "pull-request", repos: [{ name: "api", path: "/work/api", base: "main" }], pulls: secondOf(SECOND, { ...SECOND, repo: "api" }), opened: [{ ...PULL, draftVersion: 1 }, { ...PULL, repo: "api", url, draftVersion: 1 }] }, {}, [VOICED], { updatePull: () => ({ differs: null }) });
  await harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null, leave: ["api"] });
  assert.equal(called("updatePull").length, 1);
  assert.match(sent.join("\n"), /- api: I left it out, so its new draft is not written on its pull request\./);
});

test("a draft the user leaves out opens nothing, stays left out of the next drafts, and comes back only once drafted again", async (t) => {
  const settings = { projects: JSON.stringify({ "/work/shop": { landing: "pull-request" } }) };
  const api = { ...SECOND, repo: "api", title: "feat: rename the api" };
  const { harness, called, sent, taskNow } = await pluginWith(t, { landing: "pull-request", repos: [{ name: "api", path: "/work/api", base: "main" }], built: { kind: "built", version: 1, status: "approved", ahead: ["shop", "api"], body: { outcome: "The price has its new name.", visible: false } }, pulls: secondOf(SECOND, api) }, {}, [VOICED], {
    openPull: () => ({ url: PULL.url, number: 1, adopted: false, differs: null }),
    remoteOf: () => ({ origin: "git@github.com:me/shop.git" }),
    pullTemplate: () => null,
  }, settings);
  const press = (leave: string[]) => harness.callRpc("pulls_decide", { threadId: TASK, version: 2, decision: "approve", note: null, leave });
  await assert.rejects(press(["shop", "api"]), /Every draft is left out/);
  assert.deepEqual([called("openPull").length, (await taskNow()).pulls?.left], [0, []]);

  await press(["api"]);
  assert.deepEqual(called("openPull").map((each) => each.input.path), ["/work/shop"]);
  const opened = await taskNow();
  assert.deepEqual([opened.pulls?.status, opened.pulls?.left, opened.opened.map((pull) => pull.repo)], ["approved", ["api"], ["shop"]]);
  assert.match(sent.join("\n"), /- api: I left it out, so its pull request is not opened/);

  const { body: _shop, ...shop } = SECOND;
  const { body: _api, ...apiAgain } = api;
  await call(harness, "visor_propose_pulls", { pulls: [shop] }, { threadId: TASK });
  assert.deepEqual((await taskNow()).pulls?.left, ["api"]);
  await call(harness, "visor_propose_pulls", { pulls: [shop, apiAgain] }, { threadId: TASK });
  assert.deepEqual((await taskNow()).pulls?.left, []);
});
