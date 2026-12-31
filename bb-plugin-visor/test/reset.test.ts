// Resets. A session is asked for notes at a turn's end, and its context is cleared at the end of the
// turn that ask started. The chief gets no task record for it, and its next context holds the notes and
// the last messages of its talk with the user in the instructions bb gets; its token ceiling asks it below the share. A task session keeps the user's
// last words, and a change task's build starts in a fresh one. bb is the SDK's fake host, whose timeline
// holds what reached the thread: a message the plugin sends reaches it only when the test starts its turn.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { makePluginAgentConfigurationContext, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import entry from "../host.js";
import { taskSchema } from "../model/index.js";
import plugin from "../server.js";
import { REASONS, BRIEF, DRAWN, GROUNDING, call as answered, refusal, workHost } from "./support/host.js";
import { tempDir } from "./support/repo.js";
import { finishedTurn } from "./support/timeline.js";
import { CHIEF_FIRST_PROMPT } from "../kernel/said.js";

const CHIEF = "thr_chief";
const NOTE = "Rye labels are blue from Monday on.";
const ASK = "**Your context is cleared at the end of this turn**";

type Row = { kind: string; role: string; initiator: string; senderThreadId?: string; text: string; createdAt: number };
const said = (text: string, at: number): Row => ({ kind: "conversation", role: "user", initiator: "user", text, createdAt: at });
/** The agent's reply, as bb's timeline holds it. */
const replied = (text: string, at: number): Row => ({ kind: "conversation", role: "assistant", initiator: "agent", text, createdAt: at });
/** A message another thread sent, as bb's timeline holds it: from an agent, with its sender's line first. */
const from = (sender: string, text: string, at: number): Row => ({ kind: "conversation", role: "user", initiator: "agent", senderThreadId: sender, text: `[bb message from thread:${sender}]\n\n${text}`, createdAt: at });

/** The idle handler runs its work without awaiting it: let it finish. */
async function settled(done: () => boolean): Promise<void> {
  for (let turn = 0; turn < 200 && !done(); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** A fake bb whose thread holds `usedTokens` of a window of `window`; sent messages wait in `queued` until `start` runs the oldest. */
function host(t: TestContext, settings: Record<string, number>, usedTokens: number, window: number, rows: Row[] = []) {
  const queued: { text: string; sender?: string }[] = [];
  const sent: string[] = [];
  // A refused clear leaves the thread working, as bb refuses it while a queued message starts its turn: busy says so
  // until the test ends that turn.
  const cleared = { count: 0, refuse: 0, busy: false };
  const failing = { sends: 0 };
  const { bb, harness } = workHost(t, {
    settings,
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: cleared.busy ? "active" : "idle" }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ input, senderThreadId }: { input: { text: string }[]; senderThreadId?: string }) => {
          if (failing.sends > 0) {
            failing.sends -= 1;
            throw new Error("bb did not take the message");
          }
          sent.push(input[0]?.text ?? "");
          queued.push({ text: input[0]?.text ?? "", sender: senderThreadId });
          return {};
        },
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: { usedTokens, modelContextWindow: window } }),
        clearContext: async () => {
          if (cleared.refuse > 0) {
            cleared.refuse -= 1;
            cleared.busy = true;
            throw new Error("HTTP 409: Thread is processing another request");
          }
          cleared.count += 1;
          return {};
        },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  /** The oldest queued message starts its turn: it reaches the timeline. */
  const start = () => {
    const next = queued.shift() ?? { text: "" };
    rows.push(next.sender ? from(next.sender, next.text, Date.now() + 1) : said(next.text, Date.now() + 1));
  };
  return { bb, harness, sent, cleared, failing, start, rows };
}

test("the chief is asked for notes before its context is cleared, and its next context holds them", async (t) => {
  const { bb, harness, sent, cleared, start } = host(t, { resetAt: 50 }, 600_000, 1_000_000);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const idle = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);

  // Past the reset share, the chief is asked for its notes, and nothing is cleared yet.
  await idle();
  await settled(() => sent.length > 0);
  assert.equal(sent.length, 1);
  assert.ok(sent[0]?.startsWith(`${ASK}\n\nIt holds 600k tokens, 60% of its window.`), sent[0]);
  assert.match(sent[0] ?? "", /visor_chief_carry_over/);
  assert.equal(cleared.count, 0);

  start();
  const kept = await harness.callAgentTool("visor_chief_carry_over", { notes: [{ note: NOTE, until: "tomorrow", holdsWork: false }] }, { threadId: CHIEF });
  assert.equal(typeof kept, "string", JSON.stringify(kept));

  // At the end of that turn its context is cleared, once, and the chief gets no task record.
  await idle();
  await settled(() => cleared.count > 0);
  assert.equal(cleared.count, 1);
  // Cleared, the chief is woken at once to read the tasks again: it waits for no one.
  await settled(() => sent.length > 1);
  assert.deepEqual(sent.slice(1), [CHIEF_FIRST_PROMPT]);
  assert.equal(await bb.storage.kv.get("task:thr_chief"), undefined);

  // Its next context holds the note in the instructions bb gets for its thread.
  const config = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: CHIEF } }));
  assert.ok(config.instructions?.includes("# Being the chief"));
  assert.ok(config.instructions?.includes(`1. ${NOTE} (until tomorrow)`), config.instructions ?? "");
});

test("at a reset the chief reads each kept note again by number, keeps or drops each, and its next context fits bb's limit", async (t) => {
  // Talk long enough that the whole of it would pass bb's limit on the chief's instructions.
  const long = (word: string) => `${word} ${"and the next fact of the work ".repeat(200)}`.trim();
  const talk = [said(long("First"), 1), replied(long("Second"), 2), said(long("Third"), 3), replied("Last: yes.", 4)];
  const { bb, harness, sent, cleared, start } = host(t, { resetAt: 50 }, 600_000, 1_000_000, talk);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("chief-carry", ["Resume BAKE-12 once the user is back (until the user's next message)", "Omar keeps the yard key (until 2026-12-01)"]);
  await plugin(bb);
  const idle = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await idle();
  await settled(() => sent.length > 0);
  // The ask lists each kept note by its number.
  assert.match(sent[0] ?? "", /name each number in keep or drop/);
  assert.match(sent[0] ?? "", /1\. Resume BAKE-12 once the user is back/);
  assert.match(sent[0] ?? "", /2\. Omar keeps the yard key/);
  start();
  const carry = (input: object) => harness.callAgentTool("visor_chief_carry_over", input, { threadId: CHIEF });
  // A call that leaves a kept note unread is refused, and names it.
  const unread = JSON.stringify(await carry({ notes: [{ note: NOTE, until: "tomorrow", holdsWork: false }], keep: [1] }));
  assert.match(unread, /Your reset is asked: name each kept note in keep or drop\. Not named yet:\\n2\. Omar keeps the yard key/);
  assert.match(JSON.stringify(await carry({ keep: [1], drop: [1, 2] })), /Note 1 is in keep and in drop/);
  assert.equal(typeof (await carry({ notes: [{ note: NOTE, until: "tomorrow", holdsWork: false }], keep: [1], drop: [2] })), "string");
  await idle();
  await settled(() => cleared.count > 0);
  const instructions = (await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: CHIEF } }))).instructions ?? "";
  assert.ok(instructions.length <= 32_768, String(instructions.length));
  assert.ok(instructions.includes("1. Resume BAKE-12") && instructions.includes(`2. ${NOTE}`) && !instructions.includes("yard key"), instructions.slice(-2000));
  // The oldest talk leaves first, and the instructions say so; the newest stays.
  assert.match(instructions, /It left out the \d oldest, as they pass bb's limit of 32768 characters/);
  assert.ok(instructions.includes("You: Last: yes."));
  assert.ok(!instructions.includes("The user: First"));
});

test("the chief's next context holds the last messages of its talk with the user, its replies in order, and no notice", async (t) => {
  const WAKE = "A task's move changed.";
  const talk = [
    said("Is the export done?", 1),
    replied("Not yet: BAKE-12 runs its last step.", 2),
    from("thr_task", WAKE, 3),
    replied("Woken: nothing waits on you.", 4),
    said("Is it this button?", 5),
    replied("Yes, Accept under the report.", 6),
  ];
  const { bb, harness, sent, cleared, start, rows } = host(t, { resetAt: 50 }, 600_000, 1_000_000, talk);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const idle = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await idle();
  await settled(() => sent.length > 0);
  assert.match(sent[0] ?? "", /the last messages of your talk with the user stay/);
  start();
  rows.push(replied("Notes kept.", Date.now() + 2));
  await idle();
  await settled(() => cleared.count > 0);
  assert.equal(cleared.count, 1);

  const instructions = (await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: CHIEF } }))).instructions ?? "";
  const lines = [
    "The user: Is the export done?",
    "You: Not yet: BAKE-12 runs its last step.",
    "The user: Is it this button?",
    "You: Yes, Accept under the report.",
  ];
  const at = lines.map((line) => instructions.indexOf(line));
  assert.ok(at.every((index) => index >= 0), instructions);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  // The plugin's wake, the ask for notes and the chief's replies to them are not part of the talk.
  for (const notice of [WAKE, "Woken: nothing waits on you.", "It holds 600k tokens", "Notes kept."]) assert.ok(!instructions.includes(notice), notice);
});

test("the chief is asked for notes once it holds its token ceiling, below the reset share", async (t) => {
  const { bb, harness, sent } = host(t, { resetAt: 70, chiefResetTokens: 500_000 }, 520_000, 1_000_000);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await settled(() => sent.length > 0);
  assert.equal(sent.length, 1);
  assert.ok(sent[0]?.startsWith(`${ASK}\n\nIt holds 520k tokens, 52% of its window.`), sent[0]);
});

test("by default, the chief of a 1M window is asked for notes past 400k tokens and not below", async (t) => {
  const below = host(t, {}, 380_000, 1_000_000);
  await below.bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(below.bb);
  await below.harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await settled(() => below.sent.length > 0);
  assert.deepEqual(below.sent, []);

  const past = host(t, {}, 420_000, 1_000_000);
  await past.bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(past.bb);
  await past.harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await settled(() => past.sent.length > 0);
  assert.equal(past.sent.length, 1);
  assert.ok(past.sent[0]?.startsWith(`${ASK}\n\nIt holds 420k tokens, 42% of its window.`), past.sent[0]);
});

test("the chief's context is cleared at the end of the turn it asks its reset in, on the user's quoted ask, below the share", async (t) => {
  const ASKED = "Begin again from an empty page";
  const { bb, harness, sent, cleared } = host(t, { resetAt: 50 }, 100_000, 1_000_000, [said(ASKED, 1)]);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);

  const kept = await harness.callAgentTool("visor_chief_carry_over", { notes: [{ note: NOTE, until: "tomorrow", holdsWork: false }], reset: true, quote: ASKED }, { threadId: CHIEF });
  assert.equal(typeof kept, "string", JSON.stringify(kept));
  assert.match(String(kept), /cleared at the end of this turn/);

  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await settled(() => cleared.count > 0);
  assert.equal(cleared.count, 1);
  // The chief asked itself: the plugin sends it no ask for notes, only its wake once cleared.
  await settled(() => sent.length > 0);
  assert.deepEqual(sent, [CHIEF_FIRST_PROMPT]);
  const config = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: CHIEF } }));
  assert.ok(config.instructions?.includes(`1. ${NOTE} (until tomorrow)`), config.instructions ?? "");
});

test("the chief's reset on the user's ask names each kept note in keep or drop, or it is refused", async (t) => {
  const ASKED = "Begin again from an empty page";
  const { bb, harness, cleared } = host(t, { resetAt: 50 }, 100_000, 1_000_000, [said(ASKED, 1)]);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("chief-carry", ["Omar keeps the yard key (until 2026-12-01)"]);
  await plugin(bb);

  const text = await refusal(harness, "visor_chief_carry_over", { notes: [{ note: NOTE, until: "tomorrow", holdsWork: false }], reset: true, quote: ASKED }, { threadId: CHIEF });
  assert.match(text, /name each kept note in keep or drop\. Not named yet:\n1\. Omar keeps the yard key/);
  const kept = await harness.callAgentTool("visor_chief_carry_over", { notes: [{ note: NOTE, until: "tomorrow", holdsWork: false }], drop: [1], reset: true, quote: ASKED }, { threadId: CHIEF });
  assert.match(String(kept), /cleared at the end of this turn/);
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await settled(() => cleared.count > 0);
  const config = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: CHIEF } }));
  assert.ok(!config.instructions?.includes("Omar keeps the yard key"), config.instructions ?? "");
});

test("the chief's reset with no quote or a quote the user never wrote is refused, keeps nothing and clears nothing", async (t) => {
  const { bb, harness, cleared } = host(t, { resetAt: 50 }, 100_000, 1_000_000, [said("How is the export going?", 1)]);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);

  for (const quote of [null, "Begin again right away"]) {
    await refusal(harness, "visor_chief_carry_over", { notes: [{ note: NOTE, until: "tomorrow", holdsWork: false }], reset: true, quote }, { threadId: CHIEF });
  }
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await settled(() => false);
  assert.equal(cleared.count, 0);
  const config = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: CHIEF } }));
  assert.ok(!config.instructions?.includes(NOTE), config.instructions ?? "");
});

test("the chief's reset is refused while resets are off, and keeps no notes", async (t) => {
  const ASKED = "Begin again from an empty page";
  const { bb, harness } = host(t, { resetAt: 0 }, 100_000, 1_000_000, [said(ASKED, 1)]);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);

  const text = await refusal(harness, "visor_chief_carry_over", { notes: [{ note: NOTE, until: "tomorrow", holdsWork: false }], reset: true, quote: ASKED }, { threadId: CHIEF });
  assert.match(text, /Resets are off/);
  assert.equal(await bb.storage.kv.get("reset:thr_chief"), undefined);
  const config = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: CHIEF } }));
  assert.ok(!config.instructions?.includes(NOTE), config.instructions ?? "");
});

test("a turn a message queued before the ask started clears nothing: the turn of the ask does", async (t) => {
  const { bb, harness, sent, cleared, start, rows } = host(t, { resetAt: 50 }, 600_000, 1_000_000);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const idle = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);

  await idle();
  await settled(() => sent.length > 0);
  // A task's wake, queued before the ask, runs its turn first.
  rows.push(said("[bb message from thread:thr_task] a task waits on you", Date.now() + 1));
  await idle();
  await settled(() => false);
  assert.equal(cleared.count, 0);

  // Then the ask has its turn, and its end clears the context.
  start();
  await idle();
  await settled(() => cleared.count > 0);
  assert.equal(cleared.count, 1);
});

test("a clear bb refuses while a queued message starts its turn comes at that turn's end, with no second ask", async (t) => {
  const { bb, harness, sent, cleared, start } = host(t, { resetAt: 50 }, 600_000, 1_000_000);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const idle = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);

  await idle();
  await settled(() => sent.length > 0);
  start();
  // The ask's turn ends as a queued notice starts its own: bb refuses the clear.
  cleared.refuse = 1;
  await idle();
  await settled(() => cleared.refuse === 0);
  await settled(() => false);
  assert.equal(cleared.count, 0);

  // The notice's turn ends: the context is cleared, and the chief was asked once, then woken.
  cleared.busy = false;
  await idle();
  await settled(() => cleared.count > 0);
  assert.equal(cleared.count, 1);
  await settled(() => sent.length > 1);
  assert.deepEqual(sent.slice(1), [CHIEF_FIRST_PROMPT]);
});

test("a task session's reset keeps the user's last messages, and visor_show gives them back", async (t) => {
  const SESSION = "thr_task";
  const { bb, harness, cleared, start } = host(t, { resetAt: 50 }, 60, 100, [
    said("count the trays before noon", 1),
    said("rye is sold out by ten most days", 2),
    said("can the bell be quieter", 3),
    said("leave the yard lamp on tonight", 5),
  ]);
  await bb.storage.kv.set(`task:${SESSION}`, {});
  await plugin(bb);
  const show = async () => JSON.parse(String(await harness.callAgentTool("visor_show", {}, { threadId: SESSION })));
  const idle = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: SESSION }) } as never);

  // Before any reset, visor_show carries no earlier words.
  assert.equal((await show()).userBeforeReset, undefined);

  // Asked at one turn's end, cleared at the end of the ask's turn.
  await idle();
  for (let turn = 0; turn < 200 && (await bb.storage.kv.get(`reset:${SESSION}`)) !== "asked"; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  start();
  await idle();
  await settled(() => cleared.count > 0);
  assert.equal(cleared.count, 1);

  const shown = await show();
  assert.equal(shown.contextResets, 1);
  assert.deepEqual(shown.userBeforeReset, [
    "rye is sold out by ten most days",
    "can the bell be quieter",
    "leave the yard lamp on tonight",
  ]);
  assert.match(shown.earlierConversation, /bb thread log --self/);
});

const BUILD = "thr_task";
const PLAN = {
  intent: "The shop exports its time entries.",
  steps: [{ title: "Build the export", owner: "claude", check: "The export test passes." }],
  changesData: false, renames: [], realSystems: [],
  ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop repo only." },
  stakes: { approachOpen: false, wideReach: false },
};

/** A change task whose context is far below the reset share, and its standards in a real file read by the real host. */
async function buildHost(t: TestContext) {
  const folder = tempDir(t, "brief-");
  const standards = join(folder, "STANDARDS.md");
  writeFileSync(standards, "Smallest diff that fits the standard.\n");
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const state = { sent: [] as string[], cleared: 0, clearFails: false, background: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } };
  const { bb, harness } = workHost(t, {
    settings: { resetAt: 70, contextFiles: JSON.stringify({ change: [standards] }) },
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => {
      const handler = handlers[method];
      if (!handler) throw new Error(`no host method ${method}`);
      return handler(input);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle" }),
        update: async () => ({}),
        list: async ({ threadIds }: { threadIds?: string[] }) => (threadIds ?? []).map((id) => ({ id, activity: state.background })),
        send: async ({ input }: { input: { text: string }[] }) => (state.sent.push(input[0]?.text ?? ""), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        // Far below the reset share: only the build start clears it.
        context: async () => ({ usage: { usedTokens: 10, modelContextWindow: 100 } }),
        clearContext: async () => {
          if (state.clearFails) throw new Error("HTTP 500: the provider did not answer");
          return (state.cleared += 1), {};
        },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: folder }) },
      projects: { list: async () => [{ id: "proj_1", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: folder }] }] },
    } as never,
  } as never);
  await plugin(bb);
  const call = async (tool: string, given: Record<string, unknown>) => {
    const result = await harness.callAgentTool(tool, given, { threadId: BUILD });
    return typeof result === "string" ? result : (result as { content: { text?: string }[] }).content.map((part) => part.text ?? "").join("");
  };
  /** A set-up call: a refusal fails the test. */
  const setUp = async (tool: string, given: Record<string, unknown>) => void (await answered(harness, tool, given, { threadId: BUILD }));
  const idle = async () => {
    await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: BUILD }) } as never);
    await settled(() => false);
  };
  const handed = `===== ${standards} =====\nSmallest diff that fits the standard.`;
  /** Begin the task and let its plan come into force: the brief is asked. */
  const planned = async () => {
    assert.ok((await call("visor_begin", { title: "Add the export", kind: "change" })).includes(handed));
    await setUp("visor_ground", GROUNDING);
    await setUp("visor_brief", BRIEF);
    await setUp("visor_intent", { ask: "Add an export of the time entries", asStated: true });
    assert.match(await call("visor_propose_plan", PLAN), /visor_carry_over/);
    await setUp("visor_carry_over", { notes: ["Read src/export.ts:12 first."] });
  };
  return { bb, harness, state, call, setUp, idle, handed, planned };
}

test("a change task's build starts in a fresh context: cleared after the brief, sent on to step 1, and handed its standards again", async (t) => {
  const { state, call, idle, handed, planned } = await buildHost(t);
  await planned();
  assert.equal(state.cleared, 0);

  // At the end of the brief's turn the context is cleared, once, and the session is sent on to step 1.
  await idle();
  assert.equal(state.cleared, 1);
  assert.match(state.sent.at(-1) ?? "", /Your context was cleared.*Call `visor_show` first.*Your notes:\n- Read src\/export\.ts:12 first\..*Carry out step 1: Build the export/s);
  // The fresh context holds no standards: visor_show hands them again, so the step needs no visor_context call.
  const shown = JSON.parse(await call("visor_show", {}));
  assert.deepEqual([shown.contextResets, shown.carryOver], [1, ["Read src/export.ts:12 first."]]);
  assert.ok(String(shown.standingContext).includes(handed));
  assert.match(await call("visor_step", { number: 1, state: "doing" }), /Step 1 is doing/);
  // A visor_show that finds the standards held hands them no second time.
  assert.equal(JSON.parse(await call("visor_show", {})).standingContext, undefined);

  // The next turn's end clears nothing more.
  await idle();
  assert.equal(state.cleared, 1);
});

test("a clear bb refuses on a resting session drops the ask and still sends it on, so it never waits for a word", async (t) => {
  const { bb, state, idle, planned } = await buildHost(t);
  await planned();
  state.clearFails = true;
  await idle();
  assert.equal(state.cleared, 0);
  assert.equal(await bb.storage.kv.get(`reset:${BUILD}`), "");
  assert.match(state.sent.at(-1) ?? "", /Carry out step 1: Build the export/);
  // It keeps its context: it is not told it was cleared, and no reset is counted.
  assert.match(state.sent.at(-1) ?? "", /Your context was not cleared, and the task goes on/);
  assert.doesNotMatch(state.sent.at(-1) ?? "", /cleared to keep it small/);
  assert.equal((await bb.storage.kv.get<{ resets: number }>(`task:${BUILD}`))?.resets, 0);
});

test("a reset waits for a command or an agent the session started, and clears at the end of the turn its result starts", async (t) => {
  for (const running of ["activeBackgroundCommandCount", "activeBackgroundAgentCount"] as const) {
    const { state, idle, planned } = await buildHost(t);
    await planned();
    state.background[running] = 1;
    await idle();
    assert.deepEqual([running, state.cleared, state.sent.length], [running, 0, 0]);
    // The result started a turn, and that turn ended: now the context is cleared, and the session sent on.
    state.background[running] = 0;
    await idle();
    assert.equal(state.cleared, 1, running);
    assert.match(state.sent.at(-1) ?? "", /Carry out step 1/);
  }
});

test("a reset keeps a hold and an open question as they were, and sends the session on to neither", async (t) => {
  const held = await buildHost(t);
  await held.planned();
  const hold = { how: "stopped", by: "user", why: "You stopped it in its thread.", at: 1, resumes: "user", quote: null };
  await held.bb.storage.kv.set(`task:${BUILD}`, { ...(await held.bb.storage.kv.get<object>(`task:${BUILD}`)), hold });
  await held.idle();
  assert.equal(held.state.cleared, 1);
  assert.deepEqual((await held.harness.callRpc("task_get", { threadId: BUILD } as never) as { hold: unknown }).hold, hold);
  assert.equal(held.state.sent.length, 0);

  const asking = await buildHost(t);
  await asking.planned();
  await asking.setUp("visor_ask", { ...REASONS, plain: "Which kind of file do you want?", question: "Which format does the export use?", options: [{ label: "CSV", effect: "A spreadsheet opens it." }, { label: "JSON", effect: "A script reads it." }], rests: ["today"] });
  await asking.idle();
  assert.equal(asking.state.cleared, 1);
  const shown = JSON.parse(await asking.call("visor_show", {}));
  assert.deepEqual(shown.openDecisions.map((each: { question: string }) => each.question), ["Which format does the export use?"]);
  assert.doesNotMatch(asking.state.sent.join("\n"), /Carry out step 1/);
});

test("a session asked for its notes inside a running turn is cleared at that turn's end, and goes on", async (t) => {
  const { bb, harness, sent, cleared, rows } = host(t, { resetAt: 50 }, 600_000, 1_000_000, [said("Add the export", 1)]);
  await bb.storage.kv.set("task:thr_task", taskSchema.parse({ steps: [{ title: "Write the export", owner: "claude" }] }));
  await plugin(bb);
  await harness.emitThreadEvent("experimental_thread.events", { thread: makeThreadResponse({ id: "thr_task", status: "active" }) } as never);
  await settled(() => sent.length > 0);
  assert.ok(sent[0]?.startsWith(ASK), sent[0]);
  // The ask came into the turn that ran, and bb folds that turn once it ended.
  rows.push(finishedTurn([from("thr_work_plugin", sent[0]!, Date.now() + 1)], 2) as never, replied("Notes kept.", Date.now() + 2));
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: "thr_task" }) } as never);
  await settled(() => sent.length > 1);
  assert.equal(cleared.count, 1);
  assert.match(sent[1] ?? "", /Your context was cleared[^]*Carry out step 1: Write the export/);
});

test("an ask for notes that bb does not take leaves no clear asked, so the session is sent on", async (t) => {
  const { bb, harness, sent, cleared, failing } = host(t, { resetAt: 50 }, 600_000, 1_000_000);
  await bb.storage.kv.set("task:thr_task", taskSchema.parse({ steps: [{ title: "Write the export", owner: "claude" }] }));
  await plugin(bb);
  failing.sends = 1;
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: "thr_task" }) } as never);
  await settled(() => failing.sends === 0);
  await settled(() => false);
  assert.deepEqual([sent, cleared.count, await bb.storage.kv.get("reset:thr_task")], [[], 0, ""]);
});
