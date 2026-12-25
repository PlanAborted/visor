// What each thread used: the real host entry reads transcripts written here, and the domain keeps them in the
// plugin's database and finds each session's thread.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import entry from "../host.js";
import { createTokens } from "../domains/tokens/index.js";
import type { HostClient } from "../model/index.js";
import { tempDir } from "./support/repo.js";

const repliesSince = (entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ replies: { id: string }[]; files: Record<string, number>; more: boolean }>>).repliesSince!;
const AT = "2026-12-25T18:00:00.000Z";
const line = (id: string, output: number, over: object = {}, usage: object = {}) =>
  `${JSON.stringify({ type: "assistant", timestamp: AT, message: { id, model: "claude-opus-5-6", content: [{ type: "text", text: "private words" }], usage: { input_tokens: 2, cache_creation_input_tokens: 30, cache_creation: { ephemeral_5m_input_tokens: 10, ephemeral_1h_input_tokens: 20 }, cache_read_input_tokens: 400, output_tokens: output, ...usage }, ...over } })}\n`;

/** Transcripts of its own for a test, under the folder Claude Code names by CLAUDE_CONFIG_DIR. */
function transcriptsIn(t: TestContext) {
  const root = tempDir(t, "tokens-");
  const before = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = root;
  t.after(() => (before === undefined ? delete process.env.CLAUDE_CONFIG_DIR : (process.env.CLAUDE_CONFIG_DIR = before)));
  const pathOf = (name: string) => join(root, "projects", "-a-repo", name);
  return {
    pathOf,
    write: (name: string, text: string) => {
      mkdirSync(dirname(pathOf(name)), { recursive: true });
      writeFileSync(pathOf(name), text);
    },
    add: (name: string, text: string) => appendFileSync(pathOf(name), text),
  };
}

/** The domain over the real host entry, with threads that name their sessions. */
function tokensOf(t: TestContext, sessions: Record<string, string[]>) {
  const { bb, harness } = createFakePluginHost({
    pluginId: "visor",
    sdk: {
      threads: {
        list: async ({ archived, offset }: { archived: boolean; offset: number }) => (archived || offset > 0 ? [] : Object.keys(sessions).map((id) => ({ id, updatedAt: Date.parse(AT) }))),
        events: { list: async ({ threadId }: { threadId: string }) => sessions[threadId]!.map((providerThreadId) => ({ type: "thread/identity", data: { providerThreadId } })) },
      },
    } as never,
  });
  t.after(() => harness.dispose());
  const host = { call: (_: string, input: unknown) => repliesSince(input) } as unknown as HostClient;
  return createTokens(bb, { host, localHostId: async () => "host_here" });
}
const outputs = (replies: { id: string; output: number }[]) => Object.fromEntries(replies.map((reply) => [reply.id, reply.output]));

test("a thread's replies are its sessions' and their subagents', each counted once at its last count", async (t) => {
  const files = transcriptsIn(t);
  files.write("one.jsonl", line("a", 1) + line("a", 5) + `${JSON.stringify({ type: "user", message: { content: '"assistant"' } })}\n` + line("own", 9, { model: "<synthetic>" }));
  files.write("one/subagents/agent-x.jsonl", line("b", 7));
  files.write("two.jsonl", line("c", 3));
  files.write("outside.jsonl", line("d", 4));
  const tokens = tokensOf(t, { thr_a: ["one", "two"], thr_b: ["three"] });
  await tokens.look();
  assert.deepEqual(outputs(tokens.repliesOf("thr_a")), { a: 5, b: 7, c: 3 });
  assert.deepEqual(tokens.repliesOf("thr_b"), []);
  const [first] = tokens.repliesOf("thr_a").filter((reply) => reply.id === "a");
  assert.deepEqual(first, { id: "a", session: "one", at: Date.parse(AT), model: "claude-opus-5-6", input: 2, write5m: 10, write1h: 20, cachedRead: 400, output: 5 });
});

test("a copied session's replies count for the session they came from", async (t) => {
  const files = transcriptsIn(t);
  files.write("z-first.jsonl", line("a", 5));
  await new Promise((done) => setTimeout(done, 20));
  files.write("a-copy.jsonl", line("a", 5) + line("b", 6));
  const tokens = tokensOf(t, { thr_first: ["z-first"], thr_copy: ["a-copy"] });
  await tokens.look();
  assert.deepEqual([outputs(tokens.repliesOf("thr_first")), outputs(tokens.repliesOf("thr_copy"))], [{ a: 5 }, { b: 6 }]);
});

test("a second look reads only what was added, and waits for a line's end", async (t) => {
  const files = transcriptsIn(t);
  files.write("one.jsonl", line("a", 1));
  const first = await repliesSince({ files: {} });
  const half = line("b", 2);
  files.add("one.jsonl", half.slice(0, 40));
  const cut = await repliesSince({ files: first.files });
  assert.deepEqual([cut.replies, cut.files], [[], {}]);
  files.add("one.jsonl", half.slice(40));
  const second = await repliesSince({ files: first.files });
  assert.deepEqual(second.replies.map((reply) => reply.id), ["b"]);
  assert.deepEqual((await repliesSince({ files: second.files })).replies, []);
  // Written again from its start, and shorter: what was read of it says nothing any more.
  files.write("one.jsonl", line("c", 3).slice(0));
  assert.deepEqual((await repliesSince({ files: { [files.pathOf("one.jsonl")]: 10_000 } })).replies.map((reply) => reply.id), ["c"]);
});

test("no word of a session leaves the transcripts", async (t) => {
  const files = transcriptsIn(t);
  files.write("one.jsonl", line("a", 1));
  assert.doesNotMatch(JSON.stringify(await repliesSince({ files: {} })), /private words/);
});

test("a machine where Claude Code never ran holds no replies", async (t) => {
  transcriptsIn(t);
  assert.deepEqual(await repliesSince({ files: {} }), { replies: [], files: {}, more: false });
});
