// A go card: visor_go puts one exact command in the Build tab, and the user's press on Go runs that
// command in the thread's bb terminal. The session never runs it, and the user never types it. The decisions
// domain runs alone here, on a task seeded with its brief.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { decisionSchema, holdSchema, type Task } from "../model/index.js";
import { chiefMayNot } from "../read/chief.js";
import { createDecisions, GO_READ_MS } from "../domains/decisions/index.js";
import { call, GO, refusal } from "./support/tools.js";
import { BRIEFED, domainHost } from "./support/domain.js";
import type { Row } from "../kernel/said.js";
import { toolRow, VOICED } from "./support/voice.js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The real-system hook of this checkout, asked through the host's own call: HOME points at an empty folder, which holds
// no AWS login, so the laptop's own logins decide nothing.
const home = mkdtempSync(join(tmpdir(), "go-home-"));
process.env.HOME = home;
const { gateClass, gateHolds, gateStores } = await import("../host/gate.js");
const hook = fileURLToPath(new URL("../../claude/guards/hooks/gate-real-systems.sh", import.meta.url));
const holds = (threadId: string, command: string, folder: string) => gateHolds({ threadId, command, folder, hook });
/** What the hook says the laptop lacks for a card's command, asked as the plugin asks it at a press. */
const unready = async (threadId: string, command: string) => {
  const { kind, what } = await gateClass({ threadId, command, folder: "/", hook });
  return kind === "state" ? what : null;
};
/** The password stores the hook reads for a command. */
const stores = (threadId: string, command: string, folder: string) => gateStores({ threadId, command, folder, hook });
/** The work accounts a policy file names: writes on example-org, or under /Users/me/code/work, run as work-login. */
const workAccounts = async () => [{ org: "example-org", login: "work-login", folder: "/Users/me/code/work" }];

/** The real-system hook's own class of a command. The usual target's read passes with no hook run, which costs each test a process. */
const classOf = async (threadId: string, command: string, folder: string) =>
  command === GO.target.read ? { kind: "pass" as const, what: "" } : gateClass({ threadId, command, folder, hook });
/** Each read the plugin ran for a target, and what it answers. */
const answering = (stdout: string, exitCode = 0, ran: string[] = []) => async (_threadId: string, command: string, folder: string) => (ran.push(`${folder}: ${command}`), { exitCode, stdout, stderr: "" });

const TASK = "thr_task";
/** How often a test on the watcher's real clock looks for the end notice: a tenth of a read, so it adds little to the wait. */
const GO_POLL_MS = GO_READ_MS / 10;
const COMMAND = "aws s3 rm s3://bucket/key --profile prod";
const FOLDER = "/repo/it's here";
const ON_CARD = `cd '/repo/it'\\''s here' || exit 1\n${COMMAND}`;

type Created = { scope: unknown; start: unknown; title: string };

/** The decisions domain on its own test host, its rpc and commands served, and a briefed task in TASK. */
async function goHost(t: TestContext, options: Parameters<typeof domainHost>[1], gateHolds = holds, gateUnready = unready, actRun = answering(`${GO.target.id}\n`)) {
  const host = domainHost(t, options);
  const { bb, kernel, store } = host;
  const { said, outward, notice } = kernel;
  const decisions = createDecisions(bb, { said, outward, notice, ...store, notify: () => undefined, switchToChange: async () => "", chief: () => null, gateHolds, gateUnready, gateStores: stores, gateClass: classOf, actRun, workAccounts });
  host.serve({ handlers: decisions.handlers, commands: decisions.commands });
  await host.seedTask(TASK, { brief: BRIEFED });
  return host;
}

type Output = { chunks: { dataBase64: string }[]; nextSeq: number; status: string };

type Session = { id: string; status: string };
/** The thread's terminals as bb lists them, and the closes the plugin asks for. */
type Terminals = { list?: () => Promise<{ sessions: Session[] }>; close?: (args: { terminalId: string; mode: string }) => Promise<unknown> };

async function hostWith(
  t: TestContext,
  create: (args: Created) => Promise<{ id: string }>,
  sendFails = false,
  output?: (args: { sinceSeq: number }) => Output,
  archivedAt: () => number | null = () => null,
  terminals: Terminals = {},
  actRun?: ReturnType<typeof answering>,
) {
  const sent: string[] = [];
  /** Each message as bb gets it: its text, how it meets a running turn, and who sees it. */
  const sends: { text: string; mode: string; visibility: string | undefined; parts: number }[] = [];
  const { harness, store, kernel } = await goHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, archivedAt: archivedAt() }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ input, mode }: { input: { text: string; visibility?: string }[]; mode: string }) => {
          if (sendFails) throw new Error("the thread is gone");
          sent.push(input.map((each) => each.text).join("\n"));
          sends.push({ text: input.map((each) => each.text).join("\n"), mode, visibility: input[0]?.visibility, parts: input.length });
          return {};
        },
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
      terminals: {
        create,
        output: output ?? (async () => ({ chunks: [], nextSeq: 0, status: "running" })),
        list: terminals.list ?? (async () => ({ sessions: [] })),
        close: terminals.close ?? (async () => ({})),
      },
    } as never,
  }, holds, unready, actRun);
  await call(harness, "visor_go", { ...GO, command: COMMAND, folder: FOLDER, why: "Delete the key on the prod bucket." }, { threadId: TASK });
  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  const card = (await taskNow()).decisions[0];
  assert.ok(card);
  return { harness, sent, sends, taskNow, card, store, kernel };
}

test("the user's press on Go runs the card's exact command in the thread's bb terminal, a go the chief cannot give", async (t) => {
  const created: Created[] = [];
  const { harness, sent, taskNow, card } = await hostWith(t, async (args) => {
    created.push(args);
    return { id: "term_go00000001" };
  });
  assert.equal(card.command, ON_CARD);
  assert.equal(card.reversible, false);
  assert.deepEqual(card.options.map((each) => each.label), ["Go", "No"]);
  assert.ok(chiefMayNot(card));
  assert.equal(created.length, 0, "asking runs nothing");
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  assert.equal(created.length, 1);
  assert.deepEqual(created[0]?.scope, { kind: "thread", threadId: TASK });
  const started = created[0]?.start as { mode: string; command: string } | undefined;
  assert.equal(started?.mode, "command");
  // The card's command runs whole in a subshell, then the terminal says its exit code and waits for the user's Enter.
  assert.ok(started?.command.startsWith(`(\n${ON_CARD}\n)\n`), started?.command);
  assert.match(started?.command ?? "", /\[Go finished: exit %s\]/);
  assert.match(started?.command ?? "", /\nsudo -k 2>\/dev\/null\nprintf 'Press Enter to close this terminal\.'\nread -r \w+$/, "the terminal ends on Enter, with no sudo password kept");
  assert.doesNotMatch(started?.command ?? "", /exec /, "no shell stays open after the command");
  assert.match((await harness.runCli(["acts"])).stdout ?? "", /go {2}cd [^]* {2}done/);
  const answered = (await taskNow()).decisions[0];
  assert.equal(answered?.answeredBy, "user");
  assert.equal(answered?.options[answered.choice ?? -1]?.label, "Go");
  assert.equal(answered?.terminal, "term_go00000001");
  // The answer and its terminal are one notice: the terminal reaches the turn the answer starts.
  const answer = sent.filter((text) => text.startsWith("**Answered in the Build tab:"));
  assert.equal(answer.length, 1, sent.join("\n---\n"));
  assert.match(answer[0] ?? "", /The answer: Go\.\n.*terminal `term_go00000001`/);
  assert.match(answer[0] ?? "", /\*\*Next:\*\* Wait for nothing: the plugin tells you once the command ends/);
  assert.match(answer[0] ?? "", /Until that notice comes, do not read the terminal or the system the command changes to learn the outcome\./);
  assert.ok(!sent.some((text) => text.includes("You asked")), sent.join("\n---\n"));
});

test("a Go's end reaches its session once, in its running turn, for its eyes alone, never as the user's word, from an end line two reads split", async (t) => {
  const printed = ["deploying\n[Go fin", "ished: exit 3]\n% "];
  let reads = 0;
  const { harness, sent, sends, taskNow, card } = await hostWith(t, async () => ({ id: "term_go00000002" }), false, ({ sinceSeq }) => {
    reads += 1;
    // The first part comes at once, the rest only at a later read, as a command still running prints it.
    const part = sinceSeq === 0 ? printed[0] : reads > 2 && sinceSeq === 1 ? printed[1] : undefined;
    return { chunks: part ? [{ dataBase64: Buffer.from(part).toString("base64") }] : [], nextSeq: part ? sinceSeq + 1 : sinceSeq, status: "running" };
  });
  // The watcher's clock is the test's: each read comes at a tick, never after a real wait.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  const ended = () => sent.filter((text) => text.includes("Go command failed: exit 3"));
  const settle = async () => {
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  for (let read = 0; ended().length === 0 && read < 3; read += 1) {
    t.mock.timers.tick(GO_READ_MS);
    await settle();
  }
  assert.equal(ended().length, 1, sent.join("\n---\n"));
  assert.equal((await taskNow()).decisions[0]?.goEnd, 3);
  // The end steers the turn the session works in, which bb keeps out of the user's sight: no card reads as theirs.
  const end = sends.find((each) => each.text.includes("Go command failed: exit 3"));
  assert.equal(end?.mode, "steer-if-active");
  assert.equal(end?.visibility, "agent-only");
  assert.doesNotMatch(end?.text ?? "", /The user's Go/);
});

test("a terminal that stops at a prompt puts the prompt on its task, and the user's answer takes it off", async (t) => {
  const chunks = ["Installing\n", "Password:", "\nInstalled\n", "[Go finished: exit 0]\n"];
  let shown = 2;
  const { harness, taskNow, card } = await hostWith(t, async () => ({ id: "term_go00000011" }), false, ({ sinceSeq }) => {
    const next = sinceSeq < shown ? chunks[sinceSeq] : undefined;
    return { chunks: next ? [{ dataBase64: Buffer.from(next).toString("base64") }] : [], nextSeq: next ? sinceSeq + 1 : sinceSeq, status: "running" };
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  const read = async () => {
    t.mock.timers.tick(GO_READ_MS);
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
    return (await taskNow()).decisions[0]!;
  };
  assert.equal((await read()).goAsks?.text, "Password:");
  assert.equal((await read()).goAsks?.text, "Password:", "it waits until the user answers");
  shown = 3;
  assert.equal((await read()).goAsks, null);
  shown = 4;
  const ended = await read();
  assert.deepEqual([ended.goEnd, ended.goAsks], [0, null]);
});

test("a Go pressed with a show ends with a notice that carries none of the show, so the user sees no card for it", async (t) => {
  const { harness, sends, kernel, card } = await hostWith(t, async () => ({ id: "term_go00000009" }), false, ({ sinceSeq }) =>
    sinceSeq === 0 ? { chunks: [{ dataBase64: Buffer.from("[Go finished: exit 0]\n").toString("base64") }], nextSeq: 1, status: "running" } : { chunks: [], nextSeq: sinceSeq, status: "running" },
  );
  // The user's press carries a frame they showed: the press's own notice carries it, the Go's end later must not.
  await kernel.showing(TASK, [{ type: "localImage", path: "/tmp/shown-frame.png" }], [], () => harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null }));
  const end = () => sends.find((each) => each.text.includes("Go command ended: exit 0"));
  // Real timers: a mocked timer runs its callback in the context of whoever ticks it, which hides what a real one carries.
  const deadline = Date.now() + 2 * GO_READ_MS;
  while (!end() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, GO_POLL_MS));
  assert.equal(sends.find((each) => each.text.startsWith("**Answered in the Build tab:"))?.parts, 2, "the press's notice carries the show");
  assert.equal(end()?.parts, 1, JSON.stringify(sends));
  assert.equal(end()?.visibility, "agent-only");
  assert.equal(end()?.mode, "steer-if-active");
  assert.doesNotMatch(end()?.text ?? "", /The user's/);
});

test("a Go terminal that closes with no end line tells its session so, in its running turn, for its eyes alone", async (t) => {
  const { harness, sends, card } = await hostWith(t, async () => ({ id: "term_go00000010" }), false, () => ({ chunks: [], nextSeq: 0, status: "exited" }));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  const end = () => sends.find((each) => each.text.includes("Go terminal closed before its command ended"));
  for (let read = 0; !end() && read < 3; read += 1) {
    t.mock.timers.tick(GO_READ_MS);
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(end()?.mode, "steer-if-active", JSON.stringify(sends));
  assert.equal(end()?.visibility, "agent-only");
  assert.doesNotMatch(end()?.text ?? "", /The user's/);
});

test("a new Go closes the thread's earlier Go terminals that ended and wait for Enter, and no other terminal", async (t) => {
  const events: string[] = [];
  const { harness, taskNow, card, store } = await hostWith(
    t,
    async () => (events.push("create"), { id: `term_go${events.length}` }),
    false,
    undefined,
    undefined,
    {
      // term_done ended and waits for Enter, term_run still runs, term_left ended and exited on Enter, term_mine is no Go.
      list: async () => ({
        sessions: [
          { id: "term_done", status: "running" },
          { id: "term_run", status: "running" },
          { id: "term_left", status: "exited" },
          { id: "term_mine", status: "running" },
        ],
      }),
      close: async ({ terminalId, mode }) => (events.push(`close ${terminalId} ${mode}`), {}),
    },
  );
  const earlier = (terminal: string, goEnd: number | "closed" | null) => ({ ...card, id: `d_${terminal}`, status: "answered" as const, terminal, goEnd });
  const now = await taskNow();
  await store.replaceTask(TASK, { ...now, decisions: [...now.decisions, earlier("term_done", 0), earlier("term_run", null), earlier("term_left", 2)] });
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  assert.deepEqual(events, ["close term_done force", "create"]);
});

test("a Go runs its command even when the thread's terminals cannot be read to close the finished ones", async (t) => {
  const created: Created[] = [];
  const { harness, taskNow, card } = await hostWith(t, async (args) => (created.push(args), { id: "term_go00000005" }), false, undefined, undefined, {
    list: async () => {
      throw new Error("bb did not answer");
    },
  });
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  assert.equal(created.length, 1);
  assert.equal((await taskNow()).decisions[0]?.terminal, "term_go00000005");
});

test("a held task's Go end is kept on its Go and sent to no one: the session reads it once the user resumes it", async (t) => {
  const { harness, sent, taskNow, card, store } = await hostWith(t, async () => ({ id: "term_go00000003" }), false, ({ sinceSeq }) =>
    sinceSeq === 0 ? { chunks: [{ dataBase64: Buffer.from("[Go finished: exit 0]\n").toString("base64") }], nextSeq: 1, status: "running" } : { chunks: [], nextSeq: sinceSeq, status: "running" },
  );
  await store.replaceTask(TASK, { ...(await taskNow()), hold: holdSchema.parse({ how: "paused", by: "user", why: "The user held it.", at: 1 }) });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  const told = sent.length;
  for (let read = 0; (await taskNow()).decisions[0]?.goEnd === null && read < 3; read += 1) {
    t.mock.timers.tick(GO_READ_MS);
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal((await taskNow()).decisions[0]?.goEnd, 0);
  assert.deepEqual(sent.slice(told).filter((text) => text.includes("Go command ended")), []);
});

test("a Go ending on a closed task queues no message: its end stays recorded on its Go", async (t) => {
  let archivedAt: number | null = null;
  const { harness, sent, taskNow, card } = await hostWith(
    t,
    async () => ({ id: "term_go00000004" }),
    false,
    ({ sinceSeq }) => (sinceSeq === 0 ? { chunks: [{ dataBase64: Buffer.from("[Go finished: exit 0]\n").toString("base64") }], nextSeq: 1, status: "running" } : { chunks: [], nextSeq: sinceSeq, status: "running" }),
    () => archivedAt,
  );
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  // The task closes, which archives its thread, before the watcher reads the end line.
  archivedAt = 1;
  const told = sent.length;
  for (let read = 0; (await taskNow()).decisions[0]?.goEnd === null && read < 3; read += 1) {
    t.mock.timers.tick(GO_READ_MS);
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal((await taskNow()).decisions[0]?.goEnd, 0);
  assert.deepEqual(sent.slice(told), []);
});

test("a Go whose terminal bb no longer holds ends as closed, and one left open on a closed task is followed once its thread opens again", async (t) => {
  const { harness, taskNow, card, store } = await hostWith(t, async () => ({ id: "term_go00000006" }), false, () => {
    throw Object.assign(new Error("HTTP 404: Terminal session not found"), { code: "terminal_not_found" });
  });
  // The state a restart leaves: the Go ran, no end is recorded, and nothing follows it.
  const now = await taskNow();
  await store.replaceTask(TASK, { ...now, decisions: now.decisions.map((each) => ({ ...each, id: card.id, status: "answered" as const, answeredAt: 1, terminal: "term_go00000006", goEnd: null })) });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await harness.emitThreadEvent("thread.unarchived", { thread: { id: TASK } } as never);
  for (let read = 0; (await taskNow()).decisions[0]?.goEnd === null && read < 3; read += 1) {
    t.mock.timers.tick(GO_READ_MS);
    for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal((await taskNow()).decisions[0]?.goEnd, "closed");
});

test("a Go stored before the plugin followed its end reads as told, so a restart wakes no session for it", () => {
  const stored = decisionSchema.parse({ id: "d_old", question: "Run it?", options: [{ label: "Go", effect: "Runs it." }, { label: "Not now", effect: "Runs nothing." }], status: "answered", askedAt: 1, terminal: "term_old" });
  assert.equal(stored.goEnd, "closed");
});

test("a command that names a variable of the session's own shell is refused, since the bb terminal carries none", async (t) => {
  const { harness } = await goHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/repo" }) },
      projects: { list: async () => [] },
    } as never,
  });
  for (const command of ['bb visor keys "$BB_THREAD_ID" PRAC-1', "cat ${BB_THREAD_STORAGE}/plan.sql | psql", "ls $CLAUDE_JOB_DIR"]) {
    assert.match(await refusal(harness, "visor_go", { ...GO, command, folder: "/repo", why: "Set the key." }, { threadId: TASK }), /does not carry, so it would run empty there/, command);
  }
  assert.equal(((await harness.callRpc("task_get", { threadId: TASK })) as Task | null)?.decisions.length ?? 0, 0);
});

test("a press on No runs nothing", async (t) => {
  const created: Created[] = [];
  const { harness, taskNow, card } = await hostWith(t, async (args) => {
    created.push(args);
    return { id: "term_go00000002" };
  });
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 1, note: null });
  assert.equal(created.length, 0);
  assert.equal((await taskNow()).decisions[0]?.terminal, null);
});

test("a command that does not start fails the press, and the card stays waiting", async (t) => {
  const { harness, sent, taskNow, card } = await hostWith(t, async () => {
    throw new Error("the host is offline");
  });
  await assert.rejects(harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null }), /did not start in a bb terminal: the host is offline/);
  const after = (await taskNow()).decisions[0];
  assert.equal(after?.status, "waiting");
  assert.equal(after?.answeredBy, null);
  assert.ok(!sent.some((text) => text.includes("My answer")), "the session hears no answer");
});

/** A command card for a varlock run in a folder whose schema holds these lines, on a laptop with the 1Password app closed. */
async function varlockCard(t: TestContext, ...schema: string[]) {
  // A stand-in pgrep finds no 1Password app.
  const bin = mkdtempSync(join(tmpdir(), "go-bin-"));
  writeFileSync(join(bin, "pgrep"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  t.after(() => void (process.env.PATH = path));
  const folder = mkdtempSync(join(tmpdir(), "go-varlock-"));
  writeFileSync(join(folder, ".env.schema"), `${schema.join("\n")}\n`);
  const created: Created[] = [];
  const { harness } = await goHost(t, {
    sdk: {
      threads: { get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, archivedAt: null }), update: async () => ({}), list: async () => [], send: async () => ({}) },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      terminals: { create: async (args: Created) => (created.push(args), { id: "term_go00000001" }), list: async () => ({ sessions: [] }), output: async () => ({ chunks: [], nextSeq: 0, status: "running" }) },
    } as never,
  });
  await call(harness, "visor_go", { ...GO, command: "npx varlock run -- node seed.js", folder, why: "Seed staging." }, { threadId: TASK });
  const cardNow = async () => ((await harness.callRpc("task_get", { threadId: TASK })) as Task).decisions[0]!;
  const card = await cardNow();
  const press = () => harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  return { card, cardNow, press, created };
}

test("a command whose folder names 1Password says to press at the Mac, and a press with the app closed is refused with the fix before any terminal", async (t) => {
  const { card, cardNow, press, created } = await varlockCard(t, "# @plugin(@varlock/1password-plugin)");
  assert.match(card.options[0]!.effect, /Press it at the Mac, where 1Password asks you to allow it\.$/);
  await assert.rejects(press(), /Go did not run: the 1Password app is not running\. Fix: open 1Password at the Mac, then press it again\.$/);
  assert.deepEqual(created, [], "no terminal opens");
  assert.equal((await cardNow()).status, "waiting");
});

test("a command whose folder names Bitwarden says what Bitwarden asks, and its press runs with 1Password closed", async (t) => {
  const { card, cardNow, press, created } = await varlockCard(t, "# @plugin(@varlock/bitwarden-plugin@2.0.1)", '# @initBwp(sessionTtl="1h")');
  assert.deepEqual(card.stores, [{ store: "bitwarden", name: null, sure: true }, { store: "mac", name: null, sure: true }]);
  assert.match(card.options[0]!.effect, /Bitwarden can ask for your master password in the terminal\./);
  assert.doesNotMatch(card.options[0]!.effect, /1Password/);
  await press();
  assert.equal(created.length, 1, "the terminal opens");
  assert.equal((await cardNow()).status, "answered");
});

test("a press on Go reads the target again in the card's folder, and runs nothing once the set-up names another system", async (t) => {
  let system = GO.target.id;
  const ran: string[] = [];
  const created: Created[] = [];
  const { harness, taskNow, card } = await hostWith(t, async (args) => (created.push(args), { id: "term_go00000001" }), false, undefined, undefined, {}, (threadId, command, folder) => answering(system, 0, ran)(threadId, command, folder));
  const press = () => harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  system = "prod-db";
  await assert.rejects(press(), new RegExp(`Go did not run: nothing shows any more that it runs on ${GO.target.name}`));
  assert.deepEqual(created, [], "no terminal opens");
  assert.equal((await taskNow()).decisions[0]?.status, "waiting");
  system = GO.target.id;
  await press();
  assert.equal(created.length, 1);
  assert.deepEqual(new Set(ran), new Set([`${FOLDER}: ${GO.target.read}`]));
});

test("two presses at once run the command once", async (t) => {
  const created: Created[] = [];
  const { harness, card } = await hostWith(t, async (args) => {
    created.push(args);
    return { id: `term_go0000000${created.length}` };
  });
  const presses = await Promise.allSettled([0, 1].map(() => harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null })));
  assert.equal(created.length, 1);
  assert.equal(presses.filter((each) => each.status === "fulfilled").length, 1);
});

test("a press whose message fails after the command started is not run again by a second press", async (t) => {
  const created: Created[] = [];
  const { harness, taskNow, card } = await hostWith(t, async (args) => {
    created.push(args);
    return { id: "term_go00000003" };
  }, true);
  await assert.rejects(harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null }));
  assert.equal((await taskNow()).decisions[0]?.status, "answered");
  await assert.rejects(harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null }), /already answered/);
  assert.equal(created.length, 1);
});

test("a command whose press failed to tell its session is still followed to its end", async (t) => {
  const { harness, taskNow, card } = await hostWith(t, async () => ({ id: "term_go00000003" }), true, () => ({
    chunks: [{ dataBase64: Buffer.from("[Go finished: exit 0]\n").toString("base64") }], nextSeq: 1, status: "running",
  }));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await assert.rejects(harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null }));
  t.mock.timers.tick(GO_READ_MS);
  for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await taskNow()).decisions[0]?.goEnd, 0);
});

test("a command that started keeps its answer when the act log fails, so a second press runs nothing", async (t) => {
  const created: Created[] = [];
  const { bb, harness } = await goHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/repo" }) },
      projects: { list: async () => [] },
      terminals: {
        create: async (args: Created) => {
          created.push(args);
          return { id: "term_go00000009" };
        },
      },
    } as never,
  });
  await call(harness, "visor_go", { ...GO, command: COMMAND, folder: FOLDER, why: "Delete the key on the prod bucket." }, { threadId: TASK });
  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  const card = (await taskNow()).decisions[0];
  assert.ok(card);
  const set = bb.storage.kv.set.bind(bb.storage.kv);
  bb.storage.kv.set = (async (key: string, value: unknown) => {
    if (created.length > 0 && JSON.stringify(value).includes('"done"')) throw new Error("kv write failed");
    return set(key, value as never);
  }) as typeof bb.storage.kv.set;
  await assert.rejects(harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null }), /kv write failed/);
  bb.storage.kv.set = set;
  const after = (await taskNow()).decisions[0];
  assert.equal(after?.status, "answered");
  assert.equal(after?.terminal, "term_go00000009");
  await assert.rejects(harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null }), /already answered/);
  assert.equal(created.length, 1);
});

test("a card with text posts exactly its words: the press writes them to the file $GO_TEXT names, and the command reads it", async (t) => {
  const created: Created[] = [];
  const timeline: Row[] = [];
  const { harness } = await goHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: timeline, timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/repo" }) },
      projects: { list: async () => [] },
      terminals: { create: async (args: Created) => (created.push(args), { id: "term_go00000009" }) },
    } as never,
    // The card's cat stands for a post, which the hook holds: the test runs its command in a real shell.
  }, async () => true);
  // Quotes, a dollar sign, a backtick, the heredoc's own end word and a blank line all land as written.
  const text = "Blocked: waits on the partner's API key.\n\nCost: $40 a month, `prod` only.\nGO_TEXT_END";
  const why = "Post the blocked reason on SHOP-1.";
  const posts = 'cat "$GO_TEXT"';
  // Words with no command that reads them, and a command that reads words the card does not hold, are refused.
  assert.match(await refusal(harness, "visor_go", { ...GO, command: "acli jira workitem comment create --key SHOP-1 --body x", folder: "/tmp", why, text }, { threadId: TASK }), /posts no words from "\$GO_TEXT"/);
  assert.match(await refusal(harness, "visor_go", { ...GO, command: posts, folder: "/tmp", why }, { threadId: TASK }), /only a card with text writes/);
  // Words in the user's name wait for the voice skill.
  assert.match(await refusal(harness, "visor_go", { ...GO, command: posts, folder: "/tmp", why, text }, { threadId: TASK }), /Write this draft with the draft-copy skill first/);
  timeline.push(VOICED);
  await call(harness, "visor_go", { ...GO, command: posts, folder: "/tmp", why, text }, { threadId: TASK });
  const card = ((await harness.callRpc("task_get", { threadId: TASK })) as Task).decisions[0];
  assert.ok(card);
  assert.equal(card.text, text);
  await harness.callRpc("decision_answer", { threadId: TASK, id: card.id, choice: 0, note: null });
  const started = created[0]?.start as { command: string } | undefined;
  assert.ok(started);
  const script = started.command;
  // The part the Go runs in its subshell, run in a real shell: what the command reads is the card's text.
  const body = script.slice(2, script.indexOf("\n)\n"));
  const { execFileSync } = await import("node:child_process");
  assert.equal(execFileSync("/bin/zsh", ["-c", body], { encoding: "utf8" }), `${text}\n`);
});

test("a pull request's open or merge is refused on a Go: it is a card of the Land tab", async (t) => {
  const { harness } = await goHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/repo" }) },
      projects: { list: async () => [] },
    } as never,
  });
  for (const command of ["gh pr create --title x --body-file b.md", "GH_TOKEN=t gh pr merge 12 --squash"]) {
    assert.match(await refusal(harness, "visor_go", { ...GO, command, folder: "/repo", why: "Open the pull request." }, { threadId: TASK }), /never on a Go: draft it with visor_propose_pulls/, command);
  }
  assert.equal(((await harness.callRpc("task_get", { threadId: TASK })) as Task | null)?.decisions.length ?? 0, 0);
});

test("a Go's words need draft-copy after the last Go that held words, and a Go with no words needs none", async (t) => {
  const timeline: Row[] = [];
  const { harness } = await goHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: timeline, timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/repo" }) },
      projects: { list: async () => [] },
    } as never,
  });
  const on = { threadId: TASK };
  const posts = { command: 'acli jira workitem comment create --key SHOP-1 --body-file "$GO_TEXT"', folder: "/repo", why: "Post the comment on SHOP-1.", text: "Bloqué : on attend la clé." };
  await call(harness, "visor_go", { ...GO, command: COMMAND, folder: "/repo", why: "Delete the key." }, on);
  timeline.push(VOICED, toolRow("bb:visor_go", { command: COMMAND, text: null }));
  await call(harness, "visor_go", { ...GO, ...posts }, on);
  timeline.push(toolRow("bb:visor_go", posts));
  assert.match(await refusal(harness, "visor_go", { ...GO, ...posts }, on), /draft-copy skill has not run since the last draft in the user's name/);
});

test("a Go refuses words with an em dash, and a gh write in a work folder that does not name the work account", async (t) => {
  const { harness } = await goHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/repo" }) },
      projects: { list: async () => [] },
    } as never,
  });
  const why = "Post the comment on SHOP-1.";
  const on = { threadId: TASK };
  assert.match(await refusal(harness, "visor_go", { ...GO, command: 'acli jira workitem comment create --key SHOP-1 --body-file "$GO_TEXT"', folder: "/repo", why, text: "Blocked — waits on the key." }, on), /em dash/);
  assert.match(await refusal(harness, "visor_go", { ...GO, command: "gh pr comment 4 --body hi", folder: "/Users/me/code/work/api", why }, on), /not work-login\. Prefix the gh command with GH_TOKEN=\$\(gh auth token --user work-login\)/);
  assert.match(await refusal(harness, "visor_go", { ...GO, command: "gh pr comment 4 --body hi -R example-org/api", folder: "/repo", why }, on), /on example-org acts as gh's active account/);
  await call(harness, "visor_go", { ...GO, command: "GH_TOKEN=$(gh auth token --user work-login) gh pr comment 4 --body hi", folder: "/Users/me/code/work/api", why }, on);
  assert.equal(((await harness.callRpc("task_get", { threadId: TASK })) as Task).decisions.length, 1);
});

test("a Go card is refused for a command the real-system hook passes, and kept for one it holds or cannot read", async (t) => {
  const { harness } = await hostWith(t, async () => ({ id: "term_go00000001" }));
  const why = "Read the stack's state.";
  // A describe call only reads: the session runs it itself, with no press.
  const describe = "aws cloudformation describe-stacks --stack-name Acme --profile acme-prod-viewer";
  assert.match(await refusal(harness, "visor_go", { ...GO, command: describe, folder: "/repo", why }, { threadId: TASK }), /passes this command, so it needs no Go: run it yourself/);
  const asked = async (command: string) => (await call(harness, "visor_go", { ...GO, command, folder: "/repo", why }, { threadId: TASK }), command);
  // A deploy on prod waits for the user's Go: the hook holds it.
  assert.ok(await asked("aws ecs update-service --profile acme-prod-admin --cluster c --service s --force-new-deployment"));
  // A move of visor's main keeps its card: the hook passes it, and the guard on main holds it.
  assert.ok(await asked("git -C /Users/me/.config merge --ff-only bb/fix"));
  // A script file the hook cannot read keeps its card, and so does sudo, which asks the user's password.
  assert.ok(await asked("./scripts/read-logs.sh prod"));
  assert.ok(await asked("infra/accounts/deploy-prod.sh --apply"));
  assert.ok(await asked("node tools/report.mjs"));
  assert.ok(await asked("sudo port install jq"));
});

const SDK = {
  sdk: {
    threads: {
      get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
      update: async () => ({}),
      list: async () => [],
      send: async () => ({}),
      timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
    },
    environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/repo" }) },
    projects: { list: async () => [] },
  } as never,
};
const DELETE = { ...GO, command: COMMAND, folder: "/repo", why: "Delete the key on the prod bucket?" };

test("a Go keeps the target the plugin read from the running setup in the command's folder, and nothing of what the read printed", async (t) => {
  const ran: string[] = [];
  const { harness } = await goHost(t, SDK, holds, unready, answering(`mysql://admin:hunter2@${GO.target.id}/shop\n`, 0, ran));
  await call(harness, "visor_go", { ...DELETE, checks: [{ claim: "Nothing reads the key.", proof: null }] }, { threadId: TASK });
  assert.deepEqual(ran, [`/repo: ${GO.target.read}`]);
  const card = ((await harness.callRpc("task_get", { threadId: TASK })) as Task).decisions[0];
  assert.equal(card?.whyNow, GO.whyNow);
  const { at, ...target } = card?.go?.target ?? { at: 0 };
  assert.deepEqual(target, GO.target);
  assert.ok(Date.now() - at < 60_000);
  assert.deepEqual(card?.go?.checks, [{ claim: "Nothing reads the key.", proof: null }]);
  assert.doesNotMatch(JSON.stringify(card), /hunter2/);
});

test("a Go with no target, or one the running setup does not show, is refused, and no refusal says what the read printed", async (t) => {
  const refusedOn = async (given: object, actRun = answering(GO.target.id)) => {
    const { harness } = await goHost(t, SDK, holds, unready, actRun);
    const text = await refusal(harness, "visor_go", { ...DELETE, ...given }, { threadId: TASK });
    assert.equal(((await harness.callRpc("task_get", { threadId: TASK })) as Task).decisions.length, 0);
    return text;
  };
  const elsewhere = await refusedOn({}, answering("mysql://admin:hunter2@prod-db/shop"));
  assert.match(elsewhere, /does not hold "demo-system" as a whole name: the command may reach another system/);
  // Another system whose name only extends the target's is not the target.
  for (const near of [`${GO.target.id}-prod`, `old.${GO.target.id}`, `${GO.target.id}.example.com`]) assert.match(await refusedOn({}, answering(near)), /as a whole name/, near);
  const failed = await refusedOn({}, answering(`${GO.target.id} hunter2`, 1));
  assert.match(failed, /target\.read failed with exit 1/);
  assert.doesNotMatch(elsewhere + failed, /hunter2/);
  const ran: string[] = [];
  assert.match(await refusedOn({ target: { ...GO.target, read: COMMAND } }, answering(GO.target.id, 0, ran)), /is no read: the real-system hook classes it/);
  assert.match(await refusedOn({ target: { ...GO.target, read: `echo ${GO.target.id}` } }, answering(GO.target.id, 0, ran)), /prints words you wrote yourself/);
  // The hook passes a script it cannot read through: a flag the script ignores would run the deploy.
  for (const read of ["./scripts/deploy.sh --print-target", "node scripts/backfill.mjs", "sudo cat /etc/hosts", "scripts/deploy", "cd /repo && npx tsx backfill.ts"]) {
    assert.match(await refusedOn({ target: { ...GO.target, read } }, answering(GO.target.id, 0, ran)), /nothing shows that it only reads/, read);
  }
  assert.deepEqual(ran, [], "a command that is no read never runs");
  // A script's file that the read only looks into is no script it runs.
  for (const read of ["grep host drizzle.config.ts", "grep DB ./.env", "node -p process.env.DB"]) {
    const { harness } = await goHost(t, SDK);
    await call(harness, "visor_go", { ...DELETE, target: { ...GO.target, read } }, { threadId: TASK });
  }
  const { harness } = await goHost(t, SDK);
  const { target: _target, ...untargeted } = DELETE;
  await assert.rejects(harness.callAgentTool("visor_go", untargeted, { threadId: TASK }), /target: Invalid input/);
});
