// The brainstorm that finds a task's intent from reactions: its rules in code (domains/intent/brainstorm.ts), then
// visor_brainstorm, the sheet's press and what each surface says of a round, in the real plugin on the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itemKey, Reaction, taskSchema, type Interview, type ShownRound, type Task } from "../model/index.js";
import { react, reactInThread, showRound, type Applied } from "../domains/intent/index.js";
import { roundNow, saidOf, waitingRound } from "../read/brainstorm.js";
import { chiefMay } from "../read/chief.js";
import { askedItem, didOf } from "../read/did.js";
import { sizingRefusal } from "../read/interview.js";
import { DRAW_ROUND, itemOf, moveOf, sentKeyOf, type ThreadState } from "../read/move.js";
import { partsOf } from "../read/parts.js";
import { RowMark, rowSaid } from "../read/row.js";
import { reopen } from "../read/takeback.js";
import plugin from "../server.js";
import { BRIEF, briefed, GROUNDING, workHost } from "./support/host.js";

const scene = (name: string, picture = "/tmp/scene.png") => ({ name, moment: `Tuesday, 16:40. ${name}.`, picture, possible: "Bread is bought while it is warm.", couldFail: "Two messages on a quiet day, and she mutes the shop." });
const ROUND: ShownRound = {
  title: "What could bring people back to the bakery?",
  why: null,
  scenes: [scene("The warm tray"), scene("Bread for a neighbour"), scene("The baker asks you")],
  ideas: [{ name: "The empty shelf", moment: "At 18:00 the shop shows what is left." }],
};
const ASK = "Show me what could bring people back to the bakery";
const WORDS = "The warm tray is how I buy bread. But never more than one message a day.";
const done = (applied: Applied): Interview => {
  assert.equal(applied.refusal, null);
  return applied.interview!;
};
const shownAt1 = () => done(showRound(null, ASK, ROUND, 1));
const reacted = () => done(react(shownAt1(), 1, [{ name: "The warm tray", reaction: Reaction.more }, { name: "The baker asks you", reaction: Reaction.not }, { name: "The empty shelf", reaction: Reaction.more }], WORDS, 2));
const withInterview = (interview: Interview): Task => taskSchema.parse({ kind: "change", interview, brief: { ...BRIEF, version: 1, revision: null, at: 1 }, grounding: { ...GROUNDING, at: 1 } });
const REST: ThreadState = { working: false, pending: false };

test("a round waits on the user until they react, and the same record then waits on Claude's next round", () => {
  assert.equal(waitingRound(shownAt1())?.number, 1);
  const after = reacted();
  assert.equal(waitingRound(after), null);
  assert.equal(saidOf(roundNow(after)!.round), `More of The warm tray. Not The baker asks you. Draw The empty shelf\n${WORDS}`);
  assert.deepEqual(roundNow(done(showRound(after, null, ROUND, 3)))?.number, 2);
});

test("a round shown again before the user reacted replaces the one that waited", () => {
  const again = done(showRound(shownAt1(), null, { ...ROUND, title: "Warm bread" }, 5));
  assert.deepEqual(again.brainstorm?.rounds.map((round) => round.title), ["Warm bread"]);
  // A reaction to the round they saw before does not land on the new one.
  assert.match(react(again, 1, [], WORDS, 6).refusal ?? "", /drew this round again/);
});

test("a reaction holds a press or words, on scenes the round shows, and an idea takes only Draw it", () => {
  assert.match(react(shownAt1(), 1, [], null, 2).refusal ?? "", /Press on a scene/);
  assert.match(react(shownAt1(), 1, [{ name: "The queue", reaction: Reaction.more }], null, 2).refusal ?? "", /no scene called The queue/);
  assert.match(react(shownAt1(), 1, [{ name: "The empty shelf", reaction: Reaction.not }], null, 2).refusal ?? "", /not drawn yet/);
  assert.match(react(reacted(), 1, [], "More", 3).refusal ?? "", /already/);
});

test("two scenes of a round never share a name, and the first round comes with the ask", () => {
  assert.match(showRound(null, ASK, { ...ROUND, ideas: [{ name: "the WARM tray", moment: "Again." }] }, 1).refusal ?? "", /called the WARM tray/);
  assert.match(showRound(null, null, ROUND, 1).refusal ?? "", /Give the ask first/);
});

test("words typed in the thread are the reaction, and words typed after one join it", () => {
  const typed = done(reactInThread(shownAt1(), WORDS, 2));
  assert.equal(waitingRound(typed), null);
  assert.equal(roundNow(done(reactInThread(typed, "And no advert.", 3)))?.round.words, `${WORDS}\nAnd no advert.`);
  assert.equal(roundNow(done(reactInThread(reacted(), "And no advert.", 3)))?.round.scenes[0]?.reaction, Reaction.more);
});

test("a round that waits is the user's to look at: it is never sent on, and never a stop, however often the session rests", () => {
  const task = withInterview(shownAt1());
  // The last send of the plugin was the one that had this very round drawn, or the older one that asked for the intent.
  for (const sent of [undefined, null, "Send Claude on to find the intent", `${DRAW_ROUND}\nround 1`]) {
    const move = moveOf(task, { ...REST, sent });
    assert.deepEqual([move.group, move.action, move.fact, move.tab], ["needs-you", null, undefined, "intent"]);
    assert.deepEqual([rowSaid({ task, move }).mark, rowSaid({ task, move }).say], [RowMark.you, "3 scenes to look at"]);
    assert.equal(itemOf(task, move)?.key, itemKey("round", 1));
    assert.deepEqual([partsOf(task, { ...REST, sent })[0]?.name, partsOf(task, { ...REST, sent })[0]?.mark, partsOf(task, { ...REST, sent })[0]?.say], ["Brainstorm", "you", "Round 1, 3 scenes"]);
  }
});

test("while the session works on what the user typed, the round leaves their list, and comes back if it rests with nothing recorded", () => {
  const task = withInterview(shownAt1());
  const working = moveOf(task, { ...REST, working: true });
  assert.deepEqual([working.group, rowSaid({ task, move: working }).say], ["working", "Reads what you said"]);
  assert.equal(moveOf(task, REST).group, "needs-you");
});

test("after a reaction Claude draws the next round, and is sent on once for each round", () => {
  const task = withInterview(reacted());
  const working = moveOf(task, { ...REST, working: true });
  assert.equal(rowSaid({ task, move: working }).say, "Draws round 2 from what you said");
  const rest = moveOf(task, REST);
  assert.deepEqual([rest.text, rest.action?.next], [DRAW_ROUND, "draw round 2"]);
  // Sent for round two, it is a stop on round two alone: round three is a new send.
  const second = done(react(done(showRound(reacted(), null, ROUND, 3)), 3, [], "Closer", 4));
  assert.equal(moveOf(withInterview(second), { ...REST, sent: sentKeyOf(rest) }).fact, undefined);
  assert.equal(partsOf(task, { ...REST, working: true })[0]?.say, "Claude draws round 2");
});

test("no task is sized, and no chief reacts, while a brainstorm runs, Automatic or not", () => {
  const task = withInterview(shownAt1());
  assert.match(sizingRefusal(task) ?? "", /brainstorm runs/);
  for (const automatic of [false, true]) assert.equal(chiefMay({ ...task, work: false }, moveOf(task, REST), automatic), null);
});

test("a reaction reads back in the user's words, and is theirs to take back until the next round is shown", () => {
  const waiting = withInterview(shownAt1());
  const item = askedItem(waiting, "react")!;
  assert.equal(didOf(waiting, item), null);
  const task = withInterview(reacted());
  assert.match(didOf(task, item)?.words?.text ?? "", /never more than one message a day/);
  const record = { kind: "intent" as const, item, by: "user" as const, choice: "" };
  const back = reopen(task, record).task;
  assert.equal(waitingRound(back?.interview)?.round.words, WORDS);
  assert.equal(reopen(withInterview(done(showRound(reacted(), null, ROUND, 3))), record).task, null);
});

// ── In the plugin ────────────────────────────────────────────────────────

const TASK = "thr_task";
async function host(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "brainstorm-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const picture = join(folder, "scene.png");
  writeFileSync(picture, "png");
  const sent: string[] = [];
  const rows: unknown[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async (given: { input: { text: string }[] }) => void sent.push(given.input[0]?.text ?? ""),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await plugin(bb);
  await briefed(harness, TASK);
  const call = async (given: Record<string, unknown>) => {
    const result = await harness.callAgentTool("visor_brainstorm", given, { threadId: TASK });
    return typeof result === "string" ? result : `refused: ${(result as { content: { text?: string }[] }).content.map((part) => part.text ?? "").join("")}`;
  };
  const press = (given: Record<string, unknown>) => harness.callRpc("brainstorm_react", { threadId: TASK, reactions: [], words: null, ...given } as never) as Promise<Task>;
  const read = () => harness.callRpc("task_get", { threadId: TASK } as never) as Promise<Task>;
  const userWrites = (text: string) => void rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text, createdAt: Date.now() });
  const round = { ...ROUND, scenes: ROUND.scenes.map((each) => ({ ...each, picture })) };
  return { call, press, read, sent, userWrites, round };
}

test("a round shown by the session reaches the page, and a press with words reaches the session", async (t) => {
  const { call, press, read, sent, round } = await host(t);
  assert.match(await call({ ask: ASK, round }), /Round 1 waits for the user/);
  const shownAt = waitingRound((await read()).interview)!.round.shownAt;
  await press({ round: shownAt, reactions: [{ name: "The warm tray", reaction: "more" }], words: WORDS });
  const heard = sent.at(-1) ?? "";
  assert.match(heard, /The user reacted to round 1/);
  assert.match(heard, /More of The warm tray/);
  assert.match(heard, /never more than one message a day/);
  assert.match(heard, /pressed nothing on Bread for a neighbour, The baker asks you: that rules nothing out/);
});

test("a scene whose picture is not on the machine is refused", async (t) => {
  const { call } = await host(t);
  assert.match(await call({ ask: ASK, round: ROUND }), /^refused: Not found, or empty.*scene\.png/);
});

test("a message in the thread counts as the reaction only in the user's own words, typed after the round", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, read, userWrites, round } = await host(t);
  userWrites("I like bread");
  t.mock.timers.tick(1000);
  await call({ ask: ASK, round });
  t.mock.timers.tick(1000);
  assert.match(await call({ reaction: { quote: "I like bread" } }), /^refused: That quote is not in what the user typed/);
  userWrites(WORDS);
  assert.match(await call({ reaction: { quote: WORDS } }), /Draw round 2 from what the user said/);
  assert.equal(roundNow((await read()).interview)?.round.words, WORDS);
});
