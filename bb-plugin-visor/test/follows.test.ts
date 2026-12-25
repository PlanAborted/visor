// The one sentence of a question's or a command's bar: what follows the press (read/follows.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { decisionSchema, holdSchema, taskSchema, type StoreNeed } from "../model/index.js";
import { goFollows, questionFollows, storeWords } from "../read/follows.js";

const FREE = { hold: null };
const OPTIONS = [{ label: "Yes", effect: "It runs." }, { label: "No", effect: "It waits." }];
const asked = (id: string, more: object = {}) => decisionSchema.parse({ id, question: "Do it?", options: OPTIONS, status: "waiting", askedAt: 1, ...more });
const follows = (more: object) => questionFollows(taskSchema.parse({ decisions: [asked("q1")], ...more }), { id: "q1" });

test("a question's bar names the ask that comes next, a question before a command", () => {
  const go = asked("g1", { command: "true" });
  assert.equal(follows({ decisions: [go, asked("q1"), asked("q2")] }), "The next question of this task opens here.");
  assert.equal(follows({ decisions: [go, asked("q1")] }), "A command of this task then waits here for your press.");
  assert.equal(follows({ decisions: [asked("q1"), asked("q2", { status: "answered" })] }), "Claude goes on with your answer.");
});

test("the last question's bar names the step Claude goes on with, and none that is not Claude's to go on with", () => {
  const done = { title: "Read it", owner: "claude", state: "done", proof: "seen" };
  assert.equal(follows({ steps: [done, { title: "Rename the emails", owner: "claude", state: "doing" }] }), "Claude goes on with step 2: Rename the emails.");
  assert.equal(follows({ steps: [done, { title: "Try it", owner: "you" }] }), "Claude goes on with your answer.");
  assert.equal(follows({ steps: [{ title: "Rename the emails", owner: "claude", state: "waiting", note: "Marie" }] }), "Claude goes on with your answer.");
  const hold = holdSchema.parse({ how: "paused", by: "user", why: "Later.", at: 1 });
  assert.equal(follows({ hold, steps: [{ title: "Rename the emails", owner: "claude" }] }), "Claude works on your answer once you resume the task.");
});

test("a command's bar says how long it takes and where, after what each password store asks", () => {
  const go = { target: { name: "the staging database", id: "shop-staging", read: "printenv DB", at: 1 }, changes: "It fills a field.", takes: "about 4 minutes", wayBack: null, checks: [] };
  assert.equal(goFollows(FREE, { stores: [], go }), "It takes about 4 minutes in this task's terminal, and Claude gets the result.");
  assert.equal(goFollows(FREE, { stores: [], go: null }), "It runs in this task's terminal, and Claude gets the result.");
  const stores = [{ store: "1password", name: null, sure: true }, { store: "bitwarden", name: null, sure: true }] as const;
  assert.equal(
    goFollows(FREE, { stores: [...stores], go }),
    "Press it at the Mac, where 1Password asks you to allow it. Bitwarden can ask for your master password in the terminal. It takes about 4 minutes in this task's terminal, and Claude gets the result.",
  );
  const hold = holdSchema.parse({ how: "paused", by: "user", why: "Later.", at: 1 });
  assert.equal(goFollows({ hold }, { stores: [], go: null }), "It runs in this task's terminal, and Claude gets the result once you resume the task.");
});

test("each password store has its own words, which name no other store", () => {
  const words = (store: StoreNeed["store"], name: string | null = null, sure = true) => storeWords([{ store, name, sure }]).join(" ");
  assert.equal(words("bitwarden-token"), "Its secrets come from Bitwarden with an access token, which asks you nothing.");
  assert.equal(words("mac"), "The Mac can ask for Touch ID or your password, to open what varlock keeps encrypted there.");
  assert.equal(words("command"), "Its setup runs a command of its own to get a secret, and visor cannot say what that asks.");
  assert.equal(words("other", "the dashlane plugin"), "Its secrets come from the dashlane plugin, and visor does not know what that asks.");
  assert.equal(words("unread"), "Visor could not read which password store it uses, so it can ask for one at the Mac or in the terminal.");
  assert.equal(words("1password", null, false), "Depending on the environment it loads, press it at the Mac, where 1Password asks you to allow it.");
  assert.equal(words("bitwarden", null, false), "Depending on the environment it loads, Bitwarden can ask for your master password in the terminal.");
});

test("a question and a command stored before these fields were kept still read", () => {
  const { whyNow, reason, go, stores } = asked("old");
  assert.deepEqual([whyNow, reason, go, stores], [null, null, null, []]);
});
