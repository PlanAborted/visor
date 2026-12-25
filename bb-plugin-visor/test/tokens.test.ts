// What each thread used: the real host entry reads transcripts written here, and the domain keeps one total per thread in
// the plugin's database.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createFakePluginHost, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import entry from "../host.js";
import { openDatabase } from "../kernel/index.js";
import { createTokens } from "../domains/tokens/index.js";
import { tokensSaid, useLine } from "../read/tokens.js";
import { taskSchema, type HostClient } from "../model/index.js";
import { tempDir } from "./support/repo.js";

const tokensOf = (entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ tokens: number | null }>>).tokensOf!;
const AT = Date.parse("2026-12-25T18:00:00.000Z");
const MINUTE = 60_000;
const line = (id: string, output: number, message: object = {}) =>
  `${JSON.stringify({ type: "assistant", message: { id, model: "claude-opus-5-6", content: [{ type: "text", text: "private words" }], usage: { input_tokens: 2, cache_creation_input_tokens: 30, cache_read_input_tokens: 400, output_tokens: output }, ...message } })}\n`;
/** What one reply of `line` counts beside its output. */
const BESIDE = 2 + 30 + 400;

/** Transcripts of its own for a test, under the folder Claude Code names by CLAUDE_CONFIG_DIR. */
function transcriptsIn(t: TestContext) {
  const root = tempDir(t, "tokens-");
  const before = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = root;
  t.after(() => (before === undefined ? delete process.env.CLAUDE_CONFIG_DIR : (process.env.CLAUDE_CONFIG_DIR = before)));
  const pathOf = (name: string) => join(root, "projects", name);
  return {
    write: (name: string, text: string) => {
      mkdirSync(dirname(pathOf(name)), { recursive: true });
      writeFileSync(pathOf(name), text);
    },
    add: (name: string, text: string) => appendFileSync(pathOf(name), text),
    remove: (name: string) => rmSync(pathOf(name)),
  };
}

/** The domain over the real host entry, with threads that name their sessions. `counts` holds the sessions of each count. */
function domainOf(t: TestContext, sessions: Record<string, string[]>, tasks: string[] = []) {
  t.mock.timers.enable({ apis: ["Date"], now: AT });
  const updated: Record<string, number> = {};
  const turns: Record<string, number> = {};
  const during: (() => void)[] = [];
  const counts: string[][] = [];
  const { bb, harness } = createFakePluginHost({
    pluginId: "visor",
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => {
          if (!sessions[threadId]) throw new Error("no such thread");
          return { id: threadId, updatedAt: updated[threadId] ?? AT - MINUTE };
        },
        // Newest first, a page at a time, as bb gives them.
        events: {
          list: async ({ threadId, limit, types, beforeSeq = Infinity }: { threadId: string; limit: number; types: string[]; beforeSeq?: number }) =>
            types.includes("turn/started") ? (threadId in turns ? [{ createdAt: turns[threadId] }] : []) : sessions[threadId]!.map((providerThreadId, index) => ({ seq: index + 1, type: "thread/identity", data: { providerThreadId } }))
              .reverse()
              .filter((event) => event.seq < beforeSeq)
              .slice(0, limit),
        },
      },
    } as never,
  });
  t.after(() => harness.dispose());
  const host = {
    call: (_: string, input: { sessions: string[] }) => {
      counts.push(input.sessions);
      during.shift()?.();
      return tokensOf(input);
    },
  } as unknown as HostClient;
  const readTask = async (threadId: string) => (tasks.includes(threadId) ? taskSchema.parse({}) : null);
  const tokens = createTokens(bb, { host, localHostId: async () => "host_here", readTask });
  /** The thread changes, a minute after all that came before. */
  const change = (threadId: string) => {
    t.mock.timers.tick(MINUTE);
    updated[threadId] = Date.now();
    t.mock.timers.tick(MINUTE);
  };
  return {
    counts,
    harness,
    /** What happens while the next count reads. */
    during,
    useOf: async (threadId: string) => (await tokens.usesOf([threadId]))[threadId],
    change,
    /** The thread takes a turn, which changes it. */
    work: (threadId: string) => {
      change(threadId);
      turns[threadId] = updated[threadId]!;
    },
  };
}

test("a thread's tokens are its sessions' and their subagents', in any folder, each reply counted once at its last count", async (t) => {
  const files = transcriptsIn(t);
  files.write("-a-repo/one.jsonl", line("a", 1) + line("a", 5) + line("a", 2) + `${JSON.stringify({ type: "user", message: { content: '"assistant"' } })}\n` + line("own", 9, { model: "<synthetic>" }));
  files.write("-a-repo/one/subagents/agent-x.jsonl", line("b", 7));
  // A session copied from the first holds its replies again, here as they first stood.
  files.write("-another/two.jsonl", line("a", 1) + line("c", 3));
  files.write("-a-repo/outside.jsonl", line("d", 4));
  const { useOf } = domainOf(t, { thr_a: ["one", "two", "one"] });
  assert.equal(await useOf("thr_a"), 3 * BESIDE + 5 + 7 + 3);
});

test("a thread with a session that has no transcript, or with none that can be read, is not known, and never 0", async (t) => {
  const files = transcriptsIn(t);
  files.write("-a-repo/one.jsonl", line("a", 5));
  files.write("-a-repo/empty.jsonl", `${JSON.stringify({ type: "user" })}\n`);
  const { useOf } = domainOf(t, { thr_part: ["one", "gone"], thr_none: [], thr_empty: ["empty"] });
  assert.deepEqual([await useOf("thr_part"), await useOf("thr_none"), await useOf("thr_empty"), await useOf("thr_unknown")], [null, null, null, null]);
});

test("a machine where Claude Code never ran knows of no tokens", async (t) => {
  transcriptsIn(t);
  assert.deepEqual(await tokensOf({ sessions: ["one"] }), { tokens: null });
});

test("a thread of more sessions than a page of events is read whole", async (t) => {
  const files = transcriptsIn(t);
  const sessions = Array.from({ length: 150 }, (_, index) => `s${index}`);
  for (const session of sessions) files.write(`-a-repo/${session}.jsonl`, line(session, 1));
  const { useOf } = domainOf(t, { thr_a: sessions });
  assert.equal(await useOf("thr_a"), 150 * (BESIDE + 1));
});

test("a thread is counted once, and again only after it changed", async (t) => {
  const files = transcriptsIn(t);
  files.write("-a-repo/one.jsonl", line("a", 5));
  const { useOf, change, counts } = domainOf(t, { thr_a: ["one"] });
  await useOf("thr_a");
  files.add("-a-repo/one.jsonl", line("b", 6));
  assert.equal(await useOf("thr_a"), BESIDE + 5);
  assert.equal(counts.length, 1);
  change("thr_a");
  assert.equal(await useOf("thr_a"), 2 * BESIDE + 11);
});

test("a thread that changes while it is counted is counted again", async (t) => {
  const files = transcriptsIn(t);
  files.write("-a-repo/one.jsonl", line("a", 5));
  const { useOf, change, counts, during } = domainOf(t, { thr_a: ["one"] });
  during.push(() => change("thr_a"));
  await useOf("thr_a");
  await useOf("thr_a");
  assert.equal(counts.length, 2);
});

test("a count stays once its transcript is deleted, until the thread works again", async (t) => {
  const files = transcriptsIn(t);
  files.write("-a-repo/one.jsonl", line("a", 5));
  const { useOf, change, work } = domainOf(t, { thr_a: ["one"] });
  await useOf("thr_a");
  files.remove("-a-repo/one.jsonl");
  change("thr_a");
  assert.equal(await useOf("thr_a"), BESIDE + 5);
  work("thr_a");
  assert.equal(await useOf("thr_a"), null);
});

test("a count that finds less than the one before, as a subagent's transcript is gone, leaves it until the thread works again", async (t) => {
  const files = transcriptsIn(t);
  files.write("-a-repo/one.jsonl", line("a", 5));
  files.write("-a-repo/one/subagents/agent-x.jsonl", line("b", 7));
  const { useOf, change, work } = domainOf(t, { thr_a: ["one"] });
  await useOf("thr_a");
  files.remove("-a-repo/one/subagents/agent-x.jsonl");
  change("thr_a");
  assert.equal(await useOf("thr_a"), 2 * BESIDE + 12);
  files.add("-a-repo/one.jsonl", line("c", 1));
  work("thr_a");
  // Its reply is short of the one that is gone.
  assert.equal(await useOf("thr_a"), null);
});

test("a count that fails is not known, never the total from before, and the next one makes it good", async (t) => {
  const files = transcriptsIn(t);
  files.write("-a-repo/one.jsonl", line("a", 5));
  const { useOf, work } = domainOf(t, { thr_a: ["one"] });
  await useOf("thr_a");
  files.add("-a-repo/one.jsonl", "{\"assistant\"\n");
  work("thr_a");
  assert.equal(await useOf("thr_a"), null);
  files.write("-a-repo/one.jsonl", line("a", 5) + line("b", 6));
  assert.equal(await useOf("thr_a"), 2 * BESIDE + 11);
});

test("the totals of past tasks come over from the stored replies, and the old tables go", (t) => {
  const { bb, harness } = createFakePluginHost({ pluginId: "visor", sdk: {} as never });
  t.after(() => harness.dispose());
  const db = bb.storage.database();
  let statements: readonly string[] = [];
  openDatabase({ storage: { database: () => db, migrate: (_: unknown, all: readonly string[]) => void (statements = all) } } as never);
  bb.storage.migrate(db, statements.slice(0, statements.findIndex((each) => each.startsWith("CREATE TABLE thread_tokens"))));
  const reply = db.prepare("INSERT INTO token_replies (id, session, at, model, input, write_5m, write_1h, cached_read, output) VALUES (?, ?, ?, 'm', ?, ?, ?, ?, ?)");
  reply.run("a", "one", 10, 1, 20, 300, 4_000, 50_000);
  reply.run("b", "two", 30, 2, 0, 0, 0, 0);
  reply.run("c", "outside", 20, 7, 0, 0, 0, 0);
  reply.run("d", "never searched", 20, 7, 0, 0, 0, 0);
  const session = db.prepare("INSERT INTO token_sessions (session, thread_id, searched_to) VALUES (?, ?, 0)");
  for (const [name, threadId] of [["one", "thr_a"], ["two", "thr_a"], ["outside", null]]) session.run(name, threadId);
  openDatabase(bb);
  assert.deepEqual(db.prepare("SELECT * FROM thread_tokens").all(), [{ thread_id: "thr_a", tokens: 54_323, counted_at: 30 }]);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'token_%' OR name LIKE 'limit_%'").all(), []);
});

test("a task is counted as it closes, a thread with no task is not, and nothing counts on a schedule", async (t) => {
  const files = transcriptsIn(t);
  files.write("-a-repo/one.jsonl", line("a", 5));
  files.write("-a-repo/two.jsonl", line("b", 5));
  const { counts, harness } = domainOf(t, { thr_task: ["one"], thr_talk: ["two"] }, ["thr_task"]);
  for (const id of ["thr_talk", "thr_task"]) await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id }) } as never);
  while (counts.length === 0) await new Promise((done) => setImmediate(done));
  assert.deepEqual(counts, [["one"]]);
  await assert.rejects(async () => harness.runSchedule("tokens"));
});

test("a line still being written waits, and a broken whole line names its file", async (t) => {
  const files = transcriptsIn(t);
  const half = line("b", 2);
  files.write("-a-repo/one.jsonl", line("a", 1) + half.slice(0, 40));
  assert.deepEqual(await tokensOf({ sessions: ["one"] }), { tokens: BESIDE + 1 });
  files.add("-a-repo/one.jsonl", "\n");
  await assert.rejects(tokensOf({ sessions: ["one"] }), /one\.jsonl cannot be read/);
  // A reply in a shape not known is no reply to leave out.
  files.write("-a-repo/one.jsonl", line("a", 1) + line("b", 2, { usage: undefined }));
  await assert.rejects(tokensOf({ sessions: ["one"] }), /one\.jsonl cannot be read/);
});

test("the line of a done task says its tokens, and what is not known", () => {
  assert.equal(useLine([18_000_000]), "18 million tokens.");
  assert.equal(useLine([null]), "The tokens it used could not be read.");
  assert.equal(useLine([18_000_000, 18_000_000]), "All 2 sessions: 36 million tokens.");
  assert.equal(useLine([18_000_000, null]), "1 of its 2 sessions, as the rest could not be read: 18 million tokens.");
});

test("how many tokens reads as a person says it", () => {
  assert.deepEqual([900, 850_000, 999_700, 1_200_000_000].map(tokensSaid), ["900 tokens", "850 thousand tokens", "1 million tokens", "1,200 million tokens"]);
});
