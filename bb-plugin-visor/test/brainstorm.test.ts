// The brainstorm that finds a task's intent from reactions: its rules in code (domains/intent/brainstorm.ts), then
// visor_brainstorm, the sheet's press and what each surface says of a round, in the real plugin on the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DraftState, type IntentDraft, itemKey, Reaction, taskSchema, type Interview, type ShownRound, type Task } from "../model/index.js";
import { agreeDraft, applyIntent, endBrainstorm, react, reactInThread, showRound, type Applied } from "../domains/intent/index.js";
import { againSaid, brainstormRuns, brainstorms, draftsApart, draftSource, roundNow, saidOf, standsOf, stoodUnder, waitingRound } from "../read/brainstorm.js";
import { switched } from "../domains/tasks/switch.js";
import { AGREE_MOVE } from "../read/asks.js";
import { chiefMay } from "../read/chief.js";
import { askedItem, didOf } from "../read/did.js";
import { doneLines, sizingRefusal } from "../read/interview.js";
import { DRAW_ROUND, itemOf, moveOf, sentKeyOf, type ThreadState } from "../read/move.js";
import { partsOf } from "../read/parts.js";
import { RowMark, rowSaid } from "../read/row.js";
import { reopen } from "../read/takeback.js";
import plugin from "../server.js";
import { SIZE, writePicture } from "./support/picture.js";
import { BRIEF, briefed, GROUNDING, REASONS, workHost } from "./support/host.js";

const scene = (name: string, picture = "/tmp/scene.png") => ({ name, moment: `Tuesday, 16:40. ${name}.`, picture, possible: "Bread is bought while it is warm.", couldFail: "Two messages on a quiet day, and she mutes the shop." });
const ROUND: ShownRound = {
  title: "What could bring people back to the bakery?",
  why: null,
  scenes: [scene("The warm tray"), scene("Bread for a neighbour"), scene("The baker asks you")],
  ideas: [{ name: "The empty shelf", moment: "At 18:00 the shop shows what is left." }],
};
const ASK = "Show me what could bring people back to the bakery";
const WORDS = "The warm tray is how I buy bread. But never more than one message a day.";
const DRAFT: IntentDraft = {
  purpose: "Regulars come back for bread that is still warm.",
  lines: [
    { state: DraftState.wanted, text: "A message when your bread leaves the oven", scene: "The warm tray", quote: null },
    { state: DraftState.wanted, text: "One message a day at most", scene: null, quote: "never more than one message a day" },
    { state: DraftState.ruledOut, text: "A choice to make every evening", scene: "The baker asks you", quote: null },
    { state: DraftState.open, text: "Bread bought for someone else", scene: "Bread for a neighbour", quote: null },
  ],
};
const done = (applied: Applied): Interview => {
  assert.equal(applied.refusal, null);
  return applied.interview!;
};
const shownAt1 = () => done(showRound(null, ASK, ROUND, null, 1));
const reacted = () => done(react(shownAt1(), 1, [{ name: "The warm tray", reaction: Reaction.more }, { name: "The baker asks you", reaction: Reaction.not }, { name: "The empty shelf", reaction: Reaction.more }], WORDS, 2));
const withInterview = (interview: Interview): Task => taskSchema.parse({ kind: "change", interview, brief: { ...BRIEF, version: 1, revision: null, at: 1 }, grounding: { ...GROUNDING, at: 1 } });
const REST: ThreadState = { working: false, pending: false };

test("a round waits on the user until they react, and the same record then waits on Claude's next round", () => {
  assert.equal(waitingRound(shownAt1())?.number, 1);
  const after = reacted();
  assert.equal(waitingRound(after), null);
  assert.equal(saidOf(roundNow(after)!.round), `More of The warm tray. Not The baker asks you. Draw The empty shelf\n${WORDS}`);
  assert.deepEqual(roundNow(done(showRound(after, null, ROUND, DRAFT, 3)))?.number, 2);
});

test("a round shown again before the user reacted replaces the one that waited", () => {
  const again = done(showRound(shownAt1(), null, { ...ROUND, title: "Warm bread" }, null, 5));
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
  assert.match(showRound(null, ASK, { ...ROUND, ideas: [{ name: "the WARM tray", moment: "Again." }] }, null, 1).refusal ?? "", /called the WARM tray/);
  assert.match(showRound(null, null, ROUND, null, 1).refusal ?? "", /Give the ask first/);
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
  assert.deepEqual([working.group, rowSaid({ task, move: working }).say], ["working", "Works on round 1"]);
  assert.equal(moveOf(task, REST).group, "needs-you");
});

test("after a reaction Claude draws the next round, and is sent on once for each round", () => {
  const task = withInterview(reacted());
  const working = moveOf(task, { ...REST, working: true });
  assert.equal(rowSaid({ task, move: working }).say, "Draws round 2 from what you said");
  const rest = moveOf(task, REST);
  assert.deepEqual([rest.text, rest.action?.next], [DRAW_ROUND, "draw round 2"]);
  // Sent for round two, it is a stop on round two alone: round three is a new send.
  const second = done(react(done(showRound(reacted(), null, ROUND, DRAFT, 3)), 3, [], "Closer", 4));
  assert.equal(moveOf(withInterview(second), { ...REST, sent: sentKeyOf(rest) }).fact, undefined);
  assert.equal(partsOf(task, { ...REST, working: true })[0]?.say, "Draws round 2 from what you said");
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
  assert.equal(reopen(withInterview(done(showRound(reacted(), null, ROUND, DRAFT, 3))), record).task, null);
});

// ── The draft of what they want ──────────────────────────────────────────

const second = (draft: IntentDraft | null = DRAFT, round: ShownRound | null = ROUND) => showRound(reacted(), null, round, draft, 3);
const withLine = (line: IntentDraft["lines"][number]): IntentDraft => ({ ...DRAFT, lines: [line] });

test("the draft comes with every round from the second on, and never before a reaction", () => {
  assert.match(showRound(null, ASK, ROUND, DRAFT, 1).refusal ?? "", /reacted to no round yet/);
  assert.match(showRound(shownAt1(), null, ROUND, DRAFT, 2).refusal ?? "", /reacted to no round yet/);
  assert.match(second(null).refusal ?? "", /give draft with the round/);
  assert.equal(done(second()).brainstorm?.rounds.length, 2);
});

test("a wanted or ruled out line with no reaction or quote behind it is refused, and silence is no reaction", () => {
  const { wanted, ruledOut, open } = DraftState;
  const line = { text: "Bread for others", quote: null };
  for (const state of [wanted, ruledOut]) {
    assert.match(second(withLine({ ...line, state, scene: null })).refusal ?? "", /comes from nothing the user said/);
    assert.match(second(withLine({ ...line, state, scene: "Bread for a neighbour" })).refusal ?? "", /silence is no reaction/);
    // Draw it asks to see an idea, and says nothing for or against it.
    assert.match(second(withLine({ ...line, state, scene: "The empty shelf" })).refusal ?? "", /only asked to see drawn/);
  }
  assert.match(second(withLine({ ...line, state: ruledOut, scene: "The warm tray" })).refusal ?? "", /the reverse/);
  assert.match(second(withLine({ ...line, state: wanted, scene: "The baker asks you" })).refusal ?? "", /the reverse/);
  assert.match(second(withLine({ ...line, state: open, scene: "The queue" })).refusal ?? "", /no round shows/);
  assert.equal(second(withLine({ ...line, state: open, scene: "Bread for a neighbour" })).refusal, null);
});

test("a draft written again while its round waits keeps the scenes, and a yes to the one before is refused", () => {
  const grown = { ...DRAFT, lines: [...DRAFT.lines, { state: DraftState.open, text: "Who bakes on Sunday", scene: null, quote: null }] };
  const again = done(showRound(done(second()), null, null, grown, 5));
  assert.equal(again.brainstorm?.rounds.length, 2);
  assert.deepEqual([waitingRound(again)?.round.scenes.length, waitingRound(again)?.round.draft?.lines.length], [4, 5]);
  assert.match(agreeDraft(again, 3, 6).refusal ?? "", /wrote this again/);
});

test("each line reads back what it comes from", () => {
  const held = done(second());
  assert.deepEqual(DRAFT.lines.map((line) => draftSource(held, line)), ["You said more of The warm tray", "“never more than one message a day”", "You said not this to The baker asks you", "You pressed nothing on Bread for a neighbour"]);
  const pressedOnly = done(showRound(done(react(shownAt1(), 1, [{ name: "The warm tray", reaction: Reaction.more }], null, 2)), null, ROUND, { ...DRAFT, lines: [DRAFT.lines[0]!] }, 3));
  assert.equal(draftSource(pressedOnly, { scene: "Bread for a neighbour", quote: null }), "You said nothing of Bread for a neighbour");
});

test("a yes makes the draft the agreed intent, ends the brainstorm, and lets the task be sized", () => {
  const agreed = done(agreeDraft(done(second()), 3, 4));
  const task = withInterview(agreed);
  assert.equal(brainstormRuns(agreed), false);
  assert.deepEqual(doneLines(task), ["A message when your bread leaves the oven", "One message a day at most"]);
  assert.deepEqual([agreed.understanding?.purpose, agreed.understanding?.notWanted], [DRAFT.purpose, ["A choice to make every evening"]]);
  assert.equal(sizingRefusal(task), null);
  assert.deepEqual([partsOf(task, REST)[0]?.name, partsOf(task, REST)[0]?.mark], ["Intent", "past"]);
});

test("a yes lands only on the draft the user read, and only on something wanted", () => {
  assert.match(agreeDraft(done(second()), 2, 4).refusal ?? "", /wrote this again/);
  assert.match(agreeDraft(shownAt1(), 1, 4).refusal ?? "", /Nothing stands under Wanted/);
  const openOnly = done(second(withLine({ state: DraftState.open, text: "Bread for others", scene: null, quote: null })));
  assert.match(agreeDraft(openOnly, 3, 4).refusal ?? "", /Nothing stands under Wanted/);
  assert.match(agreeDraft(done(react(done(second()), 3, [], "Closer", 4)), 3, 5).refusal ?? "", /No draft waits/);
});

test("a yes taken back opens the same round again, with no intent agreed", () => {
  const task = withInterview(done(agreeDraft(done(second()), 3, 4)));
  const item = askedItem(withInterview(done(second())), "react")!;
  assert.equal(didOf(task, item)?.verb, "Agreed");
  const back = reopen(task, { kind: "intent", item, by: "user", choice: "Agreed" }).task;
  assert.equal(waitingRound(back?.interview)?.number, 2);
  assert.match(sizingRefusal(back ?? null) ?? "", /brainstorm runs/);
});

test("the row and the stage say what waits, with scenes and with the draft alone", () => {
  const says = (interview: Interview) => {
    const task = withInterview(interview);
    return [rowSaid({ task, move: moveOf(task, REST) }).say, partsOf(task, REST)[0]?.say];
  };
  assert.deepEqual(says(done(second())), ["Is it getting closer?", "Round 2, 3 scenes"]);
  assert.deepEqual(says(done(second(DRAFT, null))), ["Is this what you want?", "Is this what you want?"]);
});

test("a task started as a brainstorm reads as one before its first round, and is sent on to draw it", () => {
  const task = taskSchema.parse({ ...withInterview(shownAt1()), interview: null, asked: { quote: ASK, ask: ASK, brainstorm: true } });
  const working = { ...REST, working: true };
  assert.equal(rowSaid({ task, move: moveOf(task, working) }).say, "Draws possibilities for you");
  assert.deepEqual([partsOf(task, working)[0]?.name, partsOf(task, working)[0]?.say], ["Brainstorm", "Draws possibilities for you"]);
  assert.deepEqual([moveOf(task, REST).text, moveOf(task, REST).action?.next], [DRAW_ROUND, "draw round 1"]);
  assert.match(sizingRefusal(task) ?? "", /show round one/);
});

const INTENT = { ask: null, criteria: null, asStated: false, branches: [], keep: [], drop: [], settled: [], answers: [], understanding: null, agreed: null };
const branch = (whose: "user" | "session") => ({ id: "who", title: null, plain: null, question: "Who bakes?", why: null, changes: null, take: "Rosa", dependsOn: [], rests: [], whose, tried: [], whyNot: null }) as never;

test("no question of the user's is asked while a brainstorm runs, and an interview's open ones are dropped when it starts", () => {
  assert.match(applyIntent(shownAt1(), { ...INTENT, branches: [branch("user")] }, 2).refusal ?? "", /A brainstorm runs/);
  assert.equal(applyIntent(shownAt1(), { ...INTENT, branches: [branch("session")] }, 2).refusal, null);
  const asked = done(applyIntent(null, { ...INTENT, ask: ASK, branches: [branch("user")] }, 1));
  assert.deepEqual(done(showRound(asked, null, ROUND, null, 2)).branches.map((each) => [each.state, each.answer]), [["dropped", "Claude shows possibilities instead of asking it."]]);
});

test("a fact the session still looks for holds no yes back, and no round drops it", () => {
  const looking = done(applyIntent(done(second()), { ...INTENT, branches: [branch("session")] }, 4));
  assert.equal(done(showRound(looking, null, ROUND, DRAFT, 5)).branches[0]?.state, "open");
  assert.equal(doneLines(withInterview(done(agreeDraft(looking, 3, 6)))).length, 2);
});

test("a fact found after the yes goes to the plan, and the yes stands", () => {
  const looking = done(applyIntent(done(second()), { ...INTENT, branches: [branch("session")] }, 4));
  const agreed = done(agreeDraft(looking, 3, 6));
  assert.match(applyIntent(agreed, { ...INTENT, settled: [{ id: "who", answer: "Rosa" }] }, 7).refusal ?? "", /put what you found in the plan/);
});

test("words on a later round can speak of a scene an earlier one showed", () => {
  const next = done(showRound(done(react(shownAt1(), 1, [{ name: "The warm tray", reaction: Reaction.more }], null, 2)), null, { ...ROUND, scenes: [scene("The oven bell"), scene("The night shelf")] }, { ...DRAFT, lines: [DRAFT.lines[0]!] }, 3));
  const later = done(react(next, 3, [], "Bread for a neighbour was nice too", 4));
  assert.equal(draftSource(later, { scene: "Bread for a neighbour", quote: null }), "You pressed nothing on Bread for a neighbour");
});

test("a yes that came first is not lost when the user's words end the brainstorm", () => {
  const agreed = done(agreeDraft(done(second()), 3, 4));
  assert.match(endBrainstorm(agreed, 5).refusal ?? "", /No brainstorm runs here/);
});

test("a question asked on the agreed intent goes when the yes is taken back", () => {
  const agreed = done(agreeDraft(done(second()), 3, 4));
  const asking = withInterview(done(applyIntent(agreed, { ...INTENT, branches: [branch("user")] }, 5)));
  const item = askedItem(withInterview(done(second())), "react")!;
  assert.equal(reopen(asking, { kind: "intent", item, by: "user", choice: "Agreed" }).task?.interview?.branches[0]?.state, "dropped");
});

test("an agreed intent of a brainstorm changes only with the user's yes again", () => {
  const agreed = done(agreeDraft(done(second()), 3, 4));
  assert.match(applyIntent(agreed, { ...INTENT, ask: "Send it by mail", asStated: true }, 5).refusal ?? "", /waits for their yes again/);
  const restated = done(applyIntent(agreed, { ...INTENT, ask: "Send it by mail", understanding: { ...agreed.understanding!, done: ["A mail when your bread leaves the oven"] } }, 5));
  assert.match(sizingRefusal(withInterview(restated)) ?? "", /did not agree the intent yet/);
  assert.equal(moveOf(withInterview(restated), REST).text, AGREE_MOVE);
  const mine = { ...withInterview(restated), work: false };
  assert.equal(chiefMay(mine, moveOf(mine, REST), true), null);
  assert.equal(sizingRefusal(withInterview(done(applyIntent(restated, { ...INTENT, agreed: "Yes, by mail" }, 6)))), null);
});

test("an answer task a brainstorm started becomes a change task whose intent is found as any other", () => {
  const task = taskSchema.parse({ kind: "answer", asked: { quote: ASK, ask: ASK, brainstorm: true } });
  assert.equal(brainstorms(task), true);
  assert.equal(brainstorms(switched(task)), false);
});

// ── In the plugin ────────────────────────────────────────────────────────

const TASK = "thr_task";
const CHIEF = "thr_chief";
async function host(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "brainstorm-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const picture = join(folder, "scene.png");
  writePicture(picture);
  const sent: string[] = [];
  const timelines: Record<string, unknown[]> = { [TASK]: [], [CHIEF]: [] };
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async (given: { input: { text: string }[] }) => void sent.push(given.input[0]?.text ?? ""),
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: timelines[threadId] ?? [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  await briefed(harness, TASK);
  const call = async (given: Record<string, unknown>) => {
    const result = await harness.callAgentTool("visor_brainstorm", given, { threadId: TASK });
    return typeof result === "string" ? result : `refused: ${(result as { content: { text?: string }[] }).content.map((part) => part.text ?? "").join("")}`;
  };
  const press = (given: Record<string, unknown>) => harness.callRpc("brainstorm_react", { threadId: TASK, reactions: [], words: null, ...given } as never) as Promise<Task>;
  const read = () => harness.callRpc("task_get", { threadId: TASK } as never) as Promise<Task>;
  const writes = (threadId: string, text: string, sender: string | null) => void timelines[threadId]!.push({ kind: "conversation", role: "user", initiator: sender ? "agent" : "user", senderThreadId: sender, text, createdAt: Date.now() });
  const userWrites = (text: string) => writes(TASK, text, null);
  const userTellsChief = (text: string) => writes(CHIEF, text, null);
  const chiefTells = (text: string) => writes(TASK, text, CHIEF);
  /** Keep the task as `change` gives it. */
  const setTask = async (change: (task: Task) => Task) => {
    const set = await harness.runCli(["set", TASK, JSON.stringify(change(await read()))]);
    assert.equal(set.exitCode, 0, set.stderr);
  };
  const round = { ...ROUND, scenes: ROUND.scenes.map((each) => ({ ...each, picture })) };
  return { call, press, read, harness, sent, userWrites, userTellsChief, chiefTells, setTask, round };
}

test("a round shown by the session reaches the page, and a press with words reaches the session", async (t) => {
  const { call, press, read, sent, round } = await host(t);
  assert.match(await call({ ask: ASK, round }), /Round 1 waits for the user/);
  const shown = await read();
  assert.deepEqual(Object.values(shown.pictures), [SIZE]);
  const shownAt = waitingRound(shown.interview)!.round.shownAt;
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

test("the draft is quoted from the user's own words, and their yes reaches the session with what is still open", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, read, harness, sent, userWrites, round } = await host(t);
  await call({ ask: ASK, round });
  t.mock.timers.tick(1000);
  userWrites(WORDS);
  const quoting = (text: string, quote: string) => ({ state: "wanted", text, scene: null, quote });
  const draft = { purpose: DRAFT.purpose, lines: [quoting("Warm bread", "The warm tray is how I buy bread"), { state: "open", text: "Bread bought for someone else", scene: "Bread for a neighbour", quote: null }] };
  const reaction = { quote: WORDS };
  assert.match(await call({ reaction, round, draft: { ...draft, lines: [quoting("Cheap bread", "Bread must be cheap for me")] } }), /^refused: The quote under "Cheap bread"/);
  assert.match(await call({ reaction, round, draft }), /Round 2 waits for the user/);
  await harness.callRpc("brainstorm_agree", { threadId: TASK, round: waitingRound((await read()).interview)!.round.shownAt } as never);
  assert.match(sent.at(-1) ?? "", /The user agreed what they want[\s\S]*Bread bought for someone else[\s\S]*Size the task/);
  assert.deepEqual(doneLines(await read()), ["Warm bread"]);
});

test("a yes typed in the thread agrees the draft in the user's own words", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, press, read, userWrites, round } = await host(t);
  await call({ ask: ASK, round });
  await press({ round: waitingRound((await read()).interview)!.round.shownAt, reactions: [{ name: "The warm tray", reaction: "more" }] });
  t.mock.timers.tick(1000);
  await call({ draft: { purpose: DRAFT.purpose, lines: [DRAFT.lines[0]] } });
  t.mock.timers.tick(1000);
  const yes = "Yes, that is what I want";
  assert.match(await call({ agreed: { quote: yes } }), /^refused: That quote is not/);
  userWrites(yes);
  assert.match(await call({ agreed: { quote: yes } }), /Size the task/);
  assert.equal((await read()).interview?.agreed?.quote, yes);
});

test("the whole message is kept as the reaction, though the session quotes a part of it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, read, userWrites, round } = await host(t);
  await call({ ask: ASK, round });
  t.mock.timers.tick(1000);
  userWrites(WORDS);
  await call({ reaction: { quote: "The warm tray is how I buy bread" } });
  assert.equal(roundNow((await read()).interview)?.round.words, WORDS);
});

test("only the user's own words end a brainstorm, and the interview then takes what they want", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, read, harness, userWrites, round } = await host(t);
  await call({ ask: ASK, round });
  t.mock.timers.tick(1000);
  const no = "No, just build the one message a day";
  assert.match(await call({ ends: { quote: no } }), /^refused: That quote is not/);
  userWrites(no);
  assert.match(await call({ ends: { quote: no } }), /ended on the user's word/);
  assert.equal(waitingRound((await read()).interview), null);
  assert.match(String(await harness.callAgentTool("visor_intent", { ask: no, asStated: true }, { threadId: TASK })), /taken as stated/);
});

test("a yes comes alone, and a draft holds at most four lines of each state", async (t) => {
  const { call, round } = await host(t);
  await call({ ask: ASK, round });
  assert.match(await call({ agreed: { quote: "Yes, that is what I want" }, round }), /^refused: .*record agreed alone/);
  const five = Array.from({ length: 5 }, (_, index) => ({ state: DraftState.open, text: `Point ${index}`, scene: null, quote: null }));
  assert.match(second({ ...DRAFT, lines: five }).refusal ?? "", /more than 4 lines/);
});

// ── Where the user's words behind a draft line can stand ─────────────────

/** A task whose first round the user reacted to with a press alone, and a draft of one line that rests on a quote. */
async function drafting(t: TestContext) {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const given = await host(t);
  await given.call({ ask: ASK, round: given.round });
  t.mock.timers.tick(1000);
  await given.press({ round: waitingRound((await given.read()).interview)!.round.shownAt, reactions: [{ name: "The warm tray", reaction: "more" }] });
  t.mock.timers.tick(1000);
  const draftOn = (quote: string) => given.call({ draft: { purpose: DRAFT.purpose, lines: [{ state: "wanted", text: "Rye on Fridays", scene: null, quote }] } });
  return { ...given, draftOn };
}
const DRAWN_ON = /Round \d+ waits for the user|[Tt]he draft/;
const taken = (reply: string) => (assert.doesNotMatch(reply, /^refused/), assert.match(reply, DRAWN_ON));
const NOT_THEIRS = /^refused: The quote under "Rye on Fridays" is not in what the user wrote/;

test("a draft line quotes the words the user wrote to the chief, once the chief passed them on, and never the chief's own", async (t) => {
  const { draftOn, userTellsChief, chiefTells } = await drafting(t);
  userTellsChief("Tell the bakery task: rye bread belongs to Friday");
  assert.match(await draftOn("rye bread belongs to Friday"), NOT_THEIRS);
  chiefTells(`The chief passes on the user's own words: "rye bread belongs to Friday"\nThe chief steers: keep the oven out of the message`);
  assert.match(await draftOn("keep the oven out of the message"), NOT_THEIRS);
  taken(await draftOn("rye bread belongs to Friday"));
});

test("a draft line quotes any words of the user's in the task's ask, past the ask's own quote, and never the chief's words around them", async (t) => {
  const { draftOn, userTellsChief, setTask } = await drafting(t);
  userTellsChief("Bring people back to the bakery. Rye bread belongs to Friday. My oven at home is broken.");
  await setTask((task) => ({
    ...task,
    asked: { quote: "Bring people back to the bakery.", ask: 'The user wrote: "Bring people back to the bakery. Rye bread belongs to Friday." Start with the regulars.', summary: null, brainstorm: true },
  }));
  assert.match(await draftOn("Start with the regulars"), NOT_THEIRS);
  // What they told the chief about something else is not in the ask.
  assert.match(await draftOn("My oven at home is broken"), NOT_THEIRS);
  taken(await draftOn("Rye bread belongs to Friday"));
});

test("a draft line quotes the user's note on a card, and never the card's own question", async (t) => {
  const { draftOn, harness, read } = await drafting(t);
  const asked = await harness.callAgentTool(
    "visor_ask",
    { ...REASONS, plain: "Which bread comes on which day?", question: "Does the shop bake wheat every day?", options: [{ label: "Yes", effect: "Wheat is always there." }, { label: "No", effect: "Wheat has its days." }], rests: ["today"] },
    { threadId: TASK },
  );
  assert.equal(typeof asked, "string", JSON.stringify(asked));
  await harness.callRpc("decision_answer", { threadId: TASK, id: (await read()).decisions[0]!.id, choice: 0, note: "Rye bread belongs to Friday" } as never);
  assert.match(await draftOn("the shop bake wheat every day"), NOT_THEIRS);
  taken(await draftOn("Rye bread belongs to Friday"));
});

test("a draft line quotes the words a round's sheet sent, a short whole answer included", async (t) => {
  const { press, read, round, call } = await drafting(t);
  taken(await call({ round, draft: { purpose: DRAFT.purpose, lines: [DRAFT.lines[0]] } }));
  await press({ round: waitingRound((await read()).interview)!.round.shownAt, words: "Rye" });
  assert.match(await call({ round, draft: { purpose: DRAFT.purpose, lines: [{ state: "wanted", text: "Rye on Fridays", scene: null, quote: "Rye" }] } }), /waits for the user/);
});

test("a draft line quotes the answer the user typed or picked on the Intent sheet, and never Claude's reading of one; a picked option closes no step", async (t) => {
  const { draftOn, harness, read, userWrites } = await drafting(t);
  const ids = ["oven", "days", "queue"];
  const questions = ids.map((id) => ({ ...(branch("user") as object), id, at: Date.now(), take: "Bake in the old oven", changes: [{ answer: "Bake each loaf twice", effect: "More bread." }, { answer: "Bake in the old oven", effect: "Same bread.", isTake: true }] }));
  const interview = { ...(await read()).interview!, branches: questions };
  const set = await harness.runCli(["set", TASK, JSON.stringify({ ...(await read()), interview })]);
  assert.equal(set.exitCode, 0, set.stderr);
  const answer = (id: string, words: string | null) => harness.callRpc("intent_answer", { threadId: TASK, id, words } as never);
  await answer("oven", null);
  await answer("days", "Bake each loaf twice\nRye bread belongs to Friday");
  t.mock.timers.tick(1000);
  userWrites("The line is long on Saturday");
  const heard = await harness.callAgentTool("visor_intent", { answers: [{ id: "queue", answer: "Open a second counter on Saturday", quote: "The line is long on Saturday" }] }, { threadId: TASK });
  assert.equal(typeof heard, "string", JSON.stringify(heard));
  assert.match(await draftOn("Open a second counter on Saturday"), NOT_THEIRS);
  for (const quote of ["Bake in the old oven", "Bake each loaf twice", "Rye bread belongs to Friday"]) taken(await draftOn(quote));
  const steps = taskSchema.parse({ steps: [{ title: "Clean the oven", owner: "you", inPerson: "device" }] }).steps;
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify({ ...(await read()), steps })])).exitCode, 0);
  const closes = async (quote: string) => typeof (await harness.callAgentTool("visor_step", { number: 1, state: "done", quote }, { threadId: TASK })) === "string";
  for (const quote of ["Bake in the old oven", "Bake each loaf twice", "Open a second counter on Saturday"]) assert.equal(await closes(quote), false, quote);
  assert.equal(await closes("Rye bread belongs to Friday"), true);
});

test("a draft line never quotes the card a task was started on: the press is the user's, its words are not", async (t) => {
  const { draftOn, setTask } = await drafting(t);
  const pressed = 'On the card "Does rye bread belong to Friday?" the user chose "Yes, every Friday" (decision ab12).';
  await setTask((task) => ({ ...task, asked: { quote: pressed, ask: "Plan the rye bread", summary: null, brainstorm: true } }));
  assert.match(await draftOn("rye bread belong to Friday"), NOT_THEIRS);
});

test("a draft line quotes a short whole message of the thread, though the user wrote again since", async (t) => {
  const { draftOn, userWrites } = await drafting(t);
  userWrites("Rye.");
  userWrites("And the queue is long on Saturday");
  taken(await draftOn("Rye"));
});

test("words the user wrote to the chief are no reaction to a round, no yes to a draft and no end of the brainstorm", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, press, read, userTellsChief, chiefTells, round } = await host(t);
  await call({ ask: ASK, round });
  t.mock.timers.tick(1000);
  const said = "Yes, that is what I want";
  userTellsChief(said);
  chiefTells(`The chief passes on the user's own words: "${said}"`);
  assert.match(await call({ reaction: { quote: said } }), /^refused: That quote is not/);
  assert.match(await call({ ends: { quote: said } }), /^refused: That quote is not/);
  await press({ round: waitingRound((await read()).interview)!.round.shownAt, reactions: [{ name: "The warm tray", reaction: "more" }] });
  await call({ draft: { purpose: DRAFT.purpose, lines: [DRAFT.lines[0]] } });
  t.mock.timers.tick(1000);
  userTellsChief(said);
  chiefTells(`The chief passes on the user's own words: "${said}"`);
  assert.match(await call({ agreed: { quote: said } }), /^refused: That quote is not/);
});

// What an earlier round shows of its draft, in every order the rounds can come in.
const wanted = (text: string) => ({ state: DraftState.wanted, text, scene: null, quote: "never more than one message a day" });
const open = (text: string) => ({ state: DraftState.open, text, scene: null, quote: null });
const draftOf = (purpose: string, ...lines: IntentDraft["lines"]): IntentDraft => ({ purpose, lines });
const FIRST = draftOf("Warm bread brings them back.", wanted("A message a day"), open("Half price at six"));
const SECOND = draftOf("They plan around warm bread.", wanted("A message a day"), wanted("Half price at six"), open("Bread for a neighbour"));
/** The interview after each draft in turn was reacted to; `scenes` says which rounds came with scenes. */
const drawn = (...rounds: { draft: IntentDraft; scenes?: boolean }[]): Interview =>
  rounds.reduce((held, { draft, scenes }, index) => {
    const at = 10 * (index + 1);
    return done(react(done(showRound(held, null, scenes ? ROUND : null, draft, at)), at, [], `Correction ${index + 1}`, at + 1));
  }, reacted());
/** What each round before the last shows of its draft, beside the last one's. */
const before = (interview: Interview) => {
  const rounds = interview.brainstorm!.rounds;
  return draftsApart(rounds.slice(0, -1), rounds.at(-1)!.draft);
};
const texts = (apart: ReturnType<typeof draftsApart>[number] | undefined) => apart && [apart.purpose, ...apart.lines.map((line) => line.text)];

test("a draft corrected by the next round shows its old sentence, and counts the lines that stand again, with scenes or alone", () => {
  for (const scenes of [true, false]) {
    for (const under of [true, false]) {
      const [first, apart] = before(drawn({ draft: FIRST, scenes: under }, { draft: SECOND, scenes }));
      assert.equal(first, null);
      assert.deepEqual(apart, { purpose: FIRST.purpose, lines: [], again: 2, moved: { open: 1 } });
      assert.equal(againSaid(apart!, 2), "2 more lines of round 2's draft stand again later. 1 of them stood under Still open.");
    }
  }
});

test("of several drafts in a row, a line gone since shows once, in the last round whose draft said it", () => {
  const gone = wanted("A loyalty card");
  const [, first, second] = before(drawn({ draft: { ...FIRST, lines: [...FIRST.lines, gone] } }, { draft: { ...FIRST, lines: [gone, wanted("A bell")] } }, { draft: SECOND }));
  assert.deepEqual(texts(first), [null]);
  assert.deepEqual([first?.again, first?.moved], [3, { open: 1 }]);
  assert.deepEqual(texts(second), [FIRST.purpose, "A loyalty card", "A bell"]);
  assert.equal(againSaid(second!, 3), null);
});

test("a draft written again with no change to a line says only that its lines stand again", () => {
  const again = draftOf("warm bread brings them  back", wanted("**A message** a day."), open("Half price at six"));
  const [, apart] = before(drawn({ draft: FIRST }, { draft: again }));
  assert.deepEqual(apart, { purpose: null, lines: [], again: 2, moved: {} });
  assert.equal(againSaid(apart!, 2), "2 lines of round 2's draft stand again later.");
});

test("a line that moves twice is read against the next draft to say it, and stands beside the heading it had last", () => {
  const say = (state: DraftState) => ({ draft: draftOf(`They want it ${state}.`, wanted("A bell"), { ...wanted("Half price at six"), state }) });
  const held = drawn(say(DraftState.wanted), say(DraftState.open), say(DraftState.wanted));
  assert.deepEqual(before(held).map((apart) => apart?.moved), [undefined, { wanted: 1 }, { open: 1 }]);
  const earlier = held.brainstorm!.rounds.slice(0, -1);
  assert.equal(stoodUnder(earlier, wanted("half price at six.")), "Still open");
  assert.equal(stoodUnder(earlier, wanted("A bell")), null);
  assert.equal(stoodUnder(earlier, wanted("A loyalty card")), null);
});

test("a draft that says one thing twice is refused, under one heading, two, or in its own sentence", () => {
  for (const twice of [wanted("a message a day."), open("A message a day"), wanted("Warm bread brings them back")])
    assert.match(showRound(reacted(), null, null, { ...FIRST, lines: [...FIRST.lines, twice] }, 3).refusal ?? "", /twice: give each line once/);
});

test("a line that a draft holds twice, or that is its own sentence, shows once", () => {
  const [apart] = draftsApart([{ draft: draftOf("Warm bread", wanted("Warm bread."), wanted("A bell"), open("A bell")) }], null);
  assert.deepEqual(texts(apart), ["Warm bread", "A bell"]);
});

test("an agreed draft leaves the intent's own lines out, and with nothing said later the last draft shows whole", () => {
  const ruled = { ...wanted("A loyalty card"), state: DraftState.ruledOut };
  const shown = { ...SECOND, lines: [...SECOND.lines, ruled] };
  const waits = done(showRound(drawn({ draft: FIRST }), null, null, shown, 30));
  const agreed = done(agreeDraft(waits, 30, 31));
  const [, first, last] = draftsApart(agreed.brainstorm!.rounds, standsOf(agreed.understanding!));
  assert.deepEqual(last?.moved, {});
  // Written again since, the intent holds one of them as a thing it only touches.
  const touched = standsOf({ ...agreed.understanding!, done: ["A message a day"], touches: ["Half price at six"] });
  assert.deepEqual(draftsApart(agreed.brainstorm!.rounds, touched).at(-1)?.moved, { wanted: 1 });
  assert.deepEqual(texts(last), [null, "Bread for a neighbour"]);
  assert.equal(againSaid(last!, 3, true), "3 more lines of round 3's draft stand in the intent.");
  assert.deepEqual(texts(first), [FIRST.purpose]);
  assert.deepEqual(texts(draftsApart(waits.brainstorm!.rounds, null).at(-1)), [shown.purpose, ...shown.lines.map((line) => line.text)]);
});

test("one line that stands again is said in the singular", () => {
  assert.equal(againSaid({ purpose: null, lines: [], again: 1, moved: { wanted: 1 } }, 2), "1 line of round 2's draft stands again later. It stood under Wanted.");
});
