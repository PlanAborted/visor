// The user's words are found on every page of a thread's timeline (said.ts).
// bb gives a timeline a page at a time, newest first, so what the user wrote
// before a long run of rows (a context clear, many task messages) is on an older page.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { CHIEF_FIRST_PROMPT, lastTalk, NOTICE_LABEL, ROUTINE_MARK, quoted, typedAfterAsk, typedEverywhere, reachedSince, reachedWith, typedSince, userReachedSince, userSaid, wordsKeeper } from "../kernel/said.js";
import { noticeText } from "../kernel/notice.js";
import { DraftTool, unvoiced } from "../kernel/voice.js";
import { finishedTurn, folding } from "./support/timeline.js";

const CHIEF = "thr_chief";
const SESSION = "thr_session";
const typed = (text: string) => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text });
const fromAgent = (senderThreadId: string, text: string) => ({ kind: "conversation", role: "user", initiator: "agent", senderThreadId, text });
const NOTE = "Put the rye by the door before noon, the sun at the window dries the small loaves";

/** bb as the SDK pages a timeline: each page names the anchor of the next older one, the oldest names none. */
function pagedBb(pages: Record<string, unknown[][]>, read: string[] = []): BbPluginApi {
  return {
    storage: { kv: { get: async () => undefined, set: async () => undefined } },
    sdk: {
      threads: {
        timeline: folding(async ({ threadId, beforeAnchorId, beforeAnchorSeq }: { threadId: string; beforeAnchorId?: string; beforeAnchorSeq?: string }) => {
          const all = pages[threadId] ?? [[]];
          const index = beforeAnchorSeq === undefined ? 0 : Number(beforeAnchorSeq);
          read.push(`${threadId}#${index}`);
          assert.equal(beforeAnchorId, beforeAnchorSeq === undefined ? undefined : `anchor-${index}`);
          const older = index + 1 < all.length ? { anchorId: `anchor-${index + 1}`, anchorSeq: index + 1 } : null;
          return { rows: all[index]!, timelinePage: { olderCursor: older } };
        }),
      },
    },
  } as unknown as BbPluginApi;
}

test("the user's words on an older page of the thread are theirs", async () => {
  const bb = pagedBb({ [CHIEF]: [[typed("Close them")], [typed(NOTE)]] });
  assert.equal(await userSaid(bb, CHIEF, NOTE), true);
});

test("a recent quote is found on the newest page, with no older page and no other thread read", async () => {
  const read: string[] = [];
  const older = Array.from({ length: 50 }, (_, index) => [typed(`Old note ${index}`), fromAgent(`thr_sender_${index}`, "Done.")]);
  const bb = pagedBb({ [CHIEF]: [[typed("Count the trays in the yard")], ...older] }, read);
  assert.equal(await userSaid(bb, CHIEF, "count the trays in the yard"), true);
  assert.deepEqual(read, [`${CHIEF}#0`]);
});

test("a question typed after the thread's ask is found on any page, and the ask itself never is", async () => {
  const pages = [[typed("Why is the list empty?")], [typed("Which rate holds?"), typed("why?")], [typed("How does the export work?")]];
  const bb = pagedBb({ [SESSION]: pages });
  for (const quote of ["why is the list empty?", "Which rate holds?", "why?"]) assert.equal(await typedAfterAsk(bb, SESSION, quote), true, quote);
  assert.equal(await typedAfterAsk(bb, SESSION, "How does the export work?"), false);
});

test("a question another thread or the plugin sent is not one the user typed after the ask", async () => {
  const bb = pagedBb({ [SESSION]: [[typed("Fix the export"), fromAgent(CHIEF, "Is the list done?"), typed(`${NOTICE_LABEL} Is the rate right?`)]] });
  for (const quote of ["Is the list done?", "Is the rate right?"]) assert.equal(await typedAfterAsk(bb, SESSION, quote), false, quote);
});

test("a session's message on an older page leads to what the user wrote on the session's older page", async () => {
  const bb = pagedBb({
    [CHIEF]: [[typed("Close them")], [fromAgent(SESSION, "The user asks for a fix.")]],
    [SESSION]: [[fromAgent(CHIEF, "Go on.")], [typed("Paint the yard door green")]],
  });
  assert.equal(await userSaid(bb, CHIEF, "Paint the yard door green"), true);
});

test("an agent's words and the plugin's notice on an older page are never the user's", async () => {
  const bb = pagedBb({
    [CHIEF]: [[typed("Close them")], [fromAgent(SESSION, "The rye label is printed"), typed(`${NOTICE_LABEL} The oat label is printed`)]],
  });
  assert.equal(await userSaid(bb, CHIEF, "The rye label is printed"), false);
  assert.equal(await userSaid(bb, CHIEF, "The oat label is printed"), false);
});

test("a notice is never the user's words: an old one by its first line, a new one by the Visor plugin thread that sent it", async () => {
  const notice = noticeText({ title: "The oat label is printed", lines: ["The rye label is printed too."] });
  const bb = pagedBb({
    [CHIEF]: [[typed(`${NOTICE_LABEL} The corn label is printed`), { ...fromAgent("thr_work_plugin", notice), initiator: "user" }, typed("The spelt label is printed")]],
  });
  for (const quote of ["The corn label is printed", "The oat label is printed", "The rye label is printed"]) assert.equal(await userSaid(bb, CHIEF, quote), false, quote);
  assert.equal(await userSaid(bb, CHIEF, "The spelt label is printed"), true);
  assert.deepEqual(await typedSince(bb, CHIEF, 0), ["The spelt label is printed"]);
});

test("what the user typed in one thread after a moment is theirs for that thread, and never what they typed in another", async () => {
  const at = (createdAt: number, text: string) => ({ ...typed(text), createdAt });
  const bb = pagedBb({
    [SESSION]: [[at(10, "Add an export, yes please"), fromAgent(CHIEF, "Go on."), at(30, "Yes"), at(40, "ok, go on with the CSV")]],
    [CHIEF]: [[at(35, "Water the plant by the door")]],
  });
  assert.deepEqual(await typedSince(bb, SESSION, 20), ["Yes", "ok, go on with the CSV"]);
});

test("what the user typed after a moment is read back only to the page that reaches the moment", async () => {
  const at = (createdAt: number, text: string) => ({ ...typed(text), createdAt });
  const read: string[] = [];
  const bb = pagedBb({ [SESSION]: [[at(50, "ok, go on")], [at(10, "Add an export"), at(30, "Yes")], [at(5, "Hello")]] }, read);
  assert.deepEqual(await typedSince(bb, SESSION, 20), ["Yes", "ok, go on"]);
  assert.deepEqual(read, [`${SESSION}#0`, `${SESSION}#1`]);
});

test("a short yes counts only as a whole message, and only where the words answer one thing", () => {
  const words = ["Yes", "ok, go on with the CSV"];
  assert.equal(quoted(words, "go on with the CSV"), true);
  assert.equal(quoted(words, "Add an export"), false);
  // Three letters are inside almost any text: they count only as the whole message.
  assert.equal(quoted(words, "yes", true), true);
  assert.equal(quoted(words, "ok", true), false);
  assert.equal(quoted(words, "yes"), false);
});

test("a short yes, ok or yep is the user's only as the whole of their latest message, in the thread or one whose message reached it", async () => {
  const bb = pagedBb({
    [CHIEF]: [[typed("Fix the failing calls"), fromAgent(SESSION, "Shall I start it?"), typed("Yep.")]],
    [SESSION]: [[typed("ok"), typed("go on with the CSV"), fromAgent(CHIEF, "The user says yes.")]],
  });
  assert.equal(await userSaid(bb, CHIEF, "yep"), true);
  // An older whole message, or a word inside a longer one, is not the answer to what was last asked.
  assert.equal(await userSaid(bb, SESSION, "ok"), false);
  assert.equal(await userSaid(bb, CHIEF, "Fix"), false);
  // A session reads the chief's latest message once the chief's message reached it.
  assert.equal(await userSaid(bb, SESSION, "Yep"), true);
});

test("what the user typed in every thread after a moment is listed oldest first, with no plugin text and no thread bb left unchanged since", async () => {
  const at = (createdAt: number, text: string) => ({ ...typed(text), createdAt });
  const kv = new Map<string, unknown>();
  const timelines: Record<string, unknown[]> = {
    [CHIEF]: [at(5, "Before the moment"), at(20, CHIEF_FIRST_PROMPT), at(20, CHIEF_FIRST_PROMPT.replace("visor_chief_tasks", "chief_tasks")), at(25, "is the oven bell still broken"), fromAgent(SESSION, "BAKE-31 is merged")], // name-check: stored text
    [SESSION]: [at(19, `/standup ${ROUTINE_MARK}`), at(21, "/run-task BAKE-31 with the top shelf only"), at(22, `${NOTICE_LABEL}\nCarry out step 1 of BAKE-31`), at(30, "make the numbers bigger")],
    thr_archived: [at(15, "Print the labels in blue")],
  };
  // The old thread's timeline is never read.
  const listed: Record<string, { id: string; title: string | null; titleFallback: string | null; updatedAt: number }[]> = {
    open: [
      { id: CHIEF, title: "Chief", titleFallback: null, updatedAt: 40 },
      { id: SESSION, title: null, titleFallback: "Shelf numbers BAKE-31", updatedAt: 40 },
      { id: "thr_old", title: "Old", titleFallback: null, updatedAt: 9 },
    ],
    archived: [{ id: "thr_archived", title: "Archived", titleFallback: null, updatedAt: 16 }],
  };
  const bb = {
    storage: { kv: { get: async (key: string) => kv.get(key), set: async (key: string, value: unknown) => void kv.set(key, value) } },
    sdk: {
      threads: {
        list: async ({ archived, includeHidden, limit, offset }: { archived: boolean; includeHidden: boolean; limit: number; offset: number }) => {
          assert.equal(includeHidden, true);
          return listed[archived ? "archived" : "open"]!.slice(offset, offset + limit);
        },
        timeline: async ({ threadId }: { threadId: string }) => {
          const rows = timelines[threadId];
          if (!rows) throw new Error(`${threadId} was read`);
          return { rows, timelinePage: { olderCursor: null } };
        },
      },
    },
  } as unknown as BbPluginApi;
  await wordsKeeper(bb)(SESSION, "/run-task BAKE-31 with the top shelf only");
  assert.deepEqual(await typedEverywhere(bb, 10), [
    { at: 15, text: "Print the labels in blue", threadId: "thr_archived", title: "Archived" },
    { at: 25, text: "is the oven bell still broken", threadId: CHIEF, title: "Chief" },
    { at: 30, text: "make the numbers bigger", threadId: SESSION, title: "Shelf numbers BAKE-31" },
  ]);
});

test("the chief's reply to a notice bb leaves out of the timeline is not part of its talk with the user", async () => {
  const typedIn = (turnId: string | null, text: string) => ({ ...typed(text), turnId });
  const reply = (turnId: string, text: string) => ({ kind: "conversation", role: "assistant", turnId, text });
  // bb's rows of the chief: the user's first prompt has no turn, and the agent-only notice of turn t2 has no row.
  const bb = pagedBb({
    [CHIEF]: [[typedIn(null, "Where do things stand?"), reply("t1", "Two tasks wait on you."), reply("t2", "Accepted the report."), typedIn("t3", "Thanks"), reply("t3", "Noted.")]],
  });
  assert.deepEqual(
    (await lastTalk(bb, CHIEF, 10)).map((line) => line.text),
    ["Where do things stand?", "Two tasks wait on you.", "Thanks", "Noted."],
  );
});

test("a message another thread sent into a running turn is found once that turn ended, also on an older page", async () => {
  const steer = { ...fromAgent(CHIEF, "Use the blue labels"), createdAt: 30 };
  const turn = finishedTurn([{ kind: "work", workKind: "command", createdAt: 11 }, steer], 10);
  // bb can fold a message into a turn of an older page than a row sent before it.
  const bb = pagedBb({ [SESSION]: [[{ ...fromAgent(SESSION, "A later row"), createdAt: 20 }], [{ ...typed("Print the labels"), createdAt: 9 }, turn]] });
  assert.equal(await reachedWith(bb, SESSION, 25, "Use the blue labels"), true);
  assert.equal(await reachedWith(bb, SESSION, 30, "Use the blue labels"), false);
  assert.equal(await reachedSince(bb, SESSION, 25, []), true);
  assert.equal(await reachedSince(bb, SESSION, 25, [CHIEF]), false);
  // It is another thread's message, so it is not the user's.
  assert.equal(await userReachedSince(bb, SESSION, 25), false);
});

test("the user's words the chief passed on inside a turn are theirs once that turn ended", async () => {
  const bb = pagedBb({
    [CHIEF]: [[typed("Paint the yard door green")]],
    [SESSION]: [[typed("Fix the door"), finishedTurn([fromAgent(CHIEF, "The user wants the door green.")])]],
  });
  assert.equal(await userSaid(bb, SESSION, "Paint the yard door green"), true);
  assert.equal(await userSaid(bb, SESSION, "The user wants the door green."), false);
});

test("a message the user sent into a running turn is found once that turn ended: bb keeps it a top row", async () => {
  const bb = pagedBb({ [SESSION]: [[{ ...typed("Fix the door"), createdAt: 1 }, finishedTurn([fromAgent(CHIEF, "Go on.")], 2), { ...typed("Make the door green"), createdAt: 5 }]] });
  assert.equal(await userSaid(bb, SESSION, "Make the door green"), true);
  assert.equal(await userReachedSince(bb, SESSION, 3), true);
  assert.deepEqual(await typedSince(bb, SESSION, 3), ["Make the door green"]);
});

test("the talk with the user holds the final reply of a turn, and nothing the turn folds", async () => {
  const reply = (text: string) => ({ kind: "conversation", role: "assistant", turnId: "t1", text });
  const bb = pagedBb({
    [CHIEF]: [[{ ...typed("Where do things stand?"), turnId: "t1" }, finishedTurn([reply("I read the tasks first."), fromAgent(SESSION, "A step is done.")]), reply("Two tasks wait on you.")]],
  });
  assert.deepEqual((await lastTalk(bb, CHIEF, 10)).map((line) => line.text), ["Where do things stand?", "Two tasks wait on you."]);
});

test("a draft is taken when the voice skill ran in a turn that ended", async () => {
  const skill = { kind: "work", workKind: "tool", toolName: "Skill", toolArgs: { skill: "draft-copy" }, status: "completed" };
  const bb = pagedBb({ [SESSION]: [[typed("Write to Omar"), finishedTurn([skill])]] });
  assert.equal(await unvoiced(bb, SESSION, DraftTool.Message), null);
});
