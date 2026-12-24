// What the sheet says of a text that goes out in the user's name (read/going.ts): the replies to a review and a message.
import { test } from "node:test";
import assert from "node:assert/strict";
import { outgoingArtifactSchema, repliesArtifactSchema, taskSchema, type RepliesArtifact } from "../model/index.js";
import { answeredPost, postWords, recipient } from "../read/going.js";
import { NEW_DM, YOU } from "../read/slack.js";

const OPENED = [{ repo: "kit", number: 9 }, { repo: "shop", number: 127 }];
const reply = (thread: string, name: string | null, more: object = {}) => ({
  thread, where: "src/hours.ts:18", comment: "Holidays?", reply: "Fixed.", change: "Reads the holidays.",
  reviewer: name && { login: name.toLowerCase(), name, avatar: "https://example.com/a.png" }, ...more,
});
const post = (replies: object[], description: object[] = [], more: object = {}): RepliesArtifact =>
  repliesArtifactSchema.parse({ kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies, description }, ...more });
const FIX = { was: "It retries.", now: "It runs once." };
const THREE = [reply("1", "Marie"), reply("2", "Julia"), reply("3", "Ana", { change: null, asks: true })];

test("a post names whom it answers, its pull request, and everything the press does", () => {
  const words = postWords(post(THREE, [FIX]), [true, true, true], OPENED, []);
  assert.equal(words.question, "Post 3 replies to Marie, Julia and Ana?");
  assert.equal(words.why, "They reviewed shop #127. Two remarks are fixed in the code, one asks back.");
  assert.equal(words.target, "shop #127");
  assert.equal(words.follows, "The branch is pushed, the description is corrected and 2 conversations close. 1 conversation stays open for an answer.");
  assert.equal(words.press, "Post 3 replies");
  assert.equal(words.refusal, null);
});

test("a reply left out is counted nowhere: not in the question, the press, or what follows", () => {
  const words = postWords(post(THREE), [true, false, false], OPENED, []);
  assert.equal(words.question, "Post 1 reply to Marie?");
  assert.equal(words.press, "Post 1 reply");
  assert.equal(words.follows, "The branch is pushed and 1 conversation closes.");
});

test("with every reply left out nothing can be posted, unless a correction of the description goes out alone", () => {
  const nothing = postWords(post(THREE), [false, false, false], OPENED, []);
  assert.match(nothing.refusal ?? "", /^Every reply is left out/);
  const alone = postWords(post(THREE, [FIX]), [false, false, false], OPENED, []);
  assert.equal(alone.refusal, null);
  assert.equal(alone.question, "Correct the description of shop #127?");
  assert.equal(alone.press, "Correct the description");
});

test("a correction already on GitHub is not said to be made again", () => {
  const words = postWords(post([reply("1", "Marie")], [FIX], { described: true }), [true], OPENED, []);
  assert.doesNotMatch(words.follows, /corrected/);
  const alone = postWords(post([], [FIX], { described: true }), [], OPENED, []);
  assert.equal(alone.press, "Push the branch");
  assert.equal(alone.why, "The description is corrected already.");
  assert.equal(postWords(post([], [FIX]), [], OPENED, []).why, "The description says something the code no longer does.");
});

test("a post with no pull request read yet names its repo, and says when nothing changed and what stays open", () => {
  const asks = { change: null, asks: true };
  const words = postWords(post([reply("1", "Marie", asks), reply("2", "Ana", asks)]), [true, true], [], []);
  assert.equal(words.target, "shop");
  assert.equal(postWords(post([reply("1", "Marie", asks)]), [true], [{ repo: "shop", number: null }], []).target, "shop");
  assert.match(words.why, /No remark changed the code, two ask back\.$/);
  assert.match(words.follows, /2 conversations stay open for an answer\.$/);
});

test("a question names three people at most, each once, and a colleague as the people list does", () => {
  const five = ["Marie", "Marie", "Julia", "Ana", "Sam"].map((name, index) => reply(String(index), name));
  assert.equal(postWords(post(five), five.map(() => true), OPENED, []).question, "Post 5 replies to Marie, Julia and 2 others?");
  const listed = [{ name: "Marie T", role: "PO", github: "marie" }] as unknown as Parameters<typeof postWords>[3];
  assert.equal(postWords(post([reply("1", "Marie")]), [true], OPENED, listed).question, "Post 1 reply to Marie T?");
  assert.equal(postWords(post([reply("1", null)]), [true], OPENED, []).question, "Post 1 reply on shop #127?");
});

const last = (mine: boolean) => ({ author: mine ? YOU : "Marie (PO)", text: "Before Friday?", mine, ts: "2.0" });
const talk = (thread: string, kind: string, mine = false) => ({ thread, kind, people: ["Marie (PO)", YOU, "Sam T (dev)"], text: "", at: 1, last: last(mine) });
const message = (body: object, answers: string | null = null) =>
  outgoingArtifactSchema.parse({ kind: "outgoing", version: 1, status: "waiting", answers, body: { channel: null, thread: null, to: "the thread", text: "Yes.", ...body } });

test("a message names whom it reaches: a thread's people, a new DM's colleague, or everyone in a channel", () => {
  const task = taskSchema.parse({ slack: [talk("C1:1.0", "channel"), talk("G1:1.0", "mpim")] });
  assert.equal(recipient(task, message({ channel: "C1", thread: "1.0" }).body), "Marie and Sam T");
  assert.equal(recipient(task, message({ channel: "G1", thread: "1.0" }).body), "Marie and Sam T");
  // Its notes name the authors of one thread each, and the group DM may hold more people.
  assert.equal(recipient(task, message({ channel: "G1" }).body), "everyone in the group DM");
  assert.equal(recipient(task, message({ channel: "C1", thread: "9.0" }).body), "the conversation");
  assert.equal(recipient(task, message({ channel: "C1" }).body), "everyone in the channel");
  assert.equal(recipient(task, message({ person: "U1", to: `${NEW_DM}Ana (@ana, Ana Roy, PO)` }).body), "Ana");
});

test("a message shows the post it answers, and none when the user wrote last", () => {
  const theirs = taskSchema.parse({ slack: [talk("C1:1.0", "channel")] });
  assert.deepEqual(answeredPost(theirs, message({}, "C1:1.0")), { author: "Marie", text: "Before Friday?", since: false });
  assert.equal(answeredPost(theirs, { answers: "C1:1.0", seen: "1.0" })?.since, true);
  assert.equal(answeredPost(theirs, { answers: "C1:1.0", seen: "2.0" })?.since, false);
  assert.equal(answeredPost(theirs, message({})), null);
  assert.equal(answeredPost(taskSchema.parse({ slack: [talk("C1:1.0", "channel", true)] }), message({}, "C1:1.0")), null);
});
