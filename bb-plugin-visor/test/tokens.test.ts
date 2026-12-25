// What each thread used: the real host entry reads transcripts written here, and the domain keeps them in the
// plugin's database and finds each session's thread.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import entry from "../host.js";
import { createTokens } from "../domains/tokens/index.js";
import { WEEK_MS } from "../read/timeline.js";
import { farOutSaid, FIVE_HOUR_MS, pointWorth, useBrief, movedBetween, tokensSaid, useLine, useOf, worthOf } from "../read/tokens.js";
import type { HostClient, LimitReading, Usage } from "../model/index.js";
// Real readings of the limits, one a minute or so. All their times are moved by one constant, so they name no real day: the
// gaps between them and the resets on the ten minutes are as they were.
import replay from "./fixtures/limit-readings.json" with { type: "json" };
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
function tokensOf(t: TestContext, sessions: Record<string, string[]>, { usage = async () => ({ accounts: [], failed: [] }), thread = {}, reads = () => undefined }: { usage?: () => Promise<Usage>; thread?: object; reads?: (threadId: string) => void } = {}) {
  const { bb, harness } = createFakePluginHost({
    pluginId: "visor",
    sdk: {
      threads: {
        list: async ({ archived, offset }: { archived: boolean; offset: number }) => (archived || offset > 0 ? [] : Object.keys(sessions).map((id) => ({ id, status: "idle", updatedAt: Date.parse(AT), ...thread }))),
        // Newest first, a page at a time, as bb gives them.
        events: {
          list: async ({ threadId, limit, beforeSeq = Infinity }: { threadId: string; limit: number; beforeSeq?: number }) => {
            reads(threadId);
            const events = sessions[threadId]!.map((providerThreadId, index) => ({ seq: index + 1, type: "thread/identity", data: { providerThreadId } }));
            return events.reverse().filter((event) => event.seq < beforeSeq).slice(0, limit);
          },
        },
      },
    } as never,
  });
  t.after(() => harness.dispose());
  const host = { call: (_: string, input: unknown) => repliesSince(input) } as unknown as HostClient;
  return createTokens(bb, { host, localHostId: async () => "host_here", usage });
}
/** What one reply of `line` counts beside its output. */
const BESIDE = 2 + 30 + 400;

test("a thread's replies are its sessions' and their subagents', each counted once at its last count", async (t) => {
  const files = transcriptsIn(t);
  files.write("one.jsonl", line("a", 1) + line("a", 5) + `${JSON.stringify({ type: "user", message: { content: '"assistant"' } })}\n` + line("own", 9, { model: "<synthetic>" }));
  files.write("one/subagents/agent-x.jsonl", line("b", 7));
  files.write("two.jsonl", line("c", 3));
  files.write("outside.jsonl", line("d", 4));
  const tokens = tokensOf(t, { thr_a: ["one", "two"], thr_b: ["three"] });
  await tokens.look();
  const { thr_a, thr_b } = tokens.usesOf(["thr_a", "thr_b"]);
  assert.equal(thr_a!.tokens, 3 * BESIDE + 5 + 7 + 3);
  // Its session has no transcript: its use is not known, and never 0.
  assert.equal(thr_b, null);
});

test("a session in its first turn is found, though its thread last changed before it replied", async (t) => {
  const files = transcriptsIn(t);
  files.write("one.jsonl", line("a", 5));
  const tokens = tokensOf(t, { thr_a: ["one"] }, { thread: { status: "active", updatedAt: Date.parse(AT) - 60_000 } });
  await tokens.look();
  assert.equal(tokens.usesOf(["thr_a"]).thr_a!.tokens, BESIDE + 5);
});

test("a search for a session's thread that failed is made again, and one that found none waits for the session's next reply", async (t) => {
  const files = transcriptsIn(t);
  files.write("one.jsonl", line("a", 5));
  files.write("outside.jsonl", line("b", 5));
  let fails = true;
  const asked: string[] = [];
  const tokens = tokensOf(t, { thr_a: ["one"] }, {
    reads: (threadId) => {
      asked.push(threadId);
      if (fails) throw new Error("bb is busy");
    },
  });
  await assert.rejects(tokens.look(), /bb is busy/);
  fails = false;
  await tokens.look();
  assert.equal(tokens.usesOf(["thr_a"]).thr_a!.tokens, BESIDE + 5);
  await tokens.look();
  assert.equal(asked.length, 2);
  files.add("outside.jsonl", line("c", 5, { timestamp: "2026-12-25T18:05:00.000Z" }));
  await tokens.look();
  assert.equal(asked.length, 2, "thr_a changed before that reply and is at rest");
  assert.equal(tokens.weekSplit(() => true, null)?.outsideBb, 67);
});

test("a thread of more sessions than a page of events is read whole", async (t) => {
  const files = transcriptsIn(t);
  files.write("s0.jsonl", line("a", 5));
  const tokens = tokensOf(t, { thr_a: Array.from({ length: 150 }, (_, index) => `s${index}`) });
  await tokens.look();
  assert.equal(tokens.usesOf(["thr_a"]).thr_a!.tokens, BESIDE + 5);
});

test("a reply counted in one look takes its last count from a later one", async (t) => {
  const files = transcriptsIn(t);
  files.write("one.jsonl", line("a", 1));
  const tokens = tokensOf(t, { thr_a: ["one"] });
  await tokens.look();
  files.add("one.jsonl", line("a", 9));
  await tokens.look();
  assert.equal(tokens.usesOf(["thr_a"]).thr_a!.tokens, BESIDE + 9);
});

test("a transcript over what one call reads says there is more, and comes whole", async (t) => {
  const files = transcriptsIn(t);
  const filler = "x".repeat(1_000_000);
  files.write("one.jsonl", Array.from({ length: 40 }, (_, index) => line(`r${index}`, 1, { filler })).join(""));
  const first = await repliesSince({ files: {} });
  assert.equal(first.more, true);
  const second = await repliesSince({ files: first.files });
  assert.deepEqual([second.more, first.replies.length + second.replies.length], [false, 40]);
});

test("a transcript with no split of what the cache wrote counts it as written for 5 minutes, and a broken line names its file", async (t) => {
  const files = transcriptsIn(t);
  files.write("one.jsonl", line("a", 1, {}, { cache_creation: null }));
  const [reply] = (await repliesSince({ files: {} })).replies as unknown as { write5m: number; write1h: number }[];
  assert.deepEqual([reply!.write5m, reply!.write1h], [30, 0]);
  files.add("one.jsonl", '{"type":"assistant"\n');
  await assert.rejects(repliesSince({ files: {} }), /one\.jsonl is not JSON/);
});

test("a copied session's replies count for the session they came from", async (t) => {
  const files = transcriptsIn(t);
  files.write("z-first.jsonl", line("a", 5));
  await new Promise((done) => setTimeout(done, 20));
  files.write("a-copy.jsonl", line("a", 5) + line("b", 6));
  const tokens = tokensOf(t, { thr_first: ["z-first"], thr_copy: ["a-copy"] });
  await tokens.look();
  const { thr_first, thr_copy } = tokens.usesOf(["thr_first", "thr_copy"]);
  assert.deepEqual([thr_first!.tokens, thr_copy!.tokens], [BESIDE + 5, BESIDE + 6]);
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

const counted = (model: string, over: object = {}) => ({ model, input: 0, write5m: 0, write1h: 0, cachedRead: 0, output: 0, ...over });
const M = 1_000_000;

test("tokens weigh their list price, and a model with no price has none", () => {
  assert.equal(worthOf(counted("claude-opus-5-6", { input: M, write5m: M, write1h: M, cachedRead: M, output: M })), 4 + 5 + 8 + 0.2 + 20);
  assert.equal(worthOf(counted("claude-fable-5-2", { cachedRead: M })), 0.2);
  assert.equal(worthOf(counted("claude-opus-5-5-20261001", { input: M })), 4);
  assert.equal(worthOf(counted("claude-new-7", { input: M })), null);
});

test("a use with a part it cannot weigh gives its tokens and no share", () => {
  const worths = { fiveHour: 2, week: 20 };
  const opus = counted("claude-opus-5-6", { output: M });
  assert.deepEqual(useOf([opus], [], worths), { tokens: M, fiveHour: 10, week: 1, lately: 0 });
  assert.deepEqual(useOf([opus, counted("claude-new-7", { output: 1 })], [opus], worths), { tokens: M + 1, fiveHour: null, week: null, lately: 10 });
  assert.deepEqual(useOf([opus], [opus], { fiveHour: null, week: 20 }), { tokens: M, fiveHour: null, week: 1, lately: null });
});

/** Readings a minute apart, each the used percent of the five-hour windows that reset at these hours. */
const HOUR = 3_600_000;
const readingsOf = (...each: Record<number, number>[]): LimitReading[] =>
  each.map((windows, index) => ({ at: 10 * HOUR + index * 60_000, windows: Object.entries(windows).map(([hour, usedPercent]) => ({ lengthMs: FIVE_HOUR_MS, resetsAt: Number(hour) * HOUR, accounts: 1, usedPercent })) }));
const worthEach = (readings: LimitReading[], used: number) => pointWorth(readings, FIVE_HOUR_MS, () => used);

test("a point is worth what was used over the points all accounts moved", () => {
  assert.equal(worthEach(readingsOf({ 12: 10, 13: 40 }, { 12: 24, 13: 40 }, { 12: 24, 13: 46 }), 30), 3);
  // Too few points say nothing yet.
  assert.equal(worthEach(readingsOf({ 12: 10 }, { 12: 29 }), 30), null);
  // A percentage that falls back a point is taken off again.
  assert.equal(worthEach(readingsOf({ 12: 10 }, { 12: 30 }, { 12: 29 }, { 12: 30 }), 20), 3);
});

test("a move not seen whole is left out, with what was used in it", () => {
  // The window reset in between.
  assert.equal(worthEach(readingsOf({ 12: 90 }, { 16: 2 }, { 16: 22 }), 40), 2);
  // An account was not read for a while.
  assert.equal(worthEach(readingsOf({ 12: 10, 13: 40 }, { 12: 11 }, { 12: 17, 13: 80 }, { 12: 37, 13: 80 }), 40), 2);
  // A window that opened after the last reading moved from 0.
  const [before] = readingsOf({ 12: 10 });
  const [after] = readingsOf({ 12: 10, 15.5: 20 });
  assert.equal(worthEach([before!, { ...after!, at: 11 * HOUR }], 40), 2);
});

test("a move in which a model with no price ran teaches nothing", () => {
  const readings = readingsOf({ 12: 10 }, { 12: 40 }, { 12: 70 });
  assert.equal(pointWorth(readings, FIVE_HOUR_MS, (from) => (from === readings[0]!.at ? null : 60)), 2);
});

test("on real readings, a use of five points or more is estimated 9% off on average, and 37% at worst", () => {
  const steps = replay.slice(1).flatMap((after, index) => {
    const moved = movedBetween(replay[index]!, after, FIVE_HOUR_MS);
    return moved === null ? [] : [{ moved, used: after.used }];
  });
  const day = steps.reduce((sum, step) => sum + step.used, 0) / steps.reduce((sum, step) => sum + step.moved, 0);
  const errors = steps.flatMap((_, start) => {
    let [moved, used] = [0, 0];
    for (const step of steps.slice(start)) {
      [moved, used] = [moved + step.moved, used + step.used];
      if (moved >= 5) return [Math.abs(used / day / moved - 1)];
    }
    return [];
  });
  const mean = errors.reduce((sum, error) => sum + error, 0) / errors.length;
  assert.deepEqual([errors.length > 50, mean.toFixed(2), Math.max(...errors).toFixed(2)], [true, "0.09", "0.37"]);
});

test("on real readings, over two windows and a reset, a point's worth learned from any time on is close to the day's", () => {
  const usedBetween = (from: number, to: number) => replay.filter((each) => each.at > from && each.at <= to).reduce((sum, each) => sum + each.used, 0);
  const day = pointWorth(replay, FIVE_HOUR_MS, usedBetween)!;
  assert.ok(day > 2.2 && day < 2.6, `${day} dollars a point`);
  const errors = replay.flatMap((_, start) => {
    for (let end = start + 2; end <= replay.length; end += 1) {
      const learned = pointWorth(replay.slice(start, end), FIVE_HOUR_MS, usedBetween);
      if (learned !== null) return [Math.abs(learned / day - 1)];
    }
    return [];
  });
  assert.ok(errors.length > 30 && Math.max(...errors) < 0.15, errors.map((error) => error.toFixed(2)).join(" "));
  // The week moved 6 points in that time, too few to say.
  assert.equal(pointWorth(replay, WEEK_MS, usedBetween), null);
});

test("a look keeps the limits beside the tokens, by window and never by account, and gives each thread its share", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(AT) - 60_000 });
  const files = transcriptsIn(t);
  let usedPercent = 10;
  const usage = async () => ({ failed: [], accounts: [{ id: "secret-id", provider: "claude-code", name: "me@example.test", windows: [{ label: "Five-hour limit", usedPercent, resetsAt: Date.parse(AT) + HOUR, lengthMs: FIVE_HOUR_MS, model: null }] }] }) as unknown as Usage;
  const tokens = tokensOf(t, { thr_a: ["one"], thr_b: ["two"] }, { usage });
  await tokens.look();
  files.write("one.jsonl", line("a", 3 * M));
  files.write("two.jsonl", line("b", M));
  usedPercent = 50;
  t.mock.timers.setTime(Date.parse(AT) + 60_000);
  await tokens.look();
  const { thr_a, thr_b } = tokens.usesOf(["thr_a", "thr_b"]);
  assert.deepEqual([Math.round(thr_a!.fiveHour!), Math.round(thr_a!.lately!), Math.round(thr_b!.fiveHour!), thr_a!.week], [30, 30, 10, null]);
  // Half an hour on, none of it is lately any more.
  t.mock.timers.setTime(Date.parse(AT) + HOUR);
  assert.equal(tokens.usesOf(["thr_a"]).thr_a!.lately, 0);
});

const use = (over: object = {}) => ({ tokens: 18 * M, fiveHour: 3.4, week: 0.3, lately: 1, ...over });

test("the limits of two accounts that reset together count the points of both", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(AT) - 60_000 });
  const files = transcriptsIn(t);
  let used = [10, 30];
  const usage = async () => ({ failed: [], accounts: used.map((usedPercent, index) => ({ provider: "claude-code", windows: [{ label: "", usedPercent, resetsAt: Date.parse(AT) + HOUR + index, lengthMs: FIVE_HOUR_MS, model: null }] })) }) as unknown as Usage;
  const tokens = tokensOf(t, { thr_a: ["one"] }, { usage });
  await tokens.look();
  files.write("one.jsonl", line("a", M));
  used = [30, 50];
  t.mock.timers.setTime(Date.parse(AT) + 60_000);
  await tokens.look();
  assert.equal(Math.round(tokens.usesOf(["thr_a"]).thr_a!.fiveHour!), 40);
});

test("a window two accounts share teaches nothing in the move where one of them is no longer read", () => {
  const shared = (accounts: number, usedPercent: number, minute: number) => ({ at: 10 * HOUR + minute * 60_000, windows: [{ lengthMs: FIVE_HOUR_MS, resetsAt: 12 * HOUR, accounts, usedPercent }] });
  assert.equal(worthEach([shared(2, 40, 0), shared(1, 10, 1), shared(1, 40, 2)], 60), 2);
});

test("the line of a done task says its tokens and its share, and what is not known", () => {
  assert.equal(useLine([use()]), "18 million tokens, about 3% of a 5 hour limit and under 1% of a weekly one.");
  assert.equal(useLine([use({ week: null })]), "18 million tokens, about 3% of a 5 hour limit.");
  assert.equal(useLine([use({ tokens: 850_000, fiveHour: null, week: null })]), "850 thousand tokens. Their share of the limits is not known yet.");
  assert.equal(useLine([null]), "The tokens it used could not be read.");
  assert.equal(useLine([use(), use()]), "All 2 sessions: 36 million tokens, about 7% of a 5 hour limit and under 1% of a weekly one.");
  assert.equal(useLine([use(), null]), "1 of its 2 sessions, as the rest could not be read: 18 million tokens, about 3% of a 5 hour limit and under 1% of a weekly one.");
});

test("only a session that used 15% of a five-hour limit in half an hour stands out", () => {
  assert.equal(farOutSaid(use({ lately: 14.9 })), null);
  assert.equal(farOutSaid(use({ lately: null })), null);
  assert.equal(farOutSaid(use({ lately: 20.7 })), "Used about 21% of a 5 hour limit in half an hour");
});

test("the chief reads a use short, and a part of a swarm that stands out", () => {
  assert.deepEqual(useBrief([use(), use({ lately: 16 })]), { tokens: "36 million tokens", of5HourLimit: "about 7%", ofWeeklyLimit: "under 1%", off: "Used about 16% of a 5 hour limit in half an hour" });
  assert.deepEqual(useBrief([use({ week: null })]), { tokens: "18 million tokens", of5HourLimit: "about 3%", ofWeeklyLimit: null, off: null });
  assert.equal((useBrief([use(), null]) as { sessionsNotRead: number }).sessionsNotRead, 1);
  assert.equal(useBrief([null]), "not known");
});

test("the week's use is told apart: the tasks, the chief, bb's other threads, and Claude outside bb", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(AT) + 60_000 });
  const files = transcriptsIn(t);
  for (const [name, millions] of [["one", 5], ["chief", 2], ["loose", 1], ["outside", 2]] as const) files.write(`${name}.jsonl`, line(name, millions * M));
  const tokens = tokensOf(t, { thr_a: ["one"], thr_chief: ["chief"], thr_loose: ["loose"] });
  await tokens.look();
  assert.deepEqual(tokens.weekSplit((threadId) => threadId === "thr_a", "thr_chief"), { tasks: 50, chief: 20, otherThreads: 10, outsideBb: 20 });
  files.write("new.jsonl", line("n", 1).replace("claude-opus-5-6", "claude-new-7"));
  await tokens.look();
  assert.equal(tokens.weekSplit(() => true, "thr_chief"), null);
});

test("how many tokens reads as a person says it", () => {
  assert.deepEqual([900, 850_000, 999_700, 1_200_000_000].map(tokensSaid), ["900 tokens", "850 thousand tokens", "1 million tokens", "1,200 million tokens"]);
});
