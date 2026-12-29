// How Claude got to a reply (read/story.ts): the block read into lines, and what of it shows with no press.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHIEF_INSTRUCTIONS } from "../domains/chief/index.js";
import { SESSION_INSTRUCTIONS } from "../domains/tasks/index.js";
import { spokenOf } from "../read/spoken.js";
import { STORY_LANGUAGE, STORY_RULE, storyOf, triedText, wrongTurnOf } from "../read/story.js";

test("each line is read by its first word, in any case and as a list item, and another line stays as it is written", () => {
  assert.deepEqual(storyOf("Found: each read asks again.\n\n- tried: a direct call.\nGave up: it.\nTried again and it held."), [
    { kind: "Found", text: "each read asks again." },
    { kind: "Tried", text: "a direct call." },
    { kind: "Gave up", text: "it." },
    { kind: null, text: "Tried again and it held." },
  ]);
  assert.deepEqual(storyOf("\n  \n"), []);
});

test("what shows with no press is the first wrong turn, else the first thing given up, else nothing", () => {
  assert.equal(wrongTurnOf(storyOf("Gave up: the cache.\nWrong turn: the guard refused it.\nWrong turn: again."))?.text, "the guard refused it.");
  assert.equal(wrongTurnOf(storyOf("Tried: a cache.\nGave up: the cache."))?.text, "the cache.");
  assert.equal(wrongTurnOf(storyOf("Found: it.\nTried: a cache.")), null);
});

test("the fold says how many things were tried, and nothing when none was", () => {
  assert.deepEqual([triedText(storyOf("Tried: a\nTried: b")), triedText(storyOf("Tried: a")), triedText(storyOf("Found: a"))], ["2 things tried", "1 thing tried", null]);
});

test("the block is no part of what a task's sheet says Claude said", () => {
  assert.equal(spokenOf(`The pages open at the same speed.\n\n\`\`\`${STORY_LANGUAGE}\nWrong turn: a cache.\n\`\`\``).text, "The pages open at the same speed.");
});

test("the chief and every session are told of the block", () => {
  for (const told of [CHIEF_INSTRUCTIONS, SESSION_INSTRUCTIONS]) assert.ok(told.includes(STORY_RULE));
});
