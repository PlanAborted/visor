// What waits beside the tasks in the one list, and bb's own cards: their place, their words and their answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chiefAskSchema, listedReviewSchema, REVIEW_STATE, slackTalkRowSchema, taskSchema, type ChiefState } from "../model/index.js";
import { accessAnswer, answered, cardSaid, cardsWaiting, questionsAnswer, type BbCard } from "../read/bbcard.js";
import { besideOf, chatAsksOf, isBeside } from "../read/beside.js";
import { moveOf, Nobody } from "../read/move.js";
import { withBeside } from "../read/order.js";
import { queueOf, type QueueRow } from "../read/queue.js";

const CHIEF: ChiefState = { threadId: "thr_chief", brought: [], asks: [], carry: [], sent: {}, handed: {}, automatic: false, crunch: [] };
const review = (state: string, number: number, updated: number) =>
  listedReviewSchema.parse({ url: `https://github.com/acme/shop/pull/${number}`, repo: "acme/shop", number, title: `Refund ${number}`, author: "sam", source: { gh: "gh", cwd: "", login: "" }, state, updatedAt: new Date(updated).toISOString() });
const talk = (channel: string, waits: boolean, at: number, last: object | null = { author: "Alex (QA)", text: "oui, je te l'envoie", ts: String(at / 1000), mine: false }) =>
  slackTalkRowSchema.parse({ channel, kind: "im", people: ["Alex (QA)"], tasks: [], last, at, waits });
const row = (id: string, askedAt: number, more: Partial<QueueRow["thread"]> = {}): QueueRow => {
  const task = taskSchema.parse({ decisions: [{ id: "q", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible: false, status: "waiting", askedAt }] });
  return { thread: { id, parentThreadId: null, hasPendingInteraction: false, status: "idle", ...more }, task, move: moveOf(task, { working: false, pending: false }) };
};

test("only what the user has to act on stands beside the tasks, and each opens on its own page", () => {
  const beside = besideOf(Object.values(REVIEW_STATE).map((state, index) => review(state, index + 1, 1000)), [talk("D1", true, 2000), talk("D2", false, 3000), talk("D3", true, 0, null)], []);
  const states = Object.values(REVIEW_STATE).filter((_, index) => beside.some((each) => each.subPath === `acme/shop/${index + 1}`));
  assert.deepEqual([...states].sort(), ["asks-you", "drafted", "failed", "stopped"]);
  assert.deepEqual(beside.filter((each) => each.beside === "message").map((each) => [each.name, each.said.say, each.since, each.panel, each.subPath]), [["Alex", "oui, je te l'envoie", 2000, "messages", "D1"]]);
});

test("a review and a conversation take their place among the tasks by how long they wait, and a review that stopped goes first", () => {
  const rows = [row("thr_old", 1000), row("thr_new", 5000)];
  const beside = besideOf([review("asks-you", 1, 3000), review("stopped", 2, 9000)], [talk("D1", true, 7000)], []);
  const keys = withBeside(queueOf(rows, CHIEF), beside, rows, null).map((each) => (isBeside(each) ? each.key : each.thread.id));
  assert.deepEqual(keys, ["review:https://github.com/acme/shop/pull/2", "thr_old", "review:https://github.com/acme/shop/pull/1", "thr_new", "message:D1"]);
  assert.deepEqual(withBeside([], beside, [], null).length, 3);
});

test("a card of the chief's own stands in the one list while it waits, by how long it waits, and opens its chat", () => {
  const ask = (id: string, status: string, askedAt: number) => chiefAskSchema.parse({ id, status, askedAt, question: "Is the phase over?", short: "Is the phase over?", options: [{ label: "Yes", effect: "It ends." }, { label: "No", effect: "It goes on." }] });
  const rows = [row("thr_old", 1000), row("thr_new", 5000)];
  const beside = besideOf([], [], [], { threadId: "thr_chief", asks: [ask("a1", "waiting", 3000), ask("a2", "answered", 2000), ask("a3", "withdrawn", 2000)] });
  assert.deepEqual(beside.map((each) => [each.key, each.said.say, each.panel, each.subPath]), [["ask:a1", "Is the phase over?", "chat", "thr_chief"]]);
  assert.deepEqual(withBeside(queueOf(rows, CHIEF), beside, rows, null).map((each) => (isBeside(each) ? each.key : each.thread.id)), ["thr_old", "ask:a1", "thr_new"]);
});

test("a card of bb's own in a thread with no task is the user's, and leaves the list once it is answered", () => {
  const thread = (hasPendingInteraction: boolean): QueueRow => ({ thread: { id: "thr_run", parentThreadId: null, hasPendingInteraction, status: "active" }, task: undefined, move: moveOf(undefined, { working: true, pending: hasPendingInteraction }) });
  assert.deepEqual(queueOf([thread(true)], CHIEF).map((each) => [each.thread.id, each.may]), [["thr_run", "bring"]]);
  assert.deepEqual(queueOf([thread(false)], CHIEF), []);
});

const card = (payload: object, more: object = {}) => ({ id: "int_1", status: "pending", createdAt: 5, payload, ...more }) as unknown as BbCard;
const access = (subject: object) => card({ kind: "approval", reason: "It reads the logs.", availableDecisions: ["allow_once", "deny"], subject });

test("an access card says what it asks for whole, and its answer grants that and nothing more", () => {
  const command = access({ kind: "command", command: "tail -f app.log", sessionGrant: null });
  assert.deepEqual(cardSaid(command), { kind: "access", question: "Let Claude run this command?", shows: "tail -f app.log", why: "It reads the logs.", decisions: ["allow_once", "deny"] });
  assert.deepEqual(accessAnswer(command, "deny"), { decision: "deny" });
  assert.deepEqual(accessAnswer(command, "allow_once"), { decision: "allow_once", grantedPermissions: null });
  const permissions = { fileSystem: { read: ["/logs"], write: ["/out"] }, network: { enabled: true } };
  const grant = access({ kind: "permission_grant", toolName: null, permissions });
  assert.equal((cardSaid(grant) as { shows: string }).shows, "Read /logs\nWrite /out\nUse the network");
  assert.deepEqual(accessAnswer(grant, "allow_once"), { decision: "allow_once", grantedPermissions: permissions });
  // What a session grant holds goes only with an answer for the whole chat.
  const wide = access({ kind: "command", command: "ls", sessionGrant: permissions });
  assert.deepEqual([accessAnswer(wide, "allow_once"), accessAnswer(wide, "allow_for_session")].map((each) => (each as { grantedPermissions: unknown }).grantedPermissions), [null, permissions]);
});

test("a question card is answered by its options, the user's words or both, and a card bb alone draws is left to the chat", () => {
  const questions = [
    { id: "a", prompt: "Which bay?", required: true, multiSelect: false, allowFreeText: true, options: [{ label: "One", value: "1" }] },
    { id: "b", prompt: "Anything else?", required: false, multiSelect: false, allowFreeText: true },
  ];
  const said = cardSaid(card({ kind: "user_question", questions }));
  assert.equal(said.kind, "questions");
  const asked = (said as Extract<typeof said, { kind: "questions" }>).questions;
  assert.equal(answered(asked, {}), false);
  assert.equal(answered(asked, { b: { selected: [], text: "No." } }), false);
  const picked = { a: { selected: ["1"], text: " near the door " } };
  assert.equal(answered(asked, picked), true);
  assert.deepEqual(questionsAnswer(asked, picked), { kind: "user_answer", answers: { a: { selected: ["1"], freeText: "near the door" }, b: { selected: [] } } });
  assert.deepEqual(cardSaid(card({ kind: "plugin", title: "Pick a color", data: null })), { kind: "chat", question: "Pick a color" });
  assert.deepEqual(cardsWaiting([card({}, { id: "new", createdAt: 9 }), card({}, { id: "done", status: "resolved" }), card({}, { id: "old", createdAt: 2 })]).map((each) => each.id), ["old", "new"]);
});

test("a chat waits on its task's move, worded as its row where nobody is on it, and the chief's chat on its own open card", () => {
  const ask = (id: string, status: string, askedAt: number) => chiefAskSchema.parse({ id, question: "Which city?", short: `Pick **${id}**`, options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible: true, status, askedAt });
  const chief = { ...CHIEF, asks: [ask("Lyon", "answered", 1), ask("Paris", "waiting", 2)] };
  const rests = { group: "resting", text: "Done", since: 9 } as const;
  assert.deepEqual(chatAsksOf("thr_chief", rests, null, chief), { text: "Pick Paris", since: 2 });
  assert.equal(chatAsksOf("thr_task", rests, null, chief), null);
  const yours = { group: "needs-you", text: "Approve the plan", since: 5 } as const;
  assert.deepEqual(chatAsksOf("thr_task", yours, "Its row", chief), { text: "Approve the plan", since: 5 });
  assert.equal(chatAsksOf("thr_task", { ...yours, nobody: Nobody.unasked }, "Who reviews it?", chief)?.text, "Who reviews it?");
});
